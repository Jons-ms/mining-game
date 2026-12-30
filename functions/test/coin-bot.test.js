"use strict";
/*
 * The coins the market maker issues itself (lib/coin-bot.js, lib/coin-bot-service.js), through the real handlers: the console
 * (adminAction), the schedule (adminBot) and a player who buys, gives back and is paid (labAction).
 */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const lab = require("../lib/lab-engine.js");
const admin = require("../lib/admin.js");
const coinBot = require("../lib/coin-bot.js");
const coins = require("../lib/lab-coins.js");
const designs = require("../lib/lab-design.js");
const bitcMarket = require("../lib/bitc-market.js");
const { makeFirestore, loadFunctions } = require("./support/firestore.js");

const H = 3600000, DAY = 24 * H, NOW = Date.UTC(2026, 11, 30, 12, 0, 0);
let clock = NOW, ops = 0;
afterEach(() => mock.restoreAll());
const rejects = (promise, code, pattern) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, pattern); return true; });

function setup({ admins = ["a1"], who = { a1: { nick: "Admin", uah: 5000000 }, u1: { nick: "Bob", uah: 100000 } }, bot = {} } = {}) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/exchangeRate", { price: 2 });
  db.put("market/blueExchangeRate", { price: 10 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 0, noise: { minute: bitcMarket.minuteOf(NOW), slow: 0, fast: 0 } });
  db.put("labConfig/access", { open: true });
  db.put("adminConfig/main", { admins, coinBot: bot });
  for (const [uid, { nick, uah }] of Object.entries(who)) {
    db.put("players/" + uid, { ...engine.newState(NOW), playerName: nick, hasLab: uah !== undefined, serverManaged: true, schema: 2 });
    if (uah === undefined) continue;
    const value = lab.newLab(NOW, () => 50);
    value.vault.uah = uah;
    db.put("labs/" + uid, value);
  }
  const { exports: fns } = loadFunctions(db);
  return {
    db, fns, board: () => coins.unpack(db.read("labCoins/main")), uah: (uid) => db.read("labs/" + uid).vault.uah,
    ask: (payload, uid = "a1") => fns.adminAction({ auth: { uid }, data: { payload } }),
    play: (payload, uid = "u1") => fns.labAction({ auth: { uid }, data: { type: "coins", payload, opId: "test-op-" + (ops += 1) } }),
    wait: (ms) => { clock += ms; }
  };
}
const NEW = { name: "Іскра", tick: "iskra", look: { metal: "ruby", icon: "dragon" }, n: 100, price: 50, back: 70 };
const only = (board) => { const list = Object.values(board.coins); assert.equal(list.length, 1); return list[0]; };

test("an admin issues a coin of the bot: it is for sale, backed by the vault and signed by a trader", async () => {
  const { ask, board, uah, play } = setup();
  const { coinBot: view, result } = await ask({ do: "coinCreate", ...NEW });
  assert.equal(result.tick, "ISKRA");
  assert.equal(uah("a1"), 5000000 - 100 * 50 * 0.7, "the reserve is real money of the admin account");
  const coin = only(board());
  assert.deepEqual([coin.left, coin.reserve, coin.batch], [100, 3500, 1]);
  assert.ok(admin.TRADERS.includes(coin.as));
  assert.deepEqual([view.coins[0].unsold, view.coins[0].sold, view.coins[0].price, view.coins[0].worth], [100, 0, 50, 35]);

  // What a player sees: a coin like any other, and neither the nickname nor the UID of the admin.
  const seen = (await play({ do: "buy", id: coin.id, n: 10, most: 500 })).lab.coins;
  assert.equal(seen.coins[0].nick, coin.as);
  assert.ok(seen.offers.every((offer) => offer.nick === coin.as));
  assert.doesNotMatch(JSON.stringify(seen), /Admin|a1|"bot"/);
  assert.equal(uah("u1"), 100000 - 500);
  assert.equal(uah("a1"), 5000000 - 3500 + 500, "the sale is paid into the vault of the bot");
  // And the player may give the coin back at once.
  await play({ do: "giveBack", id: coin.id, n: 10 });
  assert.equal(uah("u1"), 100000 - 500 + 339.5);
});

test("only an admin may command the bot, and what the console sends is checked", async () => {
  const { ask, db } = setup();
  for (const payload of [{ do: "coinBot" }, { do: "coinIdea" }, { do: "coinTick" }, { do: "coinCreate", ...NEW }]) await rejects(ask(payload, "u1"), "permission-denied", /адміністратор/i);
  for (const [patch, pattern] of [[{ n: 0 }, /Кількість/], [{ n: 1.5 }, /Кількість/], [{ price: "9" }, /Ціна/], [{ price: 1.001 }, /Ціна/], [{ back: 96 }, /Забезпечення/], [{ name: " " }, /Назва/], [{ tick: "SIXSIX" }, /Коротка/], [{ look: { icon: "nope" } }, /гра не знає/]]) {
    await rejects(ask({ do: "coinCreate", ...NEW, ...patch }), "invalid-argument", pattern);
  }
  await rejects(ask({ do: "coinCreate", ...NEW, tick: "cryp" }), "failed-precondition", /зайнята/);
  await rejects(ask({ do: "coinPrice", id: "m9", price: 5 }), "not-found", /немає/);
  assert.equal(db.read("labCoins/main"), undefined, "nothing was written");
});

test("without enough hryvnias nothing is issued, and the vault can be filled", async () => {
  const { ask, db, uah } = setup({ who: { a1: { nick: "Admin", uah: 100 } } });
  await rejects(ask({ do: "coinCreate", ...NEW }), "failed-precondition", /Поповни Сховище/);
  assert.equal(db.read("labCoins/main"), undefined);
  assert.equal((await ask({ do: "coinRefill" })).coinBot.account.uah, admin.STOCK.uah);
  assert.equal(uah("a1"), admin.STOCK.uah);
});

test("switched off the bot does nothing by itself; switched on the schedule issues one coin and then waits", async () => {
  const { ask, db, fns, board, wait } = setup();
  await fns.adminBot();
  assert.equal(db.read("labCoins/main"), undefined);
  assert.equal((await ask({ do: "coinTick" })).result.on, false);

  await ask({ do: "coinBot", set: { ...coinBot.SETTINGS, on: true, every: 2 } });
  await fns.adminBot();
  const coin = only(board());
  assert.deepEqual([coin.issued, coin.left], [500, 500]);
  const { rev } = board();
  await fns.adminBot();
  assert.equal(board().rev, rev, "nothing to do is nothing written");
  wait(5 * DAY);
  await fns.adminBot();
  only(board()); // the first one is not sold out yet
});

test("when a coin is sold out the next one comes, but not sooner than the pause", async () => {
  const { ask, fns, board, play, wait } = setup({ bot: { on: true, n: 10, price: 100, every: 3 } });
  await fns.adminBot();
  const coin = only(board());
  await play({ do: "buy", id: coin.id, n: 10, most: 1000 });
  wait(DAY);
  await fns.adminBot();
  only(board());
  wait(2 * DAY);
  await fns.adminBot();
  const all = Object.values(board().coins);
  assert.equal(all.length, 2);
  assert.notEqual(all[0].tick, all[1].tick);
  assert.equal((await ask({ do: "coinBot" })).coinBot.next.why, "enough");
});

test("the reserve grows every day out of the vault, a long break is not made up for, and the price follows it", async () => {
  const { fns, board, uah, wait } = setup({ bot: { on: true, n: 100, price: 100, back: 95, grow: 5, every: 30 } });
  await fns.adminBot();
  const before = uah("a1");
  wait(H);
  await fns.adminBot();
  assert.equal(only(board()).reserve, 9500, "not every half hour");
  wait(10 * DAY);
  await fns.adminBot();
  const coin = only(board());
  assert.equal(coin.reserve, 9975, "one day at most");
  assert.equal(uah("a1"), before - 475);
  const [offer] = board().offers;
  assert.equal(offer.price, 104.74, "never cheaper than what the reserve gives");
  assert.equal(coins.publicBoard(board(), "u1", clock).coins[0].perDay, 475, "the buyers see what really came");
});

test("a boost by hand raises the worth of the coin and is not shown as a daily income", async () => {
  const { ask, board } = setup();
  await ask({ do: "coinCreate", ...NEW });
  const { id } = only(board());
  const { coinBot: view } = await ask({ do: "coinBoost", id, sum: 3500 });
  assert.equal(view.coins[0].worth, 70);
  assert.equal(view.coins[0].price, 73.5);
  assert.equal(coins.publicBoard(board(), "u1", clock).coins[0].perDay, 0);
  await rejects(ask({ do: "coinPrice", id, price: 60 }), "failed-precondition", /Найменша ціна/);
  assert.equal((await ask({ do: "coinPrice", id, price: 90 })).coinBot.coins[0].price, 90);
});

test("buying from the bot and giving back at once never earns anything", async () => {
  for (const back of [10, 70, 95]) {
    const { ask, board, play, uah } = setup();
    await ask({ do: "coinCreate", ...NEW, back });
    const { id } = only(board());
    await ask({ do: "coinBoost", id, sum: 20000 });
    const [{ price }] = board().offers;
    await play({ do: "buy", id, n: 50, most: price * 50 });
    await play({ do: "giveBack", id, n: 50 });
    assert.ok(uah("u1") < 100000, `back ${back}`);
  }
});

test("after 30 days the bot closes the batch, pays the holders and brings the same coin again", async () => {
  const { ask, fns, board, play, uah, wait } = setup({ bot: { on: true, n: 10, price: 100, back: 70, grow: 0 } });
  await fns.adminBot();
  const { id, tick } = only(board());
  await play({ do: "buy", id, n: 4, most: 400 });
  await rejects(ask({ do: "coinClose", id }), "failed-precondition", /30 днів/);
  wait(30 * DAY);
  await fns.adminBot();
  assert.equal(uah("u1"), 100000 - 400 + 280, "four coins at the price of the reserve");
  const coin = only(board());
  assert.deepEqual([coin.tick, coin.batch, coin.left, coin.reserve], [tick, 2, 10, 700], "the rest of the old reserve is a part of the new one");
});

test("both consoles command the same coins, and an admin without a laboratory is passed over", async () => {
  const { ask, board, uah } = setup({ admins: ["a0", "a1", "a2"], who: { a0: { nick: "Zero" }, a1: { nick: "Admin", uah: 5000000 }, a2: { nick: "Admin2", uah: 7000000 } } });
  await ask({ do: "coinCreate", ...NEW }, "a2");
  assert.equal(only(board()).uid, "a1");
  const { coinBot: view } = await ask({ do: "coinBot" }, "a0");
  assert.deepEqual([view.account.nick, view.coins.length], ["Admin", 1]);
  // The other half of the market maker does not buy the bot's own coins.
  await ask({ do: "bot", set: { on: true, lots: 0, bids: 0, orders: 0, coinBuy: 5, minVault: 0 } }, "a2");
  assert.deepEqual((await ask({ do: "tick" }, "a2")).result.ran, []);
  assert.equal(uah("a2"), 7000000);
});

test("an admin closes a batch before its time: every holder is paid, whatever they did with the coins", async () => {
  const { ask, board, play, uah } = setup({ who: { a1: { nick: "Admin", uah: 5000000 }, u1: { nick: "Bob", uah: 100000 }, u2: { nick: "Ann", uah: 100000 } } });
  await ask({ do: "coinCreate", ...NEW });
  const { id } = only(board());
  await play({ do: "buy", id, n: 10, most: 500 });
  await play({ do: "offer", id, n: 4, price: 90 });
  await play({ do: "buy", id, n: 5, most: 250 }, "u2");
  const { coinBot: seen } = await ask({ do: "coinBot" });
  assert.deepEqual(seen.coins[0].end, { holders: 2, held: 15, out: 525, rest: 2975, back: 2528.75 });

  await rejects(ask({ do: "coinForceClose", id }), "failed-precondition", /підтвердження/);
  await rejects(ask({ do: "coinForceClose", id, confirm: true }, "u1"), "permission-denied", /адміністратор/i);
  const { coinBot: after } = await ask({ do: "coinForceClose", id, confirm: true });
  assert.deepEqual([uah("u1"), uah("u2")], [100000 - 500 + 350, 100000 - 250 + 175]);
  assert.deepEqual([after.coins[0].open, after.coins[0].rest, board().offers.length], [false, 2975, 0]);
  await rejects(ask({ do: "coinForceClose", id, confirm: true }), "failed-precondition", /вже закрито/);
});

test("a deleted coin is gone, its holders are paid and the rest comes back without the fee", async () => {
  const { ask, db, board, play, uah } = setup();
  await ask({ do: "coinCreate", ...NEW });
  const { id } = only(board());
  await play({ do: "buy", id, n: 10, most: 500 });
  const before = uah("a1");
  await rejects(ask({ do: "coinDelete", id }), "failed-precondition", /підтвердження/);
  const { coinBot: view } = await ask({ do: "coinDelete", id, confirm: true });
  assert.deepEqual([view.coins, board().coins, board().offers], [[], {}, []]);
  assert.equal(uah("u1"), 100000 - 500 + 350);
  assert.equal(uah("a1"), before + 3150 * 0.85);
  assert.match(JSON.stringify(db.read("treasury/main")), /472\.5/, "the fee is counted in the treasury");
  assert.equal(db.read("labs/u1").coinNews.at(-1).kind, "closed");
  // The player's laboratory still opens, and the short name is free again.
  assert.equal((await play({ do: "buy", id, n: 1, most: 100 }).catch((error) => error.code)), "not-found");
  await ask({ do: "coinCreate", ...NEW });
});

test("a closed coin can be deleted too, and the coins of players are out of reach", async () => {
  const { ask, db, board } = setup();
  await ask({ do: "coinCreate", ...NEW });
  const { id } = only(board());
  await ask({ do: "coinForceClose", id, confirm: true });
  await ask({ do: "coinDelete", id, confirm: true });
  const mine = board();
  const coin = coins.create(mine, "u1", { drawn: "c1", name: "Своя", tick: "OWN" });
  db.put("labCoins/main", coins.pack(mine));
  for (const action of ["coinForceClose", "coinDelete"]) await rejects(ask({ do: action, id: coin.id, confirm: true }), "not-found", /бота немає/);
  only(board());
});

test("the bot leaves the minimum in the vault", async () => {
  const { ask, db } = setup({ bot: { on: true, minVault: 4990000 } });
  const { result } = await ask({ do: "coinTick" });
  assert.match(result.failed[0], /замало гривень/);
  assert.equal(db.read("labCoins/main"), undefined);
});

test("the ideas are all different, fit the game and never run out", () => {
  assert.equal(new Set(coinBot.IDEAS.map(([, tick]) => tick)).size, coinBot.IDEAS.length);
  const board = coins.newBoard();
  for (let i = 0; i < coinBot.IDEAS.length * 2 + 3; i += 1) {
    const { name, tick, look } = coinBot.idea(board, (min, max) => min + Math.floor((max - min) * ((i * 7 % 10) / 10)));
    assert.ok([...name].length <= designs.LETTERS.name && [...tick].length <= designs.LETTERS.tick, name + tick);
    coins.create(board, "a1", { drawn: "bot" + i, name, tick, design: look }); // refuses a short name that is taken
  }
});

test("the reverse of a coin of the bot is never left with the words nobody has written", async () => {
  assert.ok(coinBot.IDEAS.every(([, , , , motto]) => motto && [...motto].length <= designs.LETTERS.motto && motto.split(" ").every((word) => [...word].length <= 5)));
  const { ask, db, board } = setup();
  await ask({ do: "coinCreate", ...NEW, look: { back: "words", motto: " " } });
  assert.equal(only(board()).design.back, "one");
  await ask({ do: "coinCreate", ...NEW, tick: "TWO", look: { back: "words", motto: "МУР МУР" } });
  assert.deepEqual(Object.values(board().coins).map(({ design }) => [design.back, design.motto])[1], ["words", "МУР МУР"]);
  // A coin that came out before this was looked after is mended when the board is read.
  const stored = JSON.parse(db.read("labCoins/main").data);
  Object.assign(Object.values(stored.coins)[0].design, { back: "words", motto: "" });
  assert.equal(Object.values(coins.unpack({ rev: 1, data: JSON.stringify(stored) }).coins)[0].design.back, "one");
});

test("the settings are rebuilt field by field", () => {
  assert.deepEqual(coinBot.normalizeSettings({ on: "yes", keep: 99, every: -1, price: null, back: 100, grow: "x", other: 1 }), { ...coinBot.SETTINGS, keep: 5, every: 0, back: 95 });
});
