"use strict";
/*
 * Shared CRYP and Blue exchange rates, moved from the browser to the server ("server rates" stage).
 * Pure functions only (no Firebase), so every rule can be unit-tested.
 *
 * The algorithms are the ones the browser used before (game.js nextPriceState / nextBluePriceState and
 * market-history.js), carried over unchanged (except the step interval, now 10 s): multi-step trends of 4–10 steps, CRYP 0.25–7 UAH
 * (starts at 1), Blue 4.25–13.75 UAH (starts at 4.25). Only the server moves the market (lib/market-clock.js, run by the
 * scheduled function marketClock): a step every 10 s of SERVER time while somebody is in the game, one step per 5 minutes
 * when nobody is (tickIdleMarket below), one per hour 01:00–07:00 Kyiv time when nobody is. One step per call, never a replay. Do not change the numbers without the owner's approval.
 */

const PRICE_UPDATE_INTERVAL = 10000; // one step per 10 s while somebody is in the game (owner's choice, was 5 s)

function clampTo(min, max, fallback) {
  return (value) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.max(min, Math.min(max, parsed));
  };
}

// CRYP: waves whose direction favours recovery at low prices and a decline near the ceiling, steps of 2.5–4.5%.
function nextCrypPrice(previous, random) {
  const { min, max } = RATES.cryp;
  const currentPrice = RATES.cryp.clamp(previous.price);
  let direction = Number(previous.trendDirection);
  let ticksLeft = Number(previous.trendTicksLeft);
  const upwardChance = currentPrice < 0.75 ? 0.78
    : currentPrice < 1.5 ? 0.72
    : currentPrice < 2.5 ? 0.66
    : currentPrice < 4 ? 0.60
    : currentPrice < 5.25 ? 0.53
    : currentPrice < 6.25 ? 0.43
    : 0.30;
  if (currentPrice >= max) { direction = -1; ticksLeft = 1; } else if (currentPrice <= min) { direction = 1; ticksLeft = 1; }
  if ((direction !== -1 && direction !== 1) || !Number.isFinite(ticksLeft) || ticksLeft <= 0) {
    direction = random() < upwardChance ? 1 : -1;
    ticksLeft = 4 + Math.floor(random() * 7); // 4–10 steps
  }
  const change = 0.025 + random() * 0.02; // 2.5–4.5%
  const price = RATES.cryp.clamp(currentPrice * (direction === 1 ? 1 + change : 1 - change));
  ticksLeft -= 1;
  if (price >= max || price <= min) ticksLeft = 0;
  return { price: Number(price.toFixed(4)), trendDirection: direction, trendTicksLeft: ticksLeft };
}

// Blue: the chance to rise falls linearly across its range, steps of 1.25–3%.
function nextBluePrice(previous, random) {
  const { min, max } = RATES.blue;
  const currentPrice = RATES.blue.clamp(previous.price);
  const position = (currentPrice - min) / (max - min);
  let direction = Number(previous.trendDirection);
  let ticksLeft = Number(previous.trendTicksLeft);
  const upwardChance = Math.max(0.18, Math.min(0.82, 0.62 - position * 0.24));
  if (currentPrice >= max) { direction = -1; ticksLeft = 1; } else if (currentPrice <= min) { direction = 1; ticksLeft = 1; }
  if ((direction !== -1 && direction !== 1) || !Number.isFinite(ticksLeft) || ticksLeft <= 0) {
    direction = random() < upwardChance ? 1 : -1;
    ticksLeft = 4 + Math.floor(random() * 7);
  }
  const change = 0.0125 + random() * 0.0175;
  const price = RATES.blue.clamp(currentPrice * (direction === 1 ? 1 + change : 1 - change));
  ticksLeft -= 1;
  if (price >= max || price <= min) ticksLeft = 0;
  return { price: Number(price.toFixed(4)), trendDirection: direction, trendTicksLeft: ticksLeft };
}

const RATES = {
  cryp: { docId: "exchangeRate", min: 0.25, max: 7, initial: 1, next: nextCrypPrice },
  blue: { docId: "blueExchangeRate", min: 4.25, max: 13.75, initial: 4.25, next: nextBluePrice }
};
RATES.cryp.clamp = clampTo(RATES.cryp.min, RATES.cryp.max, RATES.cryp.initial);
// Blue's old client clamp sent non-numbers to the minimum, which is also its start value.
RATES.blue.clamp = clampTo(RATES.blue.min, RATES.blue.max, RATES.blue.min);
const CURRENCIES = Object.keys(RATES);

// Reads a stored rate document. lastPriceAt is server time now; an older client may have written a value up to 60 s
// ahead (the old rules allowed that), which only delays the first server step by that much. A value further ahead
// than that (impossible under the old rules, but cheap to guard) counts as stale, so it can never freeze the rate.
function normalizeRate(currency, data, nowMs) {
  const spec = RATES[currency];
  const direction = Number(data && data.trendDirection);
  const ticksLeft = Number(data && data.trendTicksLeft);
  const lastPriceAt = Number(data && data.lastPriceAt);
  return {
    price: spec.clamp(data && data.price),
    trendDirection: direction === -1 || direction === 1 ? direction : 0,
    trendTicksLeft: Number.isFinite(ticksLeft) ? Math.max(0, Math.min(10, Math.floor(ticksLeft))) : 0,
    lastPriceAt: Number.isFinite(lastPriceAt) && lastPriceAt > 0 && lastPriceAt <= nowMs + 60000 ? lastPriceAt : 0
  };
}

function initialRate(currency, nowMs) {
  return { price: RATES[currency].initial, trendDirection: 0, trendTicksLeft: 0, lastPriceAt: nowMs };
}

// ---- Shared history for the Exchange chart (same document layout the browser wrote and market-chart.js reads) ----
const HISTORY_COLLECTION = "marketHistory";
const HOUR_MS = 3600000;
const DAY_MS = 86400000;
const RETENTION_MS = 3 * DAY_MS;
const GAP_STEPS = 3;
const KINDS = {
  fine: { prefix: "h", bucketMs: HOUR_MS, stepMs: 5000 },
  coarse: { prefix: "d", bucketMs: DAY_MS, stepMs: 300000 }
};

function startsNewStep(kind, previousMs, nowMs) {
  const step = KINDS[kind].stepMs;
  if (!Number.isFinite(previousMs) || previousMs <= 0) return true;
  return Math.floor(nowMs / step) !== Math.floor(previousMs / step);
}

function pointWrite(kind, currency, atMs, price) {
  const spec = KINDS[kind];
  const index = Math.floor(atMs / spec.bucketMs);
  const start = index * spec.bucketMs;
  return {
    id: `${spec.prefix}-${currency}-${index}`,
    data: {
      cur: currency,
      start,
      expireAt: new Date(start + RETENTION_MS),
      ["t" + Math.floor((atMs - start) / spec.stepMs)]: Number(Number(price).toFixed(4))
    }
  };
}

// The first step after a break also stores the rate held through it, at the first step boundary after the previous
// step, so the chart shows a flat line through the break instead of a line that starts when play resumed.
function gapAnchorWrite(kind, currency, tick) {
  const step = KINDS[kind].stepMs;
  if (!Number.isFinite(tick.previousAt) || tick.previousAt <= 0 || !(Number(tick.previousPrice) > 0)) return null;
  if (tick.now - tick.previousAt < GAP_STEPS * step) return null;
  const anchorMs = (Math.floor(tick.previousAt / step) + 1) * step;
  if (anchorMs >= Math.floor(tick.now / step) * step) return null;
  return pointWrite(kind, currency, anchorMs, tick.previousPrice);
}

// History writes (merged into their documents) for one rate step.
function historyWrites(currency, tick) {
  const writes = [];
  for (const kind of Object.keys(KINDS)) {
    if (!startsNewStep(kind, tick.previousAt, tick.now)) continue;
    writes.push(pointWrite(kind, currency, tick.now, tick.price));
    const anchor = gapAnchorWrite(kind, currency, tick);
    if (anchor) writes.push(anchor);
  }
  return writes;
}

/*
 * One market step for both currencies. `stored` holds the raw rate documents ({ cryp, blue }, undefined when missing).
 * Returns { rates, rateWrites, historyWrites }:
 *  - rates: the rates after this call (what the client may show);
 *  - rateWrites: { currency: document } to store (missing documents are created at their start value; a due rate
 *    advances by exactly one step);
 *  - historyWrites: [{ id, data }] to merge into marketHistory.
 * Nothing is written when no rate is due, so an early or repeated call costs only the reads.
 */
function tickMarket(stored, nowMs, random = Math.random, interval = PRICE_UPDATE_INTERVAL) {
  const rates = {};
  const rateWrites = {};
  const history = [];
  for (const currency of CURRENCIES) {
    const data = stored && stored[currency];
    if (!data) {
      rates[currency] = initialRate(currency, nowMs);
      rateWrites[currency] = rates[currency];
      continue;
    }
    const previous = normalizeRate(currency, data, nowMs);
    if (nowMs - previous.lastPriceAt < interval) {
      rates[currency] = previous;
      continue;
    }
    const next = { ...RATES[currency].next(previous, random), lastPriceAt: nowMs };
    rates[currency] = next;
    rateWrites[currency] = next;
    history.push(...historyWrites(currency, {
      previousAt: previous.lastPriceAt, previousPrice: previous.price, now: nowMs, price: next.price
    }));
  }
  return { rates, rateWrites, historyWrites: history };
}

// ---- Combined documents: both currencies in one rate document and one history document per bucket ----
// One write per step for the rates and one per bucket for the history, instead of one per currency; and the browser listens
// to one document instead of two. The per-currency documents above (market/exchangeRate, market/blueExchangeRate,
// marketHistory/h-cryp-…) are the old ("legacy") format: written only while a browser tab with the old game.js is around.
const COMBINED_RATES_DOC_ID = "rates"; // market/rates: { cryp: {price, trendDirection, trendTicksLeft, lastPriceAt}, blue: {…} }
const COMBINED_PREFIX = { fine: "h2", coarse: "d2" };
const LEGACY_ID = /^(h|d)-(cryp|blue)-(\d+)$/;

// market/rates as the `stored` argument of tickMarket ({ cryp, blue }, undefined when missing).
function storedFromCombined(data) {
  const stored = {};
  for (const currency of CURRENCIES) {
    if (data && data[currency] && typeof data[currency] === "object") stored[currency] = data[currency];
  }
  return stored;
}

// The combined rate document for `rates` (both currencies), or null when one is missing.
function combinedRates(rates) {
  const doc = {};
  for (const currency of CURRENCIES) {
    const rate = rates && rates[currency];
    if (!rate) return null;
    doc[currency] = {
      price: rate.price, trendDirection: rate.trendDirection, trendTicksLeft: rate.trendTicksLeft, lastPriceAt: rate.lastPriceAt
    };
  }
  return doc;
}

function combinedHistoryId(kind, index) {
  return `${COMBINED_PREFIX[kind]}-${index}`;
}

// Legacy history writes ({ id: "h-cryp-123", data: { cur, start, expireAt, t5 } }) as combined writes
// ({ id: "h2-123", data: { start, expireAt, cryp: { t5 } } }), one per document, to be merged ({ merge: true }).
function combinedHistoryWrites(legacyWrites) {
  const byId = new Map();
  for (const write of legacyWrites) {
    const match = LEGACY_ID.exec(write.id);
    if (!match) continue;
    const kind = match[1] === "h" ? "fine" : "coarse";
    const currency = match[2];
    const id = combinedHistoryId(kind, match[3]);
    const start = Number(write.data.start);
    if (!Number.isFinite(start)) continue;
    const points = {};
    for (const [key, value] of Object.entries(write.data)) if (/^t\d+$/.test(key)) points[key] = value;
    if (!Object.keys(points).length) continue;
    const entry = byId.get(id) || { id, data: { start, expireAt: write.data.expireAt || new Date(start + RETENTION_MS) } };
    entry.data[currency] = { ...(entry.data[currency] || {}), ...points };
    byId.set(id, entry);
  }
  return [...byId.values()];
}

// ---- Idle schedule (nobody online) ----
// While players are online the scheduled marketClock steps the market every 10 s (tickMarket). When nobody is, it
// makes one step per 5 minutes, and one per clock hour in the quiet hours (saves Firestore quota).
const IDLE_STEP_INTERVAL = 270000; // a scheduled step is due when the last step is older than 4.5 min (cron every 5 min)
const QUIET_TIME_ZONE = "Europe/Kyiv";
const QUIET_FROM_HOUR = 1; // quiet from 01:00 …
const QUIET_TO_HOUR = 7;   // … until 07:00 (exclusive)

function localHour(nowMs, timeZone = QUIET_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).formatToParts(new Date(nowMs));
  return Number(parts.find((part) => part.type === "hour").value);
}

function isQuietHour(nowMs) {
  const hour = localHour(nowMs);
  return hour >= QUIET_FROM_HOUR && hour < QUIET_TO_HOUR;
}

const HOUR_STEP_MS = 3600000;

// One scheduled step when nobody is online. Daytime: a step only if the market has stood still for 4.5 min (so one per
// 5 minutes, never on top of the steps online players already get). Quiet hours: one step per clock hour (01:00, 02:00 …
// 06:00), so the 24-hour chart keeps moving through the night at a fraction of the writes. Same result shape as tickMarket.
function tickIdleMarket(stored, nowMs, random = Math.random) {
  if (!isQuietHour(nowMs)) return tickMarket(stored, nowMs, random, IDLE_STEP_INTERVAL);
  const hour = Math.floor(nowMs / HOUR_STEP_MS); // Kyiv is a whole number of hours from UTC
  const due = new Set(CURRENCIES.filter((currency) => {
    const data = stored && stored[currency];
    const last = Number(data && data.lastPriceAt);
    // A missing rate, or one last moved in an earlier clock hour, steps now; one already moved this hour waits.
    return !data || !Number.isFinite(last) || last <= 0 || Math.floor(last / HOUR_STEP_MS) < hour;
  }));
  const step = tickMarket(stored, nowMs, random, 0);
  const rates = {};
  const rateWrites = {};
  for (const currency of CURRENCIES) {
    if (due.has(currency)) {
      rates[currency] = step.rates[currency];
      if (step.rateWrites[currency]) rateWrites[currency] = step.rateWrites[currency];
    } else {
      rates[currency] = normalizeRate(currency, stored[currency], nowMs);
    }
  }
  const historyWrites = step.historyWrites.filter((write) => [...due].some((currency) => write.id.includes(`-${currency}-`)));
  return { rates, rateWrites, historyWrites };
}

module.exports = {
  IDLE_STEP_INTERVAL, isQuietHour, tickIdleMarket,
  PRICE_UPDATE_INTERVAL, RATES, CURRENCIES, HISTORY_COLLECTION, RETENTION_MS, KINDS,
  nextCrypPrice, nextBluePrice, normalizeRate, initialRate, startsNewStep, pointWrite, gapAnchorWrite, historyWrites,
  tickMarket,
  COMBINED_RATES_DOC_ID, COMBINED_PREFIX, storedFromCombined, combinedRates, combinedHistoryId, combinedHistoryWrites
};
