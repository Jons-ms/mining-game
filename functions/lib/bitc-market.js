"use strict";
/*
 * Bitc: the shared exchange rate (owner's rules, claude/BITC_IMPLEMENTATION_PLAN.md, docs/BITC.md).
 * Pure functions only (no Firebase), so every rule can be unit-tested. The Firestore side is lib/bitc-store.js.
 *
 * The rate is a curve of two quantities, plus a small noise on top:
 *  - N, the "counter" of sold Bitc: every sale adds q to it, and buyers take it away as N x e^(-dt/tau), tau = 8 h;
 *  - S, the Bitc held by all players (balances and cards). S is counted once an hour from the players who have Bitc
 *    (lib/bitc-store.js, recountHeld; not in the quiet hours) and lowered at once by a sale; mining, transfers and the
 *    card price reach it at the next count, which the owner accepted.
 *  D = max(20; 0.7 x total Bitc/h of the installed Bitc cards of all players); W = 24 D; K = 48 D; alpha = 0.5.
 *  f = N/W - alpha S/(S+K); e = clamp((f + alpha)/(1 + alpha), 0, 1); curve = 1305 x (643/1305)^e.
 * Everything is "lazy": the state is moved to the current time whenever it is read or changed; no scheduler.
 * A sale moves along the curve in one go: the revenue is the integral of the price while S falls and N grows.
 *
 * Noise (log space, one step per minute): two Ornstein-Uhlenbeck processes (sigma 2.5 %, half-life 6 h; sigma 1 %,
 * half-life 20 min), rare "news" jumps of 3-6 % up or down (1/48 per hour) added to the slow one, and a soft cap of
 * +-7 % (tanh). The random numbers of minute m are HMAC-SHA256(key, m): the same minute always gives the same noise, so
 * any reader can bring the noise up to date without storing it, and nobody without the key (kept only on the server)
 * can predict it.
 * The rate shown and paid is kept within 600-1400 UAH.
 *
 * `stock` (the owner's rule of 30.12.2026): every Bitc sold on the exchange really lies on the market of the laboratory until a
 * player buys it there for the rate + 3 %. It never melts by itself: N is only the pressure on the rate, `stock` is the coins.
 * A purchase is a sale backwards: N falls and S grows by q. The price of one purchase is the rate before it, so a purchase is at
 * most MAX_BUY: that many move the rate by less than 3 %, and buying to sell at once always loses.
 */
const crypto = require("node:crypto");

const HOUR_MS = 3600000;
const MINUTE_MS = 60000;
const CURVE = {
  high: 1305, low: 643, alpha: 0.5, tauMs: 8 * HOUR_MS,
  demandFloor: 20, demandShare: 0.7, windowHours: 24, stockHours: 48
};
const DISPLAY_MIN = 600;
const DISPLAY_MAX = 1400;
const MAX_SELL = 20; // Bitc per sale
const MAX_BUY = 20; // Bitc per purchase out of the stock
const MIN_BUY = 0.01;
const MARKUP = 0.03; // what a buyer pays above the rate
const PODIUM_RATE = (DISPLAY_MIN + DISPLAY_MAX) / 2; // the Podium counts Bitc at this fixed rate
const NOISE = {
  slow: { sigma: 0.025, halfLifeMin: 360 },
  fast: { sigma: 0.01, halfLifeMin: 20 },
  newsPerHour: 1 / 48, newsMin: 0.03, newsMax: 0.06,
  cap: 0.07,
  maxCatchUpMin: 3 * 1440 // a longer silence is crossed in one exact step, then minute by minute
};
const SELL_STEPS = 64; // Simpson intervals of the sale integral (even)

const finiteNonNegative = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
};
const finite = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const coin = (value) => Math.round((value + Number.EPSILON) * 1e6) / 1e6;
const cents = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const minuteOf = (ms) => Math.floor(ms / MINUTE_MS);

// ---- Curve ----
function demand(ratePerHour) {
  return Math.max(CURVE.demandFloor, CURVE.demandShare * finiteNonNegative(ratePerHour));
}

// e in [0, 1]: 0 is the top of the curve (1305), 1 the bottom (643).
function curveLevel(n, s, ratePerHour) {
  const d = demand(ratePerHour);
  const w = CURVE.windowHours * d;
  const k = CURVE.stockHours * d;
  const held = Math.max(0, s);
  const f = Math.max(0, n) / w - CURVE.alpha * held / (held + k);
  return Math.min(1, Math.max(0, (f + CURVE.alpha) / (1 + CURVE.alpha)));
}

function curvePrice(n, s, ratePerHour) {
  return CURVE.high * Math.pow(CURVE.low / CURVE.high, curveLevel(n, s, ratePerHour));
}

const clampDisplay = (price) => Math.min(DISPLAY_MAX, Math.max(DISPLAY_MIN, price));

function decayN(n, dtMs) {
  return finiteNonNegative(n) * Math.exp(-Math.max(0, dtMs) / CURVE.tauMs);
}

// ---- Noise ----
// Uniform numbers in (0, 1) for one minute.
function minuteUnits(key, minute) {
  const digest = crypto.createHmac("sha256", key).update("bitc:" + minute).digest();
  const units = [];
  for (let index = 0; index < 8; index += 1) units.push((digest.readUInt32BE(index * 4) + 0.5) / 4294967296);
  return units;
}

const gaussian = (u1, u2) => Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
const keepFactor = (halfLifeMin, minutes) => Math.pow(0.5, minutes / halfLifeMin);

// One OU step of `minutes` (exact for any length): x' = a x + sigma sqrt(1 - a^2) z.
function ouStep(x, spec, minutes, z) {
  const a = keepFactor(spec.halfLifeMin, minutes);
  return a * x + spec.sigma * Math.sqrt(1 - a * a) * z;
}

const NEWS_CHANCE_PER_MIN = 1 - Math.exp(-NOISE.newsPerHour / 60);

// The noise state after minute `minute`, from the state after the previous minute.
function stepMinute(noise, key, minute, minutes = 1) {
  const u = minuteUnits(key, minute);
  let slow = ouStep(noise.slow, NOISE.slow, minutes, gaussian(u[0], u[1]));
  const fast = ouStep(noise.fast, NOISE.fast, minutes, gaussian(u[2], u[3]));
  if (minutes === 1 && u[4] < NEWS_CHANCE_PER_MIN) {
    const size = NOISE.newsMin + (NOISE.newsMax - NOISE.newsMin) * u[5];
    slow += (u[6] < 0.5 ? -1 : 1) * size;
  }
  return { minute, slow, fast };
}

function normalizeNoise(source, nowMs) {
  const minute = Number(source && source.minute);
  return {
    minute: Number.isInteger(minute) && minute > 0 ? minute : minuteOf(nowMs),
    slow: finite(source && source.slow),
    fast: finite(source && source.fast)
  };
}

/*
 * Brings the noise to minute `toMinute`. `onMinute(noise)` (optional) is called after every minute stepped one by one,
 * which the chart history uses. A state from the future (clock skew) is left as it is.
 */
function advanceNoise(noise, key, toMinute, onMinute) {
  let current = { ...noise };
  if (toMinute <= current.minute) return current;
  if (toMinute - current.minute > NOISE.maxCatchUpMin) {
    const jumpTo = toMinute - NOISE.maxCatchUpMin;
    current = stepMinute(current, key, jumpTo, jumpTo - current.minute);
  }
  while (current.minute < toMinute) {
    current = stepMinute(current, key, current.minute + 1);
    if (onMinute) onMinute(current);
  }
  return current;
}

// The log-multiplier the noise puts on the curve: soft cap of +-7 %.
function noiseLog(noise) {
  return NOISE.cap * Math.tanh((noise.slow + noise.fast) / NOISE.cap);
}

// ---- Market state (market/bitc) ----
// { n, nAt, s, sAt, rate, stock, noise: { minute, slow, fast }, historyAt }. sAt: when S was last counted (hourly).
function newMarket(nowMs) {
  return { n: 0, nAt: nowMs, s: 0, sAt: 0, rate: 0, stock: 0, noise: normalizeNoise(null, nowMs), historyAt: 0 };
}

function normalizeMarket(data, nowMs) {
  if (!data || typeof data !== "object") return newMarket(nowMs);
  const nAt = Number(data.nAt);
  return {
    n: finiteNonNegative(data.n),
    nAt: Number.isFinite(nAt) && nAt > 0 ? Math.min(nAt, nowMs) : nowMs,
    s: finiteNonNegative(data.s),
    sAt: finiteNonNegative(data.sAt),
    rate: finiteNonNegative(data.rate),
    // A market from before the stock: what was still on the counter becomes the first coins on sale.
    stock: coin(finiteNonNegative(data.stock === undefined ? data.n : data.stock)),
    noise: normalizeNoise(data.noise, nowMs),
    historyAt: finiteNonNegative(data.historyAt)
  };
}

// The market moved to `nowMs`: N decayed, noise brought to the current minute. Pure (returns a new object).
function marketAt(data, nowMs, key) {
  const market = normalizeMarket(data, nowMs);
  return {
    ...market,
    n: decayN(market.n, nowMs - market.nAt),
    nAt: nowMs,
    noise: advanceNoise(market.noise, key, minuteOf(nowMs))
  };
}

// The rate now (market already moved with marketAt), UAH.
function priceOf(market) {
  return clampDisplay(curvePrice(market.n, market.s, market.rate) * Math.exp(noiseLog(market.noise)));
}

// What is stored in market/bitc.
function storedMarket(market) {
  return {
    n: market.n, nAt: market.nAt, s: market.s, sAt: market.sAt || 0, rate: market.rate, stock: market.stock || 0,
    noise: { minute: market.noise.minute, slow: market.noise.slow, fast: market.noise.fast },
    historyAt: market.historyAt || 0
  };
}

/*
 * Sells q Bitc on a market moved to now: the price follows the curve while S falls and N grows by q, with the noise of
 * the current minute held fixed. Returns { gross (UAH, not rounded), market (after the sale) }.
 */
function sell(market, q) {
  const amount = finiteNonNegative(q);
  const multiplier = Math.exp(noiseLog(market.noise));
  const priceAfter = (x) => clampDisplay(curvePrice(market.n + x, market.s - x, market.rate) * multiplier);
  let gross = 0;
  if (amount > 0) {
    const h = amount / SELL_STEPS;
    let sum = priceAfter(0) + priceAfter(amount);
    for (let index = 1; index < SELL_STEPS; index += 1) sum += (index % 2 ? 4 : 2) * priceAfter(index * h);
    gross = sum * h / 3;
  }
  return { gross, market: { ...market, n: market.n + amount, s: Math.max(0, market.s - amount), stock: coin((market.stock || 0) + amount) } };
}

// What a player sees: { rate, ask (UAH for one), stock, most (in one purchase), sell (the most in one sale) }. The market is already moved to now.
function offerOf(market) {
  const rate = cents(priceOf(market));
  return { rate, ask: cents(rate * (1 + MARKUP)), stock: market.stock, most: MAX_BUY, sell: MAX_SELL };
}

// Takes q Bitc out of the stock. The caller has checked that they are there. Returns { sum (UAH), market }.
function buy(market, q) {
  return { sum: cents(q * offerOf(market).ask), market: { ...market, n: Math.max(0, market.n - q), s: market.s + q, stock: coin(Math.max(0, market.stock - q)) } };
}

// ---- Chart history (marketHistory/hb-<hour>, db-<day>; written by lib/bitc-store.js) ----
const HISTORY = {
  fine: { prefix: "hb", bucketMs: HOUR_MS, stepMs: MINUTE_MS, keepMs: 2 * HOUR_MS },
  coarse: { prefix: "db", bucketMs: 24 * HOUR_MS, stepMs: 5 * MINUTE_MS, keepMs: 3 * 24 * HOUR_MS }
};
const HISTORY_RETENTION_MS = 3 * 24 * HOUR_MS;
const HISTORY_INTERVAL_MS = 5 * MINUTE_MS; // history is brought up to date at most once per 5 minutes

/*
 * Chart points for every minute after market.historyAt up to `nowMs`, as merge writes:
 * [{ id, data: { start, expireAt, bitc: { t<slot>: price } } }]. S and D are constant between events and N decays on
 * its own, so the curve of the minutes in between is exact; the noise of each minute is deterministic.
 * Returns { writes, market } (the market with the noise brought to now and historyAt = now).
 */
function historyWrites(data, nowMs, key) {
  const market = normalizeMarket(data, nowMs);
  const toMinute = minuteOf(nowMs);
  const earliest = minuteOf(nowMs - HISTORY.coarse.keepMs);
  const fromMinute = Math.max(market.historyAt > 0 ? minuteOf(market.historyAt) + 1 : toMinute, earliest);
  const byId = new Map();
  const add = (kind, minute, price) => {
    const spec = HISTORY[kind];
    const atMs = minute * MINUTE_MS;
    if (atMs < nowMs - spec.keepMs) return;
    if (kind === "coarse" && atMs % spec.stepMs !== 0) return;
    const index = Math.floor(atMs / spec.bucketMs);
    const start = index * spec.bucketMs;
    const id = `${spec.prefix}-${index}`;
    const entry = byId.get(id) || { id, data: { start, expireAt: new Date(start + HISTORY_RETENTION_MS), bitc: {} } };
    entry.data.bitc["t" + Math.floor((atMs - start) / spec.stepMs)] = Number(price.toFixed(2));
    byId.set(id, entry);
  };
  let noise = market.noise;
  const point = (current) => {
    if (current.minute < fromMinute) return;
    const atMs = current.minute * MINUTE_MS;
    const n = decayN(market.n, atMs - market.nAt);
    const price = clampDisplay(curvePrice(n, market.s, market.rate) * Math.exp(noiseLog(current)));
    add("fine", current.minute, price);
    add("coarse", current.minute, price);
  };
  if (noise.minute >= fromMinute && noise.minute <= toMinute) point(noise);
  noise = advanceNoise(noise, key, toMinute, point);
  return {
    writes: [...byId.values()],
    market: { ...market, noise, historyAt: nowMs }
  };
}

const historyDue = (data, nowMs, intervalMs = HISTORY_INTERVAL_MS) => !(nowMs - finiteNonNegative(data && data.historyAt) < intervalMs);

module.exports = {
  HOUR_MS, MINUTE_MS, CURVE, DISPLAY_MIN, DISPLAY_MAX, MAX_SELL, MAX_BUY, MIN_BUY, MARKUP, PODIUM_RATE, NOISE, HISTORY, HISTORY_RETENTION_MS,
  HISTORY_INTERVAL_MS,
  demand, curveLevel, curvePrice, clampDisplay, decayN, minuteOf, minuteUnits, stepMinute, advanceNoise, noiseLog,
  newMarket, normalizeMarket, marketAt, priceOf, storedMarket, sell, offerOf, buy, historyWrites, historyDue
};
