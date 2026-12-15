"use strict";
/*
 * CRYP BANK transfers: Firestore side (db and FieldValue are passed in). Collections, closed to the browser by the
 * default "deny" of firestore.rules:
 *  - transfers/{senderUid}_{opId}: { from, to, currency, amount, fee, receive, day, status, createdAt, executeAt, doneAt,
 *    feeFromCard?, charged? }
 *    feeFromCard: the sender paid the fee from the card on top of the amount, so receive = amount and charged =
 *    amount + fee is what left the card (and what a cancel returns). Without it charged = amount.
 *    status: pending -> done | cancelled. The fixed id makes a repeated "create" harmless.
 *  - transferLimits/{uid}: { day, uah, cryp, blue, pending, windowStart, lookups }
 *  A transfer that pays a money request (lib/request-service.js) carries requestId: "create" moves the request to
 *  "paying", "done" to "paid", "cancelled" back to "open" (or to "expired" when its 24 h are over).
 * Money leaves the sender at "create" and reaches the recipient (or returns) exactly once, in a transaction.
 */
const engine = require("./engine.js");
const bank = require("./bank.js");
const rules = require("./transfers.js");
const bitcStore = require("./bitc-store.js");

const fail = (code, message) => { throw new engine.GameError(code, message); };
const HISTORY_SIZE = 30;

function createService(db, FieldValue) {
  const bitc = bitcStore.storeFor(db, FieldValue);
  const player = (uid) => db.collection("players").doc(uid);
  const account = (uid, currency) => db.collection("bankAccounts").doc(bank.accountId(uid, currency));
  const limitsRef = (uid) => db.collection("transferLimits").doc(uid);
  const transferRef = (id) => db.collection("transfers").doc(id);
  const requestRef = (id) => db.collection("moneyRequests").doc(id);
  const inboxRef = (uid) => db.collection("bankInbox").doc(uid);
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
    // The state as of now: mining credited, bills closed, overdue ones turned into debt.
    const nowMs = Date.now();
    const state = engine.settleMining(engine.normalizeState(sender.data(), nowMs), nowMs).state;
    const day = rules.dayKey(nowMs);
    const stored = limits.exists ? limits.data() : {};
    const used = rules.usedToday(stored, input.currency, day);
    const priced = rules.price(input.currency, input.amount, used, engine.hasDebt(state));
    return { rule, to, state, nowMs, nickname: nameOf(recipient.data()), day, used, limits: stored, ...priced };
  }

  // Paying a money request: the currency, the amount and the asker's card come from the request, never from the browser.
  // Reads only; `get` is transaction.get or ref.get().
  async function fromRequest(get, uid, input) {
    if (!input.requestId) return { input, request: null };
    const id = String(input.requestId);
    const snapshot = await get(requestRef(id));
    if (!snapshot.exists || snapshot.data().to !== uid) fail("not-found", "Запит не знайдено.");
    const request = snapshot.data();
    if (request.status === "paying") fail("failed-precondition", "Запит уже оплачується.");
    if (request.status !== "open") fail("failed-precondition", "Запит уже закрито.");
    if (request.expiresAt <= Date.now()) fail("failed-precondition", "Термін дії запиту минув.");
    const target = await get(account(request.from, request.currency));
    if (!target.exists) fail("failed-precondition", "Гравець закрив картку, на яку просив кошти.");
    return {
      input: { ...input, currency: request.currency, amount: request.amount, cardNumber: target.data().cardNumber },
      request: { id, ...request }
    };
  }

  async function quote(uid, original) {
    await countLookup(uid);
    const { input } = await fromRequest((ref) => ref.get(), uid, original);
    const found = await inspect((ref) => ref.get(), uid, input);
    // Settled up to now (the displayed balance may be older by up to a minute of mining); "create" checks it again.
    const available = found.state[found.rule.balanceKey];
    if (found.amount > available) fail("failed-precondition", "Недостатньо коштів.");
    // Whether the card can pay the fee on top of the amount; "create" decides again on the real balance.
    const feeFromCardPossible = found.fee > 0 && rules.addBalance(input.currency, found.amount, found.fee) <= available;
    return { nickname: found.nickname, amount: found.amount, fee: found.fee, receive: found.receive, feeFromCardPossible, debtFee: found.debtFee };
  }

  async function create(uid, original) {
    const opId = String(original.opId || "");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(opId)) fail("invalid-argument", "Відсутній ідентифікатор операції.");
    const id = uid + "_" + opId;
    await countLookup(uid);
    const secret = await bitcSecretFor(original);
    return db.runTransaction(async (transaction) => {
      const get = (ref) => transaction.get(ref);
      const existing = await get(transferRef(id));
      if (existing.exists) {
        const sender = await get(player(uid));
        const done = existing.data();
        return { id, status: done.status, executeAt: done.executeAt, state: engine.normalizeState(sender.data(), Date.now()), feeFromCard: done.feeFromCard === true, receive: done.receive };
      }
      const { input, request } = await fromRequest(get, uid, original);
      const found = await inspect(get, uid, input);
      if (request && found.to !== request.from) fail("failed-precondition", "Запит не знайдено.");
      if (found.limits.pending) fail("failed-precondition", "Попередній переказ ще виконується.");
      if (Number(input.fee) !== found.fee) fail("aborted", "Комісія змінилася. Перевір переказ ще раз.");
      const { state, nowMs } = found;
      const key = found.rule.balanceKey;
      if (found.amount > state[key]) fail("failed-precondition", "Недостатньо коштів.");
      // A Bitc transfer is an event that counts the sender's mined Bitc into S (the money only moves between players).
      const market = input.currency === "bitc" && secret ? await bitc.read(get, nowMs, secret) : null;
      // The fee is paid from the card only when asked and only when the card holds amount + fee; otherwise, as before,
      // it is taken from the amount. Never split between the two.
      const withFee = rules.addBalance(input.currency, found.amount, found.fee);
      const feeFromCard = original.feeFromCard === true && found.fee > 0 && withFee <= state[key];
      const charged = feeFromCard ? withFee : found.amount;
      const receive = feeFromCard ? found.amount : found.receive;
      state[key] = rules.addBalance(input.currency, state[key], -charged);
      if (market) {
        bitcStore.settlePlayer(market, state);
        bitc.write(transaction, market);
      }
      const executeAt = nowMs + rules.HOLD_MS;
      transaction.set(player(uid), { ...state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
      transaction.set(transferRef(id), {
        from: uid, to: found.to, currency: input.currency, amount: found.amount, fee: found.fee, receive, charged,
        ...(feeFromCard ? { feeFromCard: true } : {}), day: found.day, status: "pending", createdAt: nowMs, executeAt, ...(request ? { requestId: request.id } : {})
      });
      if (request) transaction.set(requestRef(request.id), { status: "paying", transferId: id }, { merge: true });
      const sameDay = found.limits.day === found.day;
      const totals = {};
      for (const currency of Object.keys(rules.RULES)) totals[currency] = sameDay ? Number(found.limits[currency]) || 0 : 0;
      totals[input.currency] = rules.addBalance(input.currency, totals[input.currency], found.amount);
      transaction.set(limitsRef(uid), { ...totals, day: found.day, pending: id }, { merge: true });
      return { id, status: "pending", executeAt, state, feeFromCard, receive };
    });
  }

  // The noise key, needed only by Bitc transfers (read before the transaction: it may have to create the key).
  // A money request names its currency in the request, so a request payment loads the key too.
  async function bitcSecretFor(input) {
    return input && (input.currency === "bitc" || input.requestId) ? bitc.key() : null;
  }

  // Finishes a pending transfer: "done" pays the recipient, "cancelled" returns the money. A finished one is left as is.
  async function finish(id, wanted, byUid) {
    const peek = await transferRef(id).get();
    const secret = peek.exists && peek.data().currency === "bitc" ? await bitc.key() : null;
    return db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(transferRef(id));
      if (!snapshot.exists || (byUid && snapshot.data().from !== byUid)) fail("not-found", "Переказ не знайдено.");
      const item = snapshot.data();
      const [sender, recipient, recipientAccount, limits, requestDoc, market] = await Promise.all([
        transaction.get(player(item.from)), transaction.get(player(item.to)),
        transaction.get(account(item.to, item.currency)), transaction.get(limitsRef(item.from)),
        item.requestId ? transaction.get(requestRef(item.requestId)) : null,
        item.currency === "bitc" && secret && item.status === "pending" ? bitc.read((target) => transaction.get(target), Date.now(), secret) : null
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
        // The fee (the debt penalty) leaves the game: what left the sender minus what the recipient got.
        const charged = typeof item.charged === "number" ? item.charged : item.amount;
        const leaves = Math.max(0, charged - item.receive);
        if (market && leaves > 0) {
          bitcStore.settlePlayer(market, { bitcUnsettled: 0 }, -leaves);
          bitc.write(transaction, market);
        }
      } else if (senderState) {
        // charged is missing on transfers created before the fee could be paid from the card: they took the amount.
        const charged = typeof item.charged === "number" ? item.charged : item.amount;
        senderState[key] = rules.addBalance(item.currency, senderState[key], charged);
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
      if (requestDoc && requestDoc.exists && requestDoc.data().status === "paying" && requestDoc.data().transferId === id) {
        const nowMs = Date.now();
        const request = requestDoc.data();
        let change;
        if (status === "done") change = { status: "paid", closedAt: nowMs };
        else if (request.expiresAt > nowMs) change = { status: "open", transferId: null };
        else change = { status: "expired", closedAt: nowMs, notice: true };
        transaction.set(requestRef(item.requestId), change, { merge: true });
        transaction.set(inboxRef(request.from), { at: nowMs }, { merge: true });
      }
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
  // The browser never receives UIDs or the fee.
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
      return { outgoing, currency: item.currency, amount: outgoing ? item.amount : item.receive, nickname: names.get(outgoing ? item.to : item.from), at: item.createdAt };
    }).filter((item) => item.nickname !== null);
    const waiting = rows(waitingList)[0];
    return { items, pending: waiting ? { id: waiting.id, currency: waiting.currency, amount: waiting.amount, executeAt: waiting.executeAt } : null };
  }

  // Saved recipients ("контакти"): bankContacts/{uid} = { list: [{ cardNumber, currency, alias }] }, closed to the browser.
  // The card number and the nickname the player gave it (alias) are stored; the owner is read from the card again on
  // every list, so a card that no longer exists drops out. The limit is per card (currency account).
  // Each card keeps contacts of its own currency only: addContact names the open card's currency and a card of another
  // currency is refused. Nicknames need not be unique: one player has a card per currency, and two saved cards may
  // carry the same nickname; a contact is identified by its card number.
  const ALIAS_MAX = 20;
  const contactsRef = (uid) => db.collection("bankContacts").doc(uid);

  async function contactItems(uid) {
    const snapshot = await contactsRef(uid).get();
    const saved = snapshot.exists && Array.isArray(snapshot.data().list) ? snapshot.data().list : [];
    const items = await Promise.all(saved.map(async (entry) => {
      const card = await db.collection("cardNumbers").doc(entry.cardNumber).get();
      if (!card.exists || card.data().currency !== entry.currency || card.data().uid === uid) return null;
      const recipient = await player(card.data().uid).get();
      if (!recipient.exists) return null;
      return { cardNumber: entry.cardNumber, currency: entry.currency, nickname: String(entry.alias || "").trim() || nameOf(recipient.data()) };
    }));
    return items.filter(Boolean);
  }

  async function contacts(uid) {
    return { items: await contactItems(uid) };
  }

  async function addContact(uid, input) {
    await countLookup(uid);
    const cardNumber = String(input.cardNumber || "").replace(/\s+/g, "");
    if (!bank.isValidCardNumber(cardNumber)) fail("invalid-argument", "Перевір номер картки (16 цифр).");
    const forCurrency = String(input.currency || "");
    if (!rules.RULES[forCurrency]) fail("invalid-argument", "Невідома валюта картки.");
    const alias = String(input.alias || "").replace(/\s+/g, " ").trim();
    if (alias.length > ALIAS_MAX) fail("invalid-argument", "Нікнейм у контактах — до " + ALIAS_MAX + " символів.");
    const card = await db.collection("cardNumbers").doc(cardNumber).get();
    if (!card.exists) fail("not-found", "Картку з таким номером не знайдено.");
    const { uid: to, currency } = card.data();
    if (to === uid) fail("failed-precondition", "Не можна додати власну картку.");
    if (currency !== forCurrency) fail("failed-precondition", "Це картка " + (rules.RULES[currency] ? rules.RULES[currency].label : "іншої валюти") + ". У контакти картки " + rules.RULES[forCurrency].label + " можна додати лише картку " + rules.RULES[forCurrency].label + ".");
    const recipient = await player(to).get();
    if (!recipient.exists) fail("not-found", "Картку з таким номером не знайдено.");
    const name = alias || nameOf(recipient.data());
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(contactsRef(uid));
      const list = snapshot.exists && Array.isArray(snapshot.data().list) ? [...snapshot.data().list] : [];
      const index = list.findIndex((entry) => entry.cardNumber === cardNumber);
      if (index >= 0) {
        list[index] = { ...list[index], alias: name };
      } else {
        const onThisCard = list.filter((entry) => entry.currency === currency).length;
        if (onThisCard >= rules.MAX_CONTACTS_PER_CARD) fail("failed-precondition", "На цій картці вже " + rules.MAX_CONTACTS_PER_CARD + " контактів. Видали когось, щоб додати нового.");
        list.push({ cardNumber, currency, alias: name });
      }
      transaction.set(contactsRef(uid), { list });
    });
    return contacts(uid);
  }

  async function removeContact(uid, cardNumber) {
    const number = String(cardNumber || "").replace(/\s+/g, "");
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(contactsRef(uid));
      const list = snapshot.exists && Array.isArray(snapshot.data().list) ? snapshot.data().list : [];
      transaction.set(contactsRef(uid), { list: list.filter((entry) => entry.cardNumber !== number) });
    });
    return contacts(uid);
  }

  return { quote, create, finish, settleDue, history, contacts, addContact, removeContact, countLookup };
}

module.exports = { createService };
