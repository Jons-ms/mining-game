"use strict";
/*
 * The market clock: the server alone moves the shared CRYP and Blue rates, so a player who opens the game at any moment
 * sees the real current rate and a complete chart. Run once a minute by the scheduled function marketClock.
 *
 *  - Somebody is in the game (a heartbeat or a login in the last ONLINE_WINDOW_MS): the run keeps stepping the market
 *    every 10 s for about a minute (LIVE_BUDGET_MS), until the next run takes over.
 *  - Nobody is: one step when the market has stood still for 4.5 min (so one step per 5 minutes), and one per clock hour
 *    from 01:00 to 07:00 Kyiv time (market.tickIdleMarket), to save Firestore quota.
 *
 * No Firebase here: the caller passes the step runner, the presence check, the clock and sleep, so this is unit-tested.
 */
const market = require("./market.js");

const ONLINE_WINDOW_MS = 150000; // heartbeats come every 60 s while the game is visible; allow for one late one
const LIVE_BUDGET_MS = 55000;    // a live run stops starting steps after this, before the next minute's run begins
const STEP_MARGIN_MS = 50;       // wait a little past the 10 s mark so the step is surely due
// Old-format mirror (market/exchangeRate, market/blueExchangeRate, marketHistory/h-cryp-…): a tab still running the old
// game.js reads only those documents, and marks itself by sending heartbeats without { client: 2 } (presence.lastLegacyAt).
// While such a tab is in the game the live steps also write the old documents; when nobody is online, the idle steps keep
// writing them for a day after the last such heartbeat, so a hidden old tab still shows the real rate and chart.
const LEGACY_IDLE_WINDOW_MS = 24 * 3600000;

// Overridable by tests (the real run sleeps for real).
const defaults = {
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  budgetMs: LIVE_BUDGET_MS
};

function isOnline(presence, nowMs) {
  const last = Number(presence && presence.lastPlayerAt);
  return Number.isFinite(last) && last > 0 && nowMs - last <= ONLINE_WINDOW_MS;
}

// Whether this step must also write the old-format documents (see LEGACY_IDLE_WINDOW_MS).
function legacyMirror(presence, nowMs, live) {
  const last = Number(presence && presence.lastLegacyAt);
  if (!Number.isFinite(last) || last <= 0) return false;
  return nowMs - last <= (live ? ONLINE_WINDOW_MS : LEGACY_IDLE_WINDOW_MS);
}

/*
 * deps: { runStep(stepFn, { legacy }) -> { rates }, readPresence() -> data|undefined, now(), sleep(ms), budgetMs }
 * Returns { mode: "live" | "idle", steps } (steps = runs of the live step function, for tests and logs).
 */
async function runMarketClock(deps) {
  const now = deps.now || Date.now;
  const sleep = deps.sleep || defaults.sleep;
  const budgetMs = deps.budgetMs === undefined ? defaults.budgetMs : deps.budgetMs;
  const started = now();
  const presence = await deps.readPresence();
  if (!isOnline(presence, started)) {
    await deps.runStep(market.tickIdleMarket, { legacy: legacyMirror(presence, started, false) });
    return { mode: "idle", steps: 0 };
  }
  let steps = 0;
  while (now() - started < budgetMs) {
    const result = await deps.runStep(market.tickMarket, { legacy: legacyMirror(presence, now(), true) });
    steps += 1;
    const times = market.CURRENCIES
      .map((currency) => Number(result && result.rates && result.rates[currency] && result.rates[currency].lastPriceAt))
      .filter((value) => Number.isFinite(value) && value > 0);
    const nextDue = (times.length ? Math.min(...times) : now()) + market.PRICE_UPDATE_INTERVAL + STEP_MARGIN_MS;
    const wait = Math.max(STEP_MARGIN_MS, Math.min(market.PRICE_UPDATE_INTERVAL + STEP_MARGIN_MS, nextDue - now()));
    if (now() + wait - started >= budgetMs) break;
    await sleep(wait);
  }
  return { mode: "live", steps };
}

// Presence is written at most this often, however many players send heartbeats (one shared document).
// `legacy`: the request came from the old game.js (see LEGACY_IDLE_WINDOW_MS); lastLegacyAt follows the same 30 s rule.
const PRESENCE_WRITE_EVERY_MS = 30000;
function presenceUpdate(presence, nowMs, legacy = false) {
  const fresh = (value) => Number.isFinite(value) && nowMs - value < PRESENCE_WRITE_EVERY_MS && value <= nowMs;
  const last = Number(presence && presence.lastPlayerAt);
  const lastLegacy = Number(presence && presence.lastLegacyAt);
  const needPlayer = !fresh(last);
  const needLegacy = legacy && !fresh(lastLegacy);
  if (!needPlayer && !needLegacy) return null;
  const update = { lastPlayerAt: needPlayer ? nowMs : last };
  const legacyAt = needLegacy ? nowMs : lastLegacy;
  if (Number.isFinite(legacyAt) && legacyAt > 0) update.lastLegacyAt = legacyAt;
  return update;
}

module.exports = {
  ONLINE_WINDOW_MS, LIVE_BUDGET_MS, PRESENCE_WRITE_EVERY_MS, LEGACY_IDLE_WINDOW_MS, defaults,
  isOnline, legacyMirror, runMarketClock, presenceUpdate
};
