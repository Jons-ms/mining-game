"use strict";
/*
 * CRYP BANK transfers: Firestore side (db and FieldValue are passed in). Collections, closed to the browser by the
 * default "deny" of firestore.rules:
 *  - transfers/{senderUid}_{opId}: { from, to, currency, amount, fee, feeMode, debit, receive, day, status, createdAt,
 *    executeAt, doneAt }. amount: the sum the sender typed; debit: what left the sender (amount, or amount + fee when
 *    feeMode is "top"); receive: what the recipient gets. Transfers made before feeMode existed have no debit: it is
 *    their amount. status: pending -> done | cancelled. The fixed id makes a repeated "create" harmless.
 *  - transferLimits/{uid}: { day, uah, cryp, blue, pending, windowStart, lookups }
 * Money leaves the sender at "create" and reaches the recipient (or returns) exactly once, in a transaction.
 */
const engine = require("./engine.js");
const bank = require("./bank.js");
const rules = require("./transfers.js");

const fail = (code, message) => { throw new engine.GameError(code, message); };
const HISTORY_SIZE = 30;
// What left the sender: a transfer stored before feeMode existed has no debit, its amount already held the fee.
const debitOf = (item) => (Number.isFinite(item.debit) ? item.debit : item.amount);

function createService(db, FieldValue) {
  const player = (uid) => db.collection("players").doc(uid);
  const account = (uid, currency) => db.collection("bankAccounts").doc(bank.accountId(uid, currency));
  const limitsRef = (uid) => db.collection("transferLimits").doc(uid);
  const transferRef = (id) => db.collection("transfers").doc(id);
  const nameOf = (data) => String((data && data.playerName) || "Гравець").slice(0, 20);

  async function countLookup(uid) {
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(limitsRef(uid));
      const data = snapshot.exists ? snapshot.data() : {};
      const nowMs = Date.now();
      const fresh = !(nowMs - Number(data.windowStart) < 60000);
      const lookups = fresh ? 1 : Number(data.lookups) + 1;
      if (lookups > rules.LOOKUPS_PER_MINUTE) fail("resource-exhausted", "Забагато спроб. Зачекай хвилину.");
      transaction.set(limitsRef(uid), { lookups, windowStart: fresh ? nowMs : Number(data.windowStart) }, { merge: true });
    });
  }

  // Everything that must be true before money moves; `get` is transaction.get. Reads only.
  async function inspect(get, uid, input) {
    const rule = rules.ruleOf(input.currency);
    const cardNumber = String(input.cardNumber || "").replace(/\s+/g, "");
    if (!bank.isValidCardNumber(cardNumber)) fail("invalid-argument", "Перевір номер картки (16 цифр).");
    const [card, own, sender, limits] = await Promise.all([
      get(db.collection("cardNumbers").doc(cardNumber)), get(account(uid, input.currency)), get(player(uid)), get(limitsRef(uid))
    ]);
    if (!own.exists) fail("failed-precondition", "Спершу відкрий рахунок у цій валюті.");
    if (!sender.exists || sender.data().serverManaged !== true) fail("failed-precondition", "Перезавантаж гру.");
    if (!card.exists) fail("not-found", "Картку з таким номером не знайдено.");
    const { uid: to, currency } = card.data();
    if (to === uid) fail("failed-precondition", "Не можна переказувати на власну картку.");
    if (currency !== input.currency) fail("failed-precondition", "Ця картка в іншій валюті.");
    const recipient = await get(player(to));
    if (!recipient.exists) fail("not-found", "Картку з таким номером не знайдено.");
    const day = rules.dayKey(Date.now());
    const stored = limits.exists ? limits.data() : {};
    const used = rules.usedToday(stored, input.currency, day);
    return { rule, to, sender: sender.data(), nickname: nameOf(recipient.data()), day, used, limits: stored, ...rules.price(input.currency, input.amount, used) };
  }

  // The check behind "Далі". Every number the browser shows comes from here. With a fee, `options` holds both ways
  // to pay it (no default); "top" is unavailable, with the missing sum, when the balance cannot cover amount + fee.
  async function quote(uid, input) {
    await countLookup(uid);
    const found = await inspect((ref) => ref.get(), uid, input);
    const balance = Number(found.sender[found.rule.balanceKey]) || 0;
    // The displayed balance may be older than the real one by up to a minute of mining; "create" checks it again.
    const mined = engine.settleMining(engine.normalizeState(found.sender, Date.now()), Date.now()).state;
    const available = Math.max(balance, mined[found.rule.balanceKey]);
    if (found.amount > available) fail("failed-precondition", "Недостатньо коштів.");
    const answer = { nickname: found.nickname, amount: found.amount, fee: found.fee };
    if (found.fee > 0) return { ...answer, options: rules.options(input.currency, found.amount, found.fee, available) };
    return { ...answer, debit: found.amount, receive: found.amount };
  }

  async function create(uid, input) {
    const opId = String(input.opId || "");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(opId)) fail("invalid-argument", "Відсутній ідентифікатор операції.");
    const id = uid + "_" + opId;
    await countLookup(uid);
    return db.runTransaction(async (transaction) => {
      const get = (ref) => transaction.get(ref);
      const existing = await get(transferRef(id));
      if (existing.exists) {
        const sender = await get(player(uid));
        return { id, status: existing.data().status, executeAt: existing.data().executeAt, debit: debitOf(existing.data()), state: engine.normalizeState(sender.data(), Date.now()) };
      }
      const found = await inspect(get, uid, input);
      if (found.limits.pending) fail("failed-precondition", "Попередній переказ ще виконується.");
      // The browser only repeats the fee it was shown (a check that the player saw it) and the chosen mode;
      // the sums are computed here again.
      if (Number(input.fee) !== found.fee) fail("aborted", "Комісія змінилася. Перевір переказ ще раз.");
      const { mode, debit, receive } = rules.settle(input.currency, found.amount, found.fee, input.feeMode);
      const nowMs = Date.now();
      const state = engine.settleMining(engine.normalizeState(found.sender, nowMs), nowMs).state;
      const key = found.rule.balanceKey;
      if (debit > state[key]) {
        fail("failed-precondition", mode === "top" ? "Недостатньо коштів, щоб сплатити комісію поверх суми." : "Недостатньо коштів.");
      }
      state[key] = rules.addBalance(input.currency, state[key], -debit);
      const executeAt = nowMs + rules.HOLD_MS;
      transaction.set(player(uid), { ...state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
      transaction.set(transferRef(id), {
        from: uid, to: found.to, currency: input.currency, amount: found.amount, fee: found.fee, feeMode: mode, debit, receive,
        day: found.day, status: "pending", createdAt: nowMs, executeAt
      });
      const sameDay = found.limits.day === found.day;
      const totals = {};
      for (const currency of Object.keys(rules.RULES)) totals[currency] = sameDay ? Number(found.limits[currency]) || 0 : 0;
      totals[input.currency] = rules.addBalance(input.currency, totals[input.currency], found.amount);
      transaction.set(limitsRef(uid), { ...totals, day: found.day, pending: id }, { merge: true });
      return { id, status: "pending", executeAt, debit, state };
    });
  }

  // Finishes a pending transfer: "done" pays the recipient, "cancelled" returns the money. A finished one is left as is.
  async function finish(id, wanted, byUid) {
    return db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(transferRef(id));
      if (!snapshot.exists || (byUid && snapshot.data().from !== byUid)) fail("not-found", "Переказ не знайдено.");
      const item = snapshot.data();
      const [sender, recipient, recipientAccount, limits] = await Promise.all([
        transaction.get(player(item.from)), transaction.get(player(item.to)),
        transaction.get(account(item.to, item.currency)), transaction.get(limitsRef(item.from))
      ]);
      const key = rules.RULES[item.currency].balanceKey;
      const senderState = sender.exists ? engine.normalizeState(sender.data(), Date.now()) : null;
      if (item.status !== "pending") return { id, status: item.status, state: senderState };
      if (wanted === "cancelled" && Date.now() > item.executeAt + rules.GRACE_MS) {
        fail("failed-precondition", "Час для скасування минув.");
      }
      const status = wanted === "done" && recipient.exists && recipientAccount.exists ? "done" : "cancelled";
      if (status === "done") {
        transaction.set(player(item.to), { [key]: rules.addBalance(item.currency, recipient.data()[key], item.receive), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      } else if (senderState) {
        senderState[key] = rules.addBalance(item.currency, senderState[key], debitOf(item));
        transaction.set(player(item.from), { [key]: senderState[key], updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
      const stored = limits.exists ? limits.data() : {};
      const change = {};
      if (stored.pending === id) change.pending = null;
      if (status === "cancelled" && stored.day === item.day) {
        change[item.currency] = Math.max(0, rules.addBalance(item.currency, stored[item.currency], -item.amount));
      }
      transaction.set(limitsRef(item.from), change, { merge: true });
      transaction.set(transferRef(id), { status, doneAt: Date.now() }, { merge: true });
      return { id, status, state: senderState };
    });
  }

  // The scheduled sweep: completes transfers whose sender closed the game during the 10 s.
  async function settleDue() {
    const snapshot = await db.collection("transfers").where("status", "==", "pending").get();
    let settled = 0;
    for (const doc of snapshot.docs) {
      if (doc.data().executeAt + rules.GRACE_MS > Date.now()) continue;
      try {
        await finish(doc.id, "done");
        settled += 1;
      } catch (error) {
        console.error("transfer not settled:", doc.id.length, error && error.code);
      }
    }
    return settled;
  }

  // Completed transfers of this player, newest first. A counterparty without a save (deleted account) is left out.
  // The browser never receives UIDs or the fee: an outgoing row shows what left the sender, an incoming one what came.
  // Reads at most HISTORY_SIZE transfers per side, whatever the player's total: the composite indexes in
  // firestore.indexes.json (from|to + status + createdAt). Until they are built (right after the first deploy) Firestore
  // refuses such a query; then the old full read is used, so the history keeps working.
  const rows = (list) => list.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  async function recentDone(uid) {
    const transfers = db.collection("transfers");
    try {
      const lists = await Promise.all(["from", "to"].map((field) => transfers.where(field, "==", uid).where("status", "==", "done")
        .orderBy("createdAt", "desc").limit(HISTORY_SIZE).get()));
      return lists.flatMap(rows);
    } catch (error) {
      if (!(error && (error.code === 9 || error.code === "failed-precondition"))) throw error;
      console.warn("transfer history: index not ready, reading every transfer of the player");
      const lists = await Promise.all(["from", "to"].map((field) => transfers.where(field, "==", uid).get()));
      return lists.flatMap(rows).filter((item) => item.status === "done");
    }
  }

  async function history(uid) {
    const [recent, waitingList] = await Promise.all([
      recentDone(uid),
      db.collection("transfers").where("from", "==", uid).where("status", "==", "pending").get() // equality only: no index
    ]);
    const done = recent.sort((a, b) => b.createdAt - a.createdAt).slice(0, HISTORY_SIZE);
    const names = new Map();
    for (const item of done) {
      const other = item.from === uid ? item.to : item.from;
      if (!names.has(other)) {
        const snapshot = await player(other).get();
        names.set(other, snapshot.exists ? nameOf(snapshot.data()) : null);
      }
    }
    const items = done.map((item) => {
      const outgoing = item.from === uid;
      return { outgoing, currency: item.currency, amount: outgoing ? debitOf(item) : item.receive, nickname: names.get(outgoing ? item.to : item.from), at: item.createdAt };
    }).filter((item) => item.nickname !== null);
    const waiting = rows(waitingList)[0];
    return { items, pending: waiting ? { id: waiting.id, currency: waiting.currency, amount: debitOf(waiting), executeAt: waiting.executeAt } : null };
  }

  return { quote, create, finish, settleDue, history };
}

module.exports = { createService };
