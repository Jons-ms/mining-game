"use strict";
/*
 * CRYP BANK money requests ("запит коштів"): the owner's rules as pure functions (no Firebase), see
 * functions/test/requests.test.js. A player asks another player for money; the other player pays (an ordinary transfer,
 * lib/transfer-service.js), declines or blocks the asker. Nothing moves when a request is created.
 */
const crypto = require("node:crypto");
const engine = require("./engine.js");
const transfers = require("./transfers.js");

const TTL_MS = 24 * 60 * 60 * 1000; // a request lives 24 h, then the asker is told it expired
const MAX_PER_TARGET = 3; // active requests from one player to one player
const MAX_ACTIVE = 6; // active requests of one player in all
const COMMENT_MAX = 40;
const MAX_BLOCKS = 50; // blocked players per player
const MAX_UAH_AMOUNT = 1e9; // crypto amounts are capped by the daily transfer limit instead

// open -> paying (the payer's 10 s transfer) -> paid; paying -> open again if that transfer is cancelled;
// open -> declined | cancelled (by the asker) | expired.
const ACTIVE = ["open", "paying"];

const fail = (code, message) => { throw new engine.GameError(code, message); };

// The same key as playerNames/{key} in functions/index.js: one nickname whatever the letter case.
const nameKey = (name) => "n_" + encodeURIComponent(String(name).trim().toLowerCase());

// Opaque ids: the browser never sees a UID. The same opId gives the same request, so a repeated "create" is harmless.
const hash = (text) => crypto.createHash("sha256").update(text).digest("hex");
const requestId = (uid, opId) => "rq" + hash(uid + "|" + opId).slice(0, 30);
const blockKey = (owner, blocked) => "b" + hash(owner + "|" + blocked).slice(0, 20);

function cleanComment(value) {
  const text = String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
  if (Array.from(text).length > COMMENT_MAX) fail("invalid-argument", "Коментар — до " + COMMENT_MAX + " символів.");
  return text;
}

function checkAmount(currency, value) {
  const rule = transfers.ruleOf(currency);
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < transfers.MIN_AMOUNT) fail("invalid-argument", "Мінімальна сума запиту: 0,01.");
  if (Math.abs(engine.round(amount, rule.digits) - amount) > 1e-9) fail("invalid-argument", `Не більше ${rule.digits} знаків після коми.`);
  const max = rule.hard ? rule.dailyLimit : MAX_UAH_AMOUNT;
  if (amount > max) fail("invalid-argument", `Найбільша сума запиту: ${max} ${rule.label}.`);
  return amount;
}

// Still waiting for the payer (an open request past its time counts as expired even before the sweep marks it).
const isActive = (item, nowMs) => item.status === "paying" || (item.status === "open" && item.expiresAt > nowMs);
const isDue = (item, nowMs) => item.status === "open" && item.expiresAt <= nowMs;

// Whether the asker may create one more request to `to`. `items` are the asker's requests.
function checkLimits(items, to, nowMs) {
  const active = items.filter((item) => isActive(item, nowMs));
  if (active.length >= MAX_ACTIVE) fail("resource-exhausted", `Можна мати до ${MAX_ACTIVE} активних запитів. Скасуй якийсь або дочекайся відповіді.`);
  if (active.filter((item) => item.to === to).length >= MAX_PER_TARGET) {
    fail("resource-exhausted", `До одного гравця можна мати до ${MAX_PER_TARGET} активних запитів.`);
  }
}

module.exports = {
  TTL_MS, MAX_PER_TARGET, MAX_ACTIVE, COMMENT_MAX, MAX_BLOCKS, MAX_UAH_AMOUNT, ACTIVE,
  nameKey, requestId, blockKey, cleanComment, checkAmount, isActive, isDue, checkLimits
};
