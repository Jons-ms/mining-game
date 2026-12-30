"use strict";
/*
 * The coins the market maker of the administration issues ITSELF, as pure functions (no Firebase). Firestore side:
 * lib/coin-bot-service.js; the console: admin-coins.js; docs/ADMIN.md, «Бот монет».
 *
 * The other half of the market maker (admin.js, botPlan) can only trade in coins that players have issued. While nobody issues
 * any, the market of coins stands empty, so this half issues a coin of its own and sells it.
 *
 *  - Nobody mines these coins: `launch` makes them. That is the one thing an ordinary player cannot do. Everything after it is
 *    lib/lab-coins.js: the same batch, the same offer, the same reserve, the same 30 days.
 *  - A buyer is never sold air: `back` % of the price of the whole batch goes to the reserve at once, out of the vault of the
 *    admin account, and `grow` % of the reserve is added every day while the bot is on.
 *  - The unsold coins never cost less than what the reserve gives for them (`lift`), or players could buy and give back at once,
 *    again and again, and empty the vault of the admin.
 *  - The coins carry `bot: true` and `as`, the name of a trader (admin.js, TRADERS): the owner's decision of 27.12.2026 for lots.
 */
const { GameError } = require("./engine.js");
const coins = require("./lab-coins.js");
const designs = require("./lab-design.js");

const { cents, priceOf } = coins;
const HOUR_MS = 3600000;
const fail = (code, message) => { throw new GameError(code, message); };
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

// Every number may be changed from the console: [default, least, most, whole].
const LIMITS = {
  keep: [1, 1, coins.MAX_COINS, true], // coins of the bot that are for sale at the same time
  every: [3, 0, 30, true], // days between two launches
  n: [500, 1, 100000, true], // coins in a batch
  price: [100, 1, 100000, false], // UAH for one coin
  back: [70, 10, 95, true], // % of the price that is in the reserve from the first day; less than ABOVE leaves
  grow: [1.5, 0, 5, false], // % of the reserve that is added to it every day
  minVault: [1000000, 0, 1000000000, true] // UAH that the bot leaves in the vault, whatever it does by itself
};
const SETTINGS = { on: false, ...Object.fromEntries(Object.entries(LIMITS).map(([key, [usual]]) => [key, usual])) };
const POUR_MS = 3 * HOUR_MS; // the reserve grows in steps: every one of them is a new `rev`, so a read for every open browser
const MOST_LATE_MS = coins.DAY_MS; // what is added at once after a long break
const ABOVE = 1.05; // the least price of the unsold coins, above the price of the reserve

function normalizeSettings(saved) {
  const data = isObject(saved) ? saved : {};
  const settings = { on: data.on === true };
  for (const [key, [usual, least, most, whole]] of Object.entries(LIMITS)) {
    const value = data[key] === null || data[key] === "" ? NaN : Number(data[key]);
    settings[key] = Number.isFinite(value) ? Math.min(most, Math.max(least, whole ? Math.round(value) : cents(value))) : usual;
  }
  return settings;
}

// ---- What the console sends ----

const idOf = (value) => (typeof value === "string" && /^m\d{1,9}$/.test(value) ? value : fail("invalid-argument", "Такої монети немає."));
const sureOf = (confirm) => confirm === true || fail("failed-precondition", "Потрібне підтвердження.");
const LABELS = { n: "Кількість монет", price: "Ціна", back: "Забезпечення" };
function numberOf(key, value) {
  const [, least, most, whole] = LIMITS[key];
  if (typeof value !== "number" || !(value >= least && value <= most) || (whole ? !Number.isInteger(value) : cents(value) !== value)) {
    fail("invalid-argument", `${LABELS[key]}: ${whole ? "ціле число" : "число"} від ${least} до ${most}.`);
  }
  return value;
}
function wordOf(value, most, what) {
  const word = typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "").trim() : "";
  return word && [...word].length <= most ? word : fail("invalid-argument", `${what}: від 1 до ${most} символів.`);
}
const batchOf = ({ n, price, back }) => ({ n: numberOf("n", n), price: numberOf("price", price), back: numberOf("back", back) });
const REQUESTS = {
  coinBot: ({ set }) => (set === undefined ? {} : { set: normalizeSettings(set) }),
  coinIdea: () => ({}),
  coinTick: () => ({}),
  coinRefill: () => ({}),
  coinCreate: ({ name, tick, look, ...batch }) => ({ name: wordOf(name, designs.LETTERS.name, "Назва"), tick: wordOf(tick, designs.LETTERS.tick, "Коротка назва"), look: designs.checkBotCoin(look), ...batchOf(batch) }),
  coinAgain: ({ id, ...batch }) => ({ id: idOf(id), ...batchOf(batch) }),
  coinPrice: ({ id, price }) => ({ id: idOf(id), price: numberOf("price", price) }),
  coinBoost: ({ id, sum }) => ({ id: idOf(id), sum: typeof sum === "number" && sum >= 1 && sum <= 100000000 && cents(sum) === sum ? sum : fail("invalid-argument", "Сума: від 1 до 100 000 000 ₴.") }),
  coinClose: ({ id }) => ({ id: idOf(id) }),
  coinForceClose: ({ id, confirm }) => ({ id: sureOf(confirm) && idOf(id) }),
  coinDelete: ({ id, confirm }) => ({ id: sureOf(confirm) && idOf(id) })
};

// ---- Names and looks ----

// [name, short name, picture of lab-design.js, metal, the words on the reverse: at most 16 signs, words of 5 letters fit every shape]
const IDEAS = [
  ["Іскра", "ISKRA", "bolt", "gold", "СЯЙ ЯСНО"], ["Мурчик", "MURR", "cat", "violet", "МУР"], ["Комета", "KOMET", "rocket", "sea", "ЛЕТИ ВГОРУ"], ["Бурштин", "BURSH", "gem", "gold", "ДАР МОРЯ"],
  ["Привид", "BUU", "ghost", "silver", "БУ!"], ["Троянда", "ROZA", "rose", "ruby", "КРАСА САДУ"], ["Жарина", "ZHAR", "flame", "bronze", "НЕ ГАСНЕ"], ["Гетьман", "HETM", "crown", "gold", "ВОЛЯ І ЧЕСТЬ"],
  ["Драконіт", "DRAKO", "dragon", "green", "СИЛА ВОГНЮ"], ["Орбіта", "ORBIT", "astro", "night", "ДАЛІ НЕБА"], ["Тарілка", "NLO", "ufo", "green", "МИ ВЖЕ ТУТ"], ["Скарбничка", "SKARB", "chest", "bronze", "ПОВНО ЗЛАТА"],
  ["Око Ночі", "OKO", "eye", "violet", "БАЧУ ВСЕ"], ["Катана", "KATAN", "katana", "silver", "УДАР СТАЛІ"], ["Ведмедик", "VEDMI", "bear", "bronze", "СПИ І РОСТИ"], ["Турбобик", "TURBO", "bull", "ruby", "РОГИ ВГОРУ"],
  ["Зоряна", "ZORYA", "star", "sea", "ТВОЯ ЗОРЯ"], ["Пірат", "PIRAT", "skull", "night", "СКАРБ МІЙ"], ["Сердечко", "SERCE", "heart", "pink", "ТИ В СЕРЦІ"], ["Інферно", "INFER", "inferno", "ruby", "ГОРИ ЯСНО"]
];
const keyOf = (tick) => tick.trim().toUpperCase();
const ticksOf = (board) => new Set(coins.TAKEN.concat(Object.values(board.coins).map((coin) => keyOf(coin.tick))));

// A coin that is not on the market yet: { name, tick, look }. When all the ideas are used up they come again with a number.
function idea(board, randomInt) {
  const taken = ticksOf(board), pick = (list) => list[randomInt(0, list.length)], any = (group) => pick(Object.keys(designs.PRICES[group]));
  let free = [];
  for (let round = 1; !free.length; round += 1) {
    free = IDEAS.map(([name, tick, ...rest]) => (round === 1 ? [name, tick, ...rest] : [`${name} ${round}`, tick.slice(0, designs.LETTERS.tick - String(round).length) + round, ...rest])).filter(([, tick]) => !taken.has(tick));
  }
  const [name, tick, icon, metal, motto] = pick(free);
  const look = {
    metal, edge: pick([metal, metal, "gold", "silver"]), icon, form: "metal", shape: any("shape"), rim: any("rim"), field: any("field"), finish: pick(["enamel", "enamel", "relief"]), size: "l", fx: any("fx"), halo: any("light"),
    back: pick(["words", "words", "words", "one", "chip", "gpu"]), motto, scene: any("scene"), sky: any("sky"), frame: any("frame"), ink: any("ink"), gleam: any("gleam"), mix: [randomInt(0, 360), 52]
  };
  return { name, tick, look: designs.checkBotCoin(look) };
}

// ---- Issuing and looking after the coins (all of it changes the board) ----

// What the batch still needs in its reserve: a coin that comes again may have something left from the last time.
const costOf = ({ n, price, back }, rest = 0) => Math.max(0, cents(cents(n * price * back / 100) - rest));
const unsoldOf = (board, coin) => board.offers.reduce((sum, one) => sum + (one.coin === coin.id && one.uid === coin.uid ? one.n : 0), 0);
const askOf = (board, coin) => (board.offers.find((one) => one.coin === coin.id && one.uid === coin.uid) || {}).price || 0;
const mineOf = (board, uid) => Object.values(board.coins).filter((coin) => coin.bot && coin.uid === uid);
const botCoin = (board, id) => { const coin = Object.prototype.hasOwnProperty.call(board.coins, id) ? board.coins[id] : null; return coin && coin.bot ? coin : fail("not-found", "Такої монети бота немає."); };
const leastPrice = (coin) => Math.ceil(priceOf(coin) * ABOVE * 100 - 1e-6) / 100;

// The unsold coins follow the reserve up. Returns the new price, or 0 when nothing had to change.
function lift(board, coin) {
  const least = leastPrice(coin);
  if (!unsoldOf(board, coin) || askOf(board, coin) >= least) return 0;
  coins.reprice(board, coin.uid, { id: coin.id, price: least });
  return least;
}

/*
 * A batch on the market: of a new coin (`name`, `tick`, `look`), or of the closed one `id`. `purse`: { uah } of the vault, changed
 * here; `as`: the name of the trader who signs a new coin. Returns the coin.
 */
function launch(board, uid, { id, name, tick, look, ...batch }, { purse, at, as }) {
  const old = id === undefined ? null : botCoin(board, id);
  if (!old && ticksOf(board).has(keyOf(tick))) fail("failed-precondition", `Коротка назва ${keyOf(tick)} вже зайнята. Вибери іншу.`);
  if (old && old.left > 0) fail("failed-precondition", "Попередня партія цієї монети ще відкрита.");
  const cost = costOf(batch, old ? old.rest : 0);
  if (cost > purse.uah) fail("failed-precondition", `У Сховищі бота не вистачає гривень: у резерв потрібно ${cost} ₴. Поповни Сховище.`);
  const drawn = () => { let k = 1; while (mineOf(board, uid).some((coin) => coin.drawn === "bot" + k)) k += 1; return "bot" + k; };
  const coin = old || coins.create(board, uid, { drawn: drawn(), name, tick: keyOf(tick), design: look });
  if (!old) Object.assign(coin, { bot: true, as });
  purse.uah = cents(purse.uah - cost);
  coin.mined = batch.n;
  coin.rest = cents(coin.rest + cost);
  coins.issue(board, coin.uid, { id: coin.id, n: batch.n, price: batch.price, share: 0 }, at);
  Object.assign(coin, { grownAt: at, paid: {}, put: cost });
  lift(board, coin);
  return coin;
}

// Money from the vault into the reserve of an open coin: every coin that is out is worth more at once.
function boost(board, id, sum, { purse, at }) {
  const coin = botCoin(board, id);
  if (!(coin.left > 0)) fail("failed-precondition", "Партію закрито. Випусти нову.");
  if (sum > purse.uah) fail("failed-precondition", "У Сховищі бота стільки гривень немає.");
  purse.uah = cents(purse.uah - sum);
  coin.put = cents((coin.put || 0) + sum);
  coins.pour(coin, sum, at);
  lift(board, coin);
  return coin;
}

function price(board, id, value) {
  const coin = botCoin(board, id);
  if (!(coin.left > 0)) fail("failed-precondition", "Партію закрито. Випусти нову.");
  if (value < leastPrice(coin)) fail("failed-precondition", `Найменша ціна зараз ${leastPrice(coin)} ₴: резерв уже дає майже стільки, і дешевші монети здавали б назад із прибутком.`);
  coins.reprice(board, coin.uid, { id, price: value });
  return coin;
}

// The daily growth, as much of it as has come since the last time. Returns what was added.
function grow(board, coin, settings, { purse, at, dayKey }) {
  const late = at - (coin.grownAt || coin.openedAt);
  if (!(settings.grow > 0) || late < POUR_MS) return 0;
  const sum = cents(coin.reserve * settings.grow / 100 * Math.min(late, MOST_LATE_MS) / coins.DAY_MS);
  if (!(sum > 0) || purse.uah - sum < settings.minVault) return 0;
  coin.grownAt = at;
  purse.uah = cents(purse.uah - sum);
  coin.put = cents((coin.put || 0) + sum);
  // What the reserve has really got in the last days: the buyers see the average of it (lab-coins.js, publicBoard). A boost by
  // hand is not there: it happens once and must not look like a promise.
  const day = dayKey(at), last = Object.entries(coin.paid || {}).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 8);
  coin.paid = Object.fromEntries(last);
  coin.paid[day] = cents((coin.paid[day] || 0) + sum);
  coins.pour(coin, sum, at);
  return sum;
}

/*
 * A batch closed before its 30 days: only an admin, only a coin of the bot (the owner's decision of 30.12.2026). Everything else is as
 * at an ordinary closing: the reserve pays every holder the full price of the reserve, the unsold coins burn, the rest waits.
 */
function forceClose(board, id, { at }) {
  const coin = botCoin(board, id);
  if (!(coin.left > 0)) fail("failed-precondition", "Партію вже закрито.");
  coins.payOut(board, coin, at);
  return coin;
}

// The coin leaves the game for good. An open batch is closed first, so nobody loses a coin without being paid; the rest of the
// reserve goes back to the vault for the usual fee (lab-coins.js, takeRest), which leaves the game: `sink`.
function remove(board, id, { purse, at, sink }) {
  const coin = botCoin(board, id);
  if (coin.left > 0) forceClose(board, id, { at });
  if (coin.rest > 0) purse.uah = cents(purse.uah + coins.takeRest(board, coin.uid, { id, to: "vault" }, at, null, sink));
  delete board.coins[id];
  return coin;
}

// The batches the bot may close now (coin-bot-service.js does it by the ordinary way: their holders are paid).
const toClose = (board, uid, at) => mineOf(board, uid).filter((coin) => coin.left > 0 && at >= coins.closesAt(coin));

// When the next coin may come out: { at } (0: at once), or { why } it does not.
function nextLaunch(board, uid, settings) {
  const mine = mineOf(board, uid), open = Object.values(board.coins).filter((coin) => coin.uid === uid && coin.left > 0);
  if (mine.filter((coin) => coin.left > 0 && unsoldOf(board, coin) > 0).length >= settings.keep) return { why: "enough" };
  if (open.length >= coins.MAX_COINS) return { why: "slots" };
  const last = Math.max(0, ...mine.map((coin) => coin.openedAt));
  return { at: last ? last + settings.every * coins.DAY_MS : 0 };
}

/*
 * One step of the bot. Returns { ran: [what was done], failed: [why not] }. A closed coin comes out again before a new one is
 * made, so the market does not fill up with coins nobody has any more.
 */
function step(board, uid, settings, { purse, at, randomInt, dayKey, traderFor }) {
  const ran = [], failed = [];
  for (const coin of mineOf(board, uid).filter((one) => one.left > 0)) {
    const sum = grow(board, coin, settings, { purse, at, dayKey });
    if (sum) ran.push({ what: "grow", tick: coin.tick, sum });
    const lifted = lift(board, coin);
    if (lifted) ran.push({ what: "price", tick: coin.tick, price: lifted });
  }
  const next = nextLaunch(board, uid, settings);
  if (next.why || next.at > at) return { ran, failed };
  const old = mineOf(board, uid).filter((coin) => !(coin.left > 0)).sort((a, b) => a.openedAt - b.openedAt)[0];
  const { n, price: ask, back } = settings, batch = { n, price: ask, back };
  if (purse.uah - costOf(batch, old ? old.rest : 0) < settings.minVault) return { ran, failed: ["Нова монета не вийшла: у Сховищі бота замало гривень."] };
  const fresh = old ? { id: old.id } : idea(board, randomInt);
  const coin = launch(board, uid, { ...fresh, ...batch }, { purse, at, as: old ? undefined : traderFor(fresh.tick) });
  ran.push({ what: "launch", tick: coin.tick, n, price: askOf(board, coin) });
  return { ran, failed };
}

// ---- What the console sees ----

function publicCoin(board, coin) {
  const unsold = unsoldOf(board, coin), open = coin.left > 0, end = open ? coins.closingOf(board, coin.id) : null;
  const rest = cents(coin.rest + (end ? end.rest : 0));
  return {
    id: coin.id, name: coin.name, tick: coin.tick, look: coin.design, nick: coin.as, batch: coin.batch, open, issued: coin.issued, unsold: open ? unsold : 0, sold: open ? coin.issued - unsold : 0,
    price: open ? askOf(board, coin) : 0, least: open ? leastPrice(coin) : 0, worth: cents(priceOf(coin)), reserve: open ? coin.reserve : 0, rest: coin.rest, earned: open ? coin.earned : 0, put: coin.put || 0,
    openedAt: coin.openedAt, closesAt: open ? coins.closesAt(coin) : 0,
    // What closing it now would do: how many players hold how many coins, what they get, what is left, and what of that a deletion brings to the vault.
    end: { holders: end ? Object.keys(end.owned).length : 0, held: end ? end.sold : 0, out: end ? end.out : 0, rest, back: cents(rest - cents(rest * coins.REST_FEE)) }
  };
}
const publicCoins = (board, uid) => mineOf(board, uid).map((coin) => publicCoin(board, coin)).sort((a, b) => Number(b.open) - Number(a.open) || b.openedAt - a.openedAt);

module.exports = { SETTINGS, LIMITS, IDEAS, REQUESTS, normalizeSettings, idea, costOf, launch, boost, price, forceClose, remove, toClose, nextLaunch, step, mineOf, publicCoins };
