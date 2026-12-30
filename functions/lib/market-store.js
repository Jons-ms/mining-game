"use strict";
/*
 * The stored CRYP and Blue rates (market/rates), for whoever sells for them: the exchange of the farm (index.js) and the one in the
 * laboratory (lab-service.js). The rules of the rates are in lib/market.js.
 */
const market = require("./market.js");

const combinedRatesRef = (db) => db.collection("market").doc(market.COMBINED_RATES_DOC_ID);
const legacyRateRef = (db, currency) => db.collection("market").doc(market.RATES[currency].docId);

// The stored rates ({ cryp, blue } raw data) from market/rates; until that document exists (the first market step after
// this version is deployed creates it), from the old per-currency documents. `get` is transaction.get or ref.get().
async function readStoredRates(db, get) {
  const combined = await get(combinedRatesRef(db));
  if (combined.exists) return { stored: market.storedFromCombined(combined.data()), combinedExists: true };
  const snapshots = await Promise.all(market.CURRENCIES.map((currency) => get(legacyRateRef(db, currency))));
  const stored = {};
  market.CURRENCIES.forEach((currency, index) => {
    if (snapshots[index].exists) stored[currency] = snapshots[index].data();
  });
  return { stored, combinedExists: false };
}

// { cryp, blue }: the prices, NaN for one that is not known.
async function readRates(db, transaction) {
  const { stored } = await readStoredRates(db, (ref) => transaction.get(ref));
  return { cryp: stored.cryp ? Number(stored.cryp.price) : NaN, blue: stored.blue ? Number(stored.blue.price) : NaN };
}

module.exports = { combinedRatesRef, legacyRateRef, readStoredRates, readRates };
