"use strict";
/* Podium snapshot shared by the hourly Cloud Function and the migration script (db is passed in, so no SDK is loaded here). */
const engine = require("./engine.js");
const deposits = require("./deposits.js");
const bitcMarket = require("./bitc-market.js");

// The rate of each currency at the moment of the snapshot: market/rates (both currencies in one document); until that
// exists, the old per-currency documents; a missing rate counts at its minimum.
async function readPrices(db) {
  const combined = await db.collection("market").doc("rates").get();
  const data = combined.exists ? combined.data() : null;
  const price = async (currency, legacyId, fallback) => {
    if (data) return data[currency] && Number(data[currency].price) > 0 ? Number(data[currency].price) : fallback;
    const legacy = await db.collection("market").doc(legacyId).get();
    return legacy.exists ? Number(legacy.data().price) : fallback;
  };
  const [cryp, blue] = await Promise.all([price("cryp", "exchangeRate", 0.25), price("blue", "blueExchangeRate", 4.25)]);
  // Bitc counts at a fixed (600 + 1400) / 2 on the Podium, whatever its market rate.
  return { cryp, blue, bitc: bitcMarket.PODIUM_RATE };
}

// The body of every unclaimed CRYP BANK deposit, per player (bankDeposits/{uid}; one document per player who ever had one).
async function readDeposits(db) {
  const snapshot = await db.collection("bankDeposits").get();
  const byUid = {};
  for (const doc of snapshot.docs) byUid[doc.id] = deposits.bodies(doc.data());
  return byUid;
}

// One query for players, one for deposits, one read for the rates (three before market/rates exists), one write.
// `hidden`: accounts that never appear here (labConfig/access.hidden).
async function buildPodiumSnapshot(db, FieldValue, { hidden = new Set() } = {}) {
  const [players, rates, held] = await Promise.all([
    db.collection("players").where("serverManaged", "==", true).get(),
    readPrices(db),
    readDeposits(db)
  ]);
  const shown = players.docs.filter((doc) => !hidden.has(doc.id));
  const entries = engine.buildPodium(shown.map((doc) => ({ uid: doc.id, state: doc.data() })), rates, 10, held);
  await db.collection("podium").doc("current").set({
    entries, rates, playerCount: shown.length, updatedAt: FieldValue.serverTimestamp()
  });
  return entries.length;
}

module.exports = { buildPodiumSnapshot };
