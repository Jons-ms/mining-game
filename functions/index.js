"use strict";
/*
 * CRYP Mining Cloud Functions. The browser can no longer write balances: every economic change goes through
 * `gameAction` / `heartbeat` / `initPlayer`, runs in a Firestore transaction on the server clock, and is
 * computed by lib/engine.js (unit-tested without Firebase).
 *
 * Free-quota design: one read + one write per call; no realtime listeners on the player document;
 * ignored/no-op heartbeats cost no write; the Podium is one scheduled job per hour and one document.
 * The shared rates (market/exchangeRate, market/blueExchangeRate) and their chart history (marketHistory) are written
 * only here, by the scheduled `marketClock` (and `marketTick` for old tabs) (lib/market.js); the browser can read them but never write them.
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { setGlobalOptions } = require("firebase-functions/v2");
const { getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const engine = require("./lib/engine.js");
const bank = require("./lib/bank.js");
const podium = require("./lib/podium.js");
const market = require("./lib/market.js");
const marketClock = require("./lib/market-clock.js");
const { errorCode } = require("./lib/errors.js");

// The Admin SDK is started on first use, never while this file is loaded. Loading must not touch credentials:
// the deploy workflow (scripts/check-deploy-functions.js) and the Firebase CLI load this file while
// GOOGLE_APPLICATION_CREDENTIALS points to a keyless Workload Identity Federation file (type "external_account"),
// which Admin SDK 12 rejects with "Invalid contents in the credentials file". In production the SDK
// picks up the function's own service account when the first request arrives.
let firestoreInstance = null;
function getDb() {
  if (!firestoreInstance) {
    // Check for the DEFAULT app, not for "any app": before a callable handler runs, firebase-functions verifies the
    // caller's ID token with its own named app ("__FIREBASE_FUNCTIONS_SDK__"). Counting that one skipped
    // initializeApp(), and getFirestore() then failed with app/no-app for every player (login, actions, bank).
    if (!getApps().some((app) => app.name === "[DEFAULT]")) initializeApp();
    firestoreInstance = getFirestore();
  }
  return firestoreInstance;
}
setGlobalOptions({ region: "europe-west1", maxInstances: 5, memory: "256MiB" });

const PLAYERS = "players";

function requireUid(request) {
  if (!request.auth || !request.auth.uid) throw new HttpsError("unauthenticated", "Потрібен вхід в акаунт.");
  return request.auth.uid;
}

function wrap(error) {
  if (error instanceof engine.GameError) return new HttpsError(error.code, error.message);
  if (error instanceof HttpsError) return error;
  console.error(error);
  // The error code alone (for example "7" or "PERMISSION_DENIED") is shown to the player, so a screenshot is enough to
  // tell an access problem from a bug. Never the message: it may contain document paths.
  const code = errorCode(error);
  return new HttpsError("internal", "Серверна помилка" + (code ? ` (${code})` : "") + ". Спробуй ще раз.");
}


// What the browser may see: the game state without internal bookkeeping.
function publicState(state) {
  const { recentOps, ...visible } = state; // eslint-disable-line no-unused-vars
  return visible;
}

function storedDoc(state) {
  return { ...state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() };
}

async function readRates(transaction) {
  const [cryp, blue] = await Promise.all([
    transaction.get(getDb().collection("market").doc("exchangeRate")),
    transaction.get(getDb().collection("market").doc("blueExchangeRate"))
  ]);
  return {
    cryp: cryp.exists ? Number(cryp.data().price) : NaN,
    blue: blue.exists ? Number(blue.data().price) : NaN
  };
}

// Tells the market clock that somebody is in the game (market/presence). One shared document, written at most once per
// 30 s however many players send heartbeats. Best effort: a failure here never fails the player's own request.
async function notePlayerOnline() {
  try {
    const ref = getDb().collection("market").doc("presence");
    await getDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const update = marketClock.presenceUpdate(snapshot.exists ? snapshot.data() : undefined, Date.now());
      if (update) transaction.set(ref, update);
    });
  } catch (error) {
    console.warn("presence not recorded:", errorCode(error) || error);
  }
}

// Creates the server-managed player document, or returns the existing one.
// An existing pre-migration document is normalised in place (nothing is dropped, unknown fields are kept).
// Nothing sent by the browser is ever used to build a save: a player without a document starts with 490 UAH.
exports.initPlayer = onCall(async (request) => {
  const uid = requireUid(request);
  try {
    const ref = getDb().collection(PLAYERS).doc(uid);
    const result = await getDb().runTransaction(async (transaction) => {
      const nowMs = Date.now();
      const snapshot = await transaction.get(ref);
      if (snapshot.exists && snapshot.data().serverManaged === true) {
        const existing = engine.normalizeState(snapshot.data(), nowMs);
        // Logging in is a return after an absence: the same rule as a heartbeat applies (at most 60 s of background
        // mining, never more than the real time away), and the mining clock restarts now, so the first heartbeat pays
        // exactly the time since login. No write when nothing changes (a very recent heartbeat, or no cards installed).
        const beat = engine.applyHeartbeat(existing, nowMs);
        if (beat.changed) transaction.set(ref, storedDoc(beat.state), { merge: true });
        return beat.state;
      }
      let state;
      if (!snapshot.exists) {
        state = engine.newState(nowMs);
      } else {
        state = engine.normalizeState(snapshot.data(), 0);
        state.lastMiningAt = nowMs; // no mining credit for the time before the migration
      }
      transaction.set(ref, storedDoc(state), { merge: true });
      return state;
    });
    await notePlayerOnline();
    return { state: publicState(result), serverNow: Date.now() };
  } catch (error) {
    throw wrap(error);
  }
});

exports.gameAction = onCall(async (request) => {
  const uid = requireUid(request);
  const data = request.data || {};
  try {
    const ref = getDb().collection(PLAYERS).doc(uid);
    const result = await getDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists || snapshot.data().serverManaged !== true) {
        throw new engine.GameError("failed-precondition", "Збереження ще не підключено до сервера. Перезавантаж гру.");
      }
      const nowMs = Date.now();
      const state = engine.normalizeState(snapshot.data(), nowMs);
      const rates = data.type === "sellCurrency" ? await readRates(transaction) : {};
      const applied = engine.applyAction(state, { type: data.type, payload: data.payload, opId: data.opId },
        { nowMs, rates, random: Math.random });
      if (!applied.duplicate) transaction.set(ref, storedDoc(applied.state));
      return applied;
    });
    return { state: publicState(result.state), duplicate: result.duplicate, serverNow: Date.now() };
  } catch (error) {
    throw wrap(error);
  }
});

exports.heartbeat = onCall(async (request) => {
  const uid = requireUid(request);
  try {
    const ref = getDb().collection(PLAYERS).doc(uid);
    const result = await getDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists || snapshot.data().serverManaged !== true) {
        throw new engine.GameError("failed-precondition", "Збереження ще не підключено до сервера.");
      }
      const nowMs = Date.now();
      const state = engine.normalizeState(snapshot.data(), nowMs);
      const beat = engine.applyHeartbeat(state, nowMs);
      if (beat.changed) transaction.set(ref, storedDoc(beat.state));
      return beat.state;
    });
    await notePlayerOnline();
    return { state: publicState(result), serverNow: Date.now() };
  } catch (error) {
    throw wrap(error);
  }
});

// CRYP BANK: the server opens the account and picks a unique 16-digit number. One account per player and
// currency (the document id), idempotent: a repeated call returns the existing card and creates nothing.
const MAX_CARD_ATTEMPTS = 8;
exports.openBankAccount = onCall(async (request) => {
  const uid = requireUid(request);
  const currency = request.data && request.data.currency;
  if (!Object.prototype.hasOwnProperty.call(bank.CURRENCIES, currency)) {
    throw new HttpsError("invalid-argument", "Невідома валюта.");
  }
  try {
    const accountRef = getDb().collection("bankAccounts").doc(bank.accountId(uid, currency));
    for (let attempt = 1; attempt <= MAX_CARD_ATTEMPTS; attempt += 1) {
      const cardNumber = bank.generateCardNumber(currency);
      const cardRef = getDb().collection("cardNumbers").doc(cardNumber);
      const result = await getDb().runTransaction(async (transaction) => {
        const [account, card] = await Promise.all([transaction.get(accountRef), transaction.get(cardRef)]);
        if (account.exists) return { cardNumber: account.data().cardNumber, created: false };
        if (card.exists) return null; // number taken: try another one
        transaction.set(cardRef, { uid, currency, createdAt: FieldValue.serverTimestamp() });
        transaction.set(accountRef, { uid, currency, cardNumber, openedAt: FieldValue.serverTimestamp() });
        return { cardNumber, created: true };
      });
      if (result) return { currency, cardNumber: result.cardNumber, created: result.created };
    }
    throw new HttpsError("resource-exhausted", "Не вдалося підібрати номер картки. Спробуй ще раз.");
  } catch (error) {
    throw wrap(error);
  }
});

// Shared rates. The server decides everything (its own clock, the random move, the chart history points). Callers:
//  - marketClock (scheduled, below): the only driver of the market;
//  - marketTick: kept only for browser tabs still running an older game.js (they asked for steps themselves); at most
//    one step per 10 s whoever calls, and a call that is too early only reads the two rate documents and writes nothing.
// One transaction: read both rate documents, let `step` (tickMarket or advanceMarket) decide, write the result.
async function runMarketStep(step) {
  const refs = Object.fromEntries(market.CURRENCIES.map((currency) =>
    [currency, getDb().collection("market").doc(market.RATES[currency].docId)]));
  return getDb().runTransaction(async (transaction) => {
    const snapshots = await Promise.all(market.CURRENCIES.map((currency) => transaction.get(refs[currency])));
    const stored = {};
    market.CURRENCIES.forEach((currency, index) => {
      if (snapshots[index].exists) stored[currency] = snapshots[index].data();
    });
    const outcome = step(stored, Date.now(), Math.random);
    for (const [currency, rate] of Object.entries(outcome.rateWrites)) {
      transaction.set(refs[currency], { ...rate, updatedAt: FieldValue.serverTimestamp() });
    }
    for (const write of outcome.historyWrites) {
      transaction.set(getDb().collection(market.HISTORY_COLLECTION).doc(write.id), write.data, { merge: true });
    }
    return { rates: outcome.rates, advanced: Object.keys(outcome.rateWrites) };
  });
}

exports.marketTick = onCall(async (request) => {
  requireUid(request);
  try {
    const result = await runMarketStep(market.tickMarket);
    const rates = {};
    for (const currency of market.CURRENCIES) {
      rates[currency] = { price: result.rates[currency].price, lastPriceAt: result.rates[currency].lastPriceAt };
    }
    return { rates, advanced: result.advanced, serverNow: Date.now() };
  } catch (error) {
    throw wrap(error);
  }
});

// The market clock (lib/market-clock.js): only the server moves the rates. Every minute: while somebody is in the game,
// a step every 10 s for about a minute; when nobody is, one step per 5 minutes, and none from 01:00 to 07:00 Kyiv time.
exports.marketClock = onSchedule(
  { schedule: "* * * * *", timeZone: "Europe/Kyiv", retryCount: 0, timeoutSeconds: 90 },
  async () => {
    await marketClock.runMarketClock({
      runStep: runMarketStep,
      readPresence: async () => {
        const snapshot = await getDb().collection("market").doc("presence").get();
        return snapshot.exists ? snapshot.data() : undefined;
      }
    });
  }
);

// Hourly Podium snapshot (logic in lib/podium.js, shared with the migration script).
const buildPodiumSnapshot = () => podium.buildPodiumSnapshot(getDb(), FieldValue);
exports.buildPodiumSnapshot = buildPodiumSnapshot;

// Crontab form: every hour at :00. The Firebase CLI writes these values into the Cloud Scheduler job on every deploy,
// so the schedule must be set here, not in the console. retryCount must stay an explicit 0: if it is omitted, the CLI
// leaves the value already stored in the job unchanged.
exports.hourlyPodium = onSchedule({ schedule: "0 * * * *", timeZone: "Europe/Kyiv", retryCount: 0 }, async () => {
  await buildPodiumSnapshot();
});
