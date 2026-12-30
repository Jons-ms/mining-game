"use strict";
/*
 * The administration of the game, as pure functions (no Firebase). Firestore side: lib/admin-service.js, the one callable
 * `adminAction` (index.js) and the scheduled `adminBot`.
 *
 *  - adminConfig/main = { admins: [uid], banned: [uid], bot: { ... }, coinBot: { ... } } is the whole configuration. The owner puts the first
 *    UIDs there with scripts/admin-roles.js (workflow steps `admin-grant` / `admin-revoke`); after that the admins may
 *    grant and revoke each other from the console, but an admin can never drop the last admin or themselves.
 *  - `banned` is a short list of UIDs that may not play. It is in the same document as the admins, so every handler
 *    gets it from one cached read, never one read per request (the free-quota design of index.js).
 *  - An admin is an ordinary player with powers, not a separate kind of account: the market making below happens as
 *    their own laboratory, through exactly the actions a player has (lib/lab-market.js, lib/lab-coins.js). So nothing of
 *    the economy has a back door, and every lot of the bot carries the nickname of the admin who sells it.
 *  - The bot exists because the game has few players: an empty auction and an empty market of coins mean nobody can buy
 *    a card, a part or somebody else's coin. The plan below only ADDS what is missing up to the configured minimums,
 *    never cancels or outbids what players did, and never sells below `bot.floor`.
 */
const engine = require("./engine.js");
const rules = require("./lab-rules.js");
const transfers = require("./transfers.js");
const coinBot = require("./coin-bot.js");

const { GameError } = engine;
const fail = (code, message) => { throw new GameError(code, message); };
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === "string" && item) : []);
const unique = (value) => [...new Set(value)];

const CONFIG_COLLECTION = "adminConfig";
const CONFIG_DOC = "main";
const BANS = "bans"; // bans/{uid} = { at, by, nick, reason }: why and by whom. The list that is checked is in the config.
const MAX_ADMINS = 8;
const MAX_BANNED = 500;
const MAX_REASON = 200;
const CONFIG_CACHE_MS = 60000; // as long as the cache of labConfig/access (lib/lab-service.js): a ban takes effect within a minute

// What the bot keeps on the boards. Every number may be changed from the console; these are the defaults.
const BOT = {
  on: false, // off until the owner switches it on
  lots: 4, // ready-to-buy lots of the bot on the auction (mode "lot")
  bids: 1, // biddings of the bot
  orders: 3, // buy orders of the bot, so a player always has somebody to sell a part to
  hours: 24, // how long a bidding of the bot runs (one of rules.AUCTION.hours)
  coinOffers: 2, // re-sale offers of the bot per open batch of somebody else's coin
  coinBuy: 5, // coins the bot buys of a batch nobody has bought from yet
  mark: 1.2, // what the bot asks above what it paid, when it re-sells coins
  floor: 0.5, // never sell a thing for less than this part of what the game says it is worth
  spend: 200000, // UAH of one tick, at most
  minVault: 1000000 // below this much in the vault a tick only sells, and the console says to restock
};

/*
 * The names the market maker signs its lots and offers with. One nickname on every lot of the game would look odd, so a
 * lot carries one of these instead of the admin's own nickname — the owner's decision of 27.12.2026. The name is only a
 * label on the lot: the goods, the money and the laboratory are the admin account's, and the console counts the lots of
 * the bot by UID, never by name. A name that a real player already has is never used (see `taken` in botPlan).
 */
const TRADERS = ["Nexaro", "Kyro", "Novex", "Astrix", "Veltrix", "Ryven", "Zerion", "Noxen", "Спектрін", "Рейвен", "Флінт", "Байт", "Кібер", "Лунар", "Морф"];

// Always the same name for the same thing, so a trader does not change identity between ticks, and two lots of one tick
// are rarely from the same one.
function traderFor(key, taken = new Set(), index = 0) {
  const free = TRADERS.filter((name) => !taken.has(name.toLowerCase()));
  const names = free.length ? free : TRADERS;
  let hash = index * 7;
  for (let i = 0; i < String(key).length; i += 1) hash = (hash * 31 + String(key).charCodeAt(i)) % 100000;
  return names[hash % names.length];
}

// What the admin's own laboratory keeps in store, so there is always something to put on the auction. Minted by
// `restock`, never taken from a player.
const STOCK = {
  uah: 50000000, // in the vault of the laboratory
  parts: [45, 70, 88, 100], // one part of every kind with each of these successes, %
  cards: [
    { chip: "cryp", percents: [100, 100, 100, 100, 100] },
    { chip: "cryp", percents: [70, 75, 65, 72, 80] },
    { chip: "blue", percents: [88, 90, 85, 92, 86] },
    { chip: "blue", percents: [55, 60, 50, 58, 62] }
  ]
};

// ---- The configuration ----

function normalizeBot(saved) {
  const data = isObject(saved) ? saved : {};
  const whole = (key, min, max) => {
    const value = Math.round(Number(data[key]));
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : BOT[key];
  };
  const real = (key, min, max) => {
    const value = Number(data[key]);
    return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : BOT[key];
  };
  return {
    on: data.on === true,
    lots: whole("lots", 0, 20),
    bids: whole("bids", 0, 10),
    orders: whole("orders", 0, 10),
    hours: rules.AUCTION.hours.includes(Math.round(Number(data.hours))) ? Math.round(Number(data.hours)) : BOT.hours,
    coinOffers: whole("coinOffers", 0, 5),
    coinBuy: whole("coinBuy", 0, 1000),
    mark: real("mark", 1, 5),
    floor: real("floor", 0.1, 2),
    spend: whole("spend", 0, 100000000),
    minVault: whole("minVault", 0, 1000000000)
  };
}

function normalizeConfig(saved) {
  const data = isObject(saved) ? saved : {};
  return {
    admins: unique(list(data.admins)).slice(0, MAX_ADMINS),
    banned: unique(list(data.banned)).slice(0, MAX_BANNED),
    bot: normalizeBot(data.bot),
    coinBot: coinBot.normalizeSettings(data.coinBot)
  };
}

const isAdmin = (config, uid) => Boolean(uid) && config.admins.includes(uid);
const isBanned = (config, uid) => Boolean(uid) && config.banned.includes(uid);

// The admins as they are after a change. Never empty, and an admin never drops themselves: a mistake there would lock
// the console for everybody.
function withAdmin(config, { uid, on, by }) {
  if (uid === by && !on) fail("failed-precondition", "Себе з адміністраторів не прибирають.");
  const admins = on ? unique(config.admins.concat(uid)) : config.admins.filter((one) => one !== uid);
  if (admins.length > MAX_ADMINS) fail("resource-exhausted", `Адміністраторів може бути не більше ${MAX_ADMINS}.`);
  if (!admins.length) fail("failed-precondition", "Має лишитись хоча б один адміністратор.");
  return admins;
}

// An admin is never banned: a ban of an admin would be a locked console too.
function withBan(config, { uid, on }) {
  if (on && isAdmin(config, uid)) fail("failed-precondition", "Адміністратора не блокують. Спершу прибери його з адміністраторів.");
  const banned = on ? unique(config.banned.concat(uid)) : config.banned.filter((one) => one !== uid);
  if (banned.length > MAX_BANNED) fail("resource-exhausted", "Список блокувань переповнений.");
  return banned;
}

// ---- What the console sends ----

// A Firebase UID is 28 characters, but nothing here depends on its length: the real check is that a player with this id
// exists (lib/admin-service.js). Only the shape is refused here, so no path and no query can be smuggled in.
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const uidOf = (value) => (typeof value === "string" && UID.test(value) ? value : fail("invalid-argument", "Невірний гравець."));
const reasonOf = (value) => String(value == null ? "" : value).trim().slice(0, MAX_REASON);
/*
 * Money for a player, or money taken back: `currency` is named as everywhere else in the two banks (lib/transfers.js:
 * uah, cryp, blue), `where` says which of them — "bank" is the ordinary bank (the balance of the farm), "vault" the bank
 * of the laboratory, the money a player trades with on the auction and the market of coins.
 * Bitc is never minted: its rate is counted from the Bitc the players really hold, so made-up Bitc would move the rate
 * for everybody.
 */
const GIFTS = ["uah", "cryp", "blue"];
const WHERE = ["bank", "vault"];
function giftOf({ uid, currency, amount, where }) {
  const id = currency === "cash" ? "uah" : currency; // an older console called the hryvnia by its balance key
  if (!GIFTS.includes(id)) fail("invalid-argument", "Цю валюту нараховувати не можна.");
  const place = where === undefined ? "bank" : where;
  if (!WHERE.includes(place)) fail("invalid-argument", "Невідомий гаманець.");
  const sum = Number(amount);
  if (!Number.isFinite(sum) || sum === 0 || Math.abs(sum) > 1000000000) fail("invalid-argument", "Невірна сума.");
  return { uid: uidOf(uid), currency: id, where: place, amount: engine.round(sum, transfers.RULES[id].digits) };
}

const REQUESTS = {
  overview: () => ({}),
  players: () => ({}),
  player: ({ uid }) => ({ uid: uidOf(uid) }),
  ban: ({ uid, reason }) => ({ uid: uidOf(uid), reason: reasonOf(reason) }),
  unban: ({ uid }) => ({ uid: uidOf(uid) }),
  remove: ({ uid, confirm }) => (confirm === true ? { uid: uidOf(uid) } : fail("failed-precondition", "Потрібне підтвердження видалення.")),
  grant: ({ uid }) => ({ uid: uidOf(uid) }),
  revoke: ({ uid }) => ({ uid: uidOf(uid) }),
  impersonate: ({ uid }) => ({ uid: uidOf(uid) }),
  give: (payload) => giftOf(payload),
  bot: ({ set }) => (set === undefined ? {} : { set: normalizeBot(set) }),
  treasury: () => ({}), // the treasury of the game (lib/treasury.js): read only, nothing to change
  tick: () => ({}),
  restock: () => ({}),
  ...coinBot.REQUESTS // the coins of the bot itself: coinBot, coinIdea, coinCreate ... (lib/coin-bot.js)
};

function checkRequest(payload) {
  const data = isObject(payload) ? payload : {};
  if (!Object.prototype.hasOwnProperty.call(REQUESTS, data.do)) fail("invalid-argument", "Невідома дія.");
  return { do: data.do, ...REQUESTS[data.do](data) };
}

// ---- What the console sees ----

// One line of the list of players. Balances and nickname are shown: this answer goes to an admin only, never to a player.
function publicPlayer(uid, state, { rates, config, labOf = null } = {}) {
  const value = engine.normalizeState(state, 0);
  const prices = { cryp: Number(rates && rates.cryp) || 0, blue: Number(rates && rates.blue) || 0 };
  return {
    uid,
    nick: value.playerName,
    cash: engine.roundCash(value.cash),
    cryp: value.cryp,
    blue: value.blue,
    bitc: value.bitc,
    capital: engine.capitalOf(value, prices),
    gpus: engine.installedGpus(value).length,
    hasLab: value.hasLab === true,
    hasExtraField: value.hasExtraField === true,
    hasThirdField: value.hasThirdField === true,
    debt: engine.roundCash(value.electricity.debt),
    seenAt: Number(value.seenAt) || 0,
    admin: isAdmin(config, uid),
    banned: isBanned(config, uid),
    ...(labOf ? { lab: labOf } : {})
  };
}

// ---- The market maker ----

// What a part is worth: the raw material it is made of (the prices of the game itself), from half that for a bad part up
// to twice it for a perfect one. Nothing here is invented: PRICES.raw and RECIPES are what a player pays in the shop.
const rawCost = (part) => Object.entries(rules.RECIPES[part] || {}).reduce((sum, [material, grams]) => sum + (grams / 1000) * rules.PRICES.raw[material], 0);
const partWorth = (part, q) => Math.max(1, Math.round(rawCost(part) * (0.5 + 1.5 * (q / rules.Q_MAX))));
// What a card is worth: what the game says this chip with these parts mines in a day, in UAH. `parts` is the array of a
// stored card (lib/lab-engine.js), in the order of rules.MACHINES.
function cardWorth({ chip, parts }) {
  const stats = rules.cardStats(chip, parts);
  const perMs = rules.speedPerMs(chip, stats.speed);
  const worth = rules.WORTH[chip] === undefined ? rules.OWN.worth : rules.WORTH[chip];
  return Math.max(100, Math.round(perMs * rules.HOUR_MS * 24 * worth));
}

const priceOf = (item) => (item.type === "part" ? partWorth(item.part, item.q) : cardWorth(item.card));

/*
 * What the bot does this tick. Pure: it is given the boards as they are stored, the admin's own laboratory and the
 * settings, and returns the actions to run, in order, through the ordinary player path (labAction, type "market" or
 * "coins"). It only adds; it never removes or changes what anybody else put on a board.
 *
 *  - `board`: the auction (lib/lab-market.js), `coins`: the market of coins (lib/lab-coins.js), `lab`: the admin's own
 *    laboratory with its storage, `cards`: the cards in the storage as they are stored, `taken`: the nicknames real
 *    players have (lower-cased), so that no trader of the bot borrows one.
 * Every step carries `as`: the name the lot or the offer is signed with.
 */
function botPlan({ board, coins, lab, cards = [], uid, bot, nowMs, taken = new Set() }) {
  const plan = [];
  if (!bot.on) return plan;
  const vault = Number(lab && lab.vault ? lab.vault.uah : 0) || 0;
  const rich = vault >= bot.minVault;
  let spent = 0;
  const afford = (sum) => {
    if (!rich || spent + sum > bot.spend || sum > vault - spent) return false;
    spent += sum;
    return true;
  };

  // 1. Things to buy. The cards of the storage go first (a player wants a card more than a part), then the parts.
  const mine = (lot) => lot.uid === uid;
  const lots = board.lots.filter((lot) => lot.mode === "lot");
  const bids = board.lots.filter((lot) => lot.mode === "bid");
  const onBoard = new Set(board.lots.filter((lot) => lot.item.type === "card").map((lot) => lot.item.card.id));
  const free = cards.filter((card) => !onBoard.has(card.id) && card.chipQ === undefined && !card.worn);
  const parts = [];
  Object.entries((lab && lab.parts) || {}).forEach(([part, byQ]) => {
    Object.entries(byQ || {}).forEach(([q, n]) => { if (Number(n) > 1) parts.push({ type: "part", part, q: Number(q) }); });
  });
  parts.sort((a, b) => b.q - a.q);
  const stock = free.map((card) => ({ type: "card", card })).concat(parts);
  let next = 0;
  const take = () => (next < stock.length ? stock[next++] : null);

  const keyOfItem = (item) => (item.type === "card" ? item.card.id : item.part + item.q);
  const sign = (item) => traderFor(keyOfItem(item), taken, plan.length);
  for (let need = Math.max(0, bot.lots - lots.filter(mine).length); need > 0 && lots.length + plan.length < 40; need -= 1) {
    const item = take();
    if (!item) break;
    plan.push({ as: sign(item), type: "market", payload: { do: "sell", mode: "lot", price: Math.round(priceOf(item) * bot.mark), ...thingOf(item) } });
  }
  for (let need = Math.max(0, bot.bids - bids.filter(mine).length); need > 0; need -= 1) {
    const item = take();
    if (!item) break;
    plan.push({ as: sign(item), type: "market", payload: { do: "sell", mode: "bid", hours: bot.hours, price: Math.max(1, Math.round(priceOf(item) * bot.floor)), ...thingOf(item) } });
  }

  // 2. Orders, so a player always has somebody to sell a part or a card to. One per kind of part that nobody orders.
  const wanted = new Set(board.orders.filter(mine).map((order) => keyOf(order.want)));
  for (const want of ORDERS) {
    if (plan.filter((step) => step.payload.do === "order").length >= Math.max(0, bot.orders - board.orders.filter(mine).length)) break;
    if (wanted.has(keyOf(want))) continue;
    const price = Math.round((want.type === "part" ? partWorth(want.part, want.min * 4) : cardWorth({ chip: want.chip, parts: rules.MACHINES.map(() => want.min * 4) })) * bot.floor);
    if (!afford(price)) break;
    plan.push({ as: traderFor(keyOf(want), taken, plan.length), type: "market", payload: { do: "order", want, price: Math.max(1, price) } });
  }

  // 3. The coins of the other players: buy some of a fresh batch, so issuing a coin is worth something even when nobody
  //    else is online, and put what the bot holds back on the market, so a coin can always be bought.
  Object.entries(coins.coins || {}).forEach(([id, coin]) => {
    if (coin.uid === uid || coin.bot || !(coin.left > 0)) return; // `bot`: the other half of the market maker sells it already (coin-bot.js)
    const reserve = coin.reserve / coin.left; // what the reserve itself gives for one coin
    const ours = (coins.offers || []).filter((offer) => offer.coin === id && offer.uid === uid);
    const hand = { n: 0, cost: 0, ...(((coins.hold || {})[uid] || {})[id] || {}) };

    // Buying: exactly the cheapest offers of the others, at the price they really ask. `most` is that sum, so the game
    // never refuses the step with "the price has changed".
    // What the bot already supplies this coin with: in its hands and already on the market. Without counting the offers
    // it would buy the same amount again every half hour and swallow the whole batch.
    const onSale = ours.reduce((sum, offer) => sum + offer.n, 0);
    let bought = 0;
    const want = Math.max(0, bot.coinBuy - hand.n - onSale);
    if (want > 0) {
      let sum = 0;
      for (const offer of (coins.offers || []).filter((one) => one.coin === id && one.uid !== uid).sort((a, b) => a.price - b.price)) {
        if (bought >= want) break;
        const take = Math.min(want - bought, offer.n);
        bought += take;
        sum = engine.roundCash(sum + take * offer.price);
      }
      if (bought > 0 && afford(sum)) plan.push({ as: traderFor(id, taken, plan.length), type: "coins", payload: { do: "buy", id, n: bought, most: sum } });
      else bought = 0;
    }

    // Selling it on, so the coin can be bought at any hour. The price is what the bot paid, or the reserve price when it
    // paid nothing, plus the mark-up.
    const have = hand.n + bought;
    if (have > 0 && ours.length < bot.coinOffers) {
      const paid = hand.n > 0 ? hand.cost / hand.n : reserve;
      const price = Math.max(0.01, Number((Math.max(paid, reserve) * bot.mark).toFixed(2)));
      plan.push({ as: traderFor(id, taken, plan.length), type: "coins", payload: { do: "offer", id, n: have, price } });
    }
  });

  return plan;
}

// The orders the bot keeps, in this order: a working card of every chip first, then the parts.
const ORDERS = [
  { type: "card", chip: "cryp", min: 40 },
  { type: "card", chip: "blue", min: 40 },
  ...rules.CRAFT.map((part) => ({ type: "part", part, min: 50 }))
];
const keyOf = (want) => (want.type === "card" ? `card:${want.chip}` : `part:${want.part}`);
const thingOf = (item) => (item.type === "card" ? { cardId: item.card.id } : { part: item.part, q: item.q });

// What `restock` has to mint: the parts that are missing from the storage and how much the vault lacks.
function stockPlan(lab, cards = []) {
  const value = lab || null;
  const parts = {};
  for (const type of rules.MACHINES) {
    for (const percent of STOCK.parts) {
      const q = percent * 4;
      const have = Number(((value && value.parts && value.parts[type]) || {})[q]) || 0;
      if (have < 2) parts[type] = { ...parts[type], [q]: 2 };
    }
  }
  const spare = cards.filter((card) => card.chipQ === undefined && !card.worn).length;
  return {
    uah: Math.max(0, STOCK.uah - Number((value && value.vault && value.vault.uah) || 0)),
    parts,
    cards: STOCK.cards.slice(0, Math.max(0, STOCK.cards.length - spare))
  };
}

module.exports = {
  CONFIG_COLLECTION, CONFIG_DOC, BANS, CONFIG_CACHE_MS, MAX_ADMINS, MAX_REASON, BOT, STOCK, ORDERS, GIFTS, TRADERS, traderFor,
  normalizeConfig, normalizeBot, isAdmin, isBanned, withAdmin, withBan, checkRequest, publicPlayer,
  partWorth, cardWorth, priceOf, botPlan, stockPlan
};
