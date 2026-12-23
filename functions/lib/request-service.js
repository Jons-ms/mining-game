"use strict";
/*
 * CRYP BANK money requests: Firestore side (rules in lib/requests.js). Collections, closed to the browser by
 * firestore.rules:
 *  - moneyRequests/{id}: { from (asker), to (payer), currency, amount, comment, status, createdAt, expiresAt, closedAt,
 *    transferId, notice }. status: open -> paying -> paid; open -> declined | cancelled | expired. `notice: true` marks a
 *    declined or expired request the asker has not seen yet ("Термін дії запиту минув").
 *  - bankBlocks/{uid}: { list: [{ uid, nickname, at }] }: players whose requests `uid` does not accept.
 *  - bankInbox/{uid}: { at }: when something changed for `uid` (a new request, an expired or declined one). The heartbeat
 *    returns it, so the browser asks for the list only when it changed.
 * Paying is an ordinary transfer (lib/transfer-service.js, input.requestId), so the transfer limits, the fee and the 10 s
 * to cancel are the same.
 */
const engine = require("./engine.js");
const bank = require("./bank.js");
const transfers = require("./transfers.js");
const rules = require("./requests.js");

const fail = (code, message) => { throw new engine.GameError(code, message); };

function createService(db, FieldValue, { countLookup }) {
  const player = (uid) => db.collection("players").doc(uid);
  const account = (uid, currency) => db.collection("bankAccounts").doc(bank.accountId(uid, currency));
  const requestRef = (id) => db.collection("moneyRequests").doc(id);
  const blocksRef = (uid) => db.collection("bankBlocks").doc(uid);
  const inboxRef = (uid) => db.collection("bankInbox").doc(uid);
  const nameOf = (data) => String((data && data.playerName) || "Гравець").slice(0, 20);
  const query = (field, uid, status) => db.collection("moneyRequests").where(field, "==", uid).where("status", "==", status);
  const bump = (transaction, uid, nowMs) => transaction.set(inboxRef(uid), { at: nowMs }, { merge: true });
  const rows = (snapshots) => snapshots.flatMap((snapshot) => snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })));

  // Requests of `uid` on one side ("from" = asked by uid, "to" = asked of uid) with the given statuses.
  async function listOf(get, field, uid, statuses) {
    return rows(await Promise.all(statuses.map((status) => get(query(field, uid, status)))));
  }

  // The asked player: by nickname, or by card number (typed, or from a saved contact). Reads only.
  async function resolveTarget(get, uid, input, currency) {
    const label = transfers.RULES[currency].label;
    let to;
    if (input.nickname !== undefined && input.nickname !== null && String(input.nickname).trim()) {
      const nickname = String(input.nickname).trim().slice(0, 20);
      const holder = await get(db.collection("playerNames").doc(rules.nameKey(nickname)));
      if (!holder.exists) fail("not-found", "Гравця з таким нікнеймом не знайдено.");
      to = holder.data().uid;
      if (to === uid) fail("failed-precondition", "Не можна просити кошти в себе.");
      const target = await get(account(to, currency));
      if (!target.exists) fail("failed-precondition", `У гравця ${nickname} немає картки ${label}.`);
    } else {
      const cardNumber = String(input.cardNumber || "").replace(/\s+/g, "");
      if (!bank.isValidCardNumber(cardNumber)) fail("invalid-argument", "Перевір номер картки (16 цифр).");
      const card = await get(db.collection("cardNumbers").doc(cardNumber));
      if (!card.exists) fail("not-found", "Картку з таким номером не знайдено.");
      if (card.data().bank === "lab") fail("failed-precondition", "Це картка Сховища. Попросити кошти можна лише на картку звичайного Банку.");
      to = card.data().uid;
      if (to === uid) fail("failed-precondition", "Не можна просити кошти в себе.");
      if (card.data().currency !== currency) fail("failed-precondition", `Ця картка в іншій валюті. Потрібна картка ${label}.`);
    }
    const target = await get(player(to));
    if (!target.exists) fail("not-found", "Гравця не знайдено.");
    return { to, nickname: nameOf(target.data()) };
  }

  // Everything a new request needs, checked; reads only.
  async function inspect(get, uid, input) {
    const currency = String(input.currency || "");
    transfers.ruleOf(currency);
    const amount = rules.checkAmount(currency, input.amount);
    const comment = rules.cleanComment(input.comment);
    const own = await get(account(uid, currency));
    if (!own.exists) fail("failed-precondition", "Спершу відкрий рахунок у цій валюті.");
    const target = await resolveTarget(get, uid, input, currency);
    const blocks = await get(blocksRef(target.to));
    const list = blocks.exists && Array.isArray(blocks.data().list) ? blocks.data().list : [];
    if (list.some((entry) => entry.uid === uid)) fail("permission-denied", "Цей гравець не приймає від тебе запитів.");
    return { currency, amount, comment, ...target };
  }

  // The confirmation step: whom the request goes to. Nothing is written but the lookup counter.
  async function check(uid, input) {
    await countLookup(uid);
    const found = await inspect((ref) => ref.get(), uid, input);
    return { nickname: found.nickname, currency: found.currency, amount: found.amount, comment: found.comment, ttlMs: rules.TTL_MS };
  }

  async function create(uid, input) {
    const opId = String(input.opId || "");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(opId)) fail("invalid-argument", "Відсутній ідентифікатор операції.");
    const id = rules.requestId(uid, opId);
    await countLookup(uid);
    await db.runTransaction(async (transaction) => {
      const get = (ref) => transaction.get(ref);
      const existing = await get(requestRef(id));
      if (existing.exists) return;
      const found = await inspect(get, uid, input);
      const nowMs = Date.now();
      rules.checkLimits(await listOf(get, "from", uid, rules.ACTIVE), found.to, nowMs);
      transaction.set(requestRef(id), {
        from: uid, to: found.to, currency: found.currency, amount: found.amount, comment: found.comment,
        status: "open", createdAt: nowMs, expiresAt: nowMs + rules.TTL_MS, notice: false
      });
      bump(transaction, found.to, nowMs);
    });
    return { id, ...(await list(uid)) };
  }

  // Marks one open request as expired (if it still is open and due) and tells the asker.
  async function expire(id) {
    return db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(requestRef(id));
      if (!snapshot.exists) return false;
      const item = snapshot.data();
      const nowMs = Date.now();
      if (!rules.isDue(item, nowMs)) return false;
      transaction.set(requestRef(id), { status: "expired", closedAt: nowMs, notice: true }, { merge: true });
      bump(transaction, item.from, nowMs);
      return true;
    });
  }

  // The scheduled sweep (market clock, every minute): expires requests past their 24 h.
  async function expireDue() {
    const snapshot = await db.collection("moneyRequests").where("status", "==", "open").get();
    let expired = 0;
    for (const doc of snapshot.docs) {
      if (!rules.isDue(doc.data(), Date.now())) continue;
      try {
        if (await expire(doc.id)) expired += 1;
      } catch (error) {
        console.error("request not expired:", doc.id.length, error && error.code);
      }
    }
    return expired;
  }

  // What the browser shows: requests to me, my requests, and notices about my declined / expired requests. No UIDs.
  async function list(uid) {
    const get = (ref) => ref.get();
    let [incoming, outgoing] = await Promise.all([listOf(get, "to", uid, rules.ACTIVE), listOf(get, "from", uid, rules.ACTIVE)]);
    // Expire what the sweep has not reached yet, so the lists never show a request past its time.
    const due = incoming.concat(outgoing).filter((item) => rules.isDue(item, Date.now()));
    if (due.length) {
      for (const item of due) await expire(item.id);
      [incoming, outgoing] = await Promise.all([listOf(get, "to", uid, rules.ACTIVE), listOf(get, "from", uid, rules.ACTIVE)]);
    }
    const notices = rows(await Promise.all(["declined", "expired"].map((status) => query("from", uid, status).where("notice", "==", true).get())));
    const names = new Map();
    const nameFor = async (other) => {
      if (!names.has(other)) {
        const snapshot = await player(other).get();
        names.set(other, snapshot.exists ? nameOf(snapshot.data()) : null);
      }
      return names.get(other);
    };
    const view = async (item, other, extra = {}) => {
      const nickname = await nameFor(other);
      if (nickname === null) return null;
      return {
        id: item.id, nickname, currency: item.currency, amount: item.amount, comment: item.comment || "",
        status: item.status, createdAt: item.createdAt, expiresAt: item.expiresAt, ...extra
      };
    };
    const byTime = (a, b) => b.createdAt - a.createdAt;
    const shown = async (items, side) => (await Promise.all(items.map((item) => view(item, item[side])))).filter(Boolean).sort(byTime);
    const inbox = await inboxRef(uid).get();
    return {
      incoming: await shown(incoming, "from"),
      outgoing: await shown(outgoing, "to"),
      notices: await shown(notices, "to"),
      limits: { total: rules.MAX_ACTIVE, perPlayer: rules.MAX_PER_TARGET, commentMax: rules.COMMENT_MAX, ttlMs: rules.TTL_MS },
      inboxAt: inbox.exists ? Number(inbox.data().at) || 0 : 0
    };
  }

  // One request read in a transaction, checked to belong to `uid` on the given side.
  async function own(transaction, uid, id, side) {
    const snapshot = await transaction.get(requestRef(String(id || "")));
    if (!snapshot.exists || snapshot.data()[side] !== uid) fail("not-found", "Запит не знайдено.");
    return snapshot.data();
  }

  function stillOpen(item, nowMs) {
    if (item.status === "paying") fail("failed-precondition", "Запит уже оплачується.");
    if (item.status !== "open") fail("failed-precondition", "Запит уже закрито.");
    if (item.expiresAt <= nowMs) fail("failed-precondition", "Термін дії запиту минув.");
  }

  // The asker withdraws a request.
  async function cancel(uid, id) {
    await db.runTransaction(async (transaction) => {
      const item = await own(transaction, uid, id, "from");
      const nowMs = Date.now();
      stillOpen(item, nowMs);
      transaction.set(requestRef(id), { status: "cancelled", closedAt: nowMs }, { merge: true });
      bump(transaction, item.to, nowMs);
    });
    return list(uid);
  }

  // The payer declines a request; the asker gets a notice.
  async function decline(uid, id) {
    await db.runTransaction(async (transaction) => {
      const item = await own(transaction, uid, id, "to");
      const nowMs = Date.now();
      stillOpen(item, nowMs);
      transaction.set(requestRef(id), { status: "declined", closedAt: nowMs, notice: true }, { merge: true });
      bump(transaction, item.from, nowMs);
    });
    return list(uid);
  }

  // The asker has seen a notice (declined / expired): it is no longer shown.
  async function dismiss(uid, id) {
    await db.runTransaction(async (transaction) => {
      const item = await own(transaction, uid, id, "from");
      if (item.notice) transaction.set(requestRef(id), { notice: false }, { merge: true });
    });
    return list(uid);
  }

  // The payer blocks the asker of a request: that request and every other open one from that player are declined, and
  // the player can no longer send requests to the payer (until unblocked in the bank settings).
  async function block(uid, id) {
    await db.runTransaction(async (transaction) => {
      const item = await own(transaction, uid, id, "to");
      const asker = item.from;
      const [blocks, askerDoc, open] = await Promise.all([
        transaction.get(blocksRef(uid)), transaction.get(player(asker)),
        transaction.get(query("from", asker, "open").where("to", "==", uid))
      ]);
      const listNow = blocks.exists && Array.isArray(blocks.data().list) ? [...blocks.data().list] : [];
      const nowMs = Date.now();
      if (!listNow.some((entry) => entry.uid === asker)) {
        if (listNow.length >= rules.MAX_BLOCKS) fail("resource-exhausted", `Можна заблокувати до ${rules.MAX_BLOCKS} гравців. Розблокуй когось у налаштуваннях банку.`);
        listNow.push({ uid: asker, nickname: askerDoc.exists ? nameOf(askerDoc.data()) : "Гравець", at: nowMs });
        transaction.set(blocksRef(uid), { list: listNow });
      }
      let declined = 0;
      for (const doc of open.docs) {
        transaction.set(requestRef(doc.id), { status: "declined", closedAt: nowMs, notice: true }, { merge: true });
        declined += 1;
      }
      if (declined) bump(transaction, asker, nowMs);
    });
    return list(uid);
  }

  // Blocked players for the bank settings: an opaque key (never the UID), the current nickname, when blocked.
  async function blocks(uid) {
    const snapshot = await blocksRef(uid).get();
    const saved = snapshot.exists && Array.isArray(snapshot.data().list) ? snapshot.data().list : [];
    const items = await Promise.all(saved.map(async (entry) => {
      const other = await player(entry.uid).get();
      return { key: rules.blockKey(uid, entry.uid), nickname: other.exists ? nameOf(other.data()) : String(entry.nickname || "Гравець"), at: entry.at };
    }));
    return { items: items.sort((a, b) => b.at - a.at), limit: rules.MAX_BLOCKS };
  }

  async function unblock(uid, key) {
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(blocksRef(uid));
      const saved = snapshot.exists && Array.isArray(snapshot.data().list) ? snapshot.data().list : [];
      const kept = saved.filter((entry) => rules.blockKey(uid, entry.uid) !== String(key || ""));
      if (kept.length !== saved.length) transaction.set(blocksRef(uid), { list: kept });
    });
    return blocks(uid);
  }

  return { check, create, list, cancel, decline, dismiss, block, blocks, unblock, expire, expireDue };
}

module.exports = { createService };
