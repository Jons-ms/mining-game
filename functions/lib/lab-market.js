"use strict";
/*
 * The auction of the laboratory (floor «Аукціон»), as pure functions (no Firebase). Rules: docs/lab/RULES.md, section 13.
 * Firestore side: lab-service.js (trade, lookAround, openBoard).
 *
 *  - labMarket/main is one document for the whole market, the board: { rev, lots, orders }. One read shows everything; `rev` grows
 *    with every change, so a browser that asks again with the number it has costs one read and no answer.
 *  - A lot: { id, mode: "bid" | "lot", uid, nick, item, start | price, bids: [the last ones], n: how many there were, bidders,
 *    startedAt, endsAt }. An order: { id, uid, nick, want, price, at }.
 *  - An item is { type: "part", part, q } or { type: "card", card, pack }: the card as it lay in the storage, and its look as the
 *    buyer gets it (lab-design.js, packLook). It is on the board and nowhere else, so nothing can be sold twice.
 *  - The money of a bid and of an order lies on the board too: it has left the vault.
 *  - What goes to a player is a gift: { uah, items, news }. The gifts of one step are stored in the same transaction as the board.
 *  - There is no scheduler: the hammer falls when somebody looks at the board after `endsAt` (closeDue).
 * Never return `uid`, `limitMs` or the board itself to the browser: publicBoard() is all it gets.
 */
const engine = require("./engine.js");
const rules = require("./lab-rules.js");
const lab = require("./lab-engine.js");
const designs = require("./lab-design.js");
const treasury = require("./treasury.js");

const { CRAFT, CHIP_IDS, HOUR_MS, Q_MAX } = rules;
const { GameError, roundCash } = engine;
const RULES = {
  ...rules.AUCTION, // the fee, the step, the hours: the browser has the same ones
  most: 999999999, // UAH, whole
  lots: 10, orders: 10, // of one player at a time
  all: 100 // lots, and as many orders: the board is one document of 1 MiB at most, a painted card takes up to 8 KB
};
const BIDS_KEPT = 4;

const fail = (code, message) => { throw new GameError(code, message); };
const clone = (value) => JSON.parse(JSON.stringify(value));
const own = (object, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(object, key);
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const POOR = "У Сховищі недостатньо гривень. Перекажи їх зі звичайного Банку на картку Сховища.";
const GONE = "Цього вже немає на Аукціоні.";

const feeOf = (price) => roundCash(Math.min(price, RULES.feeFree) * RULES.feeLow + Math.max(0, price - RULES.feeFree) * RULES.feeHigh);
const lastOf = (lot) => lot.bids[lot.bids.length - 1] || null;
const leastOf = (lot) => { const last = lastOf(lot); return last ? Math.ceil(last.amount * (1 + RULES.step) - 1e-6) : lot.start; };
// Does the thing suit the order: the chip and every part of a card that works, or the kind and the success of a part.
const suits = (want, item) => want.type === item.type && (item.type === "card"
  ? item.card.chip === want.chip && !item.card.worn && item.card.parts.every((q) => q >= want.min * 4) : item.part === want.part && item.q >= want.min * 4);

function normalizeBoard(saved) {
  const board = isObject(saved) ? saved : {};
  const list = (value) => (Array.isArray(value) ? value : []);
  return { schema: 1, rev: Number.isInteger(board.rev) ? board.rev : 0, lots: list(board.lots), orders: list(board.orders) };
}

// ---- What the browser asks for ----

const sumOf = (value) => (Number.isInteger(value) && value >= 1 && value <= RULES.most ? value : fail("invalid-argument", "Введи суму цілими гривнями."));
const idOf = (value) => (typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : fail("invalid-argument", GONE));
function thingOf({ cardId, part, q }) {
  if (cardId !== undefined) return { cardId: idOf(cardId) };
  if (!CRAFT.includes(part) || !Number.isInteger(q) || q < 0 || q > Q_MAX) fail("invalid-argument", "Невірна деталь.");
  return { part, q };
}
function wantOf(want) {
  if (!isObject(want) || !Number.isInteger(want.min) || want.min < 0 || want.min > 100) fail("invalid-argument", "Невірне замовлення.");
  if (want.type === "card" && CHIP_IDS.includes(want.chip)) return { type: "card", chip: want.chip, min: want.min };
  if (want.type === "part" && CRAFT.includes(want.part)) return { type: "part", part: want.part, min: want.min };
  return fail("invalid-argument", "Невірне замовлення.");
}
const REQUESTS = {
  bid: ({ id, amount }) => ({ id: idOf(id), amount: sumOf(amount) }),
  buy: ({ id }) => ({ id: idOf(id) }),
  drop: ({ id }) => ({ id: idOf(id) }),
  undo: ({ id }) => ({ id: idOf(id) }),
  give: ({ id, ...thing }) => ({ id: idOf(id), ...thingOf(thing) }),
  order: ({ want, price }) => ({ want: wantOf(want), price: sumOf(price) }),
  sell: ({ mode, price, hours, ...thing }) => {
    if (mode !== "bid" && mode !== "lot") fail("invalid-argument", "Невідома дія.");
    if (mode === "bid" && !RULES.hours.includes(hours)) fail("invalid-argument", "Невірна тривалість торгів.");
    return { mode, price: sumOf(price), ...(mode === "bid" ? { hours } : {}), ...thingOf(thing) };
  }
};
// The request rebuilt field by field: { do, ... }. Throws when it makes no sense.
function checkRequest(payload) {
  if (!isObject(payload) || !own(REQUESTS, payload.do)) fail("invalid-argument", "Невідома дія.");
  return { do: payload.do, ...REQUESTS[payload.do](payload) };
}

// ---- Gifts ----

// What is told about a thing: enough for a line of text; the card itself is already in the storage.
const brief = (item) => (item.type === "card" ? { type: "card", id: item.card.id, chip: item.card.chip, rating: rules.cardStats(item.card.chip, item.card.parts).rating } : { type: "part", part: item.part, q: item.q });

// The card as its next owner gets it.
function handedOver({ card, pack }) {
  const { look, came, ...rest } = card; // eslint-disable-line no-unused-vars
  return { ...rest, ...(pack ? { look: pack.look, came: pack.came } : {}) };
}

// Collects what every player gets. `item` is the thing as it is stored: { type: "part", part, q } or { type: "card", card }.
function makeGifts(ctx) {
  const all = new Map();
  const give = (uid, { uah = 0, item = null, news = null }) => {
    const gift = all.get(uid) || { uah: 0, items: [], news: [] };
    gift.uah = roundCash(gift.uah + uah);
    if (item) gift.items.push(item);
    if (news) gift.news.push({ id: ctx.newId(), at: ctx.nowMs, ...news });
    all.set(uid, gift);
  };
  return { all, give };
}

// Puts a gift into a laboratory (changes it) and returns the cards for its storage. The time of the laboratory is not touched:
// its player may be away, and then only what comes in is added (like money that comes into a vault, transfer-service.js).
function receive(value, gift) {
  value.vault.uah = roundCash(value.vault.uah + gift.uah);
  value.news = value.news.concat(gift.news).slice(-lab.MAX_NEWS);
  const cards = [];
  gift.items.forEach((item) => { if (item.type === "card") cards.push(item.card); else lab.addPart(value, item.part, item.q); });
  return cards;
}

// ---- Time ----

const isOver = (lot, nowMs) => lot.mode === "bid" && lot.endsAt <= nowMs;
const isDue = (board, nowMs) => board.lots.some((lot) => isOver(lot, nowMs));

// The hammer falls on everything whose time is over (changes the board). `sink`: the treasury of the game — the fee of the
// auction is withheld from the seller and leaves the game (lib/treasury.js).
function closeDue(board, nowMs, give, sink = null) {
  board.lots.filter((lot) => isOver(lot, nowMs)).forEach((lot) => {
    const last = lastOf(lot), item = brief(lot.item);
    if (!last) { give(lot.uid, { item: asWas(lot.item), news: { kind: "unsold", item } }); return; }
    give(last.uid, { item: asNew(lot.item), news: { kind: "won", item, amount: last.amount } });
    give(lot.uid, { uah: roundCash(last.amount - feeOf(last.amount)), news: { kind: "sold", item, nick: last.nick, price: last.amount } });
    treasury.uah(sink, "auctionFee", feeOf(last.amount));
  });
  board.lots = board.lots.filter((lot) => !isOver(lot, nowMs));
}
const asWas = (item) => (item.type === "card" ? { type: "card", card: item.card } : item);
const asNew = (item) => (item.type === "card" ? { type: "card", card: handedOver(item) } : item);

// Everything that is due, for somebody who only looks. Returns { board, gifts }.
function settleBoard(source, ctx) {
  const board = clone(source), gifts = makeGifts(ctx);
  closeDue(board, ctx.nowMs, gifts.give, ctx.sink);
  return { board, gifts: gifts.all };
}

// ---- Actions ----

// Takes the thing out of the player's storage: an item for the board.
function takeThing(value, request, ctx) {
  if (request.cardId === undefined) {
    lab.takePart(value, request.part, request.q);
    return { type: "part", part: request.part, q: request.q };
  }
  const card = lab.storedCard(value, ctx);
  if (card.chipQ !== undefined) fail("failed-precondition", "Карту з чипом власної монети не продають: монету майнить лише її творець.");
  if (own(value.field, card.id)) fail("failed-precondition", "Спершу забери карту із сервера на склад.");
  ctx.drop(card.id);
  return { type: "card", card, pack: designs.packLook(designs.normalizeDesign(ctx.design), card.look, card.came) };
}

function pay(value, sum) {
  if (value.electricity.debt > 0) fail("failed-precondition", "Поки є борг за світло, купувати, ставити й замовляти не можна.");
  if (sum > value.vault.uah + 1e-9) fail("failed-precondition", POOR);
  value.vault.uah = roundCash(value.vault.uah - sum);
}

const lotOf = (board, id, mode) => board.lots.find((lot) => lot.id === id && lot.mode === mode);

const ACTIONS = {
  // The whole sum leaves the vault at once; the one before gets theirs back.
  bid({ board, value, uid, nick, give }, { id, amount }, { nowMs }) {
    const lot = lotOf(board, id, "bid") || fail("not-found", "Ці торги вже закінчились.");
    if (lot.uid === uid) fail("failed-precondition", "Це твоя річ.");
    const last = lastOf(lot);
    if (last && last.uid === uid) fail("failed-precondition", "Твоя ставка й так найбільша.");
    if (amount < leastOf(lot)) fail("failed-precondition", last ? "Хтось уже дав більше. Подивись на нову ставку." : "Ставка менша за стартову ціну.");
    pay(value, amount);
    if (last) give(last.uid, { uah: last.amount, news: { kind: "outbid", lot: lot.id, item: brief(lot.item), nick, amount, back: last.amount } });
    lot.bids = lot.bids.concat({ uid, nick, amount, at: nowMs }).slice(-BIDS_KEPT);
    lot.n += 1;
    if (!lot.bidders.includes(uid)) lot.bidders.push(uid);
    if (lot.endsAt - nowMs < RULES.lateMs) lot.endsAt += RULES.lateMs;
  },
  buy({ board, value, uid, nick, give }, { id }, ctx) {
    const lot = lotOf(board, id, "lot") || fail("not-found", "Цей лот уже купили або зняли.");
    if (lot.uid === uid) fail("failed-precondition", "Це твоя річ.");
    pay(value, lot.price);
    board.lots = board.lots.filter((one) => one !== lot);
    give(uid, { item: asNew(lot.item) });
    give(lot.uid, { uah: roundCash(lot.price - feeOf(lot.price)), news: { kind: "sold", item: brief(lot.item), nick, price: lot.price } });
    treasury.uah(ctx.sink, "auctionFee", feeOf(lot.price));
    return { item: brief(lot.item) };
  },
  // Back to the storage: a lot at any time, a bidding only while nobody has bid.
  drop({ board, uid, give }, { id }) {
    const lot = board.lots.find((one) => one.id === id && one.uid === uid) || fail("not-found", GONE);
    if (lot.bids.length) fail("failed-precondition", "Ставка вже є, тож зняти з торгів не можна.");
    board.lots = board.lots.filter((one) => one !== lot);
    give(uid, { item: asWas(lot.item) });
  },
  sell({ board, value, uid, nick }, request, ctx) {
    if (board.lots.filter((lot) => lot.uid === uid).length >= RULES.lots) fail("failed-precondition", `Одночасно можна продавати не більше ${RULES.lots} речей.`);
    if (board.lots.length >= RULES.all) fail("resource-exhausted", "На Аукціоні зараз немає вільного місця. Спробуй пізніше.");
    const { mode, price, hours } = request, item = takeThing(value, request, ctx);
    board.lots.push({ id: ctx.newId(), mode, uid, nick, item, bids: [], n: 0, bidders: [], startedAt: ctx.nowMs, ...(mode === "bid" ? { start: price, endsAt: ctx.nowMs + hours * HOUR_MS } : { price }) });
  },
  order({ board, value, uid, nick }, { want, price }, ctx) {
    if (board.orders.filter((order) => order.uid === uid).length >= RULES.orders) fail("failed-precondition", `Одночасно можна мати не більше ${RULES.orders} замовлень.`);
    if (board.orders.length >= RULES.all) fail("resource-exhausted", "На дошці зараз немає вільного місця. Спробуй пізніше.");
    pay(value, price);
    board.orders.push({ id: ctx.newId(), uid, nick, want, price, at: ctx.nowMs });
  },
  undo({ board, uid, give }, { id }) {
    const order = board.orders.find((one) => one.id === id && one.uid === uid) || fail("not-found", "Це замовлення вже виконано.");
    board.orders = board.orders.filter((one) => one !== order);
    give(uid, { uah: order.price });
  },
  give({ board, value, uid, nick, give }, request, ctx) {
    const order = board.orders.find((one) => one.id === request.id) || fail("not-found", "Це замовлення вже виконав хтось інший або його зняли.");
    if (order.uid === uid) fail("failed-precondition", "Це твоє замовлення.");
    const item = takeThing(value, request, ctx);
    if (!suits(order.want, item)) fail("failed-precondition", "Ця річ не підходить до замовлення.");
    board.orders = board.orders.filter((one) => one !== order);
    give(uid, { uah: roundCash(order.price - feeOf(order.price)) });
    treasury.uah(ctx.sink, "auctionFee", feeOf(order.price));
    give(order.uid, { item: asNew(item), news: { kind: "brought", item: brief(item), nick, price: order.price } });
  }
};

/*
 * One action of the player `uid`. `value` is the player's laboratory, already settled to ctx.nowMs; ctx: { nowMs, newId, card (the
 * stored card of the request), design (the stored design floor, when packLook needs it) }.
 * Returns { board, lab, saved: [cards for the player's storage], dropped: [ids], gifts: Map of the other players, result } and leaves
 * the input untouched. What is due is closed first, whatever the action is.
 */
function trade({ board: source, lab: before, uid, nick }, request, ctx) {
  const board = clone(source), value = clone(before), dropped = [], saved = [], gifts = makeGifts(ctx);
  // What comes to the player during the action is there at once.
  const give = (to, gift) => {
    if (to !== uid) { gifts.give(to, gift); return; }
    const mine = makeGifts(ctx);
    mine.give(uid, gift);
    saved.push(...receive(value, mine.all.get(uid)));
  };
  closeDue(board, ctx.nowMs, give, ctx.sink);
  const result = ACTIONS[request.do]({ board, value, uid, nick, give }, request, { ...ctx, drop: (id) => dropped.push(id) }) || null;
  return { board, lab: value, saved, dropped, gifts: gifts.all, result };
}

// The account is deleted: the player's things and orders leave the board, whoever has bid for them gets the money back. A bid of
// the player stays: the seller is paid when the hammer falls.
function removePlayer(source, uid, ctx) {
  const board = clone(source), gifts = makeGifts(ctx);
  board.lots.filter((lot) => lot.uid === uid && lot.bids.length).forEach((lot) => {
    const last = lastOf(lot);
    gifts.give(last.uid, { uah: last.amount, news: { kind: "removed", item: brief(lot.item), back: last.amount } });
  });
  board.lots = board.lots.filter((lot) => lot.uid !== uid);
  board.orders = board.orders.filter((order) => order.uid !== uid);
  return { board, gifts: gifts.all };
}
const hasPlayer = (board, uid) => board.lots.some((lot) => lot.uid === uid) || board.orders.some((order) => order.uid === uid);

// ---- What the browser sees ----

// The hours a card has worked since its repair are shown to the buyer (the owner's decision of 26.12.2026), in whole hours: when
// it will stop still nobody knows.
function publicItem(item) {
  if (item.type !== "card") return { type: "part", part: item.part, q: item.q };
  const { id, ...card } = lab.publicCard(lab.normalizeCard(handedOver(item))); // eslint-disable-line no-unused-vars
  return { type: "card", card: { ...card, workedH: Math.floor((item.card.workedMs || 0) / HOUR_MS) } };
}
function publicBoard(board, uid) {
  return clone({
    rev: board.rev,
    lots: board.lots.map((lot) => ({
      id: lot.id, mode: lot.mode, seller: lot.nick, mine: lot.uid === uid, item: publicItem(lot.item), startedAt: lot.startedAt,
      ...(lot.mode === "bid" ? { start: lot.start, endsAt: lot.endsAt, n: lot.n, was: lot.bidders.includes(uid), bids: lot.bids.map((bid) => ({ nick: bid.nick, amount: bid.amount, at: bid.at, mine: bid.uid === uid })) } : { price: lot.price })
    })),
    orders: board.orders.map((order) => ({ id: order.id, nick: order.nick, mine: order.uid === uid, want: order.want, price: order.price }))
  });
}

module.exports = { RULES, feeOf, leastOf, suits, normalizeBoard, checkRequest, isDue, settleBoard, trade, receive, removePlayer, hasPlayer, publicBoard };
