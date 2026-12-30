"use strict";
/* CRYP BANK transfers: the owner's rules as pure functions (no Firebase), see functions/test/transfers.test.js. */
const engine = require("./engine.js");

const RULES = {
  // hard: the daily limit cannot be exceeded. Otherwise the part above the limit pays the fee, which leaves the game.
  // vaultLimit: the same out of the vault, counted on its own (labs/{uid}.sentBitc); no other currency has one there.
  uah: { balanceKey: "cash", digits: 2, dailyLimit: 50000, hard: false, label: "₴" },
  cryp: { balanceKey: "cryp", digits: 6, dailyLimit: 10000, hard: true, label: "CRYP" },
  blue: { balanceKey: "blue", digits: 6, dailyLimit: 1000, hard: true, label: "Blue" },
  bitc: { balanceKey: "bitc", digits: 6, dailyLimit: 20, vaultLimit: 20, hard: true, label: "Bitc" }
};
const FEE_RATE = 0.05;
// The same part above the limit, when the money goes to the vault (the bank of the laboratory) of another player.
const OTHER_BANK_FEE_RATE = 0.1;
// While the sender has an electricity debt: this fee instead of the usual one, on any amount in every currency.
const DEBT_FEE_RATE = 0.25;
const MIN_AMOUNT = 0.01;
const HOLD_MS = 10000; // the sender may cancel during this time
const GRACE_MS = 2000; // network delay allowed to a "cancel" pressed at the last moment
const LOOKUPS_PER_MINUTE = 20; // card-number lookups per player, against guessing numbers
const MAX_CONTACTS_PER_CARD = 6; // saved recipients per card (one per currency account), контакти в переказі
const COMMENT_MAX = 40; // the comment of a transfer or of a money request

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

function checkAmount(currency, value) {
  const { digits } = ruleOf(currency);
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < MIN_AMOUNT) fail("invalid-argument", "Мінімальна сума переказу: 0,01.");
  if (Math.abs(engine.round(amount, digits) - amount) > 1e-9) fail("invalid-argument", `Не більше ${digits} знаків після коми.`);
  return amount;
}

function cleanComment(value) {
  const text = String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
  if (Array.from(text).length > COMMENT_MAX) fail("invalid-argument", "Коментар — до " + COMMENT_MAX + " символів.");
  return text;
}

// Checks the amount against the minimum and the daily limit. Returns { amount, fee, receive, debtFee }.
// `inDebt`: the sender has an electricity debt. The limits stay the same, only the fee changes.
// `feeRate`: of the part above the limit.
function price(currency, value, used, inDebt = false, feeRate = FEE_RATE) {
  const rule = ruleOf(currency);
  const amount = checkAmount(currency, value);
  const total = engine.round(used + amount, rule.digits);
  if (rule.hard && total > rule.dailyLimit) {
    const left = Math.max(0, engine.round(rule.dailyLimit - used, rule.digits));
    fail("failed-precondition", `Добовий ліміт ${rule.dailyLimit} ${rule.label}. Сьогодні ще можна переказати: ${left}.`);
  }
  const excess = Math.max(0, total - rule.dailyLimit) - Math.max(0, used - rule.dailyLimit);
  let fee = rule.hard ? 0 : engine.roundCash(excess * feeRate);
  if (inDebt) fee = engine.round(amount * DEBT_FEE_RATE, rule.digits);
  return { amount, fee, receive: engine.round(amount - fee, rule.digits), debtFee: inDebt && fee > 0 };
}

// How much may still leave the vault today; Infinity for a currency without a limit there. `sent`: { day, bitc }.
function vaultLeft(currency, sent, day) {
  const { vaultLimit, digits } = ruleOf(currency);
  return vaultLimit ? Math.max(0, engine.round(vaultLimit - usedToday(sent, currency, day), digits)) : Infinity;
}

// A transfer out of the vault: no fee, except 25 % while the laboratory has a debt for its light. Only Bitc have a daily limit
// (`left`, vaultLeft), to the own bank too: the owner's rule of 30.12.2026.
function vaultPrice(currency, value, inDebt, left = Infinity) {
  const { digits, vaultLimit, label } = ruleOf(currency);
  const amount = checkAmount(currency, value);
  if (amount > left + 1e-9) fail("failed-precondition", `Добовий ліміт Сховища ${vaultLimit} ${label}. Сьогодні ще можна переказати: ${left}.`);
  const fee = inDebt ? engine.round(amount * DEBT_FEE_RATE, digits) : 0;
  return { amount, fee, receive: engine.round(amount - fee, digits), debtFee: fee > 0 };
}

const addBalance = (currency, balance, delta) => engine.round((Number(balance) || 0) + delta, RULES[currency].digits);

module.exports = { RULES, FEE_RATE, OTHER_BANK_FEE_RATE, DEBT_FEE_RATE, MIN_AMOUNT, HOLD_MS, GRACE_MS, LOOKUPS_PER_MINUTE, MAX_CONTACTS_PER_CARD, COMMENT_MAX, dayKey, ruleOf, usedToday, cleanComment, checkAmount, price, vaultLeft, vaultPrice, addBalance };
