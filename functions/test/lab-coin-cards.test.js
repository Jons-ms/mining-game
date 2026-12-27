"use strict";
/*
 * The cards of the coins a player has bought, and the transfers between them, through the real handlers of functions/index.js: ann has made
 * the coin m1; bob and kit have bought it; eva has a laboratory but not the coin.
 */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const lab = require("../lib/lab-engine.js");
const coins = require("../lib/lab-coins.js");
const designs = require("../lib/lab-design.js");
const bitcMarket = require("../lib/bitc-market.js");
const { makeFirestore, loadFunctions, withAuth } = require("./support/firestore.js");

const NOW = Date.UTC(2026, 11, 27, 12, 0, 0), DAY = 86400000, COIN = "coin:m1";
let clock = NOW, ops = 0;
afterEach(() => mock.restoreAll());
const opId = () => "cards-" + String(ops += 1).padStart(6, "0");
const rejects = (promise, code, pattern = /./) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, pattern); return true; });

// `bought`: false: nobody has bought anything yet.
async function setup({ bought = true } = {}) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/exchangeRate", { price: 2 }); db.put("market/blueExchangeRate", { price: 10 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 0, noise: { minute: bitcMarket.minuteOf(NOW), slow: 0, fast: 0 } });
  db.put("labConfig/access", { open: true });
  for (const uid of ["ann", "bob", "kit", "eva"]) {
    db.put(`players/${uid}`, { ...engine.newState(NOW), playerName: uid.toUpperCase(), hasThirdField: true, hasLab: true, serverManaged: true, schema: 2, seenAt: NOW });
    const value = lab.newLab(NOW, () => 50);
    Object.assign(value, { fund: 100000, mined: { c1: 100 }, multi: { level: 1, job: null } });
    value.vault.uah = 100000; value.parts.chip = { 400: 9 };
    db.put(`labs/${uid}`, value);
    db.put(`labs/${uid}/design/main`, designs.normalizeDesign({ coins: [{ ...designs.COIN, id: "c1", name: "Монета " + uid, tick: uid }] }));
  }
  const { exports: fns } = loadFunctions(db);
  const call = (uid, type, payload = {}) => fns.labAction({ auth: { uid }, data: { type, payload, opId: opId() } });
  const act = async (uid, name, payload) => (await call(uid, "coins", { ...payload, do: name })).lab;
  const ask = (uid, action, data = {}) => fns.bankTransfer({ auth: { uid }, data: { action, ...data } });
  for (const uid of ["ann", "bob", "kit", "eva"]) await call(uid, "state"); // the four cards of every vault
  await call("ann", "bind", { q: 400, coin: "c1" });
  await act("ann", "issue", { id: "c1", n: 100, price: 900, share: 100 });
  if (bought) { await act("bob", "buy", { id: "m1", n: 10, most: 9000 }); await act("kit", "buy", { id: "m1", n: 1, most: 900 }); }
  const stored = (uid) => db.read(`labs/${uid}`), board = () => coins.unpack(db.read("labCoins/main"));
  const card = (uid) => stored(uid).coinCards.m1, held = (uid) => ((board().hold[uid] || {}).m1 || { n: 0 }).n;
  const send = (from, to, amount, extra = {}) => ask(from, "labCreate", { currency: COIN, cardNumber: card(to), amount, fee: 0, opId: opId(), ...extra });
  const change = (uid, edit) => { const value = stored(uid); edit(value); db.put(`labs/${uid}`, value); };
  return { db, fns, call, act, ask, stored, board, card, held, send, change };
}

test("whoever buys a coin of another player gets its card in the vault, once; the first four digits are the coin's own", async () => {
  const { db, act, stored, board } = await setup({ bought: false });
  assert.deepEqual(stored("bob").coinCards, {});
  const first = await act("bob", "buy", { id: "m1", n: 1, most: 900 }), number = first.coinCards.m1;
  assert.match(number, /^3005\d{12}$/);
  assert.equal(first.coins.coins[0].code, "3005");
  const { uid, currency, bank } = db.read("cardNumbers/" + number);
  assert.deepEqual([uid, currency, bank], ["bob", COIN, "lab"]);
  const again = await act("bob", "buy", { id: "m1", n: 1, most: 900 });
  assert.deepEqual(again.coinCards, { m1: number });
  await act("bob", "giveBack", { id: "m1", n: 2 });
  assert.deepEqual([stored("bob").coinCards, board().hold.bob], [{ m1: number }, undefined], "the card stays when the coins are gone");
  assert.deepEqual((await act("ann", "reprice", { id: "c1", price: 5 })).coinCards, {}, "the creator only sells");
});

test("coins bought before there were cards: the card comes on the next visit", async () => {
  const { db, call, change, stored } = await setup();
  const old = JSON.parse(db.read("labCoins/main").data);
  delete old.codes; delete old.sent; delete old.coins.m1.code;
  db.put("labCoins/main", { schema: 1, rev: 7, data: JSON.stringify(old) });
  change("bob", (value) => { delete value.coinCards; });
  const { lab: seen } = await call("bob", "state");
  assert.match(seen.coinCards.m1, /^3005/);
  assert.deepEqual([stored("bob").coinCards, JSON.parse(db.read("labCoins/main").data).coins.m1.code, db.read("cardNumbers/" + seen.coinCards.m1).uid], [seen.coinCards, "3005", "bob"]);
  db.writeCount.value = 0;
  await call("bob", "state");
  assert.equal(db.writeCount.value, 1, "the next visit writes only that the player is here");
});

test("a transfer waits 10 s and may be cancelled; then the coins are the other player's, and both see it in the history", async () => {
  const { ask, card, held, send, board, stored } = await setup();
  const found = await ask("bob", "labFind", { currency: COIN, cardNumber: card("kit") });
  assert.deepEqual([found.nickname, found.lab, found.own], ["KIT", true, undefined]);
  const labs = [stored("bob"), stored("kit")];
  const first = await send("bob", "kit", 4, { comment: "Тримай" });
  assert.deepEqual([first.status, first.executeAt, first.amount, first.receive, first.lab.coins.coins[0].hold.n], ["pending", NOW + 10000, 4, 4, 6]);
  assert.deepEqual([held("bob"), held("kit")], [6, 1]);
  await rejects(send("bob", "kit", 1), "failed-precondition", /ще виконується/);
  const waiting = (await ask("bob", "labHistory")).pending;
  assert.deepEqual([waiting.currency, waiting.amount, waiting.nickname, waiting.receive], [COIN, 4, "KIT", 4]);
  assert.equal((await ask("bob", "cancel", { id: first.id })).status, "cancelled");
  assert.deepEqual([held("bob"), held("kit"), board().hold.bob.m1.cost], [10, 1, 9000]);
  const second = await send("bob", "kit", 4, { comment: "Тримай" });
  const done = await ask("bob", "complete", { id: second.id });
  assert.deepEqual([done.status, done.lab.coins.coins[0].hold, held("kit"), (await ask("bob", "complete", { id: second.id })).status, held("kit")], ["done", { n: 6, cost: 5400 }, 5, "done", 5], "never twice");
  const [out, into] = [(await ask("bob", "labHistory")).items[0], (await ask("kit", "labHistory")).items[0]];
  assert.deepEqual([out.outgoing, out.currency, out.amount, out.nickname, out.comment], [true, COIN, 4, "KIT", "Тримай"]);
  assert.deepEqual([into.outgoing, into.currency, into.amount, into.nickname, into.comment], [false, COIN, 4, "BOB", "Тримай"]);
  assert.deepEqual([stored("bob"), stored("kit")], labs, "the laboratories are not written");
  for (const uid of ["bob", "kit"]) assert.equal((await ask(uid, "history")).items.length, 0, "not in the ordinary bank");
});

test("what is refused: more than there is, a part of a coin, another card, one's own coin", async () => {
  const { ask, act, call, send, card, held, stored } = await setup();
  await rejects(send("bob", "kit", 11), "failed-precondition", /Стільки монет/);
  for (const amount of [0, -1, 1.5, "2", null]) await rejects(send("bob", "kit", amount), "invalid-argument", /цілу/);
  await rejects(send("bob", "bob", 1), "failed-precondition", /та сама картка/);
  await rejects(send("bob", "kit", 1, { cardNumber: stored("kit").numbers.uah }), "failed-precondition", /іншої валюти/);
  await rejects(ask("bob", "labCreate", { currency: "uah", cardNumber: card("kit"), amount: 5, fee: 0, opId: opId() }), "failed-precondition", /іншої валюти/);
  await rejects(ask("bob", "labFind", { currency: COIN, cardNumber: "3005000000000000" }), "not-found");
  await rejects(ask("ann", "labCreate", { currency: COIN, cardNumber: card("kit"), amount: 5, fee: 0, opId: opId() }), "failed-precondition", /Свої монети не переказують/);
  await rejects(ask("bob", "create", { currency: COIN, cardNumber: card("kit"), amount: 5, fee: 0, opId: opId() }), "invalid-argument", /валюта/);
  await rejects(ask("eva", "labCreate", { currency: COIN, cardNumber: card("kit"), amount: 5, fee: 0, opId: opId() }), "failed-precondition", /Стільки монет/);
  assert.deepEqual([held("bob"), held("kit"), held("ann")], [10, 1, 0]);
  // The coins on sale are not on the card.
  await act("bob", "offer", { id: "m1", n: 9, price: 5 });
  await rejects(send("bob", "kit", 2), "failed-precondition", /Стільки монет/);
  const { lab: seen } = await call("bob", "state");
  assert.equal(seen.coins.coins[0].hold.n, 1);
  assert.equal((await send("bob", "kit", 0, { all: true })).amount, 1);
});

test("the same request twice sends once; the server ends a transfer the player has left", async () => {
  const { fns, send, held, board, db } = await setup();
  const same = opId(), first = await send("bob", "kit", 3, { opId: same });
  assert.deepEqual([(await send("bob", "kit", 3, { opId: same })).id, held("bob")], [first.id, 7]);
  clock = NOW + 60000;
  await fns.marketClock();
  assert.deepEqual([held("bob"), held("kit"), board().sent, db.read("transferLimits/bob").pending], [7, 4, [], null]);
  await rejects(fns.bankTransfer({ auth: { uid: "kit" }, data: { action: "cancel", id: first.id } }), "not-found");
});

test("while the laboratory has a debt a quarter burns, and the browser has to know it", async () => {
  const { ask, send, change, held, board } = await setup();
  change("bob", (value) => { value.electricity.debt = 100; value.electricity.bills = [{ id: "d", hour: NOW - 7200000, kwh: 10, amount: 100, paid: 0, dueAt: NOW - 3600000, status: "debt" }]; });
  await rejects(send("bob", "kit", 5), "aborted", /Комісія/);
  await rejects(send("bob", "kit", 1, { fee: 0 }), "failed-precondition", /щонайменше 2/);
  const { id, receive } = await send("bob", "kit", 5, { fee: 2 }), before = coins.priceOf(board().coins.m1);
  assert.equal(receive, 3);
  await ask("bob", "complete", { id });
  assert.deepEqual([held("bob"), held("kit"), board().coins.m1.left], [5, 4, 98]);
  assert.ok(coins.priceOf(board().coins.m1) > before);
});

test("the batch is closed while coins are on the way: their sender gets the money and the transfer counts as cancelled", async () => {
  const { act, ask, send, stored } = await setup();
  clock = NOW + 30 * DAY;
  const { id } = await send("bob", "kit", 4), before = stored("bob").vault.uah;
  await act("ann", "close", { id: "c1" });
  assert.equal(stored("bob").vault.uah, before + 10 * 1000);
  assert.equal((await ask("bob", "complete", { id })).status, "cancelled");
  assert.deepEqual((await ask("kit", "labHistory")).items, []);
});

test("a deleted account: its card numbers are free again, and what was on the way to it comes back", async () => {
  const { db, fns, ask, card, send, held } = await setup();
  const number = card("kit"), { id } = await send("bob", "kit", 4);
  await withAuth(async () => { await fns.deleteAccount({ auth: { uid: "kit", token: { auth_time: Math.floor(NOW / 1000) } }, data: { confirm: true } }); });
  assert.deepEqual([db.read("cardNumbers/" + number), held("bob")], [undefined, 10]);
  assert.equal((await ask("bob", "complete", { id })).status, "cancelled");
  assert.equal(held("bob"), 10);
});

test("saved cards: the card of a coin among those of the same coin only", async () => {
  const { ask, card, stored } = await setup();
  const { items } = await ask("bob", "addContact", { cardNumber: card("kit"), currency: COIN });
  assert.deepEqual(items, [{ cardNumber: card("kit"), currency: COIN, nickname: "KIT", lab: true }]);
  await rejects(ask("bob", "addContact", { cardNumber: stored("kit").numbers.uah, currency: COIN }), "failed-precondition", /іншої валюти/);
  await rejects(ask("bob", "addContact", { cardNumber: card("kit"), currency: "uah" }), "failed-precondition", /іншої валюти/);
});

test("nobody learns a UID, and how often Firestore is asked", async () => {
  const { ask, card, send, db } = await setup();
  let reads = 0;
  const { collection, runTransaction } = db;
  const counted = (ref) => ({ ...ref, get: async () => { reads += 1; return ref.get(); } });
  db.collection = (name) => { const source = collection(name); return { ...source, doc: (id) => counted(source.doc(id)) }; };
  db.runTransaction = (run) => runTransaction((transaction) => run({ ...transaction, get: (ref) => { reads += 1; return transaction.get(ref); } }));
  const table = {}, note = async (name, run) => { reads = 0; db.writeCount.value = 0; const answer = await run(); table[name] = [reads, db.writeCount.value]; return answer; };
  await note("find", () => ask("bob", "labFind", { currency: COIN, cardNumber: card("kit") }));
  const made = await note("create", () => send("bob", "kit", 4));
  const done = await note("end", () => ask("bob", "complete", { id: made.id }));
  assert.deepEqual(table, { find: [3, 1], create: [8, 4], end: [5, 3] });
  for (const answer of [made, done]) for (const word of ["\"uid\"", "\"from\"", "\"sent\"", "secret"]) assert.ok(!JSON.stringify(answer).includes(word), word);
});
