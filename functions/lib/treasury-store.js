"use strict";
/*
 * Казна: сторона Firestore (правила — lib/treasury.js). Один документ treasury/main:
 *   { totals: { uah, cryp, blue, bitc }, sources: { <стаття>: { uah, ..., n } }, last: { at, source, currency, amount }, updatedAt }
 * Записується ТІЛЬКИ через FieldValue.increment(...), тому:
 *  - казна не читає свій документ (жодного зайвого читання на дію гравця);
 *  - два гравці можуть платити за світло одночасно: лічильники складаються, нічого не губиться;
 *  - на дію, яка вивела гроші з гри, припадає рівно один додатковий запис. Дія без таких грошей не пише нічого.
 * Документ закритий для браузера (firestore.rules): його читає лише консоль через Cloud Function adminAction.
 */
const treasury = require("./treasury.js");
const { errorCode } = require("./errors.js");

const stores = new WeakMap();

function createStore(db, FieldValue) {
  const ref = () => db.collection(treasury.COLLECTION).doc(treasury.DOC);

  // Патч одного запису: лише ті статті й валюти, у яких справді щось є.
  function patchOf(sink, nowMs) {
    const sources = {};
    const totals = {};
    Object.entries(sink.items).forEach(([source, item]) => {
      const one = { n: FieldValue.increment(item.n) };
      treasury.CURRENCIES.forEach((currency) => {
        if (item[currency] > 0) {
          one[currency] = FieldValue.increment(item[currency]);
          totals[currency] = FieldValue.increment(item[currency]);
        }
      });
      sources[source] = one;
    });
    return {
      sources,
      totals,
      ...(sink.last ? { last: { at: nowMs, ...sink.last } } : {}),
      updatedAt: nowMs
    };
  }

  /*
   * Додає раковину до казни всередині транзакції гравця. Нічого не читає, тож викликати можна будь-коли
   * (на відміну від transaction.get, який має йти перед записами). Порожня раковина не пише нічого.
   */
  function add(transaction, sink, nowMs = Date.now()) {
    if (treasury.isEmpty(sink)) return false;
    transaction.set(ref(), patchOf(sink, nowMs), { merge: true });
    return true;
  }

  // Те саме поза транзакцією (наприклад, після розрахунку переказу). Збій обліку ніколи не ламає саму дію.
  async function drop(sink, nowMs = Date.now()) {
    if (treasury.isEmpty(sink)) return false;
    try {
      await ref().set(patchOf(sink, nowMs), { merge: true });
      return true;
    } catch (error) {
      console.warn("treasury not written:", errorCode(error) || error);
      return false;
    }
  }

  // Казна як вона є. Порожній документ — це порожня казна, а не помилка.
  async function read() {
    const snapshot = await ref().get();
    return treasury.normalize(snapshot.exists ? snapshot.data() : null);
  }

  return { ref, patchOf, add, drop, read };
}

function storeFor(db, FieldValue) {
  if (!stores.has(db)) stores.set(db, createStore(db, FieldValue));
  return stores.get(db);
}

module.exports = { createStore, storeFor };
