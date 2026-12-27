"use strict";
/*
 * CRYP BANK: the player's own card number (owner's rules). The first four digits name the bank and the currency and never
 * change; the other twelve are free, and every digit that becomes different costs bank.DIGIT_PRICE in UAH, whatever the
 * currency of the card. The number the card had before stays with the player for good: it stays in cardNumbers, so transfers
 * and saved contacts go on working, and the player may take it back for the same price per digit.
 *
 *  - bankAccounts/{uid}_{currency}: { cardNumber, oldNumbers? } (oldNumbers: what the card was called before)
 *  - cardNumbers/{number}: { uid, currency, createdAt } for every number, the present one and the old ones
 * Called through the Cloud Function bankTransfer (actions numberCheck and numberChange).
 */
const engine = require("./engine.js");
const bank = require("./bank.js");
const labService = require("./lab-service.js");
const treasury = require("./treasury.js");
const treasuryStore = require("./treasury-store.js");

const fail = (code, message) => { throw new engine.GameError(code, message); };

function createService(db, FieldValue, { countLookup }) {
  const accountRef = (uid, currency) => db.collection("bankAccounts").doc(bank.accountId(uid, currency));
  const numberRef = (number) => db.collection("cardNumbers").doc(number);
  const playerRef = (uid) => db.collection("players").doc(uid);

  function wanted(input) {
    const currency = String(input.currency || ""), number = String(input.number || "");
    if (!Object.prototype.hasOwnProperty.call(bank.CURRENCIES, currency)) fail("invalid-argument", "Невідома картка.");
    if (!bank.isValidCardNumber(number)) fail("invalid-argument", "Номер картки має 16 цифр.");
    if (!number.startsWith(bank.CURRENCIES[currency])) fail("invalid-argument", "Перші 4 цифри номера змінити не можна.");
    return { currency, number };
  }

  // Whether the number is free, for the screen; `own`: it is the player's own, the present one or an old one.
  async function check(uid, input) {
    const { number } = wanted(input);
    await countLookup(uid);
    const taken = await numberRef(number).get();
    const own = taken.exists && taken.data().uid === uid;
    return { free: !taken.exists || own, ...(own ? { own } : {}) };
  }

  // `price`: what the player saw on the button. A repeated request finds the number already on the card and takes nothing.
  async function change(uid, input) {
    const { currency, number } = wanted(input);
    await countLookup(uid);
    const labs = labService.serviceFor(db, FieldValue);
    const loaded = await labs.ready();
    return db.runTransaction(async (transaction) => {
      const nowMs = Date.now();
      const [account, holder, player] = await Promise.all([accountRef(uid, currency), numberRef(number), playerRef(uid)].map((ref) => transaction.get(ref)));
      if (!account.exists) fail("failed-precondition", "Спершу відкрий цю картку.");
      if (!player.exists || player.data().serverManaged !== true) fail("failed-precondition", "Перезавантаж гру.");
      const saved = engine.normalizeState(player.data(), nowMs);
      const { cardNumber: current, oldNumbers } = account.data();
      if (current === number) return { currency, cardNumber: number, state: saved };
      if (holder.exists && holder.data().uid !== uid) fail("already-exists", "Цей номер уже зайнятий. Обери інший.");
      const price = bank.changedDigits(current, number) * bank.DIGIT_PRICE;
      if (Number(input.price) !== price) fail("aborted", "Номер картки вже змінився. Перезавантаж гру й спробуй ще раз.");
      // The treasury of this attempt (lib/treasury.js): what the player pays for the number leaves the game.
      const sink = treasury.newSink();
      const entered = await labs.enter(transaction, uid, saved, nowMs, loaded, { sink });
      const { state } = engine.settleMining(entered.state, nowMs, sink);
      if (state.cash < price) fail("failed-precondition", "Недостатньо гривень для зміни номера.");
      state.cash = engine.roundCash(state.cash - price);
      treasury.uah(sink, "cardNumber", price);
      transaction.set(playerRef(uid), { ...state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
      entered.commit(transaction);
      treasuryStore.storeFor(db, FieldValue).add(transaction, sink, nowMs);
      if (!holder.exists) transaction.set(numberRef(number), { uid, currency, createdAt: FieldValue.serverTimestamp() });
      transaction.set(accountRef(uid, currency), {
        cardNumber: number, oldNumbers: (oldNumbers || []).filter((old) => old !== number).concat(current)
      }, { merge: true });
      return { currency, cardNumber: number, state };
    });
  }

  return { check, change };
}

module.exports = { createService };
