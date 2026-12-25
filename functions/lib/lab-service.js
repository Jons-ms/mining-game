"use strict";
/*
 * Laboratory: Firestore side (db and FieldValue are passed in; the rules are in lab-engine.js and lab-rules.js).
 * All of it is closed to the browser (firestore.rules):
 *  - labs/{uid}: the laboratory of a player (the shape is in lab-engine.js, normalizeLab). Holds secrets: the browser gets
 *    only publicLab(). Never log this document.
 *  - labs/{uid}/cards/{cardId}: the cards in the storage and in repair. A card on a server lives inside labs/{uid}.field.
 *  - labs/{uid}/design/main: the design floor (lab-design.js): purchases, coins, templates. Read only by the actions that need it.
 *  - cardNumbers/{number} with bank: "lab": the four cards of the vault (3001 to 3004), in the same registry as the cards of
 *    the ordinary bank. They are given out by the first labAction of a laboratory that has none; transfers find the player by them.
 *  - labConfig/access: { open, testers: [uid], hidden: [uid] }, made by the owner in the Firebase console. Without it nobody
 *    sees the laboratory. `hidden` accounts are left out of the Podium and of S and D of the Bitc rate.
 *
 * enter() is the one way back into the game. Everything that pays mining for the farm (initPlayer, heartbeat, gameAction,
 * openBankAccount, transfers, deposits) and labAction goes through it: after a silence of more than 90 s the laboratory is
 * settled first, and only then is seenAt moved, so hours of absence are never counted as time in the game.
 */
const crypto = require("node:crypto");
const engine = require("./engine.js");
const bank = require("./bank.js");
const bitcMarket = require("./bitc-market.js");
const bitcStore = require("./bitc-store.js");
const rules = require("./lab-rules.js");
const lab = require("./lab-engine.js");
const designs = require("./lab-design.js");
const { errorCode } = require("./errors.js");

const ACCESS_CACHE_MS = 60000;
const MAX_NUMBER_ATTEMPTS = 8;
const DELETE_BATCH = 400;
const services = new WeakMap(); // one per Firestore instance, so the access cache is shared
const fail = (code, message) => { throw new engine.GameError(code, message); };

function createService(db, FieldValue) {
  const playerRef = (uid) => db.collection("players").doc(uid);
  const labRef = (uid) => db.collection("labs").doc(uid);
  const cardsRef = (uid) => labRef(uid).collection("cards");
  const designRef = (uid) => labRef(uid).collection("design").doc("main");
  const numberRef = (number) => db.collection("cardNumbers").doc(number);
  const bitc = () => bitcStore.storeFor(db, FieldValue);
  let accessCache = null;

  // Who may see the laboratory: { open, testers: Set, hidden: Set }. Cached for a minute.
  async function access(nowMs = Date.now()) {
    if (accessCache && nowMs >= accessCache.at && nowMs - accessCache.at < ACCESS_CACHE_MS) return accessCache.value;
    const snapshot = await db.collection("labConfig").doc("access").get();
    const data = snapshot.exists ? snapshot.data() : {};
    const uids = (list) => new Set(Array.isArray(list) ? list.map(String) : []);
    accessCache = { at: nowMs, value: { open: data.open === true, testers: uids(data.testers), hidden: uids(data.hidden) } };
    return accessCache.value;
  }

  const allowed = (config, uid) => config.open || config.testers.has(uid);

  // For a transfer out of the vault (lib/transfer-service.js): the same door as labAction.
  async function checkAccess(uid) {
    if (!allowed(await access(), uid)) fail("permission-denied", "Лабораторія ще закрита.");
  }

  // For the login: without `true` the browser shows neither the banner nor the shop section. Never fails the login.
  async function isOpenFor(uid) {
    try {
      return allowed(await access(), uid);
    } catch (error) {
      console.warn("lab access not read:", errorCode(error) || error);
      return false;
    }
  }

  /*
   * What enter() needs, loaded before the transaction (the Bitc key may have to be created in a transaction of its own).
   * A failure here must not stop a player without a laboratory, so it is kept and thrown only when it matters.
   */
  async function ready() {
    try {
      const [config, secret] = await Promise.all([access(), bitc().key()]);
      return { config, secret };
    } catch (error) {
      console.warn("lab not ready:", errorCode(error) || error);
      return { error };
    }
  }

  // The laboratory's part of D. A hidden account has none.
  const rateOf = (value, uid, config) => (config.hidden.has(uid) ? 0 : lab.bitcRatePerHour(value));

  /*
   * The player is here: returns { state, seen, lab, market, commit(transaction) }. Reads only; the writes are in commit(),
   * after every other read of the transaction.
   *  - state: the player with seenAt = nowMs (`seen`: worth storing even if nothing else changed);
   *  - lab: the settled laboratory, or null when it was not touched;
   *  - market: the Bitc market with the changed D, or null. A caller that changes the market too goes on with this one.
   * `check`: a heartbeat also looks whether something happened in the laboratory while the player was here.
   * `always`: a transfer from or to the own vault needs the laboratory settled to this very moment.
   */
  async function enter(transaction, uid, player, nowMs, loaded, { check = false, always = false } = {}) {
    const entered = { state: { ...player, seenAt: nowMs }, seen: false, lab: null, market: null, commit() {} };
    if (!player.hasLab) return entered;
    entered.seen = nowMs - player.seenAt >= engine.MIN_HEARTBEAT_GAP_MS || nowMs < player.seenAt;
    const times = { seenAt: player.seenAt, nowMs };
    if (!check && !always && nowMs - player.seenAt <= rules.ONLINE_GAP_MS) return entered;
    const snapshot = await transaction.get(labRef(uid));
    if (!snapshot.exists) return entered;
    const stored = lab.normalizeLab(snapshot.data());
    if (!always && !lab.settleDue(stored, times)) return entered;
    if (loaded.error) fail("unavailable", "Лабораторія ще не завантажилась. Спробуй ще раз.");
    entered.lab = lab.settleLab(stored, times);
    entered.market = await moveRate(transaction, uid, entered.lab, nowMs, loaded, null);
    entered.commit = (target, market = entered.market) => {
      store(target, uid, entered.lab);
      if (market) bitc().write(target, market);
    };
    return entered;
  }

  // The laboratory as it is at this moment, without storing anything: what is in the vault, whether there is a debt.
  // `get` is transaction.get or ref.get(). null: there is no laboratory.
  async function peek(get, uid, player, nowMs) {
    if (!player.hasLab) return null;
    const snapshot = await get(labRef(uid));
    return snapshot.exists ? lab.settleLab(lab.normalizeLab(snapshot.data()), { seenAt: player.seenAt, nowMs }) : null;
  }

  // Four free card numbers for a laboratory that has none. Reads only.
  async function freeNumbers(transaction) {
    const numbers = {};
    for (const currency of Object.keys(bank.LAB_CURRENCIES)) {
      for (let attempt = 0; attempt < MAX_NUMBER_ATTEMPTS && !numbers[currency]; attempt += 1) {
        const number = bank.generateLabCardNumber(currency);
        if (!(await transaction.get(numberRef(number))).exists) numbers[currency] = number;
      }
      if (!numbers[currency]) fail("resource-exhausted", "Не вдалося підібрати номер картки. Спробуй ще раз.");
    }
    return numbers;
  }

  // Brings D in line with the laboratory. Returns the market to write (read once more only when D really changes).
  async function moveRate(transaction, uid, value, nowMs, loaded, market) {
    const rate = rateOf(value, uid, loaded.config);
    const change = rate - value.dRate;
    if (Math.abs(change) <= 1e-9) return market;
    const moved = market || await bitc().read((ref) => transaction.get(ref), nowMs, loaded.secret);
    moved.rate = Math.max(0, moved.rate + change);
    value.dRate = rate;
    return moved;
  }

  const store = (transaction, uid, value) => transaction.set(labRef(uid), { ...value, updatedAt: FieldValue.serverTimestamp() });

  // One action of the browser (labAction). Everything is read, settled, checked and written in one transaction.
  async function action(uid, data) {
    const request = { type: data.type, payload: data.payload, opId: data.opId };
    await checkAccess(uid);
    lab.checkAction(request);
    const loaded = await ready();
    if (loaded.error) fail("unavailable", "Лабораторія ще не завантажилась. Спробуй ще раз.");
    return db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(playerRef(uid));
      if (!snapshot.exists || snapshot.data().serverManaged !== true) fail("failed-precondition", "Збереження ще не підключено до сервера. Перезавантаж гру.");
      const nowMs = Date.now();
      const player = engine.normalizeState(snapshot.data(), nowMs);
      const stored = player.hasLab ? await transaction.get(labRef(uid)) : null;
      const before = stored && stored.exists ? lab.normalizeLab(stored.data()) : null;
      const times = { seenAt: player.seenAt, nowMs };
      const settled = before && lab.settleLab(before, times);
      // Money moves: the farm is counted up to now first, like in gameAction.
      const money = lab.isMoney(request.type);
      const state = { ...(money ? engine.settleMining(player, nowMs).state : player), seenAt: nowMs };

      const cardId = lab.neededCardId(settled, request);
      const card = cardId ? await transaction.get(cardsRef(uid).doc(cardId)) : null;
      const cards = request.type === "cards" ? await transaction.get(cardsRef(uid)) : null;
      const drawn = lab.needsDesign(request.type) ? await transaction.get(designRef(uid)) : null;
      const design = drawn && designs.normalizeDesign(drawn.exists ? drawn.data() : null);

      const done = lab.applyLabAction({ lab: settled, state, design }, request, {
        nowMs,
        randomInt: (min, max) => crypto.randomInt(min, max),
        newId: () => crypto.randomBytes(9).toString("base64url"),
        card: card && card.exists ? { ...card.data(), id: cardId } : null
      });
      const numbers = done.lab.numbers ? null : await freeNumbers(transaction);
      if (numbers) done.lab.numbers = numbers;
      const result = cards ? { cards: cards.docs.map((doc) => lab.publicCard(lab.normalizeCard({ ...doc.data(), id: doc.id }))) } : done.result;

      let market = null;
      if (numbers || !lab.isRead(request.type) || lab.settleDue(before, times)) {
        market = await moveRate(transaction, uid, done.lab, nowMs, loaded, null);
        store(transaction, uid, done.lab);
        if (market) bitc().write(transaction, market);
      }
      for (const [currency, number] of Object.entries(numbers || {})) transaction.set(numberRef(number), { uid, currency, bank: "lab", createdAt: FieldValue.serverTimestamp() });
      if (done.design) transaction.set(designRef(uid), { ...done.design, updatedAt: FieldValue.serverTimestamp() });
      done.saved.forEach((item) => transaction.set(cardsRef(uid).doc(item.id), item));
      done.dropped.forEach((id) => transaction.delete(cardsRef(uid).doc(id)));
      if (money) transaction.set(playerRef(uid), { ...done.state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
      else transaction.set(playerRef(uid), { seenAt: nowMs }, { merge: true });
      return {
        lab: { ...lab.publicLab(done.lab), ...(design ? { design: done.design || design } : {}) }, ...(money ? { state: done.state } : {}), ...(result ? { result } : {}),
        ...(market ? { bitcRate: { price: Number(bitcMarket.priceOf(market).toFixed(2)), at: nowMs } } : {})
      };
    });
  }

  // Account deletion: the laboratory's part leaves D together with the document and the card numbers of its vault, then the
  // cards in the storage.
  // Returns the Bitc rate of the farm that must still leave D (none for a hidden account).
  async function remove(uid, farmRate) {
    const { hidden } = await access();
    const secret = await bitc().key();
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(labRef(uid));
      const stored = snapshot.exists ? lab.normalizeLab(snapshot.data()) : null;
      const rate = (hidden.has(uid) ? 0 : farmRate) + (stored ? stored.dRate : 0);
      const market = rate > 0 ? await bitc().read((ref) => transaction.get(ref), Date.now(), secret) : null;
      if (stored) transaction.delete(labRef(uid));
      transaction.delete(designRef(uid));
      if (stored && stored.numbers) Object.values(stored.numbers).forEach((number) => transaction.delete(numberRef(number)));
      if (market) {
        market.rate = Math.max(0, market.rate - rate);
        bitc().write(transaction, market);
      }
    });
    const cards = await cardsRef(uid).get();
    for (let index = 0; index < cards.docs.length; index += DELETE_BATCH) {
      const batch = db.batch();
      cards.docs.slice(index, index + DELETE_BATCH).forEach((doc) => batch.delete(cardsRef(uid).doc(doc.id)));
      await batch.commit();
    }
  }

  return { access, checkAccess, isOpenFor, ready, enter, peek, action, remove, labRef, cardsRef };
}

function serviceFor(db, FieldValue) {
  if (!services.has(db)) services.set(db, createService(db, FieldValue));
  return services.get(db);
}

module.exports = { createService, serviceFor, ACCESS_CACHE_MS };
