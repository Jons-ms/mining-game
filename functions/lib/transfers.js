"use strict";
/* CRYP BANK transfers: the owner's rules as pure functions (no Firebase), see functions/test/transfers.test.js. */
const engine = require("./engine.js");

// dailyLimit: the hard daily cap (null: none). feeAbove: a single transfer strictly larger than this pays the fee on
// its WHOLE amount (null: never). The fee leaves the game.
const RULES = {
  uah: { balanceKey: "cash", digits: 2, dailyLimit: null, feeAbove: 50000, label: "₴" },
  cryp: { balanceKey: "cryp", digits: 6, dailyLimit: 10000, feeAbove: null, label: "CRYP" },
  blue: { balanceKey: "blue", digits: 6, dailyLimit: 1000, feeAbove: null, label: "Blue" }
};
const MIN_AMOUNT = 0.01;
const HOLD_MS = 10000; // the sender may cancel during this time
const GRACE_MS = 2000; // network delay allowed to a "cancel" pressed at the last moment
const LOOKUPS_PER_MINUTE = 20; // card-number lookups per player, against guessing numbers

const kyivDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit" });
const dayKey = (nowMs) => kyivDate.format(new Date(nowMs));

const fail = (code, message) => { throw new engine.GameError(code, message); };

function ruleOf(currency) {
  if (!Object.prototype.hasOwnProperty.call(RULES, currency)) fail("invalid-argument", "Невідома валюта.");
  return RULES[currency];
}

// How much was already sent today (Kyiv day) in this currency.
function usedToday(limits, currency, day) {
  return limits && limits.day === day ? Number(limits[currency]) || 0 : 0;
}

// Fee of a UAH transfer in kopecks, computed on integers so no float error can move it: 5% of the whole amount,
// rounded to the kopeck, half up (2500.005 -> 2500.01).
const FEE_PERCENT = 5;
function feeKopecks(amountKopecks) {
  return Math.floor((amountKopecks * FEE_PERCENT + 50) / 100);
}

// How the sender covers the fee: "top" = on top of the amount (sender pays amount + fee, recipient gets the amount),
// "deduct" = out of the amount (sender pays the amount, recipient gets amount - fee).
const FEE_MODES = ["top", "deduct"];

// Checks the amount against the minimum and the daily limit. Returns { amount, fee }.
// The fee depends on this one transfer only, never on what was sent earlier today.
function price(currency, value, used) {
  const rule = ruleOf(currency);
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < MIN_AMOUNT) fail("invalid-argument", "Мінімальна сума переказу: 0,01.");
  if (Math.abs(engine.round(amount, rule.digits) - amount) > 1e-9) fail("invalid-argument", `Не більше ${rule.digits} знаків після коми.`);
  if (rule.dailyLimit !== null && engine.round(used + amount, rule.digits) > rule.dailyLimit) {
    const left = Math.max(0, engine.round(rule.dailyLimit - used, rule.digits));
    fail("failed-precondition", `Добовий ліміт ${rule.dailyLimit} ${rule.label}. Сьогодні ще можна переказати: ${left}.`);
  }
  const fee = rule.feeAbove !== null && amount > rule.feeAbove ? feeKopecks(Math.round(amount * 100)) / 100 : 0;
  return { amount, fee };
}

// What each side gets for a fee mode: { debit (leaves the sender), receive (reaches the recipient) }.
function settle(currency, amount, fee, mode) {
  const digits = ruleOf(currency).digits;
  if (!(fee > 0)) return { mode: null, debit: amount, receive: amount };
  if (!FEE_MODES.includes(mode)) fail("invalid-argument", "Обери, як сплатити комісію.");
  return mode === "top"
    ? { mode, debit: engine.round(amount + fee, digits), receive: amount }
    : { mode, debit: amount, receive: engine.round(amount - fee, digits) };
}

// The choice shown after "Далі": both modes with exact sums; "top" is unavailable when the balance cannot cover
// amount + fee (short: how much is missing).
function options(currency, amount, fee, balance) {
  const digits = ruleOf(currency).digits;
  return FEE_MODES.map((mode) => {
    const { debit, receive } = settle(currency, amount, fee, mode);
    const short = Math.max(0, engine.round(debit - balance, digits));
    return { mode, debit, receive, available: short === 0, short };
  });
}

const addBalance = (currency, balance, delta) => engine.round((Number(balance) || 0) + delta, RULES[currency].digits);

module.exports = { RULES, FEE_PERCENT, FEE_MODES, feeKopecks, settle, options, MIN_AMOUNT, HOLD_MS, GRACE_MS, LOOKUPS_PER_MINUTE, dayKey, ruleOf, usedToday, price, addBalance };
