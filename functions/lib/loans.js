"use strict";
/*
 * CRYP BANK UAH loans: the rules (docs/BANK_LOANS.md) as pure functions, no Firebase. See functions/test/loans.test.js.
 * The active loan lives in the player document (state.loan, normalised by engine.normalizeLoan); `owed` is everything
 * still to pay (body + interest + penalty). Nothing runs in the background: the penalty is added and the forced
 * collection is made from time stamps, on the player's next heartbeat or loan request.
 */
const engine = require("./engine.js");

const DAY_MS = 86400000;
const MIN_AMOUNT = 100; // ₴
const MAX_AMOUNT = 100000; // ₴, whatever the capital
const LIMIT_SHARE = 0.5; // of the Podium capital
const PENALTY_DAILY = 0.01; // of what is still owed, for every started day past dueAt
const PENALTY_CAP = 1; // the penalty never exceeds this share of the body
const MINING_SHARE = 0.5; // of every CRYP and Blue mined while overdue, sold at the rate toward the debt
const OPS_SIZE = 30;

// Simple interest for the whole term, paid in full even when the loan is repaid early.
const TERMS = {
  d1: { days: 1, label: "1 день", rate: 0.03 },
  w1: { days: 7, label: "1 тиждень", rate: 0.15 },
  m1: { days: 30, label: "1 місяць", rate: 0.6 }
};

const fail = (code, message) => { throw new engine.GameError(code, message); };
const own = (object, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(object, key);
const cash = engine.roundCash;
const positive = engine.finiteNonNegative;

function termOf(term) {
  if (!own(TERMS, term)) fail("invalid-argument", "Невідомий строк кредиту.");
  return TERMS[term];
}

/*
 * How much the player may borrow now. Capital as on the Podium, at the current rates: balances + the body of unclaimed
 * deposits (`held`: { cash, cryp, blue }), minus what is owed for electricity and on a loan.
 */
function limitOf(state, rates, held = {}) {
  const value = (key, rate) => (positive(state[key]) + positive(held[key])) * rate;
  const capital = value("cash", 1) + value("cryp", positive(rates && rates.cryp)) + value("blue", positive(rates && rates.blue));
  const owed = engine.electricityOwed(state) + positive(state.loan && state.loan.owed);
  const free = Math.max(0, capital * LIMIT_SHARE - owed);
  return { capital: cash(capital), limit: Math.floor(Math.min(MAX_AMOUNT, free) * 100) / 100 };
}

// The amount as typed: at least MIN_AMOUNT, kopecks at most, not above the limit.
function checkAmount(value, limit) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < MIN_AMOUNT) fail("invalid-argument", `Мінімальна сума кредиту: ${MIN_AMOUNT} ₴.`);
  if (Math.abs(cash(amount) - amount) > 1e-9) fail("invalid-argument", "Не більше 2 знаків після коми.");
  if (amount > limit + 1e-9) fail("failed-precondition", `Сума більша за доступний ліміт: ${limit} ₴.`);
  return cash(amount);
}

// The terms of a new loan, fixed when it is taken.
function quote(term, amount, takenAt) {
  const chosen = termOf(term);
  const interest = cash(amount * chosen.rate);
  return {
    term, days: chosen.days, rate: chosen.rate, amount, interest,
    total: cash(amount + interest), takenAt, dueAt: takenAt + chosen.days * DAY_MS
  };
}

function newLoan(id, quoted) {
  const { term, days, rate, amount, interest, total, takenAt, dueAt } = quoted;
  return { id, term, days, rate, amount, interest, takenAt, dueAt, owed: total, paid: 0, penalty: 0, penaltyDays: 0, collected: 0 };
}

const isOverdue = (loan, nowMs) => Boolean(loan) && loan.owed > 0 && nowMs >= Number(loan.dueAt);

// Started days past dueAt (the first day starts at dueAt itself).
const overdueDays = (loan, nowMs) => (isOverdue(loan, nowMs) ? Math.floor((nowMs - loan.dueAt) / DAY_MS) + 1 : 0);

// Adds the penalty for every started overdue day not yet charged. Mutates and returns `loan`.
function accrue(loan, nowMs) {
  if (!loan) return loan;
  const days = overdueDays(loan, nowMs);
  while (loan.penaltyDays < days) {
    const room = cash(loan.amount * PENALTY_CAP - loan.penalty);
    const add = Math.min(room, cash(loan.owed * PENALTY_DAILY));
    if (add > 0) {
      loan.penalty = cash(loan.penalty + add);
      loan.owed = cash(loan.owed + add);
    }
    loan.penaltyDays += 1;
  }
  return loan;
}

// Closes the loan when nothing is owed: it moves into the history. Mutates `state`.
function closeIfPaid(state, nowMs) {
  const loan = state.loan;
  if (!loan || loan.owed > 0) return false;
  const entry = {
    id: loan.id, kind: "closed", amount: loan.amount, interest: loan.interest, penalty: loan.penalty,
    paid: loan.paid, collected: loan.collected, at: nowMs
  };
  state.loanHistory = [entry].concat(state.loanHistory || []).slice(0, engine.MAX_LOAN_HISTORY);
  state.loan = null;
  return true;
}

// A voluntary payment from the UAH balance. `all` pays everything owed, or as much as the balance holds.
function repay(state, input, nowMs) {
  const loan = state.loan;
  if (!loan) fail("failed-precondition", "Активного кредиту немає.");
  accrue(loan, nowMs);
  const requested = input && input.all === true ? Math.min(loan.owed, state.cash) : Number(input && input.amount);
  if (!Number.isFinite(requested) || requested < 0.01) fail("invalid-argument", "Мінімальна сума погашення: 0,01 ₴.");
  if (Math.abs(cash(requested) - requested) > 1e-9) fail("invalid-argument", "Не більше 2 знаків після коми.");
  if (requested > loan.owed + 1e-9) fail("invalid-argument", `Сума більша за борг: ${loan.owed} ₴.`);
  if (requested > state.cash + 1e-9) fail("failed-precondition", "Недостатньо гривень на картці.");
  const amount = cash(requested);
  state.cash = cash(Math.max(0, state.cash - amount));
  loan.owed = cash(loan.owed - amount);
  loan.paid = cash(loan.paid + amount);
  const closed = closeIfPaid(state, nowMs);
  return { amount, closed };
}

/*
 * Forced collection of an overdue loan: the penalty is brought up to date, then the whole UAH balance goes to the debt,
 * then MINING_SHARE of the coins just mined (`credited`: { cryp, blue }) is sold at `rates` (no exchange fee), never more
 * than the debt needs. Mutates `state`. Returns what was taken; all zeros when the loan is not overdue.
 */
function collect(state, credited, rates, nowMs) {
  const taken = { cash: 0, cryp: 0, blue: 0, uah: 0 };
  const loan = state.loan;
  if (!isOverdue(loan, nowMs)) return taken;
  accrue(loan, nowMs);
  const fromCash = Math.min(positive(state.cash), loan.owed);
  if (fromCash > 0) {
    state.cash = cash(state.cash - fromCash);
    loan.owed = cash(loan.owed - fromCash);
    taken.cash = cash(fromCash);
  }
  for (const coin of ["cryp", "blue"]) {
    const rate = positive(rates && rates[coin]);
    const mined = Math.min(positive(credited && credited[coin]), positive(state[coin]));
    if (loan.owed <= 0 || rate <= 0 || mined <= 0) continue;
    const coins = engine.roundCoin(Math.min(mined * MINING_SHARE, loan.owed / rate));
    const uah = Math.min(loan.owed, cash(coins * rate));
    if (coins <= 0 || uah <= 0) continue;
    state[coin] = engine.roundCoin(Math.max(0, state[coin] - coins));
    loan.owed = cash(loan.owed - uah);
    taken[coin] = coins;
    taken.uah = cash(taken.uah + uah);
  }
  taken.uah = cash(taken.uah + taken.cash);
  loan.collected = cash(loan.collected + taken.uah);
  loan.paid = cash(loan.paid + taken.uah);
  closeIfPaid(state, nowMs);
  return taken;
}

// Blocks outgoing money (transfers, paying requests, new deposits) while a loan is overdue.
function checkNotOverdue(state, nowMs) {
  if (isOverdue(state.loan, nowMs)) {
    fail("failed-precondition", "Кредит прострочено. Спершу погаси борг у розділі «Кредит».");
  }
}

// What the browser sees.
function view(state, nowMs) {
  const loan = state.loan ? accrue({ ...state.loan }, nowMs) : null;
  return {
    loan: loan ? { ...loan, overdue: isOverdue(loan, nowMs), overdueDays: overdueDays(loan, nowMs) } : null,
    history: state.loanHistory || []
  };
}

module.exports = {
  DAY_MS, MIN_AMOUNT, MAX_AMOUNT, LIMIT_SHARE, PENALTY_DAILY, PENALTY_CAP, MINING_SHARE, OPS_SIZE, TERMS,
  termOf, limitOf, checkAmount, quote, newLoan, isOverdue, overdueDays, accrue, closeIfPaid, repay, collect, checkNotOverdue, view
};
