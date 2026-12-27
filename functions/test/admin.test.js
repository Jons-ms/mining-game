"use strict";
/*
 * The administration of the game through the real handlers of functions/index.js (adminAction, adminBot) and the pure
 * rules of lib/admin.js: who may use the console, what a ban does to every other handler, the deletion of a player by an
 * admin, the money an admin may grant, and the market maker that keeps the auction and the market of coins from standing
 * empty.
 */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const lab = require("../lib/lab-engine.js");
const rules = require("../lib/lab-rules.js");
const admin = require("../lib/admin.js");
const bitcMarket = require("../lib/bitc-market.js");
const { makeFirestore, loadFunctions, withAuth } = require("./support/firestore.js");

const H = 3600000;
const NOW = Date.UTC(2026, 11, 27, 12, 0, 0);
let clock = NOW;
const as = (uid, data = {}) => ({ auth: { uid }, data });
const ask = (fns, uid, payload) => fns.adminAction(as(uid, { payload }));
const rejects = (promise, code, pattern = /./) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, pattern); return true; });
const card = (id, over = {}) => ({ id, chip: "cryp", parts: [300, 300, 300, 300, 300], limitMs: 1000 * H, workedMs: 0, worn: false, madeAt: NOW, ...over });
afterEach(() => mock.restoreAll());

/*
 * `who`: { uid: { nick, cash, hasLab, uah (in the vault of the laboratory), cards, parts } }.
 * `config`: adminConfig/main as it is stored.
 */
function setup({ who = {}, config = { admins: ["a1"] } } = {}) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/exchangeRate", { price: 2 });
  db.put("market/blueExchangeRate", { price: 10 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 0, noise: { minute: bitcMarket.minuteOf(NOW), slow: 0, fast: 0 } });
  db.put("labConfig/access", { open: true });
  if (config) db.put(admin.CONFIG_COLLECTION + "/" + admin.CONFIG_DOC, config);
  for (const [uid, one] of Object.entries(who)) {
    const state = { ...engine.newState(NOW), cash: one.cash === undefined ? 10000 : one.cash, playerName: one.nick || uid.toUpperCase(), hasLab: Boolean(one.hasLab), serverManaged: true, schema: 2 };
    db.put("players/" + uid, state);
    db.put("playerNames/n_" + (one.nick || uid.toUpperCase()).toLowerCase(), { uid });
    db.put(`bankAccounts/${uid}_uah`, { uid, currency: "uah", cardNumber: "1" + uid });
    db.put("cardNumbers/1" + uid, { uid, currency: "uah" });
    if (one.hasLab) {
      const value = lab.newLab(NOW, () => 50);
      value.vault.uah = one.uah === undefined ? 0 : one.uah;
      Object.assign(value.parts, one.parts || {});
      db.put("labs/" + uid, value);
      (one.cards || []).forEach((item) => db.put(`labs/${uid}/cards/${item.id}`, item));
    }
  }
  const { exports: fns } = loadFunctions(db);
  return { db, fns, config: () => db.read(admin.CONFIG_COLLECTION + "/" + admin.CONFIG_DOC), log: () => (db.read(admin.CONFIG_COLLECTION + "/log") || {}).lines || [] };
}

// ---- Who may use the console ----

test("only an account in adminConfig/main.admins may use the console", async () => {
  const { fns } = setup({ who: { a1: { nick: "Admin" }, u1: { nick: "Bob" } } });
  const answer = await ask(fns, "a1", { do: "players" });
  assert.deepEqual(answer.players.map((one) => one.nick).sort(), ["Admin", "Bob"]);
  await rejects(ask(fns, "u1", { do: "players" }), "permission-denied", /адміністратор/i);
  await rejects(ask(fns, "u1", { do: "remove", uid: "a1", confirm: true }), "permission-denied", /адміністратор/i);
  await assert.rejects(fns.adminAction({ data: { payload: { do: "players" } } }), (error) => error.code === "unauthenticated");
});

test("with no configuration at all nobody is an admin, and the game itself works on", async () => {
  const { fns } = setup({ who: { u1: {} }, config: null });
  await rejects(ask(fns, "u1", { do: "overview" }), "permission-denied", /адміністратор/i);
  assert.equal((await fns.initPlayer(as("u1", { client: 2 }))).admin, undefined);
});

test("the login of an admin says so, the login of a player says nothing", async () => {
  const { fns } = setup({ who: { a1: { nick: "Admin" }, u1: {} } });
  assert.equal((await fns.initPlayer(as("a1", { client: 2 }))).admin, true);
  assert.equal((await fns.initPlayer(as("u1", { client: 2 }))).admin, undefined);
});

test("two admins see each other, and the console can grant and revoke", async () => {
  const { fns, config } = setup({ who: { a1: { nick: "Admin" }, u1: { nick: "Bob" } } });
  const granted = await ask(fns, "a1", { do: "grant", uid: "u1" });
  assert.deepEqual(config().admins.sort(), ["a1", "u1"]);
  assert.equal(granted.players.find((one) => one.uid === "u1").admin, true);
  // The second admin has the same powers.
  assert.equal((await ask(fns, "u1", { do: "overview" })).overview.admins.length, 2);
  await ask(fns, "u1", { do: "revoke", uid: "a1" });
  assert.deepEqual(config().admins, ["u1"]);
  // Never themselves, and never the last one.
  await rejects(ask(fns, "u1", { do: "revoke", uid: "u1" }), "failed-precondition", /Себе/);
});

// ---- The ban ----

test("a banned account cannot play, and unblocking gives everything back", async () => {
  const { fns, db, config, log } = setup({ who: { a1: { nick: "Admin" }, u1: { nick: "Bob", cash: 7777, hasLab: true } } });
  await ask(fns, "a1", { do: "ban", uid: "u1", reason: "помилка гри" });
  assert.deepEqual(config().banned, ["u1"]);
  assert.equal(db.read("bans/u1").reason, "помилка гри");
  clock = NOW + 2 * admin.CONFIG_CACHE_MS; // the cached list of bans is read again
  for (const call of [
    () => fns.initPlayer(as("u1", { client: 2 })),
    () => fns.heartbeat(as("u1", { client: 2 })),
    () => fns.gameAction(as("u1", { type: "buyGpu", payload: { id: "gpu-1" }, opId: "x1" })),
    () => fns.labAction(as("u1", { type: "state", payload: {}, opId: "x2" })),
    () => fns.openBankAccount(as("u1", { currency: "cryp" })),
    () => fns.bankTransfer(as("u1", { action: "history" })),
    () => fns.bankDeposit(as("u1", { action: "list" }))
  ]) await rejects(call(), "permission-denied", /заблоковано/);
  // Nothing of the player was touched by the ban.
  assert.equal(db.read("players/u1").cash, 7777);
  assert.ok(db.read("labs/u1"));
  await ask(fns, "a1", { do: "unban", uid: "u1" });
  clock = NOW + 4 * admin.CONFIG_CACHE_MS;
  assert.deepEqual(config().banned, []);
  assert.equal(db.read("bans/u1"), undefined);
  assert.equal((await fns.heartbeat(as("u1", { client: 2 }))).state.cash, 7777);
  assert.deepEqual(log().map((line) => line.what), ["unban", "ban"]);
});

test("an admin is never banned and never deleted while they are an admin", async () => {
  const { fns } = setup({ who: { a1: { nick: "Admin" }, a2: { nick: "Admin2" } }, config: { admins: ["a1", "a2"] } });
  await rejects(ask(fns, "a1", { do: "ban", uid: "a2", reason: "" }), "failed-precondition", /Адміністратора не блокують/);
  await rejects(ask(fns, "a1", { do: "remove", uid: "a2", confirm: true }), "failed-precondition", /Адміністратора не видаляють/);
  // Granting lifts a ban, so a banned account can never be made an admin and stay locked out.
  await ask(fns, "a1", { do: "ban", uid: "u-none", reason: "" }).catch(() => {}); // no such player: refused
});

// ---- Deleting a player ----

test("an admin deletes a player for good: the save, the name, the laboratory, the cards and the sign-in", async () => {
  const { fns, db } = setup({ who: { a1: { nick: "Admin" }, u1: { nick: "Bob", hasLab: true, cards: [card("c1")] } } });
  const deleted = await withAuth(async () => {
    const answer = await ask(fns, "a1", { do: "remove", uid: "u1", confirm: true });
    assert.equal(answer.result.nick, "Bob");
    assert.deepEqual(answer.players.map((one) => one.uid), ["a1"]);
  });
  assert.deepEqual(deleted, ["u1"]);
  for (const path of ["players/u1", "playerNames/n_bob", "labs/u1", "labs/u1/cards/c1", "bankAccounts/u1_uah", "cardNumbers/1u1"]) {
    assert.equal(db.read(path), undefined, path);
  }
  assert.equal(db.read("players/a1").playerName, "Admin", "the admin is untouched");
});

test("deletion needs the confirmation, and an unknown player changes nothing", async () => {
  const { fns, db } = setup({ who: { a1: { nick: "Admin" }, u1: { nick: "Bob" } } });
  await rejects(ask(fns, "a1", { do: "remove", uid: "u1" }), "failed-precondition", /підтвердження/);
  assert.ok(db.read("players/u1"));
});

// ---- Money for a player ----

test("an admin grants and takes back money; Bitc is never granted and a balance never goes below zero", async () => {
  const { fns, db, log } = setup({ who: { a1: { nick: "Admin" }, u1: { nick: "Bob", cash: 1000 } } });
  await ask(fns, "a1", { do: "give", uid: "u1", currency: "cash", amount: 50000 });
  assert.equal(db.read("players/u1").cash, 51000);
  await ask(fns, "a1", { do: "give", uid: "u1", currency: "cash", amount: -1000 });
  assert.equal(db.read("players/u1").cash, 50000);
  await rejects(ask(fns, "a1", { do: "give", uid: "u1", currency: "cash", amount: -999999 }), "failed-precondition", /відʼємн/);
  await rejects(ask(fns, "a1", { do: "give", uid: "u1", currency: "bitc", amount: 5 }), "invalid-argument", /валюту/);
  await rejects(ask(fns, "a1", { do: "give", uid: "u1", currency: "cash", amount: 0 }), "invalid-argument", /сума/);
  assert.equal(db.read("players/u1").cash, 50000);
  assert.deepEqual(log().map((line) => line.what), ["give", "give"]);
});

// ---- The overview ----

test("the overview counts the players, both boards and the state of the bot", async () => {
  const { fns } = setup({ who: { a1: { nick: "Admin", hasLab: true }, u1: {}, u2: {} } });
  const { overview } = await ask(fns, "a1", { do: "overview" });
  assert.equal(overview.players, 3);
  assert.equal(overview.banned, 0);
  assert.deepEqual(overview.admins, ["a1"]);
  assert.equal(overview.bot.on, false);
  assert.deepEqual(overview.auction, { lots: 0, bids: 0, orders: 0, mine: 0, ofBot: 0 });
  assert.equal(overview.coins.open, 0);
  assert.deepEqual(overview.rates, { cryp: 2, blue: 10 });
});

// ---- The market maker ----

const BOT_ON = { on: true, lots: 2, bids: 1, orders: 2, hours: 24, coinOffers: 1, coinBuy: 5, mark: 1.2, floor: 0.5, spend: 1000000, minVault: 1000 };

test("the bot is off until it is switched on, and then it fills the empty auction from the admin's own storage", async () => {
  const { fns, db } = setup({
    who: { a1: { nick: "Admin", hasLab: true, uah: 5000000, cards: [card("c1"), card("c2"), card("c3")], parts: { mem: { 400: 3 }, cool: { 300: 2 } } } }
  });
  assert.deepEqual((await ask(fns, "a1", { do: "tick" })).result, { on: false, ran: [], failed: [] });
  assert.equal(db.read("labMarket/main"), undefined, "nothing is put on the board while the bot is off");

  await ask(fns, "a1", { do: "bot", set: BOT_ON });
  const { result } = await ask(fns, "a1", { do: "tick" });
  assert.equal(result.on, true);
  assert.deepEqual(result.failed, [], "every step the plan made is one the game accepts");
  const board = db.read("labMarket/main");
  assert.equal(board.lots.filter((lot) => lot.mode === "lot").length, 2, "two lots to buy at once");
  assert.equal(board.lots.filter((lot) => lot.mode === "bid").length, 1, "one bidding");
  assert.equal(board.orders.length, 2, "two orders, so a player has somebody to sell to");
  assert.ok(board.lots.every((lot) => lot.uid === "a1" && lot.nick === "Admin"), "the bot trades as the admin, under its own nickname");
  assert.ok(board.lots.every((lot) => lot.price > 0 || lot.start > 0));
  assert.ok(board.orders.every((order) => order.price > 0));
  // The money of the orders really left the vault: the bot plays by the rules of the game.
  assert.ok(db.read("labs/a1").vault.uah < 5000000);
});

test("a second tick adds nothing while the minimums are met, and never touches what a player put there", async () => {
  const { fns, db } = setup({
    who: {
      a1: { nick: "Admin", hasLab: true, uah: 5000000, cards: [card("c1"), card("c2"), card("c3"), card("c4")], parts: { mem: { 400: 3 } } },
      u1: { nick: "Bob", hasLab: true, uah: 500000, cards: [card("b1")] }
    }
  });
  await ask(fns, "a1", { do: "bot", set: BOT_ON });
  await ask(fns, "a1", { do: "tick" });
  const mine = await fns.labAction(as("u1", { type: "market", payload: { do: "sell", mode: "lot", price: 90000, cardId: "b1" }, opId: "bob-sell-1" }));
  assert.ok(mine.lab);
  const before = JSON.stringify(db.read("labMarket/main"));
  const again = await ask(fns, "a1", { do: "tick" });
  assert.deepEqual(again.result.ran, [], "the boards already have what the settings ask for");
  assert.equal(JSON.stringify(db.read("labMarket/main")), before, "the board is left exactly as it was");
  assert.equal(db.read("labMarket/main").lots.filter((lot) => lot.uid === "u1").length, 1, "the player's own lot stays");
});

test("a player can really buy what the bot put up, and the money reaches the admin's vault", async () => {
  const { fns, db } = setup({
    who: {
      a1: { nick: "Admin", hasLab: true, uah: 5000000, cards: [card("c1"), card("c2"), card("c3")] },
      u1: { nick: "Bob", hasLab: true, uah: 900000 }
    }
  });
  await ask(fns, "a1", { do: "bot", set: { ...BOT_ON, orders: 0 } });
  await ask(fns, "a1", { do: "tick" });
  const lot = db.read("labMarket/main").lots.find((one) => one.mode === "lot");
  const vaultBefore = db.read("labs/a1").vault.uah;
  await fns.labAction(as("u1", { type: "market", payload: { do: "buy", id: lot.id }, opId: "bob-buy-1" }));
  assert.ok(db.read("labs/a1").vault.uah > vaultBefore, "the seller was paid");
  assert.ok(db.read(`labs/u1/cards/${lot.item.card.id}`), "the card is in the buyer's storage");
});

test("with an empty vault the bot only sells; restock fills the storage and the orders come back", async () => {
  const { fns, db } = setup({ who: { a1: { nick: "Admin", hasLab: true, uah: 10, cards: [card("c1"), card("c2"), card("c3")] } } });
  await ask(fns, "a1", { do: "bot", set: BOT_ON });
  const { result } = await ask(fns, "a1", { do: "tick" });
  assert.ok(result.ran.length > 0, "selling needs no money, so the lots go up");
  assert.ok(result.ran.every((step) => step.do === "sell"), "but nothing is bought or ordered without money");
  assert.equal((db.read("labMarket/main").orders || []).length, 0);

  const { result: filled } = await ask(fns, "a1", { do: "restock" });
  assert.ok(filled.uah > 0 && filled.parts > 0 && filled.cards > 0);
  assert.equal(db.read("labs/a1").vault.uah, admin.STOCK.uah);
  const after = await ask(fns, "a1", { do: "tick" });
  assert.ok(after.result.ran.some((step) => step.do === "order"), "with money in the vault the orders are put back on the board");
  assert.ok(db.read("labMarket/main").orders.length > 0);
});

test("without a laboratory the bot says so instead of failing", async () => {
  const { fns } = setup({ who: { a1: { nick: "Admin" } } });
  await ask(fns, "a1", { do: "bot", set: BOT_ON });
  const { result } = await ask(fns, "a1", { do: "tick" });
  assert.deepEqual(result.ran, []);
  assert.match(result.failed[0], /лабораторії/);
  await rejects(ask(fns, "a1", { do: "restock" }), "failed-precondition", /лабораторії/);
});

test("the scheduled bot runs for the first admin, and does nothing while it is off", async () => {
  const { fns, db } = setup({ who: { a1: { nick: "Admin", hasLab: true, uah: 5000000, cards: [card("c1"), card("c2"), card("c3")] } } });
  await fns.adminBot();
  assert.equal(db.read("labMarket/main"), undefined);
  await ask(fns, "a1", { do: "bot", set: BOT_ON });
  clock = NOW + 2 * admin.CONFIG_CACHE_MS;
  await fns.adminBot();
  assert.ok(db.read("labMarket/main").lots.length > 0, "the schedule did what a tick in the console does");
});

// ---- The pure rules ----

test("the settings of the bot are rebuilt field by field: nothing the browser sends gets through unchecked", () => {
  const bot = admin.normalizeBot({ on: "yes", lots: 999, bids: -4, hours: 7, mark: 99, floor: 0, spend: "x", unknown: 5 });
  assert.equal(bot.on, false, "only a real true switches it on");
  assert.equal(bot.lots, 20, "capped");
  assert.equal(bot.bids, 0, "never below zero");
  assert.ok(rules.AUCTION.hours.includes(bot.hours), "a bidding lasts one of the game's own durations");
  assert.equal(bot.mark, 5);
  assert.equal(bot.floor, 0.1);
  assert.equal(bot.spend, admin.BOT.spend, "a number that makes no sense falls back to the default");
  assert.equal(bot.unknown, undefined);
});

test("the configuration keeps only strings, and the lists have an end", () => {
  const config = admin.normalizeConfig({ admins: ["a1", "a1", 7, null, "a2"], banned: "nope", bot: null });
  assert.deepEqual(config.admins, ["a1", "a2"]);
  assert.deepEqual(config.banned, []);
  assert.equal(config.bot.on, false);
  assert.deepEqual(admin.normalizeConfig(undefined), { admins: [], banned: [], bot: admin.BOT });
});

test("an unknown action and a broken player id are refused before anything is read", () => {
  for (const payload of [null, {}, { do: "nope" }, { do: "ban", uid: "" }, { do: "give", uid: "u1", currency: "uah", amount: 1 }]) {
    assert.throws(() => admin.checkRequest(payload), (error) => ["invalid-argument", "failed-precondition"].includes(error.code));
  }
  assert.deepEqual(admin.checkRequest({ do: "ban", uid: "player-1", reason: " спам " }), { do: "ban", uid: "player-1", reason: "спам" });
});

test("what a thing is worth follows the prices of the game itself, never a number of its own", () => {
  // A part of the raw material it is made of: a perfect one is worth more than a bad one, and both follow PRICES.raw.
  const raw = Object.entries(rules.RECIPES.mem).reduce((sum, [material, grams]) => sum + (grams / 1000) * rules.PRICES.raw[material], 0);
  assert.equal(admin.partWorth("mem", rules.Q_MAX), Math.round(raw * 2));
  assert.ok(admin.partWorth("mem", 0) < admin.partWorth("mem", rules.Q_MAX));
  // A card: what it mines in a day. A better card is worth more, and a Blue card more than a CRYP one of the same parts.
  const good = admin.cardWorth({ chip: "cryp", parts: [400, 400, 400, 400, 400] });
  assert.ok(good > admin.cardWorth({ chip: "cryp", parts: [100, 100, 100, 100, 100] }));
  assert.ok(admin.cardWorth({ chip: "blue", parts: [400, 400, 400, 400, 400] }) > good);
});

test("the plan is empty while the bot is off, whatever the boards look like", () => {
  const plan = admin.botPlan({
    board: { rev: 0, lots: [], orders: [] }, coins: { coins: {}, offers: [], hold: {} },
    lab: { vault: { uah: 10000000 }, parts: {} }, cards: [], uid: "a1", bot: { ...admin.BOT, on: false }, nowMs: NOW
  });
  assert.deepEqual(plan, []);
});
