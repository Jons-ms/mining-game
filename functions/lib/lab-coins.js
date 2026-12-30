"use strict";
/*
 * The players' own coins and their market (floor «Ринок монет» of the laboratory), as pure functions (no Firebase). Rules: docs/lab/RULES.md,
 * section 14. Firestore side: lab-service.js (exchange, lookAtCoins, pourDue).
 *
 *  - A card with the chip of a coin mines that coin: the coins wait in the laboratory of the creator (`lab.mined`) for the next batch.
 *  - A batch is as many of the mined coins as the creator chooses, the others wait for the next batch. The creator names the price, any
 *    price, and the whole batch is on sale at once. One batch of a coin is out at a time.
 *  - The money behind the coins comes only from the Fund of the creator (30 % of the light, 20 % of what the laboratory mines and the whole
 *    worth of the work of the cards with own chips: lab-engine.js). The creator gives the coin a share of it: that part of what is in the
 *    Fund goes to the reserve at once, the same part of everything that comes later. While the batch is open the share can only grow, and
 *    nothing comes back. Which share suits the price is suggested by the browser (lab-exchange.js, sharesFor).
 *  - The price of the reserve = the reserve / the coins that are out: what a coin is worth even if nobody buys it. Players sell to each
 *    other at any price they like, also below the reserve, without a fee.
 *  - Whoever has bought a coin may give it back to the reserve at any time: 3 % go to the creator, the coin burns.
 *  - After 30 days the creator may close the batch: the reserve buys out what the others have, without a fee; the creator's own coins
 *    burn, their money goes to the reserve of the next batch.
 *  - What is left in the reserve when a batch is over (`rest`, the part of the creator's unsold coins) waits for the next batch, unless the
 *    creator takes it: back to the Fund, or to the vault for a fee of 15 % that leaves the game (the owner's rule of 27.12.2026).
 *  - Up to 5 coins of a player are on the market at a time, one batch of each; a player may make as many coins as they like. Issuing is
 *    free. The creator neither buys nor gives back coins of their own.
 *  - Whoever has bought a coin gets its card in the vault, and may send the coins to another card of the same coin (transfer-service.js,
 *    createCoins). The creator only sells, so the creator has no such card. While the sender may still cancel, the coins are in `sent`.
 *
 *  - A coin with `bot` was issued by the market maker of the administration (coin-bot.js, launch): nobody mined it, its reserve was paid from
 *    the vault of the admin account, and `as` is the name it is signed with. For everybody who holds it the rules are the same.
 *
 * The board is all coins of all players: { rev, ids, codes, names, coins, offers, hold, sent }. Players are known by their UID there, publicBoard() is all
 * the browser gets. A coin has two names: `id` on the board, and `drawn`, the one it has in the design of its creator ("c3"); the creator's
 * laboratory and browser know only the second one. `cash`, `fund`, `news` and `mined` are on the board only while an action runs (trade):
 * they belong to the laboratories.
 */
const { GameError, roundCoin } = require("./engine.js");
const bitcMarket = require("./bitc-market.js");
const { dayKey } = require("./transfers.js");
const treasury = require("./treasury.js");

const FEE = 0.03, CLOSE_DAYS = 30, HOUR_MS = 3600000, DAY_MS = 24 * HOUR_MS, MAX_COINS = 5, MAX_OFFERS = 10, MIN_PRICE = 0.01, MAX_PRICE = 999999999;
const ALL_OFFERS = 1000; // of all players: the board is one document of 1 MiB at most
const ROOM = 600000; // bytes of the board; a new coin needs room below that. A coin takes 1 KB, with a long chart and drawings of its own 3 KB
const FIRST_CODE = 3005, LAST_CODE = 8999; // the first four digits of the cards of a coin; 3001-3004 are the vault, 9001-9004 the ordinary bank
const DEBT_FEE = 0.25; // of a transfer during a debt of the laboratory
const REST_FEE = 0.15; // of the rest of a reserve that goes to the vault
const MARKS = 64, MARK_MS = HOUR_MS / 2; // the chart of a batch: so many points, never closer to each other
const MAX_NEWS = 20;
const TAKEN = ["CRYP", "BLUE", "BITC", "UAH", "ГРН"];

const cents = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const down = (value) => Math.floor(value * 100 + 1e-6) / 100;
const clone = (value) => JSON.parse(JSON.stringify(value));
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const fail = (message, code = "failed-precondition") => { throw new GameError(code, message); };
const whole = (n) => (Number.isSafeInteger(n) && n > 0 ? n : fail("Вкажи цілу кількість монет.", "invalid-argument"));

const priceOf = (coin) => (coin.left > 0 ? coin.reserve / coin.left : coin.last || 0);

// `codes`: the last four digits given to a coin. A coin from before the cards gets its own here, in the order the coins were made.
function newBoard({ rev = 0, ids = 0, codes = FIRST_CODE - 1, names = {}, coins = {}, offers = [], hold = {}, sent = [] } = {}) {
  const board = { rev, ids, codes, names, coins, offers, hold, sent, cash: {}, fund: {}, news: {} };
  Object.values(coins).forEach((coin) => { if (!coin.code) coin.code = nextCode(board); });
  // The first coins of the bot could come out with words on the reverse that nobody had written.
  Object.values(coins).forEach(({ bot, design }) => { if (bot && design.back === "words" && !(design.motto || "").trim()) design.back = "one"; });
  return board;
}
const nextCode = (board) => (board.codes < LAST_CODE ? String(board.codes += 1) : fail("Нових монет уже не випускають.", "resource-exhausted"));
const handOf = (board, uid, id) => ((board.hold[uid] = board.hold[uid] || {})[id] = board.hold[uid][id] || { n: 0, cost: 0 });
const pay = (board, uid, sum) => { board.cash[uid] = cents((board.cash[uid] || 0) + sum); };
const nameOf = (board, uid) => board.names[uid] || uid;
const creatorOf = (board, coin) => coin.as || nameOf(board, coin.uid);
const publicId = (coin, uid) => (coin.uid === uid ? coin.drawn : coin.id);
const tell = (board, uid, at, { coin, ...news }) => { (board.news[uid] = board.news[uid] || []).push({ id: "c" + (board.ids += 1), at, coin: publicId(coin, uid), tick: coin.tick, ...news }); };
const coinOf = (board, id) => (typeof id === "string" && has(board.coins, id) ? board.coins[id] : fail("Такої монети немає.", "not-found"));
const openOf = (board, id) => { const coin = coinOf(board, id); return coin.left > 0 ? coin : fail("Ця партія вже закрита."); };
const ownOf = (board, uid, id) => { const coin = coinOf(board, id); return coin.uid === uid ? coin : fail("Це не твоя монета."); };
const coinsBy = (board, uid) => Object.values(board.coins).filter((coin) => coin.uid === uid);
const openBy = (board, uid) => coinsBy(board, uid).filter((coin) => coin.left > 0);
// The currency of a card in the vault: "coin:m3".
const currencyOf = (id) => "coin:" + id;
const idOf = (currency) => { const found = /^coin:(m\d{1,9})$/.exec(String(currency)); return found ? found[1] : null; };
const checkPrice = (price) => { if (typeof price !== "number" || !(price >= MIN_PRICE && price <= MAX_PRICE) || cents(price) !== price) fail("Вкажи ціну, не більше двох знаків після коми.", "invalid-argument"); };
const checkShare = (board, uid, id, share) => { if (!Number.isInteger(share) || share < 0 || share > 100 - sharesOf(board, uid, id)) fail("Такої частки у Фонді вже немає."); };
const sharesOf = (board, uid, but) => coinsBy(board, uid).reduce((sum, coin) => sum + (coin.id !== but && coin.left > 0 ? coin.share : 0), 0);

// A point of the chart. The newest one moves with the time until it is half an hour away from the one before; when there are too many,
// the one that stands closest to its neighbours goes. The first one, the day of the issue, always stays.
function mark(coin, at) {
  const { hist } = coin, last = hist.length - 1, point = [at, cents(priceOf(coin))];
  if (last > 0 && hist[last][0] - hist[last - 1][0] < MARK_MS) hist[last] = point; else hist.push(point);
  if (hist.length <= MARKS) return;
  let close = 1;
  for (let i = 2; i < hist.length - 1; i += 1) if (hist[i + 1][0] - hist[i - 1][0] < hist[close + 1][0] - hist[close - 1][0]) close = i;
  hist.splice(close, 1);
}

// ---- The Fund ----

// What the Fund brings a day, from { "2026-12-26": UAH }: the average of the last 7 days, or of fewer when the first money is younger. Whoever
// has stopped playing brings less and less, and after a week nothing.
const daysFrom = (day, today) => Math.round((Date.parse(today) - Date.parse(day)) / DAY_MS);
function flowOf(days, nowMs) {
  const today = dayKey(nowMs), paid = Object.keys(days).filter((day) => days[day] > 0 && day <= today).sort();
  return { first: paid[0] || today, days: Object.fromEntries(paid.filter((day) => daysFrom(day, today) < 7).map((day) => [day, cents(days[day])])) };
}
function perDayOf(flow, nowMs) {
  if (!flow) return 0;
  const today = dayKey(nowMs), sum = Object.entries(flow.days).reduce((all, [day, value]) => all + (daysFrom(day, today) < 7 ? value : 0), 0);
  return sum / Math.max(1, Math.min(7, daysFrom(flow.first, today) + 1));
}
// Money comes into the Fund: every open coin gets the share it was promised. `shares`: { coin: % }. Returns { parts: { coin: UAH }, rest }.
function divide(shares, sum) {
  const parts = {};
  let rest = cents(sum);
  for (const [id, share] of Object.entries(shares)) {
    parts[id] = down(sum * share / 100);
    rest = cents(rest - parts[id]);
  }
  return { parts, rest };
}
function pour(coin, sum, at) { coin.reserve = cents(coin.reserve + sum); mark(coin, at); }
// The two together, for somebody whose laboratory is not looked at (the tests and the preview).
function inflow(board, uid, sum, at) {
  const { parts, rest } = divide(Object.fromEntries(coinsBy(board, uid).filter((coin) => coin.left > 0 && coin.share).map((coin) => [coin.id, coin.share])), sum);
  Object.entries(parts).forEach(([id, part]) => pour(board.coins[id], part, at));
  board.fund[uid] = cents((board.fund[uid] || 0) + rest);
}
// The share of the Fund a coin gets from now on; its part of what is in the Fund already goes to the reserve at once.
function give(board, coin, share) {
  const part = down((board.fund[coin.uid] || 0) * (share - coin.share) / 100);
  board.fund[coin.uid] = cents((board.fund[coin.uid] || 0) - part);
  coin.reserve = cents(coin.reserve + part);
  coin.share = share;
}

/*
 * What comes into the Fund of a laboratory is divided there at once (lab-engine.js, toFund), but the parts of the coins wait in
 * lab.feeds = { drawn: { share, due } }, so that the board is not written with every heartbeat. Here they reach the reserves (changes both).
 * It happens before every action of the creator on the market, and otherwise once an hour of the game (isFeedDue).
 */
function feed(board, lab, uid, at) {
  const open = Object.fromEntries(coinsBy(board, uid).filter((coin) => coin.left > 0).map((coin) => [coin.drawn, coin]));
  Object.entries(lab.feeds).forEach(([id, { due }]) => {
    if (has(open, id)) { if (due > 0) pour(open[id], due, at); } else lab.fund = cents(lab.fund + due); // the last coin was given back meanwhile
  });
  setFeeds(board, lab, uid, at);
}
// The laboratory learns which coins it feeds, the coins what the Fund gets a day.
function setFeeds(board, lab, uid, at) {
  const open = coinsBy(board, uid).filter((coin) => coin.left > 0), flow = flowOf(Object.fromEntries(Object.entries(lab.days).map(([day, totals]) => [day, totals.fund || 0])), at);
  open.forEach((coin) => { coin.flow = flow; });
  lab.feeds = Object.fromEntries(open.filter((coin) => coin.share > 0).map((coin) => [coin.drawn, { share: coin.share, due: 0 }]));
  lab.fedAt = at;
}
const isFeedDue = (lab, at) => at - lab.fedAt >= HOUR_MS && Object.values(lab.feeds).some(({ due }) => due > 0);

// ---- A coin and its batches ----

function create(board, uid, { id = "m" + (board.ids + 1), drawn = id, name = "", tick = "", design = {} }) {
  if (has(board.coins, id) || coinsBy(board, uid).some((coin) => coin.drawn === drawn)) fail("Така монета вже є.");
  if (Buffer.byteLength(pack(board).data) >= ROOM) fail("На Ринку монет зараз немає вільного місця. Спробуй пізніше.", "resource-exhausted");
  const short = tick.trim().toUpperCase();
  if (short && (TAKEN.includes(short) || Object.values(board.coins).some((coin) => coin.tick.trim().toUpperCase() === short))) fail(`Коротке ім’я ${tick.trim()} вже зайняте. Зміни його в Монетному пресі.`);
  board.ids += 1;
  board.coins[id] = { id, uid, code: nextCode(board), drawn, name, tick, design, batch: 0, issued: 0, left: 0, reserve: 0, share: 0, mined: 0, rest: 0, last: 0, start: 0, earned: 0, openedAt: 0, hist: [] };
  return board.coins[id];
}
function work(board, id, n) { const coin = coinOf(board, id); coin.mined = Math.round((coin.mined + n) * 1e6) / 1e6; }

function issue(board, uid, { id, n, price, share = 0 }, at) {
  const coin = ownOf(board, uid, id), ready = Math.floor(coin.mined + 1e-9);
  if (coin.left > 0) fail("Нова партія вийде, коли закриється попередня.");
  if (openBy(board, uid).length >= MAX_COINS) fail(`На Ринку одночасно може бути до ${MAX_COINS} твоїх монет. Спершу закрий партію однієї з них.`);
  if (ready < 1) fail("Спершу намайни хоча б одну монету.");
  if (whole(n) > ready) fail(`Намайнено лише ${ready}.`);
  checkPrice(price);
  checkShare(board, uid, id, share);
  Object.assign(coin, { batch: coin.batch + 1, issued: n, left: n, reserve: coin.rest, mined: Math.max(0, Math.round((coin.mined - n) * 1e6) / 1e6), rest: 0, share: 0, start: price, openedAt: at, earned: 0, hist: [] });
  handOf(board, uid, id).n = n;
  give(board, coin, share);
  sell(board, uid, id, price);
  mark(coin, at);
}
// All the coins the creator still has stand on the market at one price.
function sell(board, uid, id, price) {
  const hand = handOf(board, uid, id), old = board.offers.filter((one) => one.uid === uid && one.coin === id), n = old.reduce((sum, one) => sum + one.n, hand.n);
  board.offers = board.offers.filter((one) => !old.includes(one));
  hand.n = 0;
  if (n) board.offers.push({ id: "f" + (board.ids += 1), uid, coin: id, n, price, cost: 0, ...(board.coins[id].as ? { as: board.coins[id].as } : {}) });
}
function reprice(board, uid, { id, price }) {
  const coin = ownOf(board, uid, id);
  openOf(board, id);
  checkPrice(price);
  if (!handOf(board, uid, id).n && !board.offers.some((one) => one.uid === uid && one.coin === id)) fail(`Усі твої ${coin.tick || "монети"} вже продано.`);
  sell(board, uid, id, price);
}
function promise(board, uid, { id, share }, at) {
  const coin = ownOf(board, uid, id);
  if (!(coin.left > 0) || !Number.isInteger(share) || share < coin.share) fail("Частку Фонду можна лише збільшити.");
  checkShare(board, uid, id, share);
  give(board, coin, share);
  mark(coin, at);
}

// The rest of the reserve between two batches: `to` "fund" or "vault". Returns what has come.
// To the vault it costs REST_FEE, and that fee leaves the game: into the treasury (lib/treasury.js).
function takeRest(board, uid, { id, to }, at, as, sink = null) {
  const coin = ownOf(board, uid, id);
  if (to !== "fund" && to !== "vault") fail("Невідома дія.", "invalid-argument");
  if (coin.left > 0) fail("Залишок резерву можна забрати, коли партію закрито.");
  if (!(coin.rest > 0)) fail("Залишку в резерві немає.");
  const sum = coin.rest, get = to === "fund" ? sum : cents(sum - cents(sum * REST_FEE));
  coin.rest = 0;
  if (to === "fund") board.fund[uid] = cents((board.fund[uid] || 0) + get); else pay(board, uid, get);
  treasury.uah(sink, "coinRestFee", cents(sum - get));
  return get;
}

// ---- The market ----

// `as`: the name the market maker of the administration trades under (lib/admin.js). Only the console can pass it; it is
// kept on the offer itself, so the real `names` map of the board stays as it is.
function offer(board, uid, { id, n, price }, at, as) {
  if (openOf(board, id).uid === uid) fail("Ціна твоїх монет одна на всю партію. Зміни її в монеті.");
  const hand = handOf(board, uid, id);
  if (whole(n) > hand.n) fail("Стільки монет у тебе немає.");
  checkPrice(price);
  if (board.offers.filter((one) => one.uid === uid).length >= MAX_OFFERS) fail(`Можна мати до ${MAX_OFFERS} пропозицій одночасно.`);
  if (board.offers.length >= ALL_OFFERS) fail("На Ринку зараз немає вільного місця. Спробуй пізніше.", "resource-exhausted");
  const cost = cents(hand.cost * n / hand.n);
  hand.n -= n; hand.cost = cents(hand.cost - cost);
  board.offers.push({ id: "f" + (board.ids += 1), uid, coin: id, n, price, cost, ...(as ? { as } : {}) });
}
function take(board, uid, { offer: which }) {
  const one = board.offers.find((item) => item.id === which && item.uid === uid) || fail("Цих монет уже немає на Ринку.", "not-found");
  const hand = handOf(board, uid, one.coin);
  hand.n += one.n; hand.cost = cents(hand.cost + one.cost);
  board.offers = board.offers.filter((item) => item !== one);
}

// The cheapest offers of the others first. Returns the parts: [offer, how many, what it costs].
function basket(board, uid, id, n) {
  const parts = [];
  let rest = n;
  for (const one of board.offers.filter((item) => item.coin === id && item.uid !== uid).sort((a, b) => a.price - b.price)) {
    if (rest <= 0) break;
    const k = Math.min(rest, one.n);
    parts.push([one, k, cents(k * one.price)]);
    rest -= k;
  }
  return { parts, n: n - rest, sum: cents(parts.reduce((sum, part) => sum + part[2], 0)) };
}
// `most`: what the player has agreed to pay.
function buy(board, uid, { id, n, most }, at, as) {
  const coin = openOf(board, id);
  if (coin.uid === uid) fail("Свою монету купити не можна.");
  const found = basket(board, uid, id, whole(n));
  if (found.n < n) fail("Стільки монет уже не продають.");
  if (typeof most !== "number" || !(found.sum <= most + 0.005)) fail("Ціна вже змінилась. Подивись на нову.");
  if (found.sum > (board.cash[uid] || 0)) fail("У Сховищі недостатньо гривень. Перекажи їх зі звичайного Банку на картку Сховища.");
  const hand = handOf(board, uid, id);
  for (const [one, k, sum] of found.parts) {
    one.cost = cents(one.cost - one.cost * k / one.n);
    one.n -= k;
    pay(board, one.uid, sum);
    if (one.uid === coin.uid) coin.earned = cents(coin.earned + sum);
    tell(board, one.uid, at, { kind: "sold", coin, n: k, sum, nick: as || nameOf(board, uid) });
  }
  board.offers = board.offers.filter((one) => one.n > 0);
  pay(board, uid, -found.sum);
  hand.n += n; hand.cost = cents(hand.cost + found.sum);
  return found.sum;
}

// What the reserve gives for `n` coins: { gross, fee, get }.
function returnOf(coin, n) {
  const gross = n >= coin.left ? coin.reserve : down(n * priceOf(coin)), fee = cents(gross * FEE);
  return { gross, fee, get: cents(gross - fee) };
}
function giveBack(board, uid, { id, n }, at) {
  const coin = openOf(board, id), hand = handOf(board, uid, id);
  if (coin.uid === uid) fail("Творець не здає своїх монет у резерв.");
  if (whole(n) > hand.n) fail("Стільки монет у тебе немає.");
  const { gross, fee, get } = returnOf(coin, n);
  if (!(get > 0)) fail("Резерв цієї монети порожній.");
  hand.cost = cents(hand.cost - hand.cost * n / hand.n);
  hand.n -= n;
  burn(coin, n, gross);
  if (coin.left) mark(coin, at);
  coin.earned = cents(coin.earned + fee);
  pay(board, uid, get); pay(board, coin.uid, fee);
  return get;
}

// ---- From card to card ----

// What a transfer costs: nothing, or a quarter (whole coins, rounded up) while the laboratory of the sender has a debt. The fee burns.
function sendPrice(n, inDebt) {
  const fee = inDebt ? Math.ceil(whole(n) * DEBT_FEE - 1e-9) : 0;
  if (fee >= whole(n)) fail("Під час боргу комісія 25 %: перекажи щонайменше 2 монети.");
  return { fee, receive: n - fee };
}
// The coins leave the card of the sender and wait: `land` gives them to the other player or back.
function send(board, { id, from, to, coin: which, n, fee }) {
  const coin = openOf(board, which), hand = handOf(board, from, which);
  if (coin.uid === from) fail("Свої монети не переказують: їх продають на Ринку.");
  if (coin.uid === to) fail("Творець не приймає своїх монет. Їх можна здати в резерв.");
  if (whole(n) > hand.n) fail("Стільки монет на картці немає.");
  const cost = cents(hand.cost * n / hand.n);
  hand.n -= n; hand.cost = cents(hand.cost - cost);
  board.sent.push({ id, from, to, coin: which, n, fee, cost });
}
// Returns "done" or "cancelled". When the batch was closed meanwhile, the sender has got the money for these coins already.
function land(board, id, wanted, at) {
  const one = board.sent.find((item) => item.id === id);
  if (!one) return "cancelled";
  board.sent = board.sent.filter((item) => item !== one);
  const hand = handOf(board, wanted === "done" ? one.to : one.from, one.coin);
  if (wanted !== "done") { hand.n += one.n; hand.cost = cents(hand.cost + one.cost); return "cancelled"; }
  hand.n += one.n - one.fee; // a gift has cost nothing
  if (one.fee) { burn(board.coins[one.coin], one.fee, 0); mark(board.coins[one.coin], at); }
  return "done";
}
// The coins a player has (also those on sale), without a card in the vault yet. `cards`: { m3: number }.
function withoutCard(board, uid, cards) {
  const held = Object.entries(board.hold[uid] || {}).filter(([, { n }]) => n > 0).map(([id]) => id).concat(board.offers.filter((one) => one.uid === uid).map((one) => one.coin));
  return [...new Set(held)].filter((id) => has(board.coins, id) && board.coins[id].uid !== uid && !has(cards, id));
}

// `n` coins are no more, `gross` has left the reserve. After the last one the batch is over, and what is left waits for the next one.
function burn(coin, n, gross) {
  const price = priceOf(coin);
  coin.left -= n;
  coin.reserve = cents(coin.reserve - gross);
  if (!coin.left) Object.assign(coin, { last: cents(price), rest: cents(coin.rest + coin.reserve), reserve: 0, share: 0, hist: [] });
}

const closesAt = (coin) => coin.openedAt + CLOSE_DAYS * DAY_MS;
// How the reserve is divided when the batch is closed: what every other holder gets, and what goes on to the next batch.
function closingOf(board, id) {
  const coin = coinOf(board, id), price = priceOf(coin), owned = {};
  for (const [uid, hands] of Object.entries(board.hold)) if (hands[id] && hands[id].n) owned[uid] = hands[id].n;
  for (const one of board.offers) if (one.coin === id) owned[one.uid] = (owned[one.uid] || 0) + one.n;
  for (const one of board.sent) if (one.coin === id) owned[one.from] = (owned[one.from] || 0) + one.n;
  const mine = owned[coin.uid] || 0;
  delete owned[coin.uid];
  const paid = Object.fromEntries(Object.entries(owned).map(([uid, n]) => [uid, down(n * price)]));
  const out = cents(Object.values(paid).reduce((sum, value) => sum + value, 0));
  return { price, owned, paid, out, sold: coin.left - mine, mine, rest: cents(coin.reserve - out) };
}
function close(board, uid, { id }, at) {
  const coin = ownOf(board, uid, id);
  if (!(coin.left > 0)) fail("Партія вже закрита.");
  if (at < closesAt(coin)) fail(`Закрити партію можна через ${CLOSE_DAYS} днів після випуску.`);
  return payOut(board, coin, at);
}
function payOut(board, coin, at) {
  const { id } = coin, end = closingOf(board, id);
  Object.entries(end.paid).forEach(([who, sum]) => { pay(board, who, sum); tell(board, who, at, { kind: "closed", coin, n: end.owned[who], sum }); });
  Object.values(board.hold).forEach((hands) => { delete hands[id]; });
  board.offers = board.offers.filter((one) => one.coin !== id);
  board.sent = board.sent.filter((one) => one.coin !== id);
  Object.assign(coin, { last: cents(end.price), left: 0, reserve: 0, share: 0, rest: cents(coin.rest + end.rest), hist: [] }); // nobody looks at the chart of a closed batch
  return end;
}

// The account is deleted: the reserves of the player's coins buy out what the others have, at once and for the full price, and the coins are
// no more. What the player has bought burns, so the others have a bigger part of those reserves.
function removePlayer(board, uid, at) {
  board.sent.filter((one) => one.to === uid || one.from === uid).forEach((one) => land(board, one.id, "cancelled", at)); // what is on the way goes back
  coinsBy(board, uid).forEach((coin) => { if (coin.left > 0) payOut(board, coin, at); delete board.coins[coin.id]; });
  const owned = {};
  Object.entries(board.hold[uid] || {}).forEach(([id, { n }]) => { owned[id] = n; });
  board.offers.filter((one) => one.uid === uid).forEach((one) => { owned[one.coin] = (owned[one.coin] || 0) + one.n; });
  Object.entries(owned).forEach(([id, n]) => { if (n > 0 && has(board.coins, id)) { burn(board.coins[id], n, 0); if (board.coins[id].left) mark(board.coins[id], at); } });
  board.offers = board.offers.filter((one) => one.uid !== uid);
  delete board.hold[uid]; delete board.names[uid];
  return { gifts: giftsOf(board, uid) };
}
const hasPlayer = (board, uid) => coinsBy(board, uid).length > 0 || board.offers.some((one) => one.uid === uid) || board.sent.some((one) => one.to === uid || one.from === uid) || Object.values(board.hold[uid] || {}).some(({ n }) => n > 0);

// ---- One action of a player ----

const ACTIONS = { issue, reprice, promise, offer, take, buy, giveBack, close, takeRest };
const FIELDS = { issue: ["id", "n", "price", "share"], reprice: ["id", "price"], promise: ["id", "share"], offer: ["id", "n", "price"], take: ["offer"], buy: ["id", "n", "most"], giveBack: ["id", "n"], close: ["id"], takeRest: ["id", "to"] };
// The request rebuilt field by field: { do, ... }. What the fields hold is checked by the actions.
function checkRequest(payload) {
  if (!payload || typeof payload !== "object" || typeof payload.do !== "string" || !has(ACTIONS, payload.do)) fail("Невідома дія.", "invalid-argument");
  return Object.fromEntries([["do", payload.do]].concat(FIELDS[payload.do].map((field) => [field, payload[field]])));
}

// What an action has brought to the other players: Map of { uah, news } by UID.
const giftsOf = (board, uid) => new Map([...new Set(Object.keys(board.cash).concat(Object.keys(board.news)))].filter((who) => who !== uid && (board.cash[who] || board.news[who]))
  .map((who) => [who, { uah: board.cash[who] || 0, news: board.news[who] || [] }]));
// Puts a gift into a laboratory (changes it). Its time is not touched: the player may be away (as in lab-market.js, receive).
function receive(lab, { uah, news }) {
  lab.vault.uah = cents(lab.vault.uah + uah);
  lab.coinNews = lab.coinNews.concat(news).slice(-MAX_NEWS);
}

/*
 * Bitc on the same floor (the owner's rule of 30.12.2026): what the players have sold on the exchange (lib/bitc-market.js, stock), for the
 * rate + 3 %. The money leaves the game, as the seller was paid by the exchange; the coins come to the Bitc card of the vault.
 * `market`: moved to now. Returns { lab, market, sum } and leaves the input untouched.
 */
function checkBitcRequest({ n, most }) {
  if (typeof n !== "number" || !(n >= bitcMarket.MIN_BUY) || Math.abs(Math.round(n * 100) / 100 - n) > 1e-9) fail("Вкажи кількість від 0,01, не більше двох знаків після коми.", "invalid-argument");
  if (n > bitcMarket.MAX_BUY) fail(`За один раз можна купити не більше ${bitcMarket.MAX_BUY} Bitc.`, "invalid-argument");
  if (typeof most !== "number" || !(most > 0)) fail("Невідома ціна.", "invalid-argument");
  return { n, most };
}
function buyBitc(before, market, { n, most }, sink = null) {
  const lab = clone(before);
  if (lab.electricity.debt > 0) fail("Поки є борг за світло, купувати не можна.");
  if (n > market.stock + 1e-9) fail("Стільки Bitc на Ринку вже немає.");
  const bought = bitcMarket.buy(market, n);
  if (!(bought.sum <= most + 0.005)) fail("Курс уже змінився. Подивись на нову ціну.");
  if (bought.sum > lab.vault.uah) fail("У Сховищі недостатньо гривень. Перекажи їх зі звичайного Банку на картку Сховища.");
  lab.vault.uah = cents(lab.vault.uah - bought.sum);
  lab.vault.bitc = roundCoin(lab.vault.bitc + n);
  treasury.uah(sink, "bitcMarket", bought.sum);
  return { lab, ...bought };
}

/*
 * The exchange on the same floor (the owner's rule of 30.12.2026): CRYP, Blue and Bitc of the vault for the common rate, as on the exchange
 * of the farm, the hryvnias into the vault. During a debt of the laboratory the exchange withholds 20 %, as the other one does.
 * `rates`: { cryp, blue }; `market`: the Bitc market moved to now, for Bitc alone. `least`: what the player agrees to get.
 */
const SOLD = { cryp: "CRYP", blue: "Blue", bitc: "Bitc" };
const SALE_DEBT_FEE = 0.2;
function checkSaleRequest({ currency, n, all, least }) {
  if (!Object.hasOwn(SOLD, String(currency))) fail("Невідома валюта.", "invalid-argument");
  if (all !== true && !(typeof n === "number" && Number.isFinite(n) && n > 0)) fail("Введи кількість для продажу.", "invalid-argument");
  if (all !== true && currency === "bitc" && n > bitcMarket.MAX_SELL) fail(`За один продаж — не більше ${bitcMarket.MAX_SELL} Bitc.`, "invalid-argument");
  if (typeof least !== "number" || !(least >= 0)) fail("Невідома ціна.", "invalid-argument");
  return { currency, n: all === true ? null : roundCoin(n), least };
}
function sellMoney(before, { rates, market }, { currency, n: asked, least }, sink = null) {
  const lab = clone(before), have = lab.vault[currency], n = asked === null ? Math.min(have, currency === "bitc" ? bitcMarket.MAX_SELL : Infinity) : asked;
  if (!(n > 0) || n > have + 1e-9) fail(`У Сховищі стільки ${SOLD[currency]} немає.`);
  const sale = currency === "bitc" ? bitcMarket.sell(market, n) : { gross: n * rates[currency], market: null };
  if (!Number.isFinite(sale.gross)) fail("Спільний курс ще не завантажився.", "unavailable");
  const gross = cents(sale.gross), fee = lab.electricity.debt > 0 ? cents(gross * SALE_DEBT_FEE) : 0, sum = cents(gross - fee);
  if (!(sum >= 0.01)) fail("Занадто мала кількість для продажу.", "invalid-argument");
  if (sum < least - 0.005) fail("Курс уже змінився. Подивись на нову ціну.");
  lab.vault[currency] = roundCoin(Math.max(0, have - n));
  lab.vault.uah = cents(lab.vault.uah + sum);
  treasury.uah(sink, "debtFee", fee);
  return { lab, market: sale.market, n, sum, fee };
}

/*
 * `lab` is the player's laboratory, already settled to `at`. Returns { board, lab, gifts } and leaves the input untouched. The money goes
 * through the vault; the Fund and the mined coins are lent to the board while the action runs.
 */
function trade({ board: source, lab: before, uid, nick, as = null }, request, at, sink = null) {
  const board = newBoard(clone(source)), lab = clone(before), { do: name, ...args } = request;
  if (!as) board.names[uid] = nick;
  feed(board, lab, uid, at);
  if (name !== "take") {
    const mine = coinsBy(board, uid).find((coin) => coin.drawn === args.id);
    args.id = (mine || coinOf(board, args.id)).id;
  }
  if (name === "buy" && lab.electricity.debt > 0) fail("Поки є борг за світло, купувати не можна.");
  Object.assign(board, { cash: { [uid]: lab.vault.uah }, fund: { [uid]: lab.fund } });
  coinsBy(board, uid).forEach((coin) => { coin.mined = lab.mined[coin.drawn] || 0; });
  ACTIONS[name](board, uid, args, at, as, sink);
  coinsBy(board, uid).forEach((coin) => { if (coin.mined > 0) lab.mined[coin.drawn] = coin.mined; else delete lab.mined[coin.drawn]; coin.mined = 0; });
  lab.vault.uah = board.cash[uid]; lab.fund = board.fund[uid];
  if (board.news[uid]) receive(lab, { uah: 0, news: board.news[uid] });
  setFeeds(board, lab, uid, at);
  return { board, lab, gifts: giftsOf(board, uid) };
}

// ---- What is stored and what the browser sees ----

// The board as one string: it has lists in lists, which Firestore does not take, and thousands of fields, which it would put into its indexes.
function pack(board) {
  const { rev, ids, codes, offers, coins, sent } = board;
  const hold = Object.fromEntries(Object.entries(board.hold).map(([uid, hands]) => [uid, Object.fromEntries(Object.entries(hands).filter(([, { n }]) => n > 0))]).filter(([, hands]) => Object.keys(hands).length));
  const known = new Set(Object.values(coins).map((coin) => coin.uid).concat(offers.map((one) => one.uid), sent.flatMap((one) => [one.from, one.to]), Object.keys(hold)));
  return { schema: 1, rev, data: JSON.stringify({ ids, codes, names: Object.fromEntries(Object.entries(board.names).filter(([uid]) => known.has(uid))), coins, offers, hold, sent }) };
}
const unpack = (stored) => newBoard(stored && typeof stored.data === "string" ? { ...JSON.parse(stored.data), rev: Number.isInteger(stored.rev) ? stored.rev : 0 } : {});

// The coins as `uid` sees them (lab-exchange.js has the shape). What the reserve gets a day is a promise to the buyers, so everybody sees it;
// how much the creator has earned, keeps for the next batch and promises of the Fund only the creator does.
function publicBoard(board, uid, nowMs) {
  return clone({
    rev: board.rev,
    coins: Object.values(board.coins).map((coin) => {
      const { code, name, tick, design, batch, openedAt, start, issued, left, reserve, last, hist } = coin, mine = coin.uid === uid;
      const { n = 0, cost = 0 } = (board.hold[uid] && board.hold[uid][coin.id]) || {}, end = mine && left > 0 ? closingOf(board, coin.id) : null;
      return {
        id: publicId(coin, uid), nick: creatorOf(board, coin), mine, code, name, tick, design, batch, openedAt, start, issued, left, reserve, last, hist,
        perDay: left > 0 ? cents(perDayOf(coin.flow, nowMs) * coin.share / 100 + (coin.bot ? perDayOf(flowOf(coin.paid || {}, nowMs), nowMs) : 0)) : 0, hold: { n, cost },
        ...(mine ? { share: coin.share, rest: coin.rest, earned: coin.earned, closing: end && { sold: end.sold, mine: end.mine, out: end.out, rest: end.rest } } : {})
      };
    }),
    offers: board.offers.map(({ id, coin, uid: who, n, price, as }) => ({ id, coin: publicId(board.coins[coin], uid), nick: as || nameOf(board, who), mine: who === uid, n, price }))
  });
}

module.exports = {
  FEE, REST_FEE, CLOSE_DAYS, DAY_MS, MAX_COINS, MAX_OFFERS, MIN_PRICE, MAX_NEWS, MARKS, TAKEN, cents, priceOf, newBoard, handOf, sharesOf, create, work, inflow, issue, reprice, promise, takeRest,
  offer, take, basket, buy, returnOf, giveBack, currencyOf, idOf, sendPrice, send, land, withoutCard, closesAt, closingOf, close, payOut, giftsOf, removePlayer, hasPlayer,
  flowOf, perDayOf, divide, pour, feed, isFeedDue, checkRequest, checkBitcRequest, buyBitc, checkSaleRequest, sellMoney, trade, receive, pack, unpack, publicBoard
};
