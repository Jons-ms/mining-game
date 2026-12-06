"use strict";
/*
 * Shared CRYP and Blue exchange rates, moved from the browser to the server ("server rates" stage).
 * Pure functions only (no Firebase), so every rule can be unit-tested.
 *
 * The algorithms are the ones the browser used before (game.js nextPriceState / nextBluePriceState and
 * market-history.js), carried over unchanged: one step every 5 seconds, multi-step trends of 4–10 steps, CRYP 0.25–7 UAH
 * (starts at 1), Blue 4.25–13.75 UAH (starts at 4.25). The rate still moves only while somebody plays: a step happens when
 * a client asks for it (marketTick) and at least 5 s of SERVER time have passed since the previous one. One step per
 * call. Besides that, the scheduled function marketCatchUp (advanceMarket below) keeps the market running when nobody
 * is playing: it replays every missed 5-second step (at most MAX_CATCH_UP_STEPS, 24 h), so the rate and the chart
 * history have no idle gaps. Do not change the numbers without the owner's approval.
 */

const PRICE_UPDATE_INTERVAL = 5000;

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
function tickMarket(stored, nowMs, random = Math.random) {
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
    if (nowMs - previous.lastPriceAt < PRICE_UPDATE_INTERVAL) {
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

// Steps replayed by one catch-up call at most (24 h). A longer outage leaves a gap before that window.
const MAX_CATCH_UP_STEPS = 17280;

/*
 * Server-side catch-up: advances each rate by every whole 5-second step that has passed since its last step, so the
 * market (and the chart) keeps moving while nobody is online. Steps sit on the grid lastPriceAt + 5 s × k and the last one
 * is never later than nowMs. Returns the same shape as tickMarket, except that historyWrites are merged to one
 * { id, data } per history document (a minute of steps is a handful of writes, not hundreds).
 */
function advanceMarket(stored, nowMs, random = Math.random, maxSteps = MAX_CATCH_UP_STEPS) {
  const rates = {};
  const rateWrites = {};
  const merged = new Map();
  for (const currency of CURRENCIES) {
    const data = stored && stored[currency];
    if (!data) {
      rates[currency] = initialRate(currency, nowMs);
      rateWrites[currency] = rates[currency];
      continue;
    }
    const previous = normalizeRate(currency, data, nowMs);
    const due = Math.floor((nowMs - previous.lastPriceAt) / PRICE_UPDATE_INTERVAL);
    if (due < 1) {
      rates[currency] = previous;
      continue;
    }
    const steps = Math.min(due, maxSteps);
    const start = previous.lastPriceAt + (due - steps) * PRICE_UPDATE_INTERVAL;
    let current = previous;
    for (let k = 1; k <= steps; k += 1) {
      const at = start + k * PRICE_UPDATE_INTERVAL;
      const next = { ...RATES[currency].next(current, random), lastPriceAt: at };
      historyWrites(currency, {
        previousAt: k === 1 ? previous.lastPriceAt : at - PRICE_UPDATE_INTERVAL,
        previousPrice: current.price, now: at, price: next.price
      }).forEach((write) => {
        const existing = merged.get(write.id);
        if (existing) Object.assign(existing, write.data);
        else merged.set(write.id, { ...write.data });
      });
      current = next;
    }
    rates[currency] = current;
    rateWrites[currency] = current;
  }
  return { rates, rateWrites, historyWrites: [...merged].map(([id, data]) => ({ id, data })) };
}

module.exports = {
  MAX_CATCH_UP_STEPS, advanceMarket,
  PRICE_UPDATE_INTERVAL, RATES, CURRENCIES, HISTORY_COLLECTION, RETENTION_MS, KINDS,
  nextCrypPrice, nextBluePrice, normalizeRate, initialRate, startsNewStep, pointWrite, gapAnchorWrite, historyWrites,
  tickMarket
};
