"use strict";
/*
 * CRYP Mining Cloud Functions. The browser can no longer write balances: every economic change goes through
 * `gameAction` / `heartbeat` / `initPlayer`, runs in a Firestore transaction on the server clock, and is
 * computed by lib/engine.js (unit-tested without Firebase).
 *
 * Free-quota design: one read + one write per call; no realtime listeners on the player document;
 * ignored/no-op heartbeats cost no write; the Podium is one scheduled job per hour and one document.
 * The shared rates (market/rates: both currencies in one document) and their chart history (marketHistory/h2-…, d2-…: both
 * currencies per document) are written only here, by the scheduled `marketClock` (and `marketTick` for old tabs) (lib/market.js);
 * the browser can read them but never write them. The old per-currency documents (market/exchangeRate,
 * market/blueExchangeRate, marketHistory/h-cryp-…) are still written while a tab with the old game.js is around
 * (lib/market-clock.js, legacyMirror), so such a tab keeps showing the real rate until it is reloaded.
 */
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { setGlobalOptions } = require("firebase-functions/v2");
const { getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const engine = require("./lib/engine.js");
const bank = require("./lib/bank.js");
const podium = require("./lib/podium.js");
const transferService = require("./lib/transfer-service.js");
const depositService = require("./lib/deposit-service.js");
const requestService = require("./lib/request-service.js");
const requestRules = require("./lib/requests.js");
const cardNumberService = require("./lib/card-number-service.js");
const market = require("./lib/market.js");
const marketClock = require("./lib/market-clock.js");
const bitcStore = require("./lib/bitc-store.js");
const bitcMarket = require("./lib/bitc-market.js");
const labService = require("./lib/lab-service.js");
const adminService = require("./lib/admin-service.js");
const labEngine = require("./lib/lab-engine.js");
const treasury = require("./lib/treasury.js");
const treasuryStore = require("./lib/treasury-store.js");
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
const bitc = () => bitcStore.storeFor(getDb(), FieldValue);
// The treasury of the game (treasury/main, lib/treasury.js): everything that leaves the game — the light, the fees, the
// penalties and what the shops take — is counted there. One `sink` per transaction, written with FieldValue.increment,
// so the free-quota design holds: no read of its own, and one write only when something really left the game.
const vault = () => treasuryStore.storeFor(getDb(), FieldValue);
// The laboratory. Every handler that pays mining goes through labs().enter() (lib/lab-service.js): the time the player was
// away must be settled in the laboratory before the player counts as being in the game again.
const labs = () => labService.serviceFor(getDb(), FieldValue);
// The administration of the game (lib/admin-service.js, rules in lib/admin.js). Every handler asks it whether the player
// is banned; the answer comes from one cached read of adminConfig/main, so an ordinary request costs nothing more.
// The market maker of the console trades through labAction, the very path a player uses: `labAction` is wired in here.
const admins = () => adminService.serviceFor(getDb(), FieldValue, {
  labs,
  removeAccount,
  // The third argument is the name the market maker signs a lot with. Only this wire passes it; the callable labAction
  // below calls labs().action with two arguments, so nothing from a browser can ever sign a lot with another name.
  labAction: (uid, data, as) => labs().action(uid, data, as),
  // A one-off custom token to sign in as a player (adminAction "impersonate"). The default app must exist first, as for
  // deleteAccount's getAuth() below. The token carries the admin's UID in the `imp` claim.
  makeCustomToken: (uid, claims) => {
    if (!getApps().some((app) => app.name === "[DEFAULT]")) initializeApp();
    return require("firebase-admin/auth").getAuth().createCustomToken(uid, claims);
  }
});
// The Bitc rate for the browser ({ price, at }), or null if it cannot be read now. Never fails the caller's request.
async function bitcRateForClient() {
  try {
    return await bitc().currentPrice(Date.now());
  } catch (error) {
    console.warn("bitc rate not read:", errorCode(error) || error);
    return null;
  }
}
const uahCardRef = (uid) => getDb().collection("bankAccounts").doc(bank.accountId(uid, "uah"));
// Unique nicknames: playerNames/{key} = { uid }. The key is the lower-cased name, so "Ann" and "ann" are one name.
const NAMES = "playerNames";
const DEFAULT_NAME = "Гравець 1";
const nameKey = requestRules.nameKey; // "n_" + the lower-cased name, URI-encoded; money requests look nicknames up the same way
const cleanName = (value) => String(value == null ? "" : value).trim().slice(0, 20);
const isDefaultName = (name) => !name || name === DEFAULT_NAME;
const nameRef = (name) => getDb().collection(NAMES).doc(nameKey(name));

function requireUid(request) {
  if (!request.auth || !request.auth.uid) throw new HttpsError("unauthenticated", "Потрібен вхід в акаунт.");
  return request.auth.uid;
}

// The same, plus the ban: an account an admin has blocked may not play, trade or move money. The list of banned UIDs is
// in the cached adminConfig/main, so this costs no read of its own; when it cannot be read the game goes on.
async function requirePlayer(request) {
  const uid = requireUid(request);
  try {
    await admins().checkPlayer(uid);
  } catch (error) {
    throw wrap(error); // the check runs before the handler's own try, so it is turned into an HttpsError here
  }
  return uid;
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

const combinedRatesRef = () => getDb().collection("market").doc(market.COMBINED_RATES_DOC_ID);
const legacyRateRef = (currency) => getDb().collection("market").doc(market.RATES[currency].docId);

// The stored rates ({ cryp, blue } raw data) from market/rates; until that document exists (the first market step after
// this version is deployed creates it), from the old per-currency documents. `get` is transaction.get or ref.get().
async function readStoredRates(get) {
  const combined = await get(combinedRatesRef());
  if (combined.exists) return { stored: market.storedFromCombined(combined.data()), combinedExists: true };
  const snapshots = await Promise.all(market.CURRENCIES.map((currency) => get(legacyRateRef(currency))));
  const stored = {};
  market.CURRENCIES.forEach((currency, index) => {
    if (snapshots[index].exists) stored[currency] = snapshots[index].data();
  });
  return { stored, combinedExists: false };
}

async function readRates(transaction) {
  const { stored } = await readStoredRates((ref) => transaction.get(ref));
  return {
    cryp: stored.cryp ? Number(stored.cryp.price) : NaN,
    blue: stored.blue ? Number(stored.blue.price) : NaN
  };
}

// The new game.js sends { client: 2 } with initPlayer and heartbeat; anything else is a tab running the old game.js.
function isLegacyClient(request) {
  return !(request.data && Number(request.data.client) >= 2);
}

// Tells the market clock that somebody is in the game (market/presence). One shared document, written at most once per
// 30 s however many players send heartbeats. Best effort: a failure here never fails the player's own request.
async function notePlayerOnline(legacy) {
  try {
    const ref = getDb().collection("market").doc("presence");
    await getDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const update = marketClock.presenceUpdate(snapshot.exists ? snapshot.data() : undefined, Date.now(), legacy);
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
  const uid = await requirePlayer(request);
  try {
    const ref = getDb().collection(PLAYERS).doc(uid);
    // The nickname chosen at registration (or the Google name) is only a wish: it is used while the player still has the
    // default name, and only if nobody else already has it (otherwise a number is added).
    const wished = cleanName((request.data && request.data.name) || (request.auth.token && request.auth.token.name));
    const loaded = await labs().ready();
    const result = await getDb().runTransaction(async (transaction) => {
      const nowMs = Date.now();
      // The treasury of this attempt: always made inside the transaction, because Firestore may run it again and the
      // counters of the game would be doubled.
      const sink = treasury.newSink();
      const snapshot = await transaction.get(ref);
      // A player who already had a save must open the free UAH card before playing on (owner's rule).
      const needsUahCard = snapshot.exists && !(await transaction.get(uahCardRef(uid))).exists;
      let state;
      let dirty = false;
      let entered = null;
      if (snapshot.exists && snapshot.data().serverManaged === true) {
        const existing = engine.normalizeState(snapshot.data(), nowMs);
        // Logging in is a return after an absence: the same rule as a heartbeat applies (at most 60 s of background
        // mining, never more than the real time away), and the mining clock restarts now, so the first heartbeat pays
        // exactly the time since login. No write when nothing changes (a very recent heartbeat, or no cards installed).
        entered = await labs().enter(transaction, uid, existing, nowMs, loaded, { check: true, sink });
        const beat = engine.applyHeartbeat(entered.state, nowMs, sink);
        state = beat.state;
        dirty = beat.changed || entered.seen;
      } else {
        if (!snapshot.exists) {
          state = engine.newState(nowMs);
        } else {
          state = engine.normalizeState(snapshot.data(), 0);
          state.lastMiningAt = nowMs; // no mining credit for the time before the migration
        }
        dirty = true;
      }
      let claimed = null;
      if (wished && !isDefaultName(wished) && isDefaultName(state.playerName)) {
        for (let attempt = 0; attempt < 6 && !claimed; attempt += 1) {
          const candidate = attempt === 0 ? wished : wished.slice(0, 16) + "_" + String(Math.floor(Math.random() * 1000)).padStart(3, "0");
          const taken = await transaction.get(nameRef(candidate));
          if (!taken.exists || taken.data().uid === uid) claimed = candidate;
        }
        if (claimed) {
          state.playerName = claimed;
          dirty = true;
        }
      }
      if (entered) entered.commit(transaction);
      vault().add(transaction, sink, nowMs);
      if (dirty) transaction.set(ref, storedDoc(state), { merge: true });
      if (claimed) transaction.set(nameRef(claimed), { uid });
      return { state, needsUahCard };
    });
    await notePlayerOnline(isLegacyClient(request));
    const bitcRate = await bitcRateForClient();
    return {
      state: publicState(result.state), serverNow: Date.now(), labOpen: await labs().isOpenFor(uid), ...(result.needsUahCard ? { needsUahCard: true } : {}),
      digitPrice: bank.DIGIT_PRICE, // a card number of the player's own; a page that does not get it hides that screen
      // Only an admin account is told that it is one: a page that does not get this shows no console and no admin floor.
      ...((await admins().config()).admins.includes(uid) ? { admin: true } : {}),
      ...(bitcRate ? { bitcRate } : {})
    };
  } catch (error) {
    throw wrap(error);
  }
});

exports.gameAction = onCall(async (request) => {
  const uid = await requirePlayer(request);
  const data = request.data || {};
  try {
    const ref = getDb().collection(PLAYERS).doc(uid);
    const loaded = await labs().ready();
    const result = await getDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists || snapshot.data().serverManaged !== true) {
        throw new engine.GameError("failed-precondition", "Збереження ще не підключено до сервера. Перезавантаж гру.");
      }
      const nowMs = Date.now();
      const sink = treasury.newSink();
      const entered = await labs().enter(transaction, uid, engine.normalizeState(snapshot.data(), nowMs), nowMs, loaded, { sink });
      const { state } = entered;
      const action = { type: data.type, payload: data.payload, opId: data.opId };
      const sellsBitc = data.type === "sellCurrency" && data.payload && data.payload.currency === "bitc";
      const rates = data.type === "sellCurrency" && !sellsBitc ? await readRates(transaction) : {};
      // Bitc: the shared market is read only by a Bitc sale or a change of the cards on the third field, and written
      // only when the action really changed it (N and S of a sale, D of the installed Bitc cards). A return after an absence
      // may have moved D too (cards of the laboratory broke down): then the action goes on with that market.
      const bitcSecret = engine.needsBitcMarket(state, action) ? await bitc().key() : null;
      const bitcCtx = entered.market ? { market: entered.market } : bitcSecret ? { market: await bitc().read((target) => transaction.get(target), nowMs, bitcSecret) } : null;
      const hasUahCard = data.type === "buyExtraField" ? (await transaction.get(uahCardRef(uid))).exists : false;
      // A nickname must be unique: look at who holds the new name and the old one before anything is written.
      const renaming = data.type === "setPlayerName";
      const newName = renaming ? cleanName(data.payload && data.payload.name) || DEFAULT_NAME : null;
      let newHolder = null;
      let oldHolder = null;
      if (renaming) {
        if (!isDefaultName(newName)) newHolder = await transaction.get(nameRef(newName));
        if (!isDefaultName(state.playerName)) oldHolder = await transaction.get(nameRef(state.playerName));
      }
      const oldName = state.playerName;
      const applied = engine.applyAction(state, action, { nowMs, rates, hasUahCard, random: Math.random, bitc: bitcCtx, sink, hidden: Boolean(loaded.config && loaded.config.hidden.has(uid)) });
      if (renaming && !applied.duplicate) {
        if (newHolder && newHolder.exists && newHolder.data().uid !== uid) {
          throw new engine.GameError("already-exists", "Цей нікнейм уже зайнятий. Обери інший.");
        }
        if (nameKey(newName) !== nameKey(oldName)) {
          if (oldHolder && oldHolder.exists && oldHolder.data().uid === uid) transaction.delete(nameRef(oldName));
        }
        if (newHolder) transaction.set(nameRef(newName), { uid });
      }
      if (!applied.duplicate) {
        transaction.set(ref, storedDoc(applied.state));
        entered.commit(transaction, null);
        // Nothing is stored for a repeated request, so nothing is counted for it either.
        vault().add(transaction, sink, nowMs);
        if (bitcCtx && (bitcCtx.changed || entered.market)) bitc().write(transaction, bitcCtx.market);
      }
      return { ...applied, bitcRate: bitcCtx && !applied.duplicate ? { price: Number(bitcMarket.priceOf(bitcCtx.market).toFixed(2)), at: nowMs } : null };
    });
    return {
      state: publicState(result.state), duplicate: result.duplicate, serverNow: Date.now(),
      ...(result.bitcRate ? { bitcRate: result.bitcRate } : {})
    };
  } catch (error) {
    throw wrap(error);
  }
});

exports.heartbeat = onCall(async (request) => {
  const uid = await requirePlayer(request);
  try {
    const ref = getDb().collection(PLAYERS).doc(uid);
    const loaded = await labs().ready();
    const result = await getDb().runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists || snapshot.data().serverManaged !== true) {
        throw new engine.GameError("failed-precondition", "Збереження ще не підключено до сервера.");
      }
      const nowMs = Date.now();
      const sink = treasury.newSink();
      const entered = await labs().enter(transaction, uid, engine.normalizeState(snapshot.data(), nowMs), nowMs, loaded, { check: true, sink });
      const beat = engine.applyHeartbeat(entered.state, nowMs, sink);
      // An owner of a laboratory is marked as present even when the farm is empty.
      if (beat.changed || entered.seen) transaction.set(ref, storedDoc(beat.state));
      entered.commit(transaction);
      // The hourly bill of the farm and of the laboratory is closed here: that is the heartbeat's own write.
      vault().add(transaction, sink, nowMs);
      return { state: beat.state, lab: entered.lab };
    });
    await notePlayerOnline(isLegacyClient(request));
    // The heartbeat only reads the Bitc rate (cached). It writes market/bitc only when a card of the laboratory stopped.
    const bitcRate = await bitcRateForClient();
    return {
      state: publicState(result.state), bankInboxAt: await readBankInbox(uid), serverNow: Date.now(),
      ...(result.lab ? { lab: labEngine.publicLab(result.lab) } : {}), ...(bitcRate ? { bitcRate } : {})
    };
  } catch (error) {
    throw wrap(error);
  }
});

// When something last changed in the player's money requests (lib/request-service.js, bankInbox/{uid}). The heartbeat
// returns it, so the browser asks for the request lists only when they changed. Best effort: 0 when it cannot be read.
async function readBankInbox(uid) {
  try {
    const snapshot = await getDb().collection("bankInbox").doc(uid).get();
    return snapshot.exists ? Number(snapshot.data().at) || 0 : 0;
  } catch (error) {
    console.warn("bank inbox not read:", errorCode(error) || error);
    return 0;
  }
}

/*
 * Everything of one player, deleted for good: the save, the reserved nickname, the laboratory with its cards and its
 * part of the Bitc rate, the bank accounts and their card numbers, deposits, contacts, blocks, the inbox, and finally
 * the sign-in account itself. Used by deleteAccount (a player deletes themselves) and by the console of the
 * administration (lib/admin-service.js, remove). Irreversible by design.
 */
async function removeAccount(uid) {
  const db = getDb();
  const playerRef = db.collection(PLAYERS).doc(uid);
  const player = await playerRef.get();
  if (player.exists) {
    // The player's Bitc leave S at the next hourly count; only D (their installed Bitc cards, on the farm and in the
    // laboratory) changes now. The laboratory goes in the same transaction, its stored cards right after it.
    await labs().remove(uid, engine.bitcRatePerHour(engine.normalizeState(player.data(), Date.now())));
  }
  const batch = db.batch();
  if (player.exists) {
    const name = player.data().playerName;
    if (name && !isDefaultName(name)) {
      const owner = await nameRef(name).get();
      if (owner.exists && owner.data().uid === uid) batch.delete(nameRef(name));
    }
    batch.delete(playerRef);
  }
  for (const currency of Object.keys(bank.CURRENCIES)) {
    const accountRef = db.collection("bankAccounts").doc(bank.accountId(uid, currency));
    const account = await accountRef.get();
    if (account.exists) {
      const { cardNumber, oldNumbers } = account.data();
      for (const number of [cardNumber, ...(oldNumbers || [])].filter(Boolean)) batch.delete(db.collection("cardNumbers").doc(number));
      batch.delete(accountRef);
    }
  }
  batch.delete(db.collection("bankDeposits").doc(uid));
  batch.delete(db.collection("bankContacts").doc(uid));
  batch.delete(db.collection("bankBlocks").doc(uid));
  batch.delete(db.collection("bankInbox").doc(uid));
  await batch.commit();
  if (!getApps().some((app) => app.name === "[DEFAULT]")) initializeApp();
  await require("firebase-admin/auth").getAuth().deleteUser(uid);
  return { deleted: true };
}

// Permanent account deletion (Information page). The browser must send { confirm: true }; the uid always comes from the
// verified token, never from the request body. A banned account may still delete itself.
exports.deleteAccount = onCall(async (request) => {
  const uid = requireUid(request);
  if (!request.data || request.data.confirm !== true) {
    throw new HttpsError("failed-precondition", "Потрібне підтвердження видалення.");
  }
  try {
    return await removeAccount(uid);
  } catch (error) {
    throw wrap(error);
  }
});

// CRYP BANK: the server opens the account and picks a unique 16-digit number. One account per player and
// currency (the document id), idempotent: a repeated call returns the existing card and creates nothing.
// The UAH card is free. The CRYP card costs 10000 CRYP, the Blue card 1000 Blue and the Bitc card 20 Bitc (bank.CARD_PRICES): the price is
// taken from the player's balance, after mining is credited up to now, in the same transaction that opens the account.
// The Blue card can be bought only after the extra field; a Blue card opened earlier stays.
const MAX_CARD_ATTEMPTS = 8;
exports.openBankAccount = onCall(async (request) => {
  const uid = await requirePlayer(request);
  const currency = request.data && request.data.currency;
  if (!Object.prototype.hasOwnProperty.call(bank.CURRENCIES, currency)) {
    throw new HttpsError("invalid-argument", "Невідома валюта.");
  }
  const price = bank.CARD_PRICES[currency] || null;
  try {
    // The Bitc card: its 20 Bitc leave the game (they leave S at the next hourly count).
    const accountRef = getDb().collection("bankAccounts").doc(bank.accountId(uid, currency));
    const playerRef = getDb().collection(PLAYERS).doc(uid);
    const loaded = price ? await labs().ready() : null;
    for (let attempt = 1; attempt <= MAX_CARD_ATTEMPTS; attempt += 1) {
      const cardNumber = bank.generateCardNumber(currency);
      const cardRef = getDb().collection("cardNumbers").doc(cardNumber);
      const result = await getDb().runTransaction(async (transaction) => {
        const nowMs = Date.now();
        const [account, card, player] = await Promise.all([
          transaction.get(accountRef), transaction.get(cardRef), price ? transaction.get(playerRef) : null
        ]);
        if (account.exists) return { cardNumber: account.data().cardNumber, created: false };
        if (card.exists) return null; // number taken: try another one
        if (price) {
          if (!player.exists || player.data().serverManaged !== true) {
            throw new engine.GameError("failed-precondition", "Збереження ще не підключено до сервера. Перезавантаж гру.");
          }
          const sink = treasury.newSink();
          const entered = await labs().enter(transaction, uid, engine.normalizeState(player.data(), nowMs), nowMs, loaded, { sink });
          const state = engine.settleMining(entered.state, nowMs, sink).state;
          if (currency === "blue" && !state.hasExtraField) {
            throw new engine.GameError("failed-precondition", "Картка Blue відкривається після купівлі другого поля.");
          }
          if (currency === "bitc" && !engine.bitcUnlocked(state)) {
            throw new engine.GameError("failed-precondition", "Картка Bitc відкривається після відкриття всіх клітинок другого поля й купівлі третього поля.");
          }
          const label = { cryp: "CRYP", blue: "Blue", bitc: "Bitc" }[currency];
          if (state[price.balanceKey] < price.amount) {
            throw new engine.GameError("failed-precondition", `Недостатньо коштів: картка ${label} коштує ${price.amount} ${label}.`);
          }
          state[price.balanceKey] = engine.roundCoin(state[price.balanceKey] - price.amount);
          // The price of the card leaves the game (the 20 Bitc of a Bitc card leave S at the next hourly count).
          treasury.add(sink, "cardOpen", currency, price.amount);
          transaction.set(playerRef, storedDoc(state));
          entered.commit(transaction);
          vault().add(transaction, sink, nowMs);
        }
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

// CRYP BANK transfers (lib/transfer-service.js). One callable: quote -> create -> complete | cancel, and history.
// Money requests (lib/request-service.js) use the same callable: request* actions, blocks / unblock. A request is paid
// with quote / create and { requestId }. numberCheck / numberChange: the player's own card number (lib/card-number-service.js).
const transfers = () => transferService.createService(getDb(), FieldValue);
const requests = () => requestService.createService(getDb(), FieldValue, { countLookup: transfers().countLookup });
const cardNumbers = () => cardNumberService.createService(getDb(), FieldValue, { countLookup: transfers().countLookup });
const REQUEST_ACTIONS = {
  requestCheck: (service, uid, data) => service.check(uid, data),
  requestCreate: (service, uid, data) => service.create(uid, data),
  requests: (service, uid) => service.list(uid),
  requestCancel: (service, uid, data) => service.cancel(uid, data.id),
  requestDecline: (service, uid, data) => service.decline(uid, data.id),
  requestBlock: (service, uid, data) => service.block(uid, data.id),
  requestSeen: (service, uid, data) => service.dismiss(uid, data.id),
  blocks: (service, uid) => service.blocks(uid),
  unblock: (service, uid, data) => service.unblock(uid, data.key)
};
exports.bankTransfer = onCall(async (request) => {
  const uid = await requirePlayer(request);
  const data = request.data || {};
  try {
    const service = transfers();
    let result;
    if (data.action === "quote") result = await service.quote(uid, data);
    else if (data.action === "create") result = await service.create(uid, data);
    else if (data.action === "complete") result = await service.finish(String(data.id || ""), "done", uid);
    else if (data.action === "cancel") result = await service.finish(String(data.id || ""), "cancelled", uid);
    else if (data.action === "history") result = await service.history(uid);
    else if (data.action === "limits") result = await service.limits(uid);
    // The vault, the bank of the laboratory. Names of their own: a server that does not know them must refuse, not take the
    // money from the ordinary bank.
    else if (data.action === "labFind") result = await service.find(uid, data);
    else if (data.action === "labCreate") result = await service.create(uid, data, "lab");
    else if (data.action === "labHistory") result = await service.history(uid, "lab");
    else if (data.action === "contacts") result = await service.contacts(uid);
    else if (data.action === "addContact") result = await service.addContact(uid, data);
    else if (data.action === "removeContact") result = await service.removeContact(uid, data.cardNumber);
    else if (data.action === "numberCheck") result = await cardNumbers().check(uid, data);
    else if (data.action === "numberChange") result = await cardNumbers().change(uid, data);
    else if (Object.prototype.hasOwnProperty.call(REQUEST_ACTIONS, data.action)) result = await REQUEST_ACTIONS[data.action](requests(), uid, data);
    else throw new HttpsError("invalid-argument", "Невідома дія.");
    const { state, ...rest } = result;
    return { ...rest, ...(state ? { state: publicState(state) } : {}), serverNow: Date.now() };
  } catch (error) {
    throw wrap(error);
  }
});

// CRYP BANK deposits (lib/deposit-service.js, rules in lib/deposits.js). One callable: list, open, withdraw, claim.
// No scheduler: a deposit is matured when the server clock reaches maturesAt, and the player claims it.
exports.bankDeposit = onCall(async (request) => {
  const uid = await requirePlayer(request);
  const data = request.data || {};
  try {
    const service = depositService.createService(getDb(), FieldValue);
    let result;
    if (data.action === "list") result = await service.list(uid);
    else if (data.action === "open") result = await service.open(uid, data);
    else if (data.action === "withdraw") result = await service.withdraw(uid, data.id);
    else if (data.action === "claim") result = await service.claim(uid, data.id);
    else throw new HttpsError("invalid-argument", "Невідома дія.");
    const { state, ...rest } = result;
    return { ...rest, ...(state ? { state: publicState(state) } : {}), serverNow: Date.now() };
  } catch (error) {
    throw wrap(error);
  }
});

// The laboratory (lib/lab-service.js, rules in lib/lab-engine.js). One callable for every action of the browser:
// { type, payload, opId } -> { lab, state?, result?, bitcRate?, serverNow }. Only for the accounts labConfig/access lets in.
exports.labAction = onCall(async (request) => {
  const uid = await requirePlayer(request);
  try {
    const { state, ...rest } = await labs().action(uid, request.data || {});
    return { ...rest, ...(state ? { state: publicState(state) } : {}), serverNow: Date.now() };
  } catch (error) {
    throw wrap(error);
  }
});

// Shared rates. The server decides everything (its own clock, the random move, the chart history points). Callers:
//  - marketClock (scheduled, below): the only driver of the market;
//  - marketTick: kept only for browser tabs still running an older game.js (they asked for steps themselves); at most
//    one step per 10 s whoever calls, and a call that is too early only reads the two rate documents and writes nothing.
// One transaction: read the rates (one document), let `step` (tickMarket or tickIdleMarket) decide, write the result:
// market/rates and the combined history documents, plus the old per-currency documents when `legacy` is set.
// The first step after this version is deployed creates market/rates from the old documents (same prices and trends) and
// then copies the chart history of the last 3 days into the combined documents, so the chart loses nothing.
async function runMarketStep(step, options = {}) {
  const history = (id) => getDb().collection(market.HISTORY_COLLECTION).doc(id);
  const result = await getDb().runTransaction(async (transaction) => {
    const { stored, combinedExists } = await readStoredRates((ref) => transaction.get(ref));
    const outcome = step(stored, Date.now(), Math.random);
    const advanced = Object.keys(outcome.rateWrites);
    const combined = market.combinedRates(outcome.rates);
    const created = !combinedExists && Boolean(combined);
    if (combined && (advanced.length || created)) {
      transaction.set(combinedRatesRef(), { ...combined, updatedAt: FieldValue.serverTimestamp() });
    }
    for (const write of market.combinedHistoryWrites(outcome.historyWrites)) {
      transaction.set(history(write.id), write.data, { merge: true });
    }
    if (options.legacy) {
      for (const [currency, rate] of Object.entries(outcome.rateWrites)) {
        transaction.set(legacyRateRef(currency), { ...rate, updatedAt: FieldValue.serverTimestamp() });
      }
      for (const write of outcome.historyWrites) transaction.set(history(write.id), write.data, { merge: true });
    }
    return { rates: outcome.rates, advanced, created };
  });
  if (result.created) await copyLegacyHistory();
  return result;
}

// One-time copy of the old per-currency chart history (last 3 days) into the combined documents. Merges, so it never
// removes a point; repeating it changes nothing. A failure only leaves older chart points out (logged).
async function copyLegacyHistory() {
  try {
    const since = Date.now() - market.RETENTION_MS - 86400000;
    const snapshot = await getDb().collection(market.HISTORY_COLLECTION).where("start", ">=", since).get();
    const writes = market.combinedHistoryWrites(snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() })));
    for (let index = 0; index < writes.length; index += 400) {
      const batch = getDb().batch();
      for (const write of writes.slice(index, index + 400)) {
        batch.set(getDb().collection(market.HISTORY_COLLECTION).doc(write.id), write.data, { merge: true });
      }
      await batch.commit();
    }
    console.info(`chart history copied into ${writes.length} combined documents`);
  } catch (error) {
    console.error("chart history not copied:", errorCode(error) || error);
  }
}

/*
 * The console of the administration (lib/admin-service.js, rules in lib/admin.js). One callable for every action of the
 * two admin accounts: { payload: { do, ... } } -> { overview?, players?, player?, result?, log?, serverNow }.
 *
 * Who is an admin is in adminConfig/main.admins, which the browser can never read (firestore.rules). The owner puts the
 * first UIDs there with scripts/admin-roles.js (workflow steps `admin-grant` / `admin-revoke`); from then on the console
 * can grant and revoke, but never drop the last admin and never its own caller. Nothing here trusts the browser: the
 * uid of the caller always comes from the verified token.
 */
exports.adminAction = onCall(async (request) => {
  const uid = requireUid(request);
  try {
    const result = await admins().act(uid, request.data || {});
    return { ...result, serverNow: Date.now() };
  } catch (error) {
    throw wrap(error);
  }
});

/*
 * The market maker of the administration. The game has few players, so the auction and the market of coins can stand
 * empty for days: then nobody can buy a card, a part or somebody else's coin. Every half hour this job tops the boards
 * up to the minimums in adminConfig/main.bot, as the FIRST admin account and through the ordinary player path, so every
 * rule, fee and limit of the game holds for it too. It is off until an admin switches it on in the console, and it only
 * adds what is missing: it never cancels, outbids or removes what a player did.
 */
exports.adminBot = onSchedule({ schedule: "*/30 * * * *", timeZone: "Europe/Kyiv", retryCount: 0, timeoutSeconds: 120 }, async () => {
  try {
    const config = await admins().config();
    if (!config.admins.length) return;
    // The coins of the bot itself (lib/coin-bot.js) have their own switch, and a failure there never stops the rest.
    if (config.coinBot.on) {
      try {
        const report = await admins().coinTick();
        console.log(`coin bot: ${report.ran.length} done, ${report.failed.length} refused`);
      } catch (error) {
        console.error("coin bot not run:", errorCode(error) || error);
      }
    }
    if (!config.bot.on) return;
    const report = await admins().tick(config.admins[0]);
    // The log is public: how many steps, never what they were for whom.
    console.log(`admin bot: ${report.ran.length} done, ${report.failed.length} refused`);
  } catch (error) {
    console.error("admin bot not run:", errorCode(error) || error);
  }
});

exports.marketTick = onCall(async (request) => {
  requireUid(request);
  try {
    // Only an old tab calls this, and it reads only the old documents.
    const result = await runMarketStep(market.tickMarket, { legacy: true });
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
// a step every 10 s for about a minute; when nobody is, one step per 5 minutes, and one per hour from 01:00 to 07:00 Kyiv time.
exports.marketClock = onSchedule(
  { schedule: "* * * * *", timeZone: "Europe/Kyiv", retryCount: 0, timeoutSeconds: 90 },
  async () => {
    // Bank transfers left pending (the sender closed the game). A failure here never stops the market.
    try {
      await transfers().settleDue();
    } catch (error) {
      console.error("transfers not settled:", errorCode(error) || error);
    }
    // Bitc chart points: every 5 minutes, once per hour in the quiet hours 01:00-07:00 Kyiv time (the points of the
    // minutes in between are filled in all the same). The Bitc rate itself needs no clock: it is computed when read.
    try {
      const nowMs = Date.now();
      await bitc().recordHistory(nowMs, market.isQuietHour(nowMs) ? 3600000 - 60000 : bitcMarket.HISTORY_INTERVAL_MS);
    } catch (error) {
      console.error("bitc history not recorded:", errorCode(error) || error);
    }
    // Money requests past their 24 h: expired, and the asker is told. A failure here never stops the market either.
    try {
      await requests().expireDue();
    } catch (error) {
      console.error("requests not expired:", errorCode(error) || error);
    }
    await marketClock.runMarketClock({
      runStep: (step, options) => runMarketStep(step, options),
      readPresence: async () => {
        const snapshot = await getDb().collection("market").doc("presence").get();
        return snapshot.exists ? snapshot.data() : undefined;
      }
    });
  }
);

// Hourly Podium snapshot (logic in lib/podium.js, shared with the migration script).
// Without labConfig/access the hidden accounts are unknown: the snapshot then waits for the next hour.
const buildPodiumSnapshot = async (options = {}) => podium.buildPodiumSnapshot(getDb(), FieldValue, { hidden: (await labs().access()).hidden, ...options });
exports.buildPodiumSnapshot = buildPodiumSnapshot;

// Crontab form: every hour at :00, except in the quiet hours 01:00–06:00 Kyiv time (the 00:00 snapshot stays until 07:00;
// same quiet hours as the market, lib/market.js isQuietHour). The Firebase CLI writes these values into the Cloud
// Scheduler job on every deploy, so the schedule must be set here, not in the console. retryCount must stay an explicit
// 0: if it is omitted, the CLI leaves the value already stored in the job unchanged.
// The same run counts S of the Bitc market (lib/bitc-store.js, recountHeld): the Bitc of the players who have Bitc, once
// an hour, never in the quiet hours. A failure of one never stops the other.
exports.hourlyPodium = onSchedule({ schedule: "0 0,7-23 * * *", timeZone: "Europe/Kyiv", retryCount: 0 }, async () => {
  // Both the Bitc count and the Podium need every laboratory, so the collection is read once here and handed to both.
  let labDocs = null;
  try {
    labDocs = await getDb().collection("labs").get();
  } catch (error) {
    console.error("laboratories not read:", errorCode(error) || error);
  }
  try {
    await bitc().recountHeld(Date.now(), { hidden: (await labs().access()).hidden, labs: labDocs });
  } catch (error) {
    console.error("bitc S not counted:", errorCode(error) || error);
  }
  await buildPodiumSnapshot({ labs: labDocs });
});
