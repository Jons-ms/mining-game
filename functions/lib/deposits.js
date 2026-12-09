"use strict";
/*
 * CRYP BANK deposits: the owner's rules (docs/BANK_DEPOSITS.md) as pure functions, no Firebase.
 * See functions/test/deposits.test.js.
 */
const engine = require("./engine.js");

const DAY_MS = 86400000;
const MAX_ACTIVE = 8; // across all three cards; a matured deposit keeps its slot until it is claimed
const MIN_AMOUNT = 0.01;
const HISTORY_SIZE = 30;
const OPS_SIZE = 30;

const CURRENCIES = {
  uah: { balanceKey: "cash", digits: 2, label: "₴" },
  cryp: { balanceKey: "cryp", digits: 6, label: "CRYP" },
  blue: { balanceKey: "blue", digits: 6, label: "Blue" }
};

// Rates for the whole term (simple interest, paid with the body when the player claims a matured deposit).
const TERMS = {
  d1: { days: 1, label: "1 день", rates: { uah: 0.008, cryp: 0.005, blue: 0.006 } },
  d4: { days: 4, label: "4 дні", rates: { uah: 0.032, cryp: 0.02, blue: 0.025 } },
  w1: { days: 7, label: "1 тиждень", rates: { uah: 0.065, cryp: 0.04, blue: 0.05 } },
  m1: { days: 30, label: "1 місяць", rates: { uah: 0.35, cryp: 0.22, blue: 0.3 } }
};

const fail = (code, message) => { throw new engine.GameError(code, message); };
const own = (object, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(object, key);

function currencyOf(currency) {
  if (!own(CURRENCIES, currency)) fail("invalid-argument", "Невідома валюта.");
  return CURRENCIES[currency];
}

function termOf(term) {
  if (!own(TERMS, term)) fail("invalid-argument", "Невідомий строк депозиту.");
  return TERMS[term];
}

// The amount as the player typed it: at least 0.01, no more decimals than the currency has, at most the balance.
function checkAmount(currency, value, balance) {
  const { digits } = currencyOf(currency);
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < MIN_AMOUNT) fail("invalid-argument", "Мінімальна сума депозиту: 0,01.");
  if (Math.abs(engine.round(amount, digits) - amount) > 1e-9) fail("invalid-argument", `Не більше ${digits} знаків після коми.`);
  if (amount > (Number(balance) || 0) + 1e-9) fail("failed-precondition", "Недостатньо коштів.");
  return engine.round(amount, digits);
}

// The terms of a new deposit, fixed at opening (later rate changes never touch an open deposit).
function quote(currency, term, amount, openedAt) {
  const { digits } = currencyOf(currency);
  const chosen = termOf(term);
  const rate = chosen.rates[currency];
  const interest = engine.round(amount * rate, digits);
  return {
    currency, term, days: chosen.days, rate, amount, interest,
    payout: engine.round(amount + interest, digits),
    openedAt, maturesAt: openedAt + chosen.days * DAY_MS
  };
}

// No stored status: a deposit is matured as soon as the server clock reaches maturesAt.
const isMatured = (item, nowMs) => nowMs >= Number(item.maturesAt);

const addBalance = (currency, balance, delta) => engine.round((Number(balance) || 0) + delta, CURRENCIES[currency].digits);

// The stored per-player document, or an empty one.
function book(data) {
  const source = data && typeof data === "object" ? data : {};
  return {
    items: Array.isArray(source.items) ? source.items.slice() : [],
    history: Array.isArray(source.history) ? source.history.slice() : [],
    ops: Array.isArray(source.ops) ? source.ops.map(String) : []
  };
}

// What the browser sees (no uid).
function view(item, nowMs) {
  const { id, currency, term, days, rate, amount, interest, payout, openedAt, maturesAt } = item;
  return { id, currency, term, days, rate, amount, interest, payout, openedAt, maturesAt, matured: isMatured(item, nowMs) };
}

function summary(stored, nowMs) {
  const items = book(stored).items.map((item) => view(item, nowMs)).sort((a, b) => a.maturesAt - b.maturesAt);
  return {
    items,
    history: book(stored).history,
    activeCount: items.length,
    maturedCount: items.filter((item) => item.matured).length,
    limit: MAX_ACTIVE
  };
}

// Podium: the body of every deposit not yet claimed, per currency (owner: body only, also after maturity, until claimed).
function bodies(stored) {
  const totals = { cash: 0, cryp: 0, blue: 0 };
  for (const item of book(stored).items) {
    if (!own(CURRENCIES, item.currency)) continue;
    const { balanceKey, digits } = CURRENCIES[item.currency];
    totals[balanceKey] = engine.round(totals[balanceKey] + (Number(item.amount) || 0), digits);
  }
  return totals;
}

module.exports = {
  DAY_MS, MAX_ACTIVE, MIN_AMOUNT, HISTORY_SIZE, OPS_SIZE, CURRENCIES, TERMS,
  currencyOf, termOf, checkAmount, quote, isMatured, addBalance, book, view, summary, bodies
};
