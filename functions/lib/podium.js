"use strict";
/* Podium snapshot shared by the hourly Cloud Function and the migration script (db is passed in, so no SDK is loaded here). */
const engine = require("./engine.js");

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
  return { cryp, blue };
}

// One query for players, one read for the rates (three before market/rates exists), one write.
async function buildPodiumSnapshot(db, FieldValue) {
  const [players, rates] = await Promise.all([
    db.collection("players").where("serverManaged", "==", true).get(),
    readPrices(db)
  ]);
  const entries = engine.buildPodium(players.docs.map((doc) => ({ uid: doc.id, state: doc.data() })), rates);
  await db.collection("podium").doc("current").set({
    entries, rates, playerCount: players.size, updatedAt: FieldValue.serverTimestamp()
  });
  return entries.length;
}

module.exports = { buildPodiumSnapshot };
