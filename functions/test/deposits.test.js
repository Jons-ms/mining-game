"use strict";
/* CRYP BANK deposits: the rules (lib/deposits.js) and the Firestore service (lib/deposit-service.js) on an in-memory store. */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const rules = require("../lib/deposits.js");
const { createService } = require("../lib/deposit-service.js");

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 9, 12, 0, 0);
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

// ---- rules ----
test("the rates and terms are the owner's table (for the whole term)", () => {
  const table = Object.fromEntries(Object.entries(rules.TERMS).map(([id, term]) => [id, [term.days, term.rates.uah, term.rates.cryp, term.rates.blue]]));
  assert.deepEqual(table, {
    d1: [1, 0.008, 0.005, 0.006],
    d4: [4, 0.032, 0.02, 0.025],
    w1: [7, 0.065, 0.04, 0.05],
    m1: [30, 0.35, 0.22, 0.3]
  });
  assert.equal(rules.MAX_ACTIVE, 8);
});

test("rolling short deposits over a month never beats one monthly deposit", () => {
  for (const currency of ["uah", "cryp", "blue"]) {
    const month = 1 + rules.TERMS.m1.rates[currency];
    for (const id of ["d1", "d4", "w1"]) {
      const term = rules.TERMS[id];
      assert.ok(Math.pow(1 + term.rates[currency], 30 / term.days) < month, `${currency} ${id}`);
    }
  }
});

test("quote: simple interest, rounded to kopecks / 6 digits, maturity from the opening time", () => {
  const uah = rules.quote("uah", "m1", 1000, NOW);
  assert.deepEqual([uah.interest, uah.payout, uah.rate, uah.maturesAt], [350, 1350, 0.35, NOW + 30 * DAY]);
  assert.equal(rules.quote("uah", "d1", 0.01, NOW).interest, 0); // 0.008 kopeck rounds to 0
  assert.equal(rules.quote("uah", "d1", 123.45, NOW).interest, 0.99);
  const cryp = rules.quote("cryp", "d4", 1.234567, NOW);
  assert.deepEqual([cryp.interest, cryp.payout, cryp.maturesAt], [0.024691, 1.259258, NOW + 4 * DAY]);
  assert.equal(rules.quote("blue", "w1", 10, NOW).maturesAt, NOW + 7 * DAY);
  assert.equal(rules.quote("blue", "w1", 10, NOW).interest, 0.5);
});

test("checkAmount: minimum 0.01, decimals of the currency, at most the balance", () => {
  assert.equal(rules.checkAmount("uah", 0.01, 1), 0.01);
  assert.equal(rules.checkAmount("uah", 100, 100), 100);
  assert.throws(() => rules.checkAmount("uah", 0.009, 100), { code: "invalid-argument" });
  assert.throws(() => rules.checkAmount("uah", 1.001, 100), { code: "invalid-argument" });
  assert.throws(() => rules.checkAmount("cryp", 1.0000001, 100), { code: "invalid-argument" });
  assert.equal(rules.checkAmount("cryp", 1.000001, 100), 1.000001);
  assert.throws(() => rules.checkAmount("blue", 5.000001, 5), { code: "failed-precondition" });
  for (const bad of [NaN, -1, "abc", null, Infinity]) assert.throws(() => rules.checkAmount("uah", bad, 100), { code: "invalid-argument" });
  assert.throws(() => rules.checkAmount("eur", 1, 100), { code: "invalid-argument" });
  assert.throws(() => rules.quote("uah", "y1", 1, NOW), { code: "invalid-argument" });
});

test("matured exactly at maturesAt; Podium bodies count every unclaimed deposit, body only", () => {
  const item = { currency: "uah", amount: 100, maturesAt: NOW + DAY };
  assert.equal(rules.isMatured(item, NOW + DAY - 1), false);
  assert.equal(rules.isMatured(item, NOW + DAY), true);
  const stored = { items: [
    { currency: "uah", amount: 100.5, payout: 200 }, { currency: "uah", amount: 0.25 },
    { currency: "cryp", amount: 1.000001 }, { currency: "blue", amount: 2 }, { currency: "eur", amount: 9 }
  ] };
  assert.deepEqual(rules.bodies(stored), { cash: 100.75, cryp: 1.000001, blue: 2 });
  assert.deepEqual(rules.bodies(undefined), { cash: 0, cryp: 0, blue: 0 });
});

test("Podium: deposits add their body to the capital; the ₴ column stays the cash balance", () => {
  const players = [
    { uid: "a", state: { playerName: "Alpha", cash: 100, cryp: 0, blue: 0 } },
    { uid: "b", state: { playerName: "Bravo", cash: 150, cryp: 0, blue: 0 } }
  ];
  const rates = { cryp: 2, blue: 10 };
  assert.equal(engine.buildPodium(players, rates)[0].nickname, "Bravo");
  const ranked = engine.buildPodium(players, rates, 10, { a: { cash: 50, cryp: 10, blue: 1 } });
  assert.deepEqual(ranked[0], { rank: 1, nickname: "Alpha", cashBalance: 100, totalCapital: 100 + 50 + 20 + 10 });
  assert.equal(ranked[1].totalCapital, 150);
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

function setup({ cash = 10000, cryp = 100, blue = 50, accounts = ["uah", "cryp", "blue"] } = {}) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeDb();
  db.docs.set("players/u1", { ...engine.newState(NOW), cash, cryp, blue, serverManaged: true, schema: 2 });
  for (const currency of accounts) db.docs.set(`bankAccounts/u1_${currency}`, { uid: "u1", currency, cardNumber: "x" });
  const service = createService(db, FieldValue);
  let n = 0;
  const op = () => "dep-op-" + String(++n).padStart(4, "0");
  const open = (currency, term, amount, opId = op()) => service.open("u1", { currency, term, amount, opId });
  return { db, service, open, op, player: () => db.docs.get("players/u1") };
}
const rejects = (promise, code) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); return true; });

test("open: takes the amount, fixes the rate and the maturity, stores the deposit apart from the player save", async () => {
  const { db, open, player } = setup();
  const result = await open("uah", "w1", 1000);
  assert.equal(result.state.cash, 9000);
  assert.equal(player().cash, 9000);
  assert.equal(result.activeCount, 1);
  const [item] = result.items;
  assert.deepEqual([item.currency, item.amount, item.rate, item.interest, item.payout, item.maturesAt, item.matured],
    ["uah", 1000, 0.065, 65, 1065, NOW + 7 * DAY, false]);
  const stored = db.docs.get("bankDeposits/u1");
  assert.equal(stored.uid, "u1");
  assert.equal(stored.items.length, 1);
  assert.ok(!("bankDeposits" in player()), "the player document holds no deposits");
});

test("open: a repeated request (same opId) takes the money once and opens one deposit", async () => {
  const { open, player } = setup();
  const first = await open("cryp", "d1", 10, "same-op-0001");
  const again = await open("cryp", "d1", 10, "same-op-0001");
  assert.equal(again.duplicate, true);
  assert.equal(again.id, first.id);
  assert.equal(again.activeCount, 1);
  assert.equal(player().cryp, 90);
});

test("open: at most 8 deposits across all cards; a matured but unclaimed one still holds its slot", async () => {
  const { open, service } = setup();
  for (let index = 0; index < 8; index += 1) await open(["uah", "cryp", "blue"][index % 3], "d1", 1);
  await rejects(open("uah", "d1", 1), "failed-precondition");
  clock += DAY;
  assert.equal((await service.list("u1")).maturedCount, 8);
  await rejects(open("uah", "d1", 1), "failed-precondition");
  const first = (await service.list("u1")).items[0];
  await service.claim("u1", first.id);
  const ninth = await open("uah", "d1", 1);
  assert.equal(ninth.activeCount, 8);
});

test("open: refuses an insufficient balance, bad currency / term / amount, a missing account, a bad opId", async () => {
  const { open, service, player } = setup({ cash: 100, accounts: ["uah", "cryp"] });
  await rejects(open("uah", "d1", 100.01), "failed-precondition");
  await rejects(open("uah", "d1", 0.001), "invalid-argument");
  await rejects(open("uah", "d1", 0), "invalid-argument");
  await rejects(open("uah", "d2", 1), "invalid-argument");
  await rejects(open("eur", "d1", 1), "invalid-argument");
  await rejects(open("blue", "d1", 1), "failed-precondition"); // no Blue account
  await rejects(service.open("u1", { currency: "uah", term: "d1", amount: 1, opId: "x" }), "invalid-argument");
  assert.equal(player().cash, 100, "nothing was taken");
  const all = await open("uah", "d1", 100);
  assert.equal(all.state.cash, 0, "the whole balance (Максимум) can be deposited, never below zero");
});

test("open: the balance includes the mining earned since the last heartbeat", async () => {
  const { db, open } = setup({ cryp: 1 });
  const state = db.docs.get("players/u1");
  state.slots[0] = { id: "starter", name: "Starter GPU", icon: "▰", rate: 0.02, currency: "cryp", cost: 250 };
  state.lastMiningAt = NOW - 50000; // 50 s of mining = 1 CRYP
  db.docs.set("players/u1", state);
  const result = await open("cryp", "d1", 2);
  assert.equal(result.state.cryp, 0);
});

test("withdraw before maturity: the body returns, all interest is lost, once", async () => {
  const { open, service, player } = setup();
  const { id } = await open("blue", "m1", 20);
  assert.equal(player().blue, 30);
  clock += 29 * DAY;
  const result = await service.withdraw("u1", id);
  assert.deepEqual([result.kind, result.paid, result.state.blue, result.activeCount], ["withdrawn", 20, 50, 0]);
  assert.equal(player().blue, 50);
  const again = await service.withdraw("u1", id);
  assert.equal(again.duplicate, true);
  assert.equal(player().blue, 50, "a repeated request pays nothing");
  const claimed = await service.claim("u1", id); // already closed: nothing more is paid
  assert.deepEqual([claimed.duplicate, claimed.kind, claimed.paid], [true, "withdrawn", 20]);
  assert.equal(player().blue, 50);
  assert.deepEqual(result.history[0], { id, kind: "withdrawn", currency: "blue", amount: 20, paid: 20, at: NOW + 29 * DAY });
});

test("claim after maturity: body + interest exactly once; not before; withdraw is then refused", async () => {
  const { open, service, player } = setup();
  const { id } = await open("uah", "d4", 1000);
  await rejects(service.claim("u1", id), "failed-precondition");
  clock += 4 * DAY - 1;
  await rejects(service.claim("u1", id), "failed-precondition");
  clock += 1;
  await rejects(service.withdraw("u1", id), "failed-precondition");
  clock += 10 * DAY; // no extra interest after maturity
  const result = await service.claim("u1", id);
  assert.deepEqual([result.kind, result.paid], ["claimed", 1032]);
  assert.equal(player().cash, 10032);
  const again = await service.claim("u1", id);
  assert.equal(again.duplicate, true);
  assert.equal(player().cash, 10032, "the second press credits nothing");
});

test("claim / withdraw: unknown or someone else's deposit is not found; nothing moves", async () => {
  const { db, open, service } = setup();
  const { id } = await open("uah", "d1", 100);
  db.docs.set("players/u2", { ...engine.newState(NOW), serverManaged: true });
  await rejects(service.claim("u2", id), "not-found");
  await rejects(service.withdraw("u2", id), "not-found");
  await rejects(service.withdraw("u1", "nope"), "not-found");
  await rejects(service.withdraw("u1", ""), "invalid-argument");
  assert.equal(db.docs.get("players/u1").cash, 9900);
  assert.equal(db.docs.get("players/u2").cash, engine.START_CASH);
});

test("list: one read, statuses from the clock, matured count for the badge, history newest first", async () => {
  const { open, service } = setup();
  const a = await open("uah", "d1", 10);
  await open("cryp", "w1", 1);
  clock += DAY;
  const listed = await service.list("u1");
  assert.deepEqual(listed.items.map((item) => item.matured), [true, false]);
  assert.equal(listed.maturedCount, 1);
  await service.claim("u1", a.id);
  const after = await service.list("u1");
  assert.deepEqual([after.activeCount, after.maturedCount, after.history.length, after.history[0].kind], [1, 0, 1, "claimed"]);
  assert.deepEqual(await createService(makeDb(), FieldValue).list("nobody"), { items: [], history: [], activeCount: 0, maturedCount: 0, limit: 8 });
});

test("each operation is one transaction with two writes (player + deposits)", async () => {
  const { db, open, service } = setup();
  await open("uah", "d1", 10); // the very first call on an empty database also creates the Bitc noise key, once
  const before = { ...db.counts };
  const { id } = await open("uah", "d1", 10);
  await service.withdraw("u1", id);
  assert.deepEqual([db.counts.transactions - before.transactions, db.counts.writes - before.writes], [2, 4]);
});
