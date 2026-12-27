"use strict";
/*
 * CRYP BANK deposits: Firestore side (db and FieldValue are passed in). One document per player, closed to the
 * browser (firestore.rules), written only here, always in a transaction:
 *  - bankDeposits/{uid}: { uid, items: [...], history: [...], ops: [...] }
 *    items: deposits that hold a slot (at most 8): active ones and matured ones not yet claimed.
 *           { id, currency, term, days, rate, amount, interest, payout, openedAt, maturesAt }
 *    history: the last 30 closed deposits: { id, kind: "claimed" | "withdrawn", currency, amount, paid, at }
 *    ops: the last 30 opIds of "open", so a repeated request opens nothing twice.
 * "Matured" is not stored: the server compares its clock with maturesAt. Nothing runs in the background.
 * Money leaves the balance at "open" and returns exactly once: "withdraw" (body only, before maturity) or
 * "claim" (body + interest, after maturity). Both remove the deposit from items in the same transaction.
 * Account deletion (postponed stage): what happens to open deposits is not decided yet (owner, 2026-12-09).
 */
const engine = require("./engine.js");
const bank = require("./bank.js");
const rules = require("./deposits.js");
const labService = require("./lab-service.js");
const treasury = require("./treasury.js");
const treasuryStore = require("./treasury-store.js");

const fail = (code, message) => { throw new engine.GameError(code, message); };
const COLLECTION = "bankDeposits";

function createService(db, FieldValue) {
  const player = (uid) => db.collection("players").doc(uid);
  const depositsRef = (uid) => db.collection(COLLECTION).doc(uid);
  const account = (uid, currency) => db.collection("bankAccounts").doc(bank.accountId(uid, currency));
  const labs = labService.serviceFor(db, FieldValue);

  function checkPlayer(snapshot) {
    if (!snapshot.exists || snapshot.data().serverManaged !== true) fail("failed-precondition", "Перезавантаж гру.");
  }

  async function list(uid) {
    const snapshot = await depositsRef(uid).get();
    return rules.summary(snapshot.exists ? snapshot.data() : null, Date.now());
  }

  async function open(uid, input) {
    const opId = String(input.opId || "");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(opId)) fail("invalid-argument", "Відсутній ідентифікатор операції.");
    rules.currencyOf(input.currency);
    rules.termOf(input.term);
    const currency = input.currency;
    const loaded = await labs.ready();
    return db.runTransaction(async (transaction) => {
      const [sender, stored, own] = await Promise.all([
        transaction.get(player(uid)), transaction.get(depositsRef(uid)), transaction.get(account(uid, currency))
      ]);
      checkPlayer(sender);
      const nowMs = Date.now();
      const current = rules.book(stored.exists ? stored.data() : null);
      if (current.ops.includes(opId)) {
        // A repeated request: nothing is taken or opened again.
        return { duplicate: true, id: opId, state: engine.normalizeState(sender.data(), nowMs), ...rules.summary(current, nowMs) };
      }
      if (!own.exists) fail("failed-precondition", "Спершу відкрий рахунок у цій валюті.");
      if (current.items.length >= rules.MAX_ACTIVE) {
        fail("failed-precondition", `Не більше ${rules.MAX_ACTIVE} депозитів одночасно. Забери або зніми один із них.`);
      }
      // The treasury of this attempt (lib/treasury.js): a deposit takes no fee, but opening one settles the farm and the
      // laboratory, so an hourly bill can be paid right here.
      const sink = treasury.newSink();
      const entered = await labs.enter(transaction, uid, engine.normalizeState(sender.data(), nowMs), nowMs, loaded, { sink });
      const state = engine.settleMining(entered.state, nowMs, sink).state;
      const key = rules.CURRENCIES[currency].balanceKey;
      const amount = rules.checkAmount(currency, input.amount, state[key]);
      state[key] = Math.max(0, rules.addBalance(currency, state[key], -amount));
      const item = { id: opId, ...rules.quote(currency, input.term, amount, nowMs) };
      const next = {
        uid, items: current.items.concat(item), history: current.history,
        ops: current.ops.concat(opId).slice(-rules.OPS_SIZE)
      };
      entered.commit(transaction);
      treasuryStore.storeFor(db, FieldValue).add(transaction, sink, nowMs);
      transaction.set(player(uid), { ...state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
      transaction.set(depositsRef(uid), { ...next, updatedAt: FieldValue.serverTimestamp() });
      return { duplicate: false, id: opId, state, ...rules.summary(next, nowMs) };
    });
  }

  // kind "withdrawn": before maturity, the body returns and all interest is lost.
  // kind "claimed": after maturity, body + interest. A deposit already closed changes nothing (repeated request).
  async function close(uid, id, kind) {
    const wanted = String(id || "");
    if (!wanted) fail("invalid-argument", "Депозит не знайдено.");
    return db.runTransaction(async (transaction) => {
      const [sender, stored] = await Promise.all([transaction.get(player(uid)), transaction.get(depositsRef(uid))]);
      checkPlayer(sender);
      const nowMs = Date.now();
      const current = rules.book(stored.exists ? stored.data() : null);
      const state = engine.normalizeState(sender.data(), nowMs);
      const index = current.items.findIndex((item) => item.id === wanted);
      if (index < 0) {
        const done = current.history.find((entry) => entry.id === wanted);
        if (!done) fail("not-found", "Депозит не знайдено.");
        return { duplicate: true, kind: done.kind, paid: done.paid, state, ...rules.summary(current, nowMs) };
      }
      const item = current.items[index];
      const matured = rules.isMatured(item, nowMs);
      if (kind === "withdrawn" && matured) fail("failed-precondition", "Строк депозиту вже завершився. Натисни «Забрати».");
      if (kind === "claimed" && !matured) fail("failed-precondition", "Строк депозиту ще не завершився.");
      const paid = kind === "claimed" ? item.payout : item.amount;
      const key = rules.CURRENCIES[item.currency].balanceKey;
      state[key] = rules.addBalance(item.currency, state[key], paid);
      const entry = { id: item.id, kind, currency: item.currency, amount: item.amount, paid, at: nowMs };
      const next = {
        uid,
        items: current.items.filter((_, position) => position !== index),
        history: [entry].concat(current.history).slice(0, rules.HISTORY_SIZE),
        ops: current.ops
      };
      transaction.set(player(uid), { [key]: state[key], updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      transaction.set(depositsRef(uid), { ...next, updatedAt: FieldValue.serverTimestamp() });
      return { duplicate: false, kind, paid, state, ...rules.summary(next, nowMs) };
    });
  }

  return {
    list, open,
    withdraw: (uid, id) => close(uid, id, "withdrawn"),
    claim: (uid, id) => close(uid, id, "claimed")
  };
}

module.exports = { createService, COLLECTION };
