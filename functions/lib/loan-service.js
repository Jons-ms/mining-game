"use strict";
/*
 * CRYP BANK UAH loans: Firestore side (db and FieldValue are passed in). The loan is stored in the player document
 * (players/{uid}.loan, .loanHistory; see lib/loans.js), so it is written in the same transaction as the balance and the
 * heartbeat can collect an overdue loan without another read. Operation ids go to the player's recentOps, so a repeated
 * "take" or "repay" changes nothing twice.
 * Reads per call: the player, the UAH account, market/rates and bankDeposits/{uid} (for the limit). One write.
 */
const engine = require("./engine.js");
const bank = require("./bank.js");
const deposits = require("./deposits.js");
const rules = require("./loans.js");

const fail = (code, message) => { throw new engine.GameError(code, message); };
// A missing rate counts at its minimum (as on the Podium), so the limit is never too generous.
const FALLBACK_RATES = { cryp: 0.25, blue: 4.25 };

// The current rates from market/rates (`get` is transaction.get).
async function readRates(db, get) {
  const snapshot = await get(db.collection("market").doc("rates"));
  const data = snapshot.exists ? snapshot.data() : {};
  const price = (currency) => {
    const value = Number(data && data[currency] && data[currency].price);
    return Number.isFinite(value) && value > 0 ? value : FALLBACK_RATES[currency];
  };
  return { cryp: price("cryp"), blue: price("blue") };
}

function createService(db, FieldValue) {
  const player = (uid) => db.collection("players").doc(uid);
  const uahAccount = (uid) => db.collection("bankAccounts").doc(bank.accountId(uid, "uah"));
  const depositsRef = (uid) => db.collection("bankDeposits").doc(uid);

  function checkOpId(value) {
    const opId = String(value || "");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(opId)) fail("invalid-argument", "Відсутній ідентифікатор операції.");
    return opId;
  }

  // Reads everything, settles mining and collects an overdue loan. `write` decides whether the result is saved.
  async function load(transaction, uid) {
    const [snapshot, account, held, rates] = await Promise.all([
      transaction.get(player(uid)), transaction.get(uahAccount(uid)), transaction.get(depositsRef(uid)),
      readRates(db, (ref) => transaction.get(ref))
    ]);
    if (!snapshot.exists || snapshot.data().serverManaged !== true) fail("failed-precondition", "Перезавантаж гру.");
    const nowMs = Date.now();
    const before = engine.normalizeState(snapshot.data(), nowMs);
    const settled = engine.settleMining(before, nowMs);
    const state = settled.state;
    const taken = rules.collect(state, settled.credited, rates, nowMs);
    return { state, before, nowMs, rates, taken, hasAccount: account.exists, held: deposits.bodies(held.exists ? held.data() : null) };
  }

  function save(transaction, uid, state) {
    transaction.set(player(uid), { ...state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
  }

  function summary(loaded) {
    const { state, nowMs, rates, held } = loaded;
    return { ...rules.view(state, nowMs), ...rules.limitOf(state, rates, held), terms: rules.TERMS, minAmount: rules.MIN_AMOUNT, state };
  }

  // The loan, the history and the limit. Saves only when an overdue loan was collected from.
  async function list(uid) {
    return db.runTransaction(async (transaction) => {
      const loaded = await load(transaction, uid);
      if (loaded.taken.uah > 0) save(transaction, uid, loaded.state);
      return summary(loaded);
    });
  }

  async function take(uid, input) {
    const opId = checkOpId(input.opId);
    rules.termOf(input.term);
    return db.runTransaction(async (transaction) => {
      const loaded = await load(transaction, uid);
      const { state, nowMs } = loaded;
      if (state.recentOps.includes(opId)) return { duplicate: true, ...summary({ ...loaded, state: loaded.before }) };
      if (!loaded.hasAccount) fail("failed-precondition", "Спершу відкрий ₴-рахунок у банку.");
      if (state.loan) fail("failed-precondition", "У тебе вже є кредит. Новий можна взяти після повного погашення.");
      const { limit } = rules.limitOf(state, loaded.rates, loaded.held);
      const amount = rules.checkAmount(input.amount, limit);
      const quoted = rules.quote(input.term, amount, nowMs);
      // The browser shows the total to repay; if the rules changed meanwhile, nothing is taken.
      if (input.total !== undefined && Number(input.total) !== quoted.total) fail("aborted", "Умови кредиту змінилися. Перевір ще раз.");
      state.loan = rules.newLoan(opId, quoted);
      state.cash = engine.roundCash(state.cash + amount);
      state.loanHistory = [{ id: opId, kind: "taken", amount, total: quoted.total, term: quoted.term, at: nowMs }]
        .concat(state.loanHistory || []).slice(0, engine.MAX_LOAN_HISTORY);
      state.recentOps = state.recentOps.concat(opId).slice(-30);
      save(transaction, uid, state);
      return { duplicate: false, ...summary(loaded) };
    });
  }

  async function repay(uid, input) {
    const opId = checkOpId(input.opId);
    return db.runTransaction(async (transaction) => {
      const loaded = await load(transaction, uid);
      const { state, nowMs } = loaded;
      if (state.recentOps.includes(opId)) return { duplicate: true, ...summary({ ...loaded, state: loaded.before }) };
      // An overdue loan may have been fully collected by load() a moment ago: then there is nothing left to pay.
      if (!state.loan && loaded.taken.uah > 0) {
        save(transaction, uid, state);
        return { duplicate: false, paid: 0, closed: true, ...summary(loaded) };
      }
      const paid = rules.repay(state, input, nowMs);
      state.recentOps = state.recentOps.concat(opId).slice(-30);
      save(transaction, uid, state);
      return { duplicate: false, paid: paid.amount, closed: paid.closed, ...summary(loaded) };
    });
  }

  return { list, take, repay };
}

module.exports = { createService, readRates, FALLBACK_RATES };
