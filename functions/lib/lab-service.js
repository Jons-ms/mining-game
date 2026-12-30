"use strict";
/*
 * Laboratory: Firestore side (db and FieldValue are passed in; the rules are in lab-engine.js and lab-rules.js).
 * All of it is closed to the browser (firestore.rules):
 *  - labs/{uid}: the laboratory of a player (the shape is in lab-engine.js, normalizeLab). Holds secrets: the browser gets
 *    only publicLab(). Never log this document.
 *  - labs/{uid}/cards/{cardId}: the cards in the storage and in repair. A card on a server lives inside labs/{uid}.field.
 *  - labs/{uid}/design/main: the design floor (lab-design.js): purchases, coins, templates. Read only by the actions that need it.
 *  - labMarket/main: the auction of all players in one document (lab-market.js), so looking at it costs one read. Money and things
 *    go between it and the laboratories in one transaction. There is no scheduler: whoever looks after the time of a bidding is
 *    over lets the hammer fall (openBoard).
 *  - labCoins/main: the market of the players' own coins in one document too (lab-coins.js): the coins with their reserves, who has how
 *    many, what is on sale, what is on the way from card to card. A coin comes there when its first chip is bound (act, "bind").
 *  - cardNumbers/{number} with bank: "lab": the four cards of the vault (3001 to 3004), in the same registry as the cards of
 *    the ordinary bank. They are given out by the first labAction of a laboratory that has none; transfers find the player by them.
 *    Whoever buys a coin of another player gets a card for it too (3005 and on, currency "coin:m3"; labs/{uid}.coinCards), and keeps it.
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
const auction = require("./lab-market.js");
const coins = require("./lab-coins.js");
const treasury = require("./treasury.js");
const marketStore = require("./market-store.js");
const treasuryStore = require("./treasury-store.js");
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
  const boardRef = () => db.collection("labMarket").doc("main");
  const coinsRef = () => db.collection("labCoins").doc("main");
  const newId = () => crypto.randomBytes(9).toString("base64url");
  const bitc = () => bitcStore.storeFor(db, FieldValue);
  const vault = () => treasuryStore.storeFor(db, FieldValue); // the treasury of the game (lib/treasury.js)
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
   * `sink`: the treasury of the caller's transaction (lib/treasury.js). What the laboratory paid for its light while the
   * player was away goes there; the caller writes it once, together with everything else it counted.
   */
  async function enter(transaction, uid, player, nowMs, loaded, { check = false, always = false, sink = null } = {}) {
    const entered = { state: { ...player, seenAt: nowMs }, seen: false, lab: null, market: null, commit() {} };
    if (!player.hasLab) return entered;
    entered.seen = nowMs - player.seenAt >= engine.MIN_HEARTBEAT_GAP_MS || nowMs < player.seenAt;
    const times = { seenAt: player.seenAt, nowMs, sink };
    if (!check && !always && nowMs - player.seenAt <= rules.ONLINE_GAP_MS) return entered;
    const snapshot = await transaction.get(labRef(uid));
    if (!snapshot.exists) return entered;
    const stored = lab.normalizeLab(snapshot.data());
    if (!always && !lab.settleDue(stored, times)) return entered;
    if (loaded.error) fail("unavailable", "Лабораторія ще не завантажилась. Спробуй ще раз.");
    entered.lab = lab.settleLab(stored, times);
    entered.market = await moveRate(transaction, uid, entered.lab, nowMs, loaded, null);
    const fed = await pourDue(transaction, uid, entered.lab, nowMs);
    entered.commit = (target, market = entered.market) => {
      store(target, uid, entered.lab);
      if (fed) storeCoins(target, fed);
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

  // The cards of the coins a player has bought: { m3: number } for the ones without a card. Reads only; giveCards() writes.
  async function newCards(transaction, board, uid, cards) {
    const fresh = {};
    for (const id of coins.withoutCard(board, uid, cards)) {
      for (let attempt = 0; attempt < MAX_NUMBER_ATTEMPTS && !fresh[id]; attempt += 1) {
        const number = bank.generateCoinCardNumber(board.coins[id].code);
        if (!(await transaction.get(numberRef(number))).exists) fresh[id] = number;
      }
      if (!fresh[id]) fail("resource-exhausted", "Не вдалося підібрати номер картки. Спробуй ще раз.");
    }
    return fresh;
  }
  const giveCards = (transaction, uid, fresh) => Object.entries(fresh).forEach(([id, number]) => transaction.set(numberRef(number), { uid, currency: coins.currencyOf(id), bank: "lab", createdAt: FieldValue.serverTimestamp() }));
  // For coins that were bought before there were cards: on the way in, once.
  async function lateCards(uid) {
    return db.runTransaction(async (transaction) => {
      const [stored, drawn] = await Promise.all([labRef(uid), coinsRef()].map((ref) => transaction.get(ref)));
      const board = coinsOf(drawn), { coinCards } = lab.normalizeLab(stored.data()), fresh = await newCards(transaction, board, uid, coinCards);
      if (!Object.keys(fresh).length) return coinCards;
      transaction.set(labRef(uid), { coinCards: { ...coinCards, ...fresh } }, { merge: true });
      storeCoins(transaction, board); // the first digits of a coin from before the cards are stored with it
      giveCards(transaction, uid, fresh);
      return { ...coinCards, ...fresh };
    });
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

  // ---- The auction ----

  const boardOf = (snapshot) => auction.normalizeBoard(snapshot.exists ? snapshot.data() : null);
  const storeBoard = (transaction, board) => { board.rev += 1; transaction.set(boardRef(), { ...board, updatedAt: FieldValue.serverTimestamp() }); };

  // The gifts of a step, for the laboratories of other players. Two halves, because a transaction reads before it writes: first the
  // laboratories, then what changes in them. Nothing is settled there: a player who is away only gets more money, parts and cards.
  async function readGifts(transaction, gifts) {
    const list = [...gifts].map(([to, gift]) => ({ to, gift }));
    const snapshots = await Promise.all(list.map(({ to }) => transaction.get(labRef(to))));
    return list.map((item, index) => ({ ...item, stored: snapshots[index].exists ? lab.normalizeLab(snapshots[index].data()) : null })).filter(({ stored }) => stored);
  }
  function writeGifts(transaction, list) {
    list.forEach(({ to, gift, stored }) => {
      const cards = auction.receive(stored, gift);
      const parts = {};
      gift.items.filter((item) => item.type === "part").forEach(({ part, q }) => { parts[part] = { ...parts[part], [q]: stored.parts[part][q] }; });
      transaction.set(labRef(to), { vault: { uah: stored.vault.uah }, news: stored.news, ...(Object.keys(parts).length ? { parts } : {}) }, { merge: true });
      cards.forEach((card) => transaction.set(cardsRef(to).doc(card.id), card));
    });
  }

  // ---- The market of coins ----

  const coinsOf = (snapshot) => coins.unpack(snapshot.exists ? snapshot.data() : null);
  const storeCoins = (transaction, board) => { board.rev += 1; transaction.set(coinsRef(), { ...coins.pack(board), updatedAt: FieldValue.serverTimestamp() }); };

  // The shares of the coins in what has come into the Fund reach their reserves once an hour of the game: one read and one write more.
  // Changes the laboratory; returns the board to write, or null. Reads only.
  async function pourDue(transaction, uid, value, nowMs) {
    if (!coins.isFeedDue(value, nowMs)) return null;
    const board = coinsOf(await transaction.get(coinsRef()));
    coins.feed(board, value, uid, nowMs);
    return board;
  }

  // The money and the news of a trade, for the laboratories of the other players: two halves, like readGifts and writeGifts.
  async function readShares(transaction, gifts) {
    const list = [...gifts].map(([to, gift]) => ({ to, gift }));
    const snapshots = await Promise.all(list.map(({ to }) => transaction.get(labRef(to))));
    return list.map((item, index) => ({ ...item, stored: snapshots[index].exists ? lab.normalizeLab(snapshots[index].data()) : null })).filter(({ stored }) => stored);
  }
  function writeShares(transaction, list) {
    list.forEach(({ to, gift, stored }) => {
      coins.receive(stored, gift);
      transaction.set(labRef(to), { vault: { uah: stored.vault.uah }, coinNews: stored.coinNews }, { merge: true });
    });
  }

  // While the market is open the browser looks again and again, as at the auction: two reads while nothing has changed since `rev` (the
  // coins and the Bitc on sale), three when something has, no writes.
  async function lookAtCoins(uid, payload) {
    await checkAccess(uid);
    const board = coinsOf(await coinsRef().get());
    const bitcMarket = await bitcOffer(); // moves by itself, so it comes with every look
    if (payload && payload.rev === board.rev) return { lab: { bitcMarket }, result: { same: true } };
    const stored = await labRef(uid).get();
    if (!stored.exists) fail("failed-precondition", "Лабораторію ще не куплено.");
    return { lab: { ...lab.publicLab(lab.normalizeLab(stored.data())), bitcMarket, coins: coins.publicBoard(board, uid, Date.now()) } };
  }

  // Issuing, buying, selling, closing a batch: the player's laboratory, the coins and the vaults of whoever gets money in one transaction.
  // `as`: as in trade() above — only the market maker of the administration ever passes it.
  async function exchange(uid, data, as = null) {
    await checkAccess(uid);
    const request = coins.checkRequest(data.payload), opId = opOf(data), loaded = await ready();
    if (loaded.error) fail("unavailable", "Лабораторія ще не завантажилась. Спробуй ще раз.");
    return db.runTransaction(async (transaction) => {
      const nowMs = Date.now();
      const sink = treasury.newSink();
      const [me, drawn] = await Promise.all([readTrader(transaction, uid, nowMs, sink), transaction.get(coinsRef())]);
      const before = coinsOf(drawn);
      const seen = (value, board) => ({ lab: { ...lab.publicLab(value), coins: coins.publicBoard(board, uid, nowMs) } });
      if (me.settled.ops.includes(opId)) return seen(me.settled, before);
      const done = coins.trade({ board: before, lab: me.settled, uid, nick: me.nick, as }, request, nowMs, sink);
      done.lab.ops = done.lab.ops.concat(opId).slice(-lab.MAX_OPS);
      const gifts = await readShares(transaction, done.gifts);
      const fresh = await newCards(transaction, done.board, uid, done.lab.coinCards);
      const rate = await moveRate(transaction, uid, done.lab, nowMs, loaded, null);
      Object.assign(done.lab.coinCards, fresh);
      store(transaction, uid, done.lab);
      storeCoins(transaction, done.board);
      giveCards(transaction, uid, fresh);
      writeShares(transaction, gifts);
      if (rate) bitc().write(transaction, rate);
      vault().add(transaction, sink, nowMs);
      transaction.set(playerRef(uid), { seenAt: nowMs }, { merge: true });
      return seen(done.lab, done.board);
    });
  }

  // The Bitc on sale: { rate, ask, stock, most, sell }.
  async function bitcOffer() {
    const secret = await bitc().key();
    return bitcMarket.offerOf(await bitc().read((ref) => ref.get(), Date.now(), secret));
  }

  // Buying Bitc that players have sold on the exchange: the vault, the stock and the rate in one transaction.
  async function buyBitc(uid, data) {
    await checkAccess(uid);
    const request = coins.checkBitcRequest(data.payload), opId = opOf(data), loaded = await ready();
    if (loaded.error) fail("unavailable", "Лабораторія ще не завантажилась. Спробуй ще раз.");
    return db.runTransaction(async (transaction) => {
      const nowMs = Date.now(), sink = treasury.newSink();
      const [{ settled }, market] = await Promise.all([readTrader(transaction, uid, nowMs, sink), bitc().read((ref) => transaction.get(ref), nowMs, loaded.secret)]);
      const seen = (value, moved) => { const offer = bitcMarket.offerOf(moved); return { lab: { ...lab.publicLab(value), bitcMarket: offer }, bitcRate: { price: offer.rate, at: nowMs } }; };
      if (settled.ops.includes(opId)) return seen(settled, market);
      const done = coins.buyBitc(settled, market, request, sink);
      done.lab.ops = done.lab.ops.concat(opId).slice(-lab.MAX_OPS);
      const moved = await moveRate(transaction, uid, done.lab, nowMs, loaded, done.market);
      store(transaction, uid, done.lab);
      bitc().write(transaction, moved);
      vault().add(transaction, sink, nowMs);
      transaction.set(playerRef(uid), { seenAt: nowMs }, { merge: true });
      return { ...seen(done.lab, moved), result: { n: request.n, sum: done.sum } };
    });
  }

  // Selling CRYP, Blue or Bitc of the vault for the common rate: the laboratory, and for Bitc the shared market, in one transaction.
  async function sellMoney(uid, data) {
    await checkAccess(uid);
    const request = coins.checkSaleRequest(data.payload), opId = opOf(data), loaded = await ready(), isBitc = request.currency === "bitc";
    if (loaded.error) fail("unavailable", "Лабораторія ще не завантажилась. Спробуй ще раз.");
    return db.runTransaction(async (transaction) => {
      const nowMs = Date.now(), sink = treasury.newSink();
      const [{ settled }, market, rates] = await Promise.all([readTrader(transaction, uid, nowMs, sink),
        isBitc ? bitc().read((ref) => transaction.get(ref), nowMs, loaded.secret) : null, isBitc ? {} : marketStore.readRates(db, transaction)]);
      const seen = (value, moved) => { const offer = moved && bitcMarket.offerOf(moved); return { lab: { ...lab.publicLab(value), ...(offer ? { bitcMarket: offer } : {}) }, ...(offer ? { bitcRate: { price: offer.rate, at: nowMs } } : {}) }; };
      if (settled.ops.includes(opId)) return seen(settled, market);
      const done = coins.sellMoney(settled, { rates, market }, request, sink);
      done.lab.ops = done.lab.ops.concat(opId).slice(-lab.MAX_OPS);
      const moved = await moveRate(transaction, uid, done.lab, nowMs, loaded, done.market);
      store(transaction, uid, done.lab);
      if (moved) bitc().write(transaction, moved);
      vault().add(transaction, sink, nowMs);
      transaction.set(playerRef(uid), { seenAt: nowMs }, { merge: true });
      return { ...seen(done.lab, moved), result: { n: done.n, sum: done.sum, fee: done.fee } };
    });
  }

  // The operation id of a trade; the same one twice changes nothing.
  function opOf(data) {
    const opId = String(data.opId || "");
    return /^[A-Za-z0-9_-]{8,64}$/.test(opId) ? opId : fail("invalid-argument", "Відсутній ідентифікатор операції.");
  }
  // Who trades: { nick, settled: the laboratory counted up to now }. Reads only. `sink`: the treasury of the caller's
  // transaction, for the light the laboratory paid while nobody was looking.
  async function readTrader(transaction, uid, nowMs, sink = null) {
    const [snapshot, stored] = await Promise.all([playerRef(uid), labRef(uid)].map((ref) => transaction.get(ref)));
    if (!snapshot.exists || snapshot.data().serverManaged !== true) fail("failed-precondition", "Збереження ще не підключено до сервера. Перезавантаж гру.");
    if (!stored.exists) fail("failed-precondition", "Лабораторію ще не куплено.");
    const player = engine.normalizeState(snapshot.data(), nowMs);
    return { nick: String(player.playerName || "Гравець").slice(0, 20), settled: lab.settleLab(lab.normalizeLab(stored.data()), { seenAt: player.seenAt, nowMs, sink }) };
  }

  // The board for somebody who looks. One read, unless the time of a bidding is over.
  async function openBoard() {
    const board = boardOf(await boardRef().get());
    if (!auction.isDue(board, Date.now())) return board;
    return db.runTransaction(async (transaction) => {
      const nowMs = Date.now();
      const sink = treasury.newSink(); // inside the transaction: Firestore may run it again
      const settled = auction.settleBoard(boardOf(await transaction.get(boardRef())), { nowMs, newId, sink });
      const gifts = await readGifts(transaction, settled.gifts);
      if (settled.gifts.size) {
        storeBoard(transaction, settled.board);
        writeGifts(transaction, gifts);
        vault().add(transaction, sink, nowMs); // the fee of every lot that was sold here
      }
      return settled.board;
    });
  }

  // While the auction is open the browser looks again and again: one read while nothing has changed since `rev`, two when something
  // has, no writes. The laboratory is as it is stored, the browser counts its time on by itself.
  async function look(uid, payload) {
    await checkAccess(uid);
    const board = await openBoard();
    if (payload && payload.rev === board.rev) return { result: { same: true } };
    const stored = await labRef(uid).get();
    if (!stored.exists) fail("failed-precondition", "Лабораторію ще не куплено.");
    return { lab: { ...lab.publicLab(lab.normalizeLab(stored.data())), market: auction.publicBoard(board, uid) } };
  }

  /*
   * A bid, a purchase, a sale, an order: the player's laboratory, the board and the laboratory of the other side in one
   * transaction.
   * `as` is a name to put on the lot in the place of the player's nickname. ONLY the market maker of the administration
   * passes it (lib/admin-service.js), so that its lots do not all carry one nickname; `labAction` never forwards
   * anything from the browser here, or a player could sign a lot with somebody else's name.
   */
  async function trade(uid, data, as = null) {
    await checkAccess(uid);
    const request = auction.checkRequest(data.payload);
    const opId = opOf(data);
    const loaded = await ready();
    if (loaded.error) fail("unavailable", "Лабораторія ще не завантажилась. Спробуй ще раз.");
    return db.runTransaction(async (transaction) => {
      const nowMs = Date.now();
      const sink = treasury.newSink();
      const [{ nick, settled }, drawn] = await Promise.all([readTrader(transaction, uid, nowMs, sink), transaction.get(boardRef())]);
      const before = boardOf(drawn);
      if (settled.ops.includes(opId)) return { lab: { ...lab.publicLab(settled), market: auction.publicBoard(before, uid) } };
      const card = request.cardId ? await transaction.get(cardsRef(uid).doc(request.cardId)) : null;
      const own = card && card.exists ? { ...card.data(), id: request.cardId } : null;
      const design = own && designs.hasMade(own.look) ? await transaction.get(designRef(uid)) : null;
      const done = auction.trade({ board: before, lab: settled, uid, nick: as || nick }, request, { nowMs, newId, sink, card: own, design: design && design.exists ? design.data() : null });
      done.lab.ops = done.lab.ops.concat(opId).slice(-lab.MAX_OPS);
      const gifts = await readGifts(transaction, done.gifts);
      const rate = await moveRate(transaction, uid, done.lab, nowMs, loaded, null);
      store(transaction, uid, done.lab);
      storeBoard(transaction, done.board);
      writeGifts(transaction, gifts);
      done.dropped.forEach((id) => transaction.delete(cardsRef(uid).doc(id)));
      done.saved.forEach((item) => transaction.set(cardsRef(uid).doc(item.id), item));
      if (rate) bitc().write(transaction, rate);
      vault().add(transaction, sink, nowMs);
      transaction.set(playerRef(uid), { seenAt: nowMs }, { merge: true });
      return {
        lab: { ...lab.publicLab(done.lab), market: auction.publicBoard(done.board, uid) },
        result: { ...done.result, saved: done.saved.map((item) => lab.publicCard(lab.normalizeCard(item))), dropped: done.dropped }
      };
    });
  }

  // One request of the browser (labAction). On the way in the player sees the auction and the market of coins too, with the Bitc on sale: three reads more.
  // `as` is never taken from the browser: index.js calls this with two arguments, and only lib/admin-service.js with three.
  async function action(uid, data, as = null) {
    if (data.type === "market") return trade(uid, data, as);
    if (data.type === "marketLook") return look(uid, data.payload);
    if (data.type === "coins" && data.payload && data.payload.do === "buyBitc") return buyBitc(uid, data);
    if (data.type === "coins" && data.payload && data.payload.do === "sellMoney") return sellMoney(uid, data);
    if (data.type === "coins") return exchange(uid, data, as);
    if (data.type === "coinsLook") return lookAtCoins(uid, data.payload);
    if (data.type !== "state" && data.type !== "buy") return act(uid, data);
    await checkAccess(uid);
    const board = data.type === "state" ? await openBoard() : null;
    const answer = await act(uid, data);
    answer.lab.market = auction.publicBoard(board || await openBoard(), uid);
    const minted = coinsOf(await coinsRef().get());
    if (coins.withoutCard(minted, uid, answer.lab.coinCards).length) answer.lab.coinCards = await lateCards(uid);
    answer.lab.coins = coins.publicBoard(minted, uid, Date.now());
    answer.lab.bitcMarket = await bitcOffer();
    return answer;
  }

  // One action inside the laboratory. Everything is read, settled, checked and written in one transaction.
  async function act(uid, data) {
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
      // The treasury of THIS attempt: made inside the transaction, because Firestore may run it again and the counters
      // of the game would double. It is written only where the laboratory itself is written (see below).
      const sink = treasury.newSink();
      const times = { seenAt: player.seenAt, nowMs, sink };
      const settled = before && lab.settleLab(before, times);
      // Money moves: the farm is counted up to now first, like in gameAction.
      const money = lab.isMoney(request.type);
      const state = { ...(money ? engine.settleMining(player, nowMs, sink).state : player), seenAt: nowMs };

      const cardId = lab.neededCardId(settled, request);
      const card = cardId ? await transaction.get(cardsRef(uid).doc(cardId)) : null;
      const cards = request.type === "cards" ? await transaction.get(cardsRef(uid)) : null;
      const drawn = lab.needsDesign(request.type) ? await transaction.get(designRef(uid)) : null;
      const design = drawn && designs.normalizeDesign(drawn.exists ? drawn.data() : null);
      const minted = request.type === "bind" ? coinsOf(await transaction.get(coinsRef())) : null;

      const done = lab.applyLabAction({ lab: settled, state, design }, request, {
        nowMs,
        randomInt: (min, max) => crypto.randomInt(min, max),
        newId,
        sink,
        card: card && card.exists ? { ...card.data(), id: cardId } : null
      });
      const numbers = done.lab.numbers ? null : await freeNumbers(transaction);
      if (numbers) done.lab.numbers = numbers;
      const result = cards ? { cards: cards.docs.map((doc) => lab.publicCard(lab.normalizeCard({ ...doc.data(), id: doc.id }))) } : done.result;

      let market = null, board = null;
      if (numbers || !lab.isRead(request.type) || lab.settleDue(before, times)) {
        market = await moveRate(transaction, uid, done.lab, nowMs, loaded, null);
        // The first chip of a coin: from now on the coin is on the board, for all players.
        const born = minted && done.design && !Object.values(minted.coins).some((coin) => coin.uid === uid && coin.drawn === request.payload.coin);
        if (born) {
          const coin = done.design.coins.find((one) => one.id === request.payload.coin);
          coins.create(minted, uid, { drawn: coin.id, name: coin.name.trim(), tick: coin.tick.trim(), design: designs.packCoin(done.design, coin) });
          minted.names[uid] = String(player.playerName || "Гравець").slice(0, 20);
          board = minted;
        } else board = await pourDue(transaction, uid, done.lab, nowMs);
        store(transaction, uid, done.lab);
        if (board) storeCoins(transaction, board);
        if (market) bitc().write(transaction, market);
        // Nothing is stored for a reading action that changed nothing: then the settled laboratory is thrown away, so
        // what it "paid" must not be counted either — it will be paid again, for real, on the next action.
        vault().add(transaction, sink, nowMs);
      }
      for (const [currency, number] of Object.entries(numbers || {})) transaction.set(numberRef(number), { uid, currency, bank: "lab", createdAt: FieldValue.serverTimestamp() });
      if (done.design) transaction.set(designRef(uid), { ...done.design, updatedAt: FieldValue.serverTimestamp() });
      done.saved.forEach((item) => transaction.set(cardsRef(uid).doc(item.id), item));
      done.dropped.forEach((id) => transaction.delete(cardsRef(uid).doc(id)));
      if (money) transaction.set(playerRef(uid), { ...done.state, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
      else transaction.set(playerRef(uid), { seenAt: nowMs }, { merge: true });
      return {
        lab: { ...lab.publicLab(done.lab), ...(design ? { design: done.design || design } : {}), ...(board ? { coins: coins.publicBoard(board, uid, nowMs) } : {}) }, ...(money ? { state: done.state } : {}), ...(result ? { result } : {}),
        ...(market ? { bitcRate: { price: Number(bitcMarket.priceOf(market).toFixed(2)), at: nowMs } } : {})
      };
    });
  }

  // The player's things, orders and the money of others for them leave the auction.
  async function leaveBoard(uid) {
    if (!auction.hasPlayer(boardOf(await boardRef().get()), uid)) return;
    await db.runTransaction(async (transaction) => {
      const left = auction.removePlayer(boardOf(await transaction.get(boardRef())), uid, { nowMs: Date.now(), newId });
      const gifts = await readGifts(transaction, left.gifts);
      storeBoard(transaction, left.board);
      writeGifts(transaction, gifts);
    });
  }

  // The same on the market of coins: the player's coins are bought out by their reserves, what the player has bought burns.
  async function leaveCoins(uid) {
    if (!coins.hasPlayer(coinsOf(await coinsRef().get()), uid)) return;
    await db.runTransaction(async (transaction) => {
      const board = coinsOf(await transaction.get(coinsRef()));
      const gifts = await readShares(transaction, coins.removePlayer(board, uid, Date.now()).gifts);
      storeCoins(transaction, board);
      writeShares(transaction, gifts);
    });
  }

  // Account deletion: the laboratory's part leaves D together with the document and the card numbers of its vault, then the
  // cards in the storage.
  // Returns the Bitc rate of the farm that must still leave D (none for a hidden account).
  async function remove(uid, farmRate) {
    await leaveBoard(uid);
    await leaveCoins(uid);
    const { hidden } = await access();
    const secret = await bitc().key();
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(labRef(uid));
      const stored = snapshot.exists ? lab.normalizeLab(snapshot.data()) : null;
      const rate = (hidden.has(uid) ? 0 : farmRate) + (stored ? stored.dRate : 0);
      const market = rate > 0 ? await bitc().read((ref) => transaction.get(ref), Date.now(), secret) : null;
      if (stored) transaction.delete(labRef(uid));
      transaction.delete(designRef(uid));
      if (stored) Object.values({ ...stored.numbers, ...stored.coinCards }).forEach((number) => transaction.delete(numberRef(number)));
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

  // boardRef/boardOf and coinsRef/coinsOf are also read by lib/admin-service.js: the console shows both boards, and the
  // market maker of the administration plans from them (it then trades through the ordinary player path, action()).
  return { access, checkAccess, isOpenFor, ready, enter, peek, action, remove, labRef, cardsRef, boardRef, boardOf, coinsRef, coinsOf, storeCoins, readShares, writeShares };
}

function serviceFor(db, FieldValue) {
  if (!services.has(db)) services.set(db, createService(db, FieldValue));
  return services.get(db);
}

module.exports = { createService, serviceFor, ACCESS_CACHE_MS };
