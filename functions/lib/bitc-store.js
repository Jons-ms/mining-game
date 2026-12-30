"use strict";
/*
 * Bitc market: Firestore side (db and FieldValue are passed in; the rules are in lib/bitc-market.js).
 *  - market/bitc: { n, nAt, s, sAt, rate, stock, noise, historyAt, updatedAt } — the shared state. Written only by: a Bitc sale
 *    or a purchase in the laboratory (N, S and the stock), a change of the installed Bitc cards or an account deletion (D), the hourly count of S (recountHeld, with
 *    the Podium, never in the quiet hours) and the chart history (at most every 5 minutes, by the market clock).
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

  /*
   * S, once an hour: the Bitc held by the players who have Bitc (the third field; nobody else can hold Bitc, because the
   * Bitc card needs it). One query of those players and one write. Mining, transfers, the card price and the transfer fee
   * reach S only here; a sale also lowers S at once (N and S move together along the curve).
   * The Bitc in the vaults of the laboratories (labs/{uid}.vault.bitc) count too. `hidden`: accounts left out of S
   * (labConfig/access.hidden).
   * A sale that lands between the query and the write is counted at the next hour.
   */
  // `labs` (optional): the laboratories already read by the caller, so the hourly run reads the collection once for both the
  // Bitc count and the Podium (index.js, hourlyPodium).
  async function recountHeld(nowMs = Date.now(), { hidden = new Set(), labs: given = null } = {}) {
    const [players, labs] = await Promise.all([
      db.collection("players").where("hasThirdField", "==", true).get(),
      given || db.collection("labs").get()
    ]);
    let held = 0;
    const add = (list, bitcOf) => list.docs.forEach((doc) => {
      const value = hidden.has(doc.id) ? 0 : Number(bitcOf(doc.data()));
      if (Number.isFinite(value) && value > 0) held += value;
    });
    add(players, (data) => data.bitc);
    add(labs, (data) => data.vault && data.vault.bitc);
    held = Math.round(held * 1e6) / 1e6;
    const secret = await key();
    await db.runTransaction(async (transaction) => {
      const market = await read((target) => transaction.get(target), nowMs, secret);
      market.s = held;
      market.sAt = nowMs;
      write(transaction, market);
    });
    return { players: players.size, s: held };
  }

  return { key, read, write, currentPrice, recordHistory, recountHeld, marketRef };
}

function storeFor(db, FieldValue) {
  if (!stores.has(db)) stores.set(db, createStore(db, FieldValue));
  return stores.get(db);
}

module.exports = { createStore, storeFor, CACHE_MS };
