"use strict";
/* Podium snapshot shared by the hourly Cloud Function and the migration script (db is passed in, so no SDK is loaded here). */
const engine = require("./engine.js");
const deposits = require("./deposits.js");
const bitcMarket = require("./bitc-market.js");
const labRules = require("./lab-rules.js");
const auction = require("./lab-market.js");
const labCoins = require("./lab-coins.js");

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

const add = (byUid, uid, amount) => { if (amount > 0) byUid[uid] = engine.roundCash((byUid[uid] || 0) + amount); };

/*
 * What the player has paid for the laboratory itself, counted once at the full price: the building, the multimachine, every server
 * beyond the first, the second column of every server, and the levels of every machine above the first. A level costs
 * PRICES.levels[level] to reach level + 1 (lab-engine.js, upgrade), so a machine at level L has paid the first L entries of that
 * list; PRICES.levels[0] is 0, which is why a machine at level 1 adds nothing. `stored` is the raw document, so every field is
 * checked before it is read.
 */
function builtValueOf(stored) {
  const { PRICES, MAX_LEVEL, SERVER_COUNT, CRAFT } = labRules;
  const levelsOf = (machine) => {
    if (!machine || typeof machine !== "object") return 0;
    const level = Math.min(MAX_LEVEL, Math.max(1, Math.floor(Number(machine.level)) || 1));
    return PRICES.levels.slice(0, level).reduce((sum, price) => sum + price, 0);
  };
  let sum = PRICES.lab;
  if (stored.multi && typeof stored.multi === "object") sum += PRICES.multi + levelsOf(stored.multi);
  for (const id of CRAFT) sum += levelsOf(stored.machines && stored.machines[id]);
  for (let index = 0; index < SERVER_COUNT; index += 1) {
    const server = Array.isArray(stored.servers) ? stored.servers[index] : null;
    if (!server || typeof server !== "object") continue;
    sum += PRICES.servers[index]; // the first server comes with the building: PRICES.servers[0] is 0
    if (Number(server.columns) >= 2) sum += PRICES.columns[index];
  }
  return engine.roundCash(sum);
}

/*
 * What the laboratory adds to the capital of a player, in UAH (owner's rule of 27.12.2026):
 *  - the Vault (labs/{uid}.vault) at the rates of the snapshot, the same as the farm: UAH + CRYP + Blue + Bitc x 1000;
 *  - everything bought in the laboratory, once and at the price it cost: the building (500 000 UAH), the multimachine, every server
 *    beyond the first (which comes with the building), the second column of every server, and every level of every machine above
 *    the first. This mirrors the fields of the farm (engine.js, fieldValueOf);
 *  - the money frozen in the Auction (labMarket/main): the leading bid of every bidding and the whole price of every order.
 *    Outbid money is back in the Vault already, so only the last bid of a lot counts;
 *  - the coins of OTHER players at the price of their reserve (labCoins/main): on the card, on sale and on the way.
 * Not counted: the Fund (it can never be taken out of the laboratory), the player's OWN coins (mined, unissued and the unsold
 * part of their own batch), the cards, chips, parts and raw material, the servers, the machines and their levels.
 */
function labValues(labs, board, coins, rates) {
  const byUid = {};
  for (const doc of labs) {
    // The stored document, not a normalized laboratory: the Podium needs only `openedAt`, the Vault and what was bought, so nothing
    // else is built.
    const stored = doc.data() || {};
    if (!(Number(stored.openedAt) > 0)) continue;
    const amount = (key) => {
      const value = Number(stored.vault && stored.vault[key]);
      return Number.isFinite(value) && value > 0 ? value : 0;
    };
    const vault = amount("uah") + amount("cryp") * rates.cryp + amount("blue") * rates.blue + amount("bitc") * rates.bitc;
    add(byUid, doc.id, builtValueOf(stored) + vault);
  }
  for (const lot of board.lots) {
    const last = Array.isArray(lot.bids) ? lot.bids[lot.bids.length - 1] : null;
    if (last && last.uid) add(byUid, String(last.uid), engine.roundCash(Number(last.amount) || 0));
  }
  for (const order of board.orders) {
    if (order && order.uid) add(byUid, String(order.uid), engine.roundCash(Number(order.price) || 0));
  }
  const priceOf = (id) => (Object.prototype.hasOwnProperty.call(coins.coins, id) ? labCoins.priceOf(coins.coins[id]) : 0);
  const mine = (id, uid) => Object.prototype.hasOwnProperty.call(coins.coins, id) && coins.coins[id].uid === uid;
  for (const [uid, hand] of Object.entries(coins.hold)) {
    for (const [id, { n }] of Object.entries(hand)) {
      if (n > 0 && !mine(id, uid)) add(byUid, uid, engine.roundCash(n * priceOf(id)));
    }
  }
  for (const offer of coins.offers) {
    // An offer of the creator is their own batch, which the Podium does not count; an offer of anybody else is a bought coin.
    if (offer && offer.uid && offer.n > 0 && !mine(offer.coin, offer.uid)) add(byUid, String(offer.uid), engine.roundCash(offer.n * priceOf(offer.coin)));
  }
  for (const one of coins.sent) {
    // On the way: the sender may still cancel, so the coins are counted as theirs until they land.
    if (one && one.from && one.n > 0 && !mine(one.coin, one.from)) add(byUid, String(one.from), engine.roundCash(one.n * priceOf(one.coin)));
  }
  return byUid;
}

// What the laboratory adds, per player. The laboratories (one read each) plus two documents: the Auction and the market of coins.
// `given`: the laboratories already read by the caller, so the hourly run reads the collection once for both the Bitc count and
// the Podium (index.js, hourlyPodium).
async function readLabs(db, rates, given) {
  const [labs, market, minted] = await Promise.all([
    given || db.collection("labs").get(),
    db.collection("labMarket").doc("main").get(),
    db.collection("labCoins").doc("main").get()
  ]);
  return labValues(
    labs.docs,
    auction.normalizeBoard(market.exists ? market.data() : null),
    labCoins.unpack(minted.exists ? minted.data() : null),
    rates
  );
}

// One query for players, one for deposits, one for the laboratories, one read for the rates (three before market/rates exists),
// two reads for the Auction and the market of coins, one write.
// `hidden`: accounts that never appear here (labConfig/access.hidden).
// `labs`: the laboratories already read by the caller; without it they are read here.
async function buildPodiumSnapshot(db, FieldValue, { hidden = new Set(), labs = null } = {}) {
  const [players, rates, held] = await Promise.all([
    db.collection("players").where("serverManaged", "==", true).get(),
    readPrices(db),
    readDeposits(db)
  ]);
  const extras = await readLabs(db, rates, labs);
  const shown = players.docs.filter((doc) => !hidden.has(doc.id));
  const entries = engine.buildPodium(shown.map((doc) => ({ uid: doc.id, state: doc.data() })), rates, 10, held, extras);
  await db.collection("podium").doc("current").set({
    entries, rates, playerCount: shown.length, updatedAt: FieldValue.serverTimestamp()
  });
  return entries.length;
}

module.exports = { buildPodiumSnapshot, labValues, builtValueOf };
