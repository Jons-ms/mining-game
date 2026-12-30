"use strict";
/*
 * CRYP BANK transfers: Firestore side (db and FieldValue are passed in). Collections, closed to the browser by the
 * default "deny" of firestore.rules:
 *  - transfers/{senderUid}_{opId}: { from, to, currency, amount, fee, receive, day, status, createdAt, executeAt, doneAt,
 *    feeFromCard?, charged?, comment? }
 *    feeFromCard: the sender paid the fee from the card on top of the amount, so receive = amount and charged =
 *    amount + fee is what left the card (and what a cancel returns). Without it charged = amount.
 *    comment: the sender's words, up to 40 characters; both sides see it in the history (absent: none).
 *    status: pending -> done | cancelled. The fixed id makes a repeated "create" harmless.
 *    fromBank / toBank: "lab" when that side is the vault, the bank of the laboratory (absent: the ordinary bank).
 *  - transferLimits/{uid}: { day, uah, cryp, blue, pending, windowStart, lookups }
 *  A transfer that pays a money request (lib/request-service.js) carries requestId: "create" moves the request to
 *  "paying", "done" to "paid", "cancelled" back to "open" (or to "expired" when its 24 h are over).
 * Money leaves the sender at "create" and reaches the recipient (or returns) exactly once, in a transaction.
 *
 * Two banks, one registry of card numbers (cardNumbers/{number}, bank: "lab" for the vault). The owner's rules:
 *  - ordinary bank -> another player: the daily limits; above 50 000 UAH a fee of 5 %, or 10 % into a vault;
 *  - ordinary bank -> own vault: at once; UAH have a limit of their own (100 000 a day, then 5 %, labs/{uid}.topUp), coins
 *    share the daily limit of the transfers to other players. The farm's debt does not touch it (docs/lab/RULES.md, section 9);
 *  - vault -> anywhere: no limits (only Bitc: 20 a day, the own bank included, counted in labs/{uid}.sentBitc), no fee (25 % while the laboratory has a debt); to the own bank at once.
 * Everything else waits 10 s, when the sender may cancel.
 *
 * The coins of the players (currency "coin:m3") go only from vault to vault, whole ones, and only by whoever has bought them: the creator
 * sells them on the market. Who has how many is in labCoins/main (lib/lab-coins.js), so they have a way of their own here: createCoins
 * and finishCoins. Neither side's laboratory is written.
 */
const engine = require("./engine.js");
const bank = require("./bank.js");
const rules = require("./transfers.js");
const labService = require("./lab-service.js");
const labEngine = require("./lab-engine.js");
const coins = require("./lab-coins.js");
const treasury = require("./treasury.js");
const treasuryStore = require("./treasury-store.js");

const fail = (code, message) => { throw new engine.GameError(code, message); };
const HISTORY_SIZE = 30;
const LAB = "lab", BANK = "bank";
const sideOf = (value) => (value === LAB ? LAB : BANK);

function createService(db, FieldValue) {
  const player = (uid) => db.collection("players").doc(uid);
  const account = (uid, currency) => db.collection("bankAccounts").doc(bank.accountId(uid, currency));
  const limitsRef = (uid) => db.collection("transferLimits").doc(uid);
  const transferRef = (id) => db.collection("transfers").doc(id);
  const requestRef = (id) => db.collection("moneyRequests").doc(id);
  const inboxRef = (uid) => db.collection("bankInbox").doc(uid);
  const nameOf = (data) => String((data && data.playerName) || "Гравець").slice(0, 20);
  const labs = labService.serviceFor(db, FieldValue);
  const vault = () => treasuryStore.storeFor(db, FieldValue); // the treasury of the game (lib/treasury.js)

  // Which article of the treasury a fee belongs to: the penalty for the light, the fee for topping up the own Vault, or
  // the ordinary fee of a transfer above the daily limit.
  const feeSource = (side, found, currency) => (found.debtFee ? "debtFee" : (side === BANK && found.own && currency === "uah" ? "topUpFee" : "transferFee"));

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

  // Whose card it is: { uid, currency, side, nickname }. Reads only; `get` is transaction.get or ref.get().
  async function cardOf(get, value) {
    const cardNumber = String(value || "").replace(/\s+/g, "");
    if (!bank.isValidCardNumber(cardNumber)) fail("invalid-argument", "Перевір номер картки (16 цифр).");
    const card = await get(db.collection("cardNumbers").doc(cardNumber));
    if (!card.exists) fail("not-found", "Картку з таким номером не знайдено.");
    const { uid, currency, bank: side } = card.data();
    return { uid, currency, side: sideOf(side) };
  }
  async function nicknameOf(get, uid) {
    const recipient = await get(player(uid));
    if (!recipient.exists) fail("not-found", "Картку з таким номером не знайдено.");
    return nameOf(recipient.data());
  }
  function checkCard(card, uid, side, currency) {
    if (card.uid === uid && card.side === side) fail("failed-precondition", side === LAB ? "Це та сама картка, з якої ти переказуєш." : "Не можна переказувати на власну картку.");
    if (card.currency !== currency && [card.currency, currency].some(coins.idOf)) fail("failed-precondition", "Це картка іншої валюти.");
    if (card.currency !== currency) fail("failed-precondition", side === LAB ? `Це картка ${rules.ruleOf(card.currency).label}, а ти переказуєш ${rules.ruleOf(currency).label}.` : "Ця картка в іншій валюті.");
  }

  // Everything that must be true before money moves; `get` is transaction.get. Reads only.
  // `side`: the bank the money leaves. `own`: it goes to the other bank of the same player.
  async function inspect(get, uid, input, side = BANK) {
    const rule = rules.ruleOf(input.currency);
    const [card, ownAccount, sender, limits] = await Promise.all([
      cardOf(get, input.cardNumber), side === BANK ? get(account(uid, input.currency)) : null, get(player(uid)), get(limitsRef(uid))
    ]);
    if (ownAccount && !ownAccount.exists) fail("failed-precondition", "Спершу відкрий рахунок у цій валюті.");
    if (!sender.exists || sender.data().serverManaged !== true) fail("failed-precondition", "Перезавантаж гру.");
    checkCard(card, uid, side, input.currency);
    const own = card.uid === uid;
    const nickname = own ? nameOf(sender.data()) : await nicknameOf(get, card.uid);
    // The state as of now: mining credited, bills closed, overdue ones turned into debt.
    const nowMs = Date.now();
    const state = engine.settleMining(engine.normalizeState(sender.data(), nowMs), nowMs).state;
    const lab = side === LAB || own ? await labs.peek(get, uid, state, nowMs) : null;
    if (!lab && (side === LAB || own)) fail("failed-precondition", "Лабораторію ще не куплено.");
    const day = rules.dayKey(nowMs);
    const stored = limits.exists ? limits.data() : {};
    const used = rules.usedToday(stored, input.currency, day);
    let priced;
    if (side === LAB) {
      // "Усе": the coins go on being mined, so the server says how much there is.
      // Of Bitc never more than the daily limit still lets out.
      const left = rules.vaultLeft(input.currency, lab.sentBitc, day);
      const have = input.all === true ? labEngine.wholeOf(input.currency, lab.vault[input.currency]) : null;
      const all = have === null || left < rules.MIN_AMOUNT ? have : Math.min(have, left);
      if (all !== null && all < rules.MIN_AMOUNT) fail("failed-precondition", "Недостатньо коштів.");
      priced = rules.vaultPrice(input.currency, all === null ? input.amount : all, lab.electricity.debt > 0, left);
    }
    else if (own && input.currency === "uah") {
      const amount = rules.checkAmount("uah", input.amount);
      priced = { amount, ...labEngine.topUpPrice(amount, lab.topUp.day === day ? lab.topUp.uah : 0), debtFee: false };
    } else priced = rules.price(input.currency, input.amount, used, !own && engine.hasDebt(state), card.side === LAB ? rules.OTHER_BANK_FEE_RATE : rules.FEE_RATE);
    return { rule, to: card.uid, toBank: card.side, own, lab, state, nowMs, nickname, day, used, limits: stored, ...priced };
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
    const comment = rules.cleanComment(original.comment);
    await countLookup(uid);
    const { input } = await fromRequest((ref) => ref.get(), uid, original);
    const found = await inspect((ref) => ref.get(), uid, input);
    // Settled up to now (the displayed balance may be older by up to a minute of mining); "create" checks it again.
    const available = found.state[found.rule.balanceKey];
    if (found.amount > available) fail("failed-precondition", "Недостатньо коштів.");
    // Whether the card can pay the fee on top of the amount; "create" decides again on the real balance.
    const feeFromCardPossible = found.fee > 0 && rules.addBalance(input.currency, found.amount, found.fee) <= available;
    return {
      nickname: found.nickname, amount: found.amount, fee: found.fee, receive: found.receive, feeFromCardPossible, debtFee: found.debtFee,
      ...(comment ? { comment } : {}), ...(found.toBank === LAB ? { lab: true } : {}), ...(found.own ? { own: true } : {})
    };
  }

  // The vault: whose card has just been typed. The browser counts the fee itself, "create" checks it.
  async function find(uid, input) {
    await labs.checkAccess(uid);
    await countLookup(uid);
    const get = (ref) => ref.get();
    const card = await cardOf(get, input.cardNumber);
    if (!coins.idOf(input.currency)) rules.ruleOf(input.currency);
    checkCard(card, uid, LAB, input.currency);
    return { nickname: await nicknameOf(get, card.uid), ...(card.side === LAB ? { lab: true } : {}), ...(card.uid === uid ? { own: true } : {}) };
  }

  // What the browser may see of a laboratory; null when there is none.
  const labView = (value) => (value ? labEngine.publicLab(value) : null);

  const opIdOf = (input) => { const opId = String(input.opId || ""); return /^[A-Za-z0-9_-]{8,64}$/.test(opId) ? opId : fail("invalid-argument", "Відсутній ідентифікатор операції."); };

  // Coins of another player go to a card of the same coin. For 10 s they are on the board as `sent`, on neither card.
  async function createCoins(uid, input) {
    await labs.checkAccess(uid);
    const id = uid + "_" + opIdOf(input), which = coins.idOf(input.currency), comment = rules.cleanComment(input.comment);
    await countLookup(uid);
    return db.runTransaction(async (transaction) => {
      const get = (ref) => transaction.get(ref), nowMs = Date.now();
      const [existing, card, sender, limits, drawn] = await Promise.all([get(transferRef(id)), cardOf(get, input.cardNumber), get(player(uid)), get(limitsRef(uid)), get(labs.coinsRef())]);
      if (!sender.exists || sender.data().serverManaged !== true) fail("failed-precondition", "Перезавантаж гру.");
      const lab = await labs.peek(get, uid, engine.normalizeState(sender.data(), nowMs), nowMs), board = labs.coinsOf(drawn);
      if (!lab) fail("failed-precondition", "Лабораторію ще не куплено.");
      const answer = ({ status, executeAt, amount, receive }) => ({ id, status, executeAt, amount, receive, feeFromCard: false, lab: { ...labView(lab), coins: coins.publicBoard(board, uid, nowMs) } });
      if (existing.exists) return answer(existing.data());
      checkCard(card, uid, LAB, input.currency);
      const nickname = await nicknameOf(get, card.uid);
      if (limits.exists && limits.data().pending) fail("failed-precondition", "Попередній переказ ще виконується.");
      const amount = input.all === true ? coins.handOf(board, uid, which).n : input.amount;
      const { fee, receive } = coins.sendPrice(amount, lab.electricity.debt > 0);
      if (Number(input.fee) !== fee) fail("aborted", "Комісія змінилася. Перевір переказ ще раз.");
      coins.send(board, { id, from: uid, to: card.uid, coin: which, n: amount, fee });
      Object.assign(board.names, { [uid]: nameOf(sender.data()), [card.uid]: nickname });
      const item = { from: uid, to: card.uid, currency: input.currency, amount, fee, receive, charged: amount, ...(comment ? { comment } : {}), day: rules.dayKey(nowMs), status: "pending", createdAt: nowMs, executeAt: nowMs + rules.HOLD_MS, fromBank: LAB, toBank: LAB };
      labs.storeCoins(transaction, board);
      transaction.set(transferRef(id), item);
      transaction.set(limitsRef(uid), { pending: id }, { merge: true });
      return answer(item);
    });
  }
  // The second half, inside the transaction of finish(). What the board says is what happens: without the coins there (the batch was closed,
  // an account was deleted) nothing is given and nothing comes back.
  async function finishCoins(transaction, id, item, wanted) {
    const nowMs = Date.now();
    const [sender, stored, limits, drawn] = await Promise.all([transaction.get(player(item.from)), transaction.get(labs.labRef(item.from)), transaction.get(limitsRef(item.from)), transaction.get(labs.coinsRef())]);
    const board = labs.coinsOf(drawn), lab = stored.exists ? labView(labEngine.normalizeLab(stored.data())) : null;
    const answer = (status) => ({ id, status, state: sender.exists ? engine.normalizeState(sender.data(), nowMs) : null, ...(lab ? { lab: { ...lab, coins: coins.publicBoard(board, item.from, nowMs) } } : {}) });
    if (item.status !== "pending") return answer(item.status);
    if (wanted === "cancelled" && nowMs > item.executeAt + rules.GRACE_MS) fail("failed-precondition", "Час для скасування минув.");
    const status = coins.land(board, id, wanted, nowMs);
    labs.storeCoins(transaction, board);
    if (limits.exists && limits.data().pending === id) transaction.set(limitsRef(item.from), { pending: null }, { merge: true });
    transaction.set(transferRef(id), { status, doneAt: nowMs }, { merge: true });
    return answer(status);
  }

  // `side`: the bank the money leaves ("lab": the vault).
  async function create(uid, original, side = BANK) {
    if (side === LAB && coins.idOf(original.currency)) return createCoins(uid, original);
    if (side === LAB) await labs.checkAccess(uid);
    const id = uid + "_" + opIdOf(original);
    const comment = rules.cleanComment(original.comment);
    await countLookup(uid);
    const loaded = await labs.ready();
    return db.runTransaction(async (transaction) => {
      const get = (ref) => transaction.get(ref);
      const existing = await get(transferRef(id));
      if (existing.exists) {
        const sender = await get(player(uid));
        const done = existing.data();
        const state = engine.normalizeState(sender.data(), Date.now());
        const lab = side === LAB ? labView(await labs.peek(get, uid, state, Date.now())) : null;
        return { id, status: done.status, executeAt: done.executeAt, state, feeFromCard: done.feeFromCard === true, receive: done.receive, ...(lab ? { amount: done.amount, lab } : {}) };
      }
      const { input, request } = side === LAB ? { input: original, request: null } : await fromRequest(get, uid, original);
      const found = await inspect(get, uid, input, side);
      if (request && found.to !== request.from) fail("failed-precondition", "Запит не знайдено.");
      if (found.limits.pending && !found.own) fail("failed-precondition", "Попередній переказ ще виконується.");
      if (Number(input.fee) !== found.fee) fail("aborted", "Комісія змінилася. Перевір переказ ще раз.");
      const { nowMs } = found;
      // The treasury of this attempt (lib/treasury.js): made inside the transaction, because Firestore may run it again.
      const sink = treasury.newSink();
      const entered = await labs.enter(transaction, uid, found.state, nowMs, loaded, { always: Boolean(found.lab), sink });
      const { state, lab } = entered;
      // Where the money leaves: a balance of the player or a wallet of the vault.
      const [purse, key] = side === LAB ? [lab.vault, input.currency] : [state, found.rule.balanceKey];
      if (found.amount > purse[key]) fail("failed-precondition", "Недостатньо коштів.");
      // The fee is paid from the card only when asked and only when the card holds amount + fee; otherwise, as before,
      // it is taken from the amount. Never split between the two.
      const withFee = rules.addBalance(input.currency, found.amount, found.fee);
      const feeFromCard = original.feeFromCard === true && found.fee > 0 && withFee <= purse[key];
      const charged = feeFromCard ? withFee : found.amount;
      const receive = feeFromCard ? found.amount : found.receive;
      purse[key] = rules.addBalance(input.currency, purse[key], -charged);
      if (side === LAB && rules.RULES[input.currency].vaultLimit) lab.sentBitc = { day: found.day, bitc: rules.addBalance("bitc", rules.usedToday(lab.sentBitc, "bitc", found.day), found.amount) };
      const status = found.own ? "done" : "pending";
      const executeAt = found.own ? nowMs : nowMs + rules.HOLD_MS;
      if (found.own) {
        const [target, targetKey] = side === LAB ? [state, found.rule.balanceKey] : [lab.vault, input.currency];
        target[targetKey] = rules.addBalance(input.currency, target[targetKey], receive);
        if (side === BANK && input.currency === "uah") lab.topUp = { day: found.day, uah: engine.roundCash((lab.topUp.day === found.day ? lab.topUp.uah : 0) + found.amount) };
      }
      // The fee leaves the game only when the transfer really happens: an own transfer is done at once, a transfer to
      // somebody else waits for finish() below.
      if (found.own) treasury.add(sink, feeSource(side, found, input.currency), input.currency, found.fee);
      entered.commit(transaction);
      vault().add(transaction, sink, nowMs);
      transaction.set(player(uid), { ...state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
      transaction.set(transferRef(id), {
        from: uid, to: found.to, currency: input.currency, amount: found.amount, fee: found.fee, receive, charged,
        ...(found.debtFee ? { debtFee: true } : {}), // which article of the treasury the fee goes to when it is finished
        ...(feeFromCard ? { feeFromCard: true } : {}), ...(comment ? { comment } : {}), day: found.day, status, createdAt: nowMs, executeAt, ...(found.own ? { doneAt: nowMs } : {}), ...(request ? { requestId: request.id } : {}),
        ...(side === LAB ? { fromBank: LAB } : {}), ...(found.toBank === LAB ? { toBank: LAB } : {})
      });
      if (request) transaction.set(requestRef(request.id), { status: "paying", transferId: id }, { merge: true });
      const pending = found.own ? {} : { pending: id };
      // The daily limits count what leaves the ordinary bank; UAH into the own vault have a count of their own (topUp).
      if (side === BANK && !(found.own && input.currency === "uah")) {
        const sameDay = found.limits.day === found.day;
        const totals = {};
        for (const currency of Object.keys(rules.RULES)) totals[currency] = sameDay ? Number(found.limits[currency]) || 0 : 0;
        totals[input.currency] = rules.addBalance(input.currency, totals[input.currency], found.amount);
        transaction.set(limitsRef(uid), { ...totals, day: found.day, ...pending }, { merge: true });
      } else if (pending.pending) transaction.set(limitsRef(uid), pending, { merge: true });
      return { id, status, executeAt, state, feeFromCard, receive, ...(side === LAB ? { amount: found.amount, lab: labView(lab) } : {}) };
    });
  }

  // Finishes a pending transfer: "done" pays the recipient, "cancelled" returns the money. A finished one is left as is.
  // Money that comes into a vault is only added to its wallet: the laboratory of a player who is away must not be settled
  // here, or the bills of the absence would lose their longer time to pay (lib/lab-engine.js, settleLab).
  async function finish(id, wanted, byUid) {
    return db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(transferRef(id));
      if (!snapshot.exists || (byUid && snapshot.data().from !== byUid)) fail("not-found", "Переказ не знайдено.");
      const item = snapshot.data();
      if (coins.idOf(item.currency)) return finishCoins(transaction, id, item, wanted);
      const fromLab = item.fromBank === LAB, toLab = item.toBank === LAB;
      const [sender, recipient, recipientAccount, limits, requestDoc, senderLab] = await Promise.all([
        transaction.get(player(item.from)), transaction.get(player(item.to)),
        transaction.get(toLab ? labs.labRef(item.to) : account(item.to, item.currency)), transaction.get(limitsRef(item.from)),
        item.requestId ? transaction.get(requestRef(item.requestId)) : null, fromLab ? transaction.get(labs.labRef(item.from)) : null
      ]);
      const inVault = (snapshot, amount) => ({ vault: { [item.currency]: rules.addBalance(item.currency, (snapshot.data().vault || {})[item.currency], amount) } });
      const lab = senderLab && senderLab.exists ? labEngine.normalizeLab(senderLab.data()) : null;
      const answer = (status) => ({ id, status, state: senderState, ...(lab ? { lab: labView(lab) } : {}) });
      const key = rules.RULES[item.currency].balanceKey;
      const senderState = sender.exists ? engine.normalizeState(sender.data(), Date.now()) : null;
      if (item.status !== "pending") return answer(item.status);
      if (wanted === "cancelled" && Date.now() > item.executeAt + rules.GRACE_MS) {
        fail("failed-precondition", "Час для скасування минув.");
      }
      const status = wanted === "done" && recipient.exists && recipientAccount.exists ? "done" : "cancelled";
      if (status === "done") {
        // The fee leaves the game now (a cancelled transfer gives everything back, so it counts nothing).
        const sink = treasury.add(treasury.newSink(), item.debtFee === true ? "debtFee" : "transferFee", item.currency, item.fee);
        vault().add(transaction, sink, Date.now());
        // The fee (the debt penalty) leaves the game: what left the sender minus what the recipient got. For Bitc it
        // leaves S at the next hourly count (lib/bitc-store.js, recountHeld).
        if (toLab) transaction.set(labs.labRef(item.to), inVault(recipientAccount, item.receive), { merge: true });
        else transaction.set(player(item.to), { [key]: rules.addBalance(item.currency, recipient.data()[key], item.receive), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      } else if (fromLab) {
        if (lab) {
          const back = inVault(senderLab, item.charged);
          lab.vault[item.currency] = back.vault[item.currency];
          if (rules.RULES[item.currency].vaultLimit && lab.sentBitc.day === item.day) back.sentBitc = lab.sentBitc = { day: item.day, bitc: Math.max(0, rules.addBalance("bitc", lab.sentBitc.bitc, -item.amount)) };
          transaction.set(labs.labRef(item.from), back, { merge: true });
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
      if (status === "cancelled" && !fromLab && stored.day === item.day) {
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
      return answer(status);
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
  const BUSY_READ = HISTORY_SIZE * 4;
  async function recentDone(uid, side, limit = HISTORY_SIZE) {
    const transfers = db.collection("transfers");
    try {
      const lists = await Promise.all(["from", "to"].map((field) => transfers.where(field, "==", uid).where("status", "==", "done")
        .orderBy("createdAt", "desc").limit(limit).get()));
      // The two banks share the collection. Only when the newest transfers are mostly of the other bank are more of them read.
      const crowded = lists.some((list) => list.size === limit && list.docs.some((doc) => !entryOf(uid, side, doc.data())));
      if (crowded && limit < BUSY_READ) return recentDone(uid, side, BUSY_READ);
      return lists.flatMap(rows);
    } catch (error) {
      if (!(error && (error.code === 9 || error.code === "failed-precondition"))) throw error;
      console.warn("transfer history: index not ready, reading every transfer of the player");
      const lists = await Promise.all(["from", "to"].map((field) => transfers.where(field, "==", uid).get()));
      return lists.flatMap(rows).filter((item) => item.status === "done");
    }
  }

  // How a transfer looks from one bank of the player: { outgoing, own, other: the bank of the other side }, or null when
  // that bank had no part in it. A transfer between the player's own two banks goes out of one and comes into the other.
  function entryOf(uid, side, item) {
    const own = item.from === item.to;
    const outgoing = own ? sideOf(item.fromBank) === side : item.from === uid;
    const here = sideOf(outgoing ? item.fromBank : item.toBank);
    return here === side ? { outgoing, own, other: sideOf(outgoing ? item.toBank : item.fromBank) } : null;
  }

  // `side`: whose history, the ordinary bank's or the vault's. `lab`: the other side of the transfer is a vault.
  async function history(uid, side = BANK) {
    const [recent, waitingList] = await Promise.all([
      recentDone(uid, side),
      db.collection("transfers").where("from", "==", uid).where("status", "==", "pending").get() // equality only: no index
    ]);
    // A transfer to oneself is in both lists.
    const done = [...new Map(recent.map((item) => [item.id, item])).values()].map((item) => ({ item, entry: entryOf(uid, side, item) }))
      .filter(({ entry }) => entry).sort((a, b) => b.item.createdAt - a.item.createdAt).slice(0, HISTORY_SIZE);
    const names = new Map();
    for (const { item } of done) {
      const other = item.from === uid ? item.to : item.from;
      if (!names.has(other)) {
        const snapshot = await player(other).get();
        names.set(other, snapshot.exists ? nameOf(snapshot.data()) : null);
      }
    }
    const items = done.map(({ item, entry }) => ({
      outgoing: entry.outgoing, currency: item.currency, amount: entry.outgoing ? item.amount : item.receive, nickname: names.get(item.from === uid ? item.to : item.from), at: item.createdAt,
      ...(item.comment ? { comment: item.comment } : {}), ...(entry.other === LAB ? { lab: true } : {}), ...(entry.own ? { own: true } : {})
    })).filter((item) => item.nickname !== null);
    const waiting = rows(waitingList).find((item) => sideOf(item.fromBank) === side);
    if (!waiting) return { items, pending: null };
    return { items, pending: { id: waiting.id, currency: waiting.currency, amount: waiting.amount, executeAt: waiting.executeAt, ...(side === LAB ? await waitingFor(waiting) : {}) } };
  }
  // The vault shows the recipient during the 10 s, also when the player comes back to a transfer started before.
  async function waitingFor(item) {
    const recipient = await player(item.to).get();
    return { nickname: nameOf(recipient.exists ? recipient.data() : null), receive: item.receive, ...(item.toBank === LAB ? { lab: true } : {}) };
  }

  // Saved recipients ("контакти"): bankContacts/{uid} = { list: [{ cardNumber, currency, alias }] }, closed to the browser.
  // The card number and the nickname the player gave it (alias) are stored; the owner is read from the card again on
  // every list, so a card that no longer exists drops out. The limit is per card (currency account).
  // Each card keeps contacts of its own currency only: addContact names the open card's currency and a card of another
  // currency is refused. Nicknames need not be unique: one player has a card per currency, and two saved cards may
  // carry the same nickname; a contact is identified by its card number.
  // The player's own card of the ordinary bank is refused; that of the own vault is a card of another bank and may be saved
  // (`own`). The two banks share the list, so the vault leaves the `own` ones out: it is the bank they belong to.
  const ALIAS_MAX = 20;
  const contactsRef = (uid) => db.collection("bankContacts").doc(uid);
  const isOwnBankCard = (card, uid) => card.uid === uid && sideOf(card.bank) === BANK;

  async function contactItems(uid) {
    const snapshot = await contactsRef(uid).get();
    const saved = snapshot.exists && Array.isArray(snapshot.data().list) ? snapshot.data().list : [];
    const items = await Promise.all(saved.map(async (entry) => {
      const card = await db.collection("cardNumbers").doc(entry.cardNumber).get();
      if (!card.exists || card.data().currency !== entry.currency || isOwnBankCard(card.data(), uid)) return null;
      const recipient = await player(card.data().uid).get();
      if (!recipient.exists) return null;
      return { cardNumber: entry.cardNumber, currency: entry.currency, nickname: String(entry.alias || "").trim() || nameOf(recipient.data()), ...(card.data().bank === LAB ? { lab: true } : {}), ...(card.data().uid === uid ? { own: true } : {}) };
    }));
    return items.filter(Boolean);
  }

  // `own`: the cards of the player's own vault, always at hand in the ordinary bank.
  async function contacts(uid) {
    const [items, lab] = await Promise.all([contactItems(uid), labs.labRef(uid).get()]);
    const { numbers } = lab.exists ? labEngine.normalizeLab(lab.data()) : { numbers: null };
    return { items, own: Object.entries(numbers || {}).map(([currency, cardNumber]) => ({ currency, cardNumber, lab: true })) };
  }

  async function addContact(uid, input) {
    await countLookup(uid);
    const cardNumber = String(input.cardNumber || "").replace(/\s+/g, "");
    if (!bank.isValidCardNumber(cardNumber)) fail("invalid-argument", "Перевір номер картки (16 цифр).");
    const forCurrency = String(input.currency || "");
    if (!rules.RULES[forCurrency] && !coins.idOf(forCurrency)) fail("invalid-argument", "Невідома валюта картки.");
    const alias = String(input.alias || "").replace(/\s+/g, " ").trim();
    if (alias.length > ALIAS_MAX) fail("invalid-argument", "Нікнейм у контактах — до " + ALIAS_MAX + " символів.");
    const card = await db.collection("cardNumbers").doc(cardNumber).get();
    if (!card.exists) fail("not-found", "Картку з таким номером не знайдено.");
    const { uid: to, currency } = card.data();
    if (isOwnBankCard(card.data(), uid)) fail("failed-precondition", "Не можна додати власну картку.");
    if (currency !== forCurrency && [currency, forCurrency].some(coins.idOf)) fail("failed-precondition", "Це картка іншої валюти.");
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

  // What the player has sent to other players today (Kyiv day) from the ordinary bank, per currency, against the daily limits.
  // The browser has no access to transferLimits, so the limits screen of the bank asks for it. Read only.
  async function limits(uid) {
    const snapshot = await limitsRef(uid).get();
    const stored = snapshot.exists ? snapshot.data() : {};
    const day = rules.dayKey(Date.now());
    const items = Object.keys(rules.RULES).map((currency) => {
      const rule = rules.RULES[currency];
      const used = rules.usedToday(stored, currency, day);
      return { currency, limit: rule.dailyLimit, used, left: Math.max(0, engine.round(rule.dailyLimit - used, rule.digits)), hard: rule.hard };
    });
    return { day, items };
  }

  return { quote, find, create, finish, settleDue, history, limits, contacts, addContact, removeContact, countLookup };
}

module.exports = { createService };
