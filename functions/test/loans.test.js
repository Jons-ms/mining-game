"use strict";
/* CRYP BANK UAH loans: the rules (lib/loans.js) and the Firestore service (lib/loan-service.js) on an in-memory store. */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const deposits = require("../lib/deposits.js");
const rules = require("../lib/loans.js");
const { createService } = require("../lib/loan-service.js");
const depositService = require("../lib/deposit-service.js");

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const RATES = { cryp: 2, blue: 5 };

function stateWith(fields = {}) {
  return { ...engine.newState(NOW), ...fields };
}
function loanOf(amount, term = "w1", takenAt = NOW) {
  return rules.newLoan("loan-0001", rules.quote(term, amount, takenAt));
}

// ---- rules ----
test("terms and numbers (draft, waiting for the owner's approval)", () => {
  const table = Object.fromEntries(Object.entries(rules.TERMS).map(([id, term]) => [id, [term.days, term.rate]]));
  assert.deepEqual(table, { d1: [1, 0.03], w1: [7, 0.15], m1: [30, 0.6] });
  assert.deepEqual([rules.MIN_AMOUNT, rules.MAX_AMOUNT, rules.LIMIT_SHARE, rules.PENALTY_DAILY, rules.PENALTY_CAP, rules.MINING_SHARE],
    [100, 100000, 0.5, 0.01, 1, 0.5]);
});

test("a loan always costs more than a UAH deposit of the same length earns (no borrow-and-deposit profit)", () => {
  const sameLength = { d1: "d1", w1: "w1", m1: "m1" };
  for (const [loan, deposit] of Object.entries(sameLength)) {
    assert.ok(rules.TERMS[loan].rate > deposits.TERMS[deposit].rates.uah, loan);
  }
});

test("limit: half of the Podium capital (balances, deposit bodies) minus what is owed, capped, floored to kopecks", () => {
  const state = stateWith({ cash: 1000, cryp: 100, blue: 10 }); // 1000 + 200 + 50 = 1250
  assert.deepEqual(rules.limitOf(state, RATES), { capital: 1250, limit: 625 });
  assert.equal(rules.limitOf(state, RATES, { cash: 500, cryp: 0, blue: 0 }).limit, 875);
  state.electricity.debt = 25;
  assert.equal(rules.limitOf(state, RATES).limit, 600);
  state.loan = loanOf(100);
  assert.equal(rules.limitOf(state, RATES).limit, 485); // 600 - 115 owed
  assert.equal(rules.limitOf(stateWith({ cash: 10000000 }), RATES).limit, 100000);
  assert.equal(rules.limitOf(stateWith({ cash: 0.03 }), RATES).limit, 0.01);
  assert.equal(rules.limitOf(stateWith({ cash: 0 }), RATES).limit, 0);
});

test("a new player with 490 ₴ can borrow 100 to 245 ₴", () => {
  const { limit } = rules.limitOf(stateWith(), RATES);
  assert.equal(limit, 245);
  assert.equal(rules.checkAmount(245, limit), 245);
  assert.throws(() => rules.checkAmount(245.01, limit), /ліміт/);
  assert.throws(() => rules.checkAmount(99.99, limit), /Мінімальна/);
  assert.throws(() => rules.checkAmount(150.001, limit), /2 знаків/);
  assert.throws(() => rules.checkAmount("abc", limit), /Мінімальна/);
});

test("quote: simple interest for the whole term, rounded to kopecks, due after the term", () => {
  assert.deepEqual(rules.quote("m1", 1000, NOW), { term: "m1", days: 30, rate: 0.6, amount: 1000, interest: 600, total: 1600, takenAt: NOW, dueAt: NOW + 30 * DAY });
  assert.equal(rules.quote("d1", 123.45, NOW).interest, 3.7);
  assert.throws(() => rules.quote("d9", 100, NOW), /строк/);
});

test("overdue: from dueAt; the penalty is 1% of what is owed for every started day, at most the body", () => {
  const loan = loanOf(1000, "d1"); // owes 1030
  assert.equal(rules.isOverdue(loan, NOW + DAY - 1), false);
  assert.equal(rules.isOverdue(loan, NOW + DAY), true);
  assert.equal(rules.overdueDays(loan, NOW + DAY), 1);
  rules.accrue(loan, NOW + DAY);
  assert.deepEqual([loan.owed, loan.penalty, loan.penaltyDays], [1040.3, 10.3, 1]);
  rules.accrue(loan, NOW + DAY + 1000); // same day: nothing more
  assert.equal(loan.owed, 1040.3);
  rules.accrue(loan, NOW + 2 * DAY);
  assert.deepEqual([loan.owed, loan.penaltyDays], [1050.7, 2]);
  rules.accrue(loan, NOW + 400 * DAY);
  assert.equal(loan.penalty, 1000); // capped at the body
  assert.equal(loan.owed, 2030);
});

test("repay: from the UAH balance, in parts or all; the last kopeck closes the loan into the history", () => {
  const state = stateWith({ cash: 500 });
  state.loan = loanOf(400); // owes 460
  assert.deepEqual(rules.repay(state, { amount: 60 }, NOW + DAY), { amount: 60, closed: false });
  assert.deepEqual([state.cash, state.loan.owed, state.loan.paid], [440, 400, 60]);
  assert.throws(() => rules.repay(state, { amount: 400.01 }, NOW), /більша за борг/);
  assert.throws(() => rules.repay(state, { amount: 0 }, NOW), /Мінімальна/);
  assert.deepEqual(rules.repay(state, { all: true }, NOW + DAY), { amount: 400, closed: true });
  assert.equal(state.loan, null);
  assert.equal(state.cash, 40);
  assert.equal(state.loanHistory[0].kind, "closed");
  assert.equal(state.loanHistory[0].paid, 460);
  assert.throws(() => rules.repay(state, { all: true }, NOW), /немає/);
});

test("repay all with too little money pays what the card holds; more than the card is refused", () => {
  const state = stateWith({ cash: 50 });
  state.loan = loanOf(400);
  assert.throws(() => rules.repay(state, { amount: 60 }, NOW), /Недостатньо/);
  assert.deepEqual(rules.repay(state, { all: true }, NOW), { amount: 50, closed: false });
  assert.equal(state.cash, 0);
  assert.equal(state.loan.owed, 410);
});

test("collect: nothing before dueAt; after it, all UAH, then half of the coins just mined at the rate", () => {
  const state = stateWith({ cash: 100, cryp: 50, blue: 3 });
  state.loan = loanOf(1000, "d1"); // owes 1030
  assert.deepEqual(rules.collect(state, { cryp: 10, blue: 1 }, RATES, NOW + DAY - 1), { cash: 0, cryp: 0, blue: 0, uah: 0 });
  assert.equal(state.cash, 100);
  const taken = rules.collect(state, { cryp: 10, blue: 1 }, RATES, NOW + DAY); // + 10.30 penalty = 1040.30
  assert.deepEqual(taken, { cash: 100, cryp: 5, blue: 0.5, uah: 112.5 });
  assert.deepEqual([state.cash, state.cryp, state.blue], [0, 45, 2.5]);
  assert.equal(state.loan.owed, 927.8);
  assert.equal(state.loan.collected, 112.5);
  // Coins the player held before (not just mined) are left alone.
  assert.equal(rules.collect(state, { cryp: 0, blue: 0 }, RATES, NOW + DAY + 60000).uah, 0);
});

test("collect never takes more than the debt and closes the loan", () => {
  const state = stateWith({ cash: 0, cryp: 100 });
  state.loan = { ...loanOf(100, "d1"), owed: 3 };
  const taken = rules.collect(state, { cryp: 100 }, RATES, NOW + DAY);
  // 3.00 + 0.03 penalty = 3.03 owed: 1.515 CRYP at 2 ₴.
  assert.equal(taken.cryp, 1.515);
  assert.equal(taken.uah, 3.03);
  assert.equal(state.cryp, 98.485);
  assert.equal(state.loan, null);
  assert.equal(state.loanHistory[0].collected, 3.03);
});

test("collect without rates takes only UAH", () => {
  const state = stateWith({ cash: 10, cryp: 5 });
  state.loan = loanOf(100, "d1");
  assert.deepEqual(rules.collect(state, { cryp: 5 }, {}, NOW + DAY), { cash: 10, cryp: 0, blue: 0, uah: 10 });
});

test("the loan survives normalizeState (the player document keeps it) and a paid one is dropped", () => {
  const state = stateWith({ cash: 10 });
  state.loan = loanOf(200);
  const again = engine.normalizeState(clone(state), NOW);
  assert.deepEqual(again.loan, state.loan);
  assert.equal(engine.normalizeState({ ...clone(state), loan: { ...state.loan, owed: 0 } }, NOW).loan, null);
  assert.equal(engine.normalizeState({ cash: 1 }, NOW).loan, null);
  assert.deepEqual(engine.normalizeState({ cash: 1 }, NOW).loanHistory, []);
});

test("Podium: the unpaid loan is subtracted from the capital, never below zero", () => {
  const rich = stateWith({ cash: 1000, playerName: "A" });
  rich.loan = { ...loanOf(400), owed: 460 };
  const poor = stateWith({ cash: 100, playerName: "B" });
  poor.loan = { ...loanOf(100), owed: 500 };
  const rows = engine.buildPodium([{ uid: "a", state: rich }, { uid: "b", state: poor }], RATES);
  assert.deepEqual(rows.map((row) => [row.nickname, row.totalCapital, row.cashBalance]), [["A", 540, 1000], ["B", 0, 100]]);
});

test("checkNotOverdue blocks only an overdue loan", () => {
  const state = stateWith();
  rules.checkNotOverdue(state, NOW);
  state.loan = loanOf(100, "d1");
  rules.checkNotOverdue(state, NOW);
  assert.throws(() => rules.checkNotOverdue(state, NOW + DAY), /прострочено/);
});

// ---- service ----
function makeDb() {
  const docs = new Map();
  const snapshot = (path) => ({ exists: docs.has(path), id: path.split("/")[1], data: () => clone(docs.get(path)) });
  const ref = (path) => ({ path, get: async () => snapshot(path) });
  const counts = { transactions: 0, writes: 0 };
  return {
    docs, counts,
    collection: (name) => ({ doc: (id) => ref(`${name}/${id}`) }),
    runTransaction: async (callback) => {
      counts.transactions += 1;
      const writes = [];
      const result = await callback({
        get: async (target) => snapshot(target.path),
        set: (target, data, options) => writes.push({ path: target.path, data: clone(data), merge: Boolean(options && options.merge) })
      });
      for (const { path, data, merge } of writes) {
        counts.writes += 1;
        docs.set(path, merge ? { ...(docs.get(path) || {}), ...data } : data);
      }
      return result;
    }
  };
}
const FieldValue = { serverTimestamp: () => "TS" };
let clock = NOW;
afterEach(() => mock.restoreAll());

function setup({ cash = 1000, cryp = 0, blue = 0, account = true, rates = { cryp: { price: 2 }, blue: { price: 5 } } } = {}) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeDb();
  db.docs.set("players/u1", { ...engine.newState(NOW), cash, cryp, blue, serverManaged: true, schema: 2 });
  if (account) db.docs.set("bankAccounts/u1_uah", { uid: "u1", currency: "uah", cardNumber: "x" });
  if (rates) db.docs.set("market/rates", rates);
  const service = createService(db, FieldValue);
  let n = 0;
  const op = () => "loan-op-" + String(++n).padStart(4, "0");
  return { db, service, op, player: () => db.docs.get("players/u1") };
}
const rejects = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); return true; });

test("list: limit from the capital at market/rates, no loan, nothing written", async () => {
  const { db, service } = setup({ cash: 1000, cryp: 100 });
  const result = await service.list("u1");
  assert.deepEqual([result.capital, result.limit, result.loan, result.minAmount], [1200, 600, null, 100]);
  assert.equal(db.counts.writes, 0);
});

test("list: a missing rate counts at its minimum", async () => {
  const { service } = setup({ cash: 0, cryp: 100, rates: null });
  assert.equal((await service.list("u1")).capital, 25);
});

test("take: credits the UAH balance, stores the loan in the player document; repeated opId changes nothing", async () => {
  const { service, op, player } = setup({ cash: 1000 });
  const id = op();
  const result = await service.take("u1", { term: "w1", amount: 400, total: 460, opId: id });
  assert.equal(result.duplicate, false);
  assert.equal(result.state.cash, 1400);
  assert.equal(player().loan.owed, 460);
  assert.equal(player().loan.dueAt, NOW + 7 * DAY);
  assert.equal(player().loanHistory[0].kind, "taken");
  const again = await service.take("u1", { term: "w1", amount: 400, total: 460, opId: id });
  assert.equal(again.duplicate, true);
  assert.equal(player().cash, 1400);
});

test("take: refused without a UAH account, above the limit, with a loan already, or when the total changed", async () => {
  const none = setup({ account: false });
  await rejects(none.service.take("u1", { term: "d1", amount: 100, opId: none.op() }), "failed-precondition");
  const { service, op } = setup({ cash: 1000 });
  await rejects(service.take("u1", { term: "d1", amount: 500.01, opId: op() }), "failed-precondition");
  await rejects(service.take("u1", { term: "d1", amount: 100, total: 104, opId: op() }), "aborted");
  await rejects(service.take("u1", { term: "d9", amount: 100, opId: op() }), "invalid-argument");
  await rejects(service.take("u1", { term: "d1", amount: 100, opId: "x" }), "invalid-argument");
  await service.take("u1", { term: "d1", amount: 100, opId: op() });
  await rejects(service.take("u1", { term: "d1", amount: 100, opId: op() }), "failed-precondition");
});

test("repay: pays from the balance and closes the loan; a new loan can follow", async () => {
  const { service, op, player } = setup({ cash: 1000 });
  await service.take("u1", { term: "d1", amount: 200, opId: op() });
  const part = await service.repay("u1", { amount: 6, opId: op() });
  assert.deepEqual([part.paid, part.closed, part.loan.owed], [6, false, 200]);
  const all = await service.repay("u1", { all: true, opId: op() });
  assert.deepEqual([all.paid, all.closed, all.loan], [200, true, null]);
  assert.equal(player().cash, 994);
  await service.take("u1", { term: "d1", amount: 100, opId: op() });
  assert.equal(player().loan.amount, 100);
});

test("overdue: list collects the UAH balance and the penalty; new deposits are refused", async () => {
  const { db, service, op, player } = setup({ cash: 300 });
  db.docs.set("bankAccounts/u1_uah", { uid: "u1", currency: "uah", cardNumber: "x" });
  await service.take("u1", { term: "d1", amount: 150, opId: op() }); // cash 450, owes 154.50
  clock = NOW + DAY;
  const result = await service.list("u1");
  // 154.50 + 1.55 penalty = 156.05, all of it from the 450 on the card.
  assert.equal(result.loan, null);
  assert.equal(player().cash, 293.95);
  assert.equal(player().loanHistory[0].collected, 156.05);

  await service.take("u1", { term: "d1", amount: 100, opId: op() });
  db.docs.set("players/u1", { ...player(), cash: 0 });
  clock = NOW + 2 * DAY + 1;
  assert.equal((await service.list("u1")).loan.overdue, true);
  const deposit = depositService.createService(db, FieldValue);
  await rejects(deposit.open("u1", { currency: "uah", term: "d1", amount: 1, opId: op() }), "failed-precondition");
});
