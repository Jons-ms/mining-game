"use strict";
/*
 * Bitc market: Firestore side (db and FieldValue are passed in; the rules are in lib/bitc-market.js).
 *  - market/bitc: { n, nAt, s, rate, noise, historyAt, updatedAt } — the shared state. Written only on events: a Bitc
 *    sale, a Bitc transfer, buying the Bitc card, settling a player's mined Bitc (login, farm actions), a change of the
 *    installed Bitc cards, an account deletion, and the chart history (at most every 5 minutes, by the market clock).
 *    Never on a heartbeat: a heartbeat only reads it (and the rate is cached for CACHE_MS per server instance).
 *  - bitcMarket/key: { secret } — the noise key, created by the server on first use, closed to the browser.
 *  - marketHistory/hb-<hour>, db-<day>: { start, expireAt, bitc: { t<slot>: price } } — chart points (1 min / 5 min).
 */
const crypto = require("node:crypto");
const bitcMarket = require("./bitc-market.js");

const CACHE_MS = 20000;
const stores = new WeakMap(); // one store per Firestore instance, so the key and the rate cache are shared

function createStore(db, FieldValue) {
  const marketRef = () => db.collection("market").doc("bitc");
  const keyRef = () => db.collection("bitcMarket").doc("key");
  const historyRef = (id) => db.collection("marketHistory").doc(id);
  let keyCache = null;
  let priceCache = null;

  // The noise key (Buffer). Read once per server instance; created on first use (in a transaction, so two instances
  // can never store two different keys).
  async function key() {
    if (keyCache) return keyCache;
    const decode = (snapshot) => (snapshot.exists && snapshot.data().secret ? Buffer.from(snapshot.data().secret, "base64") : null);
    let found = decode(await keyRef().get());
    if (!found) {
      found = await db.runTransaction(async (transaction) => {
        const existing = decode(await transaction.get(keyRef()));
        if (existing) return existing;
        const secret = crypto.randomBytes(32);
        transaction.set(keyRef(), { secret: secret.toString("base64"), createdAt: FieldValue.serverTimestamp() });
        return secret;
      });
    }
    keyCache = found;
    return keyCache;
  }

  // The market moved to `nowMs`. `get` is transaction.get (a read inside the caller's transaction) or ref.get().
  // The key must be loaded first (await key()), because a transaction may not run another one in the middle.
  async function read(get, nowMs, secret) {
    const snapshot = await get(marketRef());
    return bitcMarket.marketAt(snapshot.exists ? snapshot.data() : null, nowMs, secret);
  }

  function write(transaction, market) {
    transaction.set(marketRef(), { ...bitcMarket.storedMarket(market), updatedAt: FieldValue.serverTimestamp() });
    priceCache = null;
  }

  // The rate now, for heartbeats and logins: { price, at }. No write; cached for CACHE_MS.
  async function currentPrice(nowMs = Date.now()) {
    if (priceCache && nowMs - priceCache.fetchedAt < CACHE_MS && nowMs >= priceCache.fetchedAt) {
      return { price: priceCache.price, at: priceCache.at };
    }
    const secret = await key();
    const market = await read((ref) => ref.get(), nowMs, secret);
    const price = Number(bitcMarket.priceOf(market).toFixed(2));
    priceCache = { price, at: nowMs, fetchedAt: nowMs };
    return { price, at: nowMs };
  }

  // Chart history: brings the points up to now when they are at least HISTORY_INTERVAL_MS old (one read otherwise).
  // `intervalMs`: longer in the market's quiet hours (the missed minutes are filled in later all the same).
  async function recordHistory(nowMs = Date.now(), intervalMs = bitcMarket.HISTORY_INTERVAL_MS) {
    const first = await marketRef().get();
    if (first.exists && !bitcMarket.historyDue(first.data(), nowMs, intervalMs)) return 0;
    const secret = await key();
    return db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(marketRef());
      const data = snapshot.exists ? snapshot.data() : bitcMarket.storedMarket(bitcMarket.newMarket(nowMs));
      if (snapshot.exists && !bitcMarket.historyDue(data, nowMs, intervalMs)) return 0;
      const result = bitcMarket.historyWrites(data, nowMs, secret);
      for (const item of result.writes) transaction.set(historyRef(item.id), item.data, { merge: true });
      transaction.set(marketRef(), { ...bitcMarket.storedMarket(result.market), updatedAt: FieldValue.serverTimestamp() });
      return result.writes.length;
    });
  }

  return { key, read, write, currentPrice, recordHistory, marketRef };
}

function storeFor(db, FieldValue) {
  if (!stores.has(db)) stores.set(db, createStore(db, FieldValue));
  return stores.get(db);
}

/*
 * Moves the player's mined Bitc not yet counted into S (state.bitcUnsettled -> market.s), plus `sDelta` (negative when
 * Bitc leave the game) and `rateDelta` (Bitc/h of installed cards). Mutates both; returns the market.
 */
function settlePlayer(market, state, sDelta = 0, rateDelta = 0) {
  market.s = Math.max(0, market.s + (Number(state.bitcUnsettled) || 0) + sDelta);
  market.rate = Math.max(0, market.rate + rateDelta);
  state.bitcUnsettled = 0;
  return market;
}

module.exports = { createStore, storeFor, settlePlayer, CACHE_MS };
