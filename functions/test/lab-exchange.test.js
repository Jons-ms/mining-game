"use strict";
/*
 * The market of the players' own coins through the real labAction (functions/index.js, lib/lab-service.js, lib/lab-coins.js): a coin is born when
 * its chip is bound, the Fund feeds its reserve, the money of every trade goes through the vaults, and no hryvnia and no coin appears or is lost.
 */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const lab = require("../lib/lab-engine.js");
const coins = require("../lib/lab-coins.js");
const designs = require("../lib/lab-design.js");
const bitcMarket = require("../lib/bitc-market.js");
const { makeFirestore, loadFunctions, withAuth } = require("./support/firestore.js");

const M = 60000, H = 60 * M, DAY = 24 * H, NOW = Date.UTC(2026, 11, 26, 12, 0, 0);
let clock = NOW, ops = 0;
afterEach(() => mock.restoreAll());
const cents = (value) => Math.round(value * 100) / 100;
const rejects = (promise, code, pattern = /./) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, pattern); return true; });
const coin = (id, name, tick, over = {}) => ({ ...designs.COIN, id, name, tick, ...over });
const card = (id, over = {}) => ({ id, chip: "own:c1", chipQ: 400, parts: [400, 400, 400, 400, 400], limitMs: 10000 * H, workedMs: 0, worn: false, madeAt: NOW, ...over });

// Players with a laboratory each: { name: { uah, fund, mined, chips, coins, field, more } }.
function setup(players) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/exchangeRate", { price: 2 });
  db.put("market/blueExchangeRate", { price: 10 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 0, noise: { minute: bitcMarket.minuteOf(NOW), slow: 0, fast: 0 } });
  db.put("labConfig/access", { open: true });
  for (const [uid, { uah = 0, fund = 0, mined = {}, chips = { 400: 9 }, coins: drawn = [coin("c1", "Монета " + uid, uid.slice(0, 5))], made = {}, field = [], more = {} }] of Object.entries(players)) {
    db.put(`players/${uid}`, { ...engine.newState(NOW), playerName: uid.toUpperCase(), hasThirdField: true, hasLab: true, serverManaged: true, schema: 2, seenAt: NOW });
    const value = lab.newLab(NOW, () => 50);
    Object.assign(value, { fund, mined, multi: { level: 1, job: null }, ...more });
    value.vault.uah = uah;
    value.parts.chip = chips;
    value.numbers = { uah: "3001", cryp: "3002", blue: "3003", bitc: "3004" };
    field.forEach((item, slot) => { value.field[item.id] = item; value.servers[0].slots[slot] = item.id; });
    db.put(`labs/${uid}`, value);
    db.put(`labs/${uid}/design/main`, { ...designs.normalizeDesign({ coins: drawn }), ...made });
  }
  const { exports: fns } = loadFunctions(db);
  const call = (uid, type, payload = {}, opId = "coins-" + String(++ops).padStart(6, "0")) => fns.labAction({ auth: { uid }, data: { type, payload, opId } });
  const act = async (uid, name, payload = {}, opId) => (await call(uid, "coins", { ...payload, do: name }, opId)).lab;
  const stored = (uid) => db.read(`labs/${uid}`);
  const board = () => coins.unpack(db.read("labCoins/main"));
  const change = (uid, edit) => { const value = stored(uid); edit(value); db.put(`labs/${uid}`, value); };
  // `ms` of the game: a heartbeat every minute is too much for a test, every 80 s is still "in the game".
  const play = async (uid, ms) => { for (const end = clock + ms; clock < end;) { clock = Math.min(end, clock + 80000); await fns.heartbeat({ auth: { uid }, data: {} }); } };
  return { db, fns, call, act, stored, board, change, play, uah: (uid) => stored(uid).vault.uah, news: (uid) => stored(uid).coinNews || [] };
}
const mine = (value, id = "c1") => value.coins.coins.find((one) => one.mine && one.id === id);
const other = (value) => value.coins.coins.find((one) => !one.mine);

test("a coin comes to the market with its first chip: everybody sees it as its creator has drawn it, under a name nobody else has", async () => {
  const drawing = ["r..", ".r.", "..r"], ramp = ["#111111", "#222222", "#333333", "#444444", "#555555"];
  const made = { drawings: { my1: drawing, my2: drawing }, metals: { metal1: ramp } };
  const { call, board, db, stored } = setup({ ann: { coins: [coin("c1", " Перша ", " ONE", { icon: "my1", edge: "metal1" }), coin("c2", "Друга", "bitc"), coin("c3", "Третя", "KIT1")], made }, bob: { coins: [coin("c1", "Чужа", "one")] } });
  assert.deepEqual((await call("ann", "state")).lab.coins, { rev: 0, coins: [], offers: [] });
  const { lab: seen, result } = await call("ann", "bind", { q: 400, coin: "c1" });
  assert.deepEqual([result, seen.bound, seen.design.coins[0].issued, seen.coins.rev], [{ kind: "bind", coin: "c1", q: 400 }, { c1: { 400: 1 } }, true, 1]);
  assert.deepEqual([mine(seen).name, mine(seen).tick, mine(seen).nick, mine(seen).design.made], ["Перша", "ONE", "ANN", { metals: { metal1: ramp }, drawings: { my1: drawing } }]);
  const there = other((await call("bob", "state")).lab);
  assert.deepEqual([there.id, there.nick, there.design.made.drawings.my1, "share" in there, "earned" in there], ["m1", "ANN", drawing, false, false]);
  await call("ann", "bind", { q: 400, coin: "c1" });
  assert.deepEqual([Object.keys(board().coins), board().rev, stored("ann").bound], [["m1"], 1, { c1: { 400: 2 } }], "a second chip of the same coin adds nothing");
  await rejects(call("bob", "bind", { q: 400, coin: "c1" }), "failed-precondition", /one вже зайняте/);
  await rejects(call("ann", "bind", { q: 400, coin: "c2" }), "failed-precondition", /зайняте/);
  assert.deepEqual([stored("bob").parts.chip, db.read("labs/bob/design/main").coins[0].issued], [{ 400: 9 }, undefined], "a refusal changes nothing");
});

test("issuing: the creator's number, price and share; the coins stand on the market, the others stay mined", async () => {
  const { call, act, stored, board } = setup({ ann: { fund: 300000, mined: { c1: 1416.5 } }, bob: {} });
  await rejects(act("ann", "issue", { id: "c1", n: 500, price: 900, share: 20 }), "not-found");
  await call("ann", "bind", { q: 400, coin: "c1" });
  for (const [payload, pattern] of [[{ n: 1417, price: 9, share: 0 }, /лише 1416/], [{ n: "5", price: 9, share: 0 }, /кількість/], [{ n: 5, price: "9", share: 0 }, /ціну/], [{ n: 5, price: 9, share: 101 }, /частки/], [{ n: 5, price: 9, share: 1.5 }, /частки/]]) {
    await assert.rejects(act("ann", "issue", { id: "c1", ...payload }), pattern);
  }
  await rejects(act("bob", "issue", { id: "m1", n: 5, price: 9, share: 0 }), "failed-precondition", /не твоя/);
  const seen = await act("ann", "issue", { id: "c1", n: 500, price: 900, share: 20 });
  assert.deepEqual([seen.fund, seen.mined.c1, mine(seen).reserve, mine(seen).left, mine(seen).share, mine(seen).closing], [240000, 916.5, 60000, 500, 20, { sold: 0, mine: 500, out: 0, rest: 60000 }]);
  assert.deepEqual(seen.coins.offers, [{ id: "f2", coin: "c1", nick: "ANN", mine: true, n: 500, price: 900 }]);
  assert.deepEqual(stored("ann").feeds, { c1: { share: 20, due: 0 } });
  assert.equal(board().coins.m1.mined, 0, "the mined coins live in the laboratory");
  await rejects(act("ann", "issue", { id: "c1", n: 5, price: 9, share: 0 }), "failed-precondition", /закриється попередня/);
});

test("buying, selling to a player, giving back: the money goes between the vaults at once, with news", async () => {
  const { call, act, uah, news, stored } = setup({ ann: { fund: 100000, mined: { c1: 100 } }, bob: { uah: 50000 }, kit: { uah: 50000 } });
  await call("ann", "bind", { q: 400, coin: "c1" });
  await act("ann", "issue", { id: "c1", n: 100, price: 900, share: 100 }); // the reserve gives 1000 for a coin
  await rejects(act("bob", "buy", { id: "m1", n: 60, most: 54000 }), "failed-precondition", /недостатньо/);
  await rejects(act("bob", "buy", { id: "m1", n: 10, most: 8999 }), "failed-precondition", /змінилась/);
  await rejects(act("ann", "buy", { id: "c1", n: 1, most: 900 }), "failed-precondition", /Свою/);
  const bought = await act("bob", "buy", { id: "m1", n: 10, most: 9000 }, "same-operation");
  assert.deepEqual(await act("bob", "buy", { id: "m1", n: 10, most: 9000 }, "same-operation"), bought, "the same request twice buys once");
  assert.deepEqual([uah("ann"), uah("bob"), other(bought).hold], [9000, 41000, { n: 10, cost: 9000 }]);
  assert.deepEqual(news("ann"), [{ id: "c3", at: NOW, kind: "sold", coin: "c1", tick: "ann", n: 10, sum: 9000, nick: "BOB" }]);
  await act("bob", "offer", { id: "m1", n: 4, price: 950.5 });
  await act("kit", "buy", { id: "m1", n: 91, most: 1e6 }).catch(() => {}); // too dear for kit
  const offer = (await call("kit", "state")).lab.coins.offers.find((one) => one.nick === "BOB");
  assert.deepEqual([offer.coin, offer.n, offer.price, offer.mine], ["m1", 4, 950.5, false]);
  await act("ann", "reprice", { id: "c1", price: 2000 });
  await act("kit", "buy", { id: "m1", n: 4, most: 3802 });
  assert.deepEqual([uah("bob"), uah("kit"), news("bob").map(({ kind, coin: id, sum }) => [kind, id, sum])], [44802, 46198, [["sold", "m1", 3802]]]);
  await act("bob", "giveBack", { id: "m1", n: 6 });
  assert.deepEqual([uah("bob"), uah("ann")], [44802 + 5820, 9000 + 180], "3 % go to the creator");
  assert.deepEqual([stored("ann").coinNews.length, stored("bob").coinNews.length], [1, 1], "the 3 % are not told about");
});

test("during a debt of the laboratory only selling is possible", async () => {
  const { call, act, change } = setup({ ann: { fund: 100000, mined: { c1: 100 } }, bob: { uah: 50000 } });
  await call("ann", "bind", { q: 400, coin: "c1" });
  await act("ann", "issue", { id: "c1", n: 100, price: 900, share: 100 });
  await act("bob", "buy", { id: "m1", n: 10, most: 9000 });
  change("bob", (value) => { value.electricity.debt = 100; });
  await rejects(act("bob", "buy", { id: "m1", n: 1, most: 900 }), "failed-precondition", /борг/);
  await act("bob", "offer", { id: "m1", n: 5, price: 1 });
  await act("bob", "giveBack", { id: "m1", n: 5 });
});

test("the reserve grows with the game of the creator, written once an hour; the forecast is the average of a week and fades when the creator is gone", async () => {
  const { call, act, play, db, stored, board, change } = setup({ ann: { fund: 100000, mined: { c1: 100 }, field: [card("a")], uah: 1e6, more: { electricity: { autoPay: true } } }, bob: { uah: 50000 } });
  await call("ann", "bind", { q: 400, coin: "c1" });
  change("ann", (value) => { value.days = { "2026-12-20": { fund: 1000 }, "2026-12-26": { fund: 6000 } }; });
  const { fundDay } = await act("ann", "issue", { id: "c1", n: 100, price: 900, share: 50 });
  assert.deepEqual([fundDay, other((await call("bob", "state")).lab).perDay], [1000, 500], "the buyers see at once what the Fund has promised");
  change("ann", (value) => { value.days = {}; });
  await act("bob", "buy", { id: "m1", n: 1, most: 900 });
  const revs = [board().rev];
  for (let i = 0; i < 3; i += 1) { await play("ann", H); revs.push(board().rev); }
  assert.deepEqual(revs.map((rev) => rev - revs[0]), [0, 1, 2, 3]);
  // An hour: 100 coins by 144 UAH, and 30 % of the light: 160 x 1.5 x 0.5 = 120 kW by 10 UAH.
  const perHour = 14400 + 360, seen = (await call("bob", "state")).lab, { reserve, perDay, hist } = other(seen);
  assert.equal(reserve, 50000 + 3 * perHour / 2);
  assert.equal(cents(stored("ann").fund + stored("ann").feeds.c1.due + reserve), 100000 + 3 * perHour);
  assert.deepEqual([perDay, hist.length], [3 * perHour / 2, 4]);
  assert.equal(Math.round(stored("ann").mined.c1), 300);
  // Whoever has bought gets the new price at once.
  assert.equal((await act("bob", "giveBack", { id: "m1", n: 1 })).vault.uah, cents(50000 - 900 + coins.returnOf({ left: 100, reserve }, 1).get));
  const later = async (days) => { clock = NOW + days * DAY; return other((await call("bob", "state")).lab).perDay; };
  assert.deepEqual([await later(1), await later(6), await later(7)], [cents(perDay / 2), cents(perDay / 7), 0]);
  assert.equal(db.read("labCoins/main").schema, 1);
});

test("closing a batch: not before 30 days; the reserve buys out what the others have, and the coin may be issued again", async () => {
  const { call, act, uah, news, stored } = setup({ ann: { fund: 100000, mined: { c1: 100 } }, bob: { uah: 50000 } });
  await call("ann", "bind", { q: 400, coin: "c1" });
  await act("ann", "issue", { id: "c1", n: 80, price: 500, share: 40 }); // 500 behind a coin
  await act("bob", "buy", { id: "m1", n: 20, most: 10000 });
  await act("bob", "offer", { id: "m1", n: 5, price: 900 });
  clock = NOW + 30 * DAY - 1;
  await rejects(act("ann", "close", { id: "c1" }), "failed-precondition", /30 днів/);
  await rejects(act("bob", "close", { id: "m1" }), "failed-precondition", /не твоя/);
  clock = NOW + 30 * DAY;
  const seen = await act("ann", "close", { id: "c1" });
  assert.deepEqual([uah("bob"), news("bob").map(({ kind, n, sum }) => [kind, n, sum])], [50000, [["closed", 20, 10000]]]);
  assert.deepEqual([mine(seen).left, mine(seen).rest, mine(seen).last, seen.coins.offers, stored("ann").feeds, seen.fund], [0, 30000, 500, [], {}, 60000]);
  const back = await act("ann", "takeRest", { id: "c1", to: "vault" }, "rest-once");
  assert.deepEqual([mine(back).rest, uah("ann"), back.fund], [0, 35500, 60000], "30 000 without 15 %");
  assert.equal((await act("ann", "takeRest", { id: "c1", to: "vault" }, "rest-once")).vault.uah, 35500, "the same request twice takes once");
  await rejects(act("ann", "takeRest", { id: "c1", to: "fund" }), "failed-precondition", /немає/);
  const next = await act("ann", "issue", { id: "c1", n: 20, price: 2000, share: 0 });
  assert.deepEqual([mine(next).batch, mine(next).reserve, next.mined], [2, 0, {}], "the rest was taken");
});

test("the last coin was given back while the creator was away: what has come for it returns to the Fund", async () => {
  const { call, act, play, stored, board } = setup({ ann: { fund: 100000, mined: { c1: 1 }, field: [card("a")], uah: 1e6, more: { electricity: { autoPay: true } } }, bob: { uah: 50000 } });
  await call("ann", "bind", { q: 400, coin: "c1" });
  await act("ann", "issue", { id: "c1", n: 1, price: 900, share: 50 });
  await act("bob", "buy", { id: "m1", n: 1, most: 900 });
  await play("ann", 30 * M);
  await act("bob", "giveBack", { id: "m1", n: 1 });
  assert.deepEqual([board().coins.m1.left, board().coins.m1.share, stored("ann").feeds.c1.share], [0, 0, 50], "the laboratory does not know yet");
  await play("ann", 31 * M);
  const { feeds, fund, settledAt } = stored("ann");
  assert.deepEqual([feeds, Math.round(fund)], [{}, Math.round(50000 + (settledAt - NOW) / H * 14400 + 360)]);
});

test("a deleted account: its coins are bought out by their reserves, the coins it has bought burn", async () => {
  const { fns, call, act, uah, news, board } = setup({ ann: { uah: 50000, fund: 100000, mined: { c1: 100 } }, bob: { uah: 50000, fund: 90000, mined: { c1: 50 } }, kit: { uah: 50000 } });
  await call("ann", "bind", { q: 400, coin: "c1" }); await call("bob", "bind", { q: 400, coin: "c1" });
  await act("ann", "issue", { id: "c1", n: 100, price: 500, share: 100 });
  await act("bob", "issue", { id: "c1", n: 50, price: 100, share: 100 });
  const [annCoin, bobCoin] = Object.keys(board().coins);
  await act("kit", "buy", { id: annCoin, n: 10, most: 5000 });
  await act("ann", "buy", { id: bobCoin, n: 25, most: 2500 });
  await act("ann", "offer", { id: bobCoin, n: 5, price: 7000 });
  await withAuth(async () => { await fns.deleteAccount({ auth: { uid: "ann", token: { auth_time: Math.floor(NOW / 1000) } }, data: { confirm: true, confirmation: "ВИДАЛИТИ" } }); });
  assert.deepEqual([uah("kit"), news("kit").map(({ kind, sum }) => [kind, sum])], [45000 + 10000, [["closed", 10000]]]);
  const left = board();
  assert.deepEqual([Object.keys(left.coins), left.coins[bobCoin].left, coins.priceOf(left.coins[bobCoin]), left.names], [[bobCoin], 25, 3600, { bob: "BOB" }]);
  assert.ok(left.offers.every((one) => one.uid === "bob"));
  assert.ok(!JSON.stringify(left).includes("ann"));
});

test("nobody learns the UID of another player or what the laboratory keeps to itself", async () => {
  const { call, act, play } = setup({ annsecretuid: { coins: [coin("c1", "Перша", "ONE")], fund: 1000, mined: { c1: 10 }, field: [card("a")] }, bobsecretuid: { uah: 1000, coins: [coin("c1", "Друга", "TWO")] } });
  await call("annsecretuid", "bind", { q: 400, coin: "c1" });
  await act("annsecretuid", "issue", { id: "c1", n: 10, price: 5, share: 10 });
  await play("annsecretuid", 5 * M);
  const answers = [await act("bobsecretuid", "buy", { id: "m1", n: 1, most: 5 }), await call("bobsecretuid", "state"), await call("bobsecretuid", "coinsLook"), await call("annsecretuid", "state")];
  for (const answer of answers) for (const word of ["secretuid", "secret", "feeds", "limitMs", "\"ops\"", "\"uid\"", "\"flow\""]) assert.ok(!JSON.stringify(answer).includes(word), word);
});

test("1 500 random actions of 5 players through the server: every hryvnia and every coin is accounted for", async () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = (list) => list[Math.floor(rnd() * list.length)];
  const names = ["ann", "bob", "kit", "eva", "max"], start = { uah: 1e6, fund: 200000, mined: { c1: 3000.5 }, field: [card("a")], more: { electricity: { autoPay: true } } };
  const world = setup(Object.fromEntries(names.map((name) => [name, JSON.parse(JSON.stringify(start))])));
  const { call, act, board, stored, fns } = world;
  for (const name of names) await call(name, "bind", { q: 400, coin: "c1" });
  const money = () => { const { coins: list } = board(); return cents(Object.values(list).reduce((sum, one) => sum + one.reserve + one.rest, 0) + names.reduce((sum, name) => { const value = stored(name); return sum + value.vault.uah + value.fund + Object.values(value.feeds).reduce((all, { due }) => all + due, 0); }, 0)); };
  const ids = () => Object.values(board().coins);
  let done = 0, refused = 0;
  for (let i = 0; i < 1500; i += 1) {
    const uid = pick(names), one = pick(ids()), id = one.uid === uid ? "c1" : one.id, what = rnd(), before = money(), was = names.map((name) => stored(name));
    if (what < 0.12) { clock += rnd() * (rnd() < 0.05 ? 20 * DAY : 20 * M); await fns.heartbeat({ auth: { uid }, data: {} }); } else {
      try {
        const hand = ((board().hold[uid] || {})[one.id] || { n: 0 }).n;
        if (what < 0.24) await act(uid, "issue", { id: "c1", n: 1 + Math.floor(rnd() * 900), price: cents(1 + rnd() * 300), share: Math.floor(rnd() * 80) });
        else if (what < 0.28) await act(uid, "promise", { id: "c1", share: Math.floor(rnd() * 100) });
        else if (what < 0.33) await act(uid, "reprice", { id: "c1", price: cents(1 + rnd() * 300) });
        else if (what < 0.62) await act(uid, "buy", { id, n: 1 + Math.floor(rnd() * 90), most: 1e9 });
        else if (what < 0.75) await act(uid, "offer", { id, n: 1 + Math.floor(rnd() * hand), price: cents(1 + rnd() * 400) });
        else if (what < 0.79) await act(uid, "take", { offer: (pick(board().offers.filter((item) => item.uid === uid)) || {}).id });
        else if (what < 0.93) await act(uid, "giveBack", { id, n: 1 + Math.floor(rnd() * hand) });
        else await act(uid, "close", { id: "c1" });
        done += 1;
      } catch (error) { if (!["failed-precondition", "invalid-argument", "not-found"].includes(error.code)) throw error; refused += 1; }
    }
    // What the game itself adds and takes in the meantime: what the cards bring to the Fund, the light.
    const came = names.reduce((sum, name, n) => { const now = stored(name), days = (value, key) => Object.values(value.days || {}).reduce((all, day) => all + (day[key] || 0), 0); return sum + (now.settledAt === was[n].settledAt ? 0 : days(now, "fund") - days(was[n], "fund") - days(now, "light") + days(was[n], "light")); }, 0);
    const span = names.some((name, n) => Object.keys(was[n].days || {}).some((day) => !(day in stored(name).days))); // an old day has left the list
    if (!span) assert.ok(Math.abs(money() - before - came) < 0.03, `step ${i}: ${money() - before - came}`);
    const now = board();
    for (const item of Object.values(now.coins)) {
      const out = Object.values(now.hold).reduce((sum, hands) => sum + (hands[item.id] ? hands[item.id].n : 0), 0) + now.offers.filter((offer) => offer.coin === item.id).reduce((sum, offer) => sum + offer.n, 0);
      assert.equal(out, item.left, `step ${i}`);
      assert.ok(item.reserve >= 0 && item.hist.length <= coins.MARKS);
    }
  }
  assert.ok(done > 400 && refused > 100, `${done} ${refused}`);
});

test("Bitc sold on the exchange lie on the market of the laboratory; a player buys them for the rate + 3 %, onto the Bitc card of the vault", async () => {
  const { db, fns, call, stored, uah, change } = setup({ ann: {}, bob: { uah: 50000 }, kit: { uah: 100 } });
  db.put("players/ann", { ...db.read("players/ann"), bitc: 30 });
  const sell = (amount) => fns.gameAction({ auth: { uid: "ann" }, data: { type: "sellCurrency", payload: { currency: "bitc", amount }, opId: "sell-op-" + String(++ops).padStart(6, "0") } });
  assert.equal((await call("bob", "state")).lab.bitcMarket.stock, 0);
  await rejects(call("bob", "coins", { do: "buyBitc", n: 1, most: 5000 }), "failed-precondition", /вже немає/);
  await sell(12.5);
  clock += 3 * DAY; // the pressure on the rate is gone, the coins are not
  await fns.heartbeat({ auth: { uid: "bob" }, data: {} });
  const seen = (await call("bob", "coinsLook", { rev: 0 })), offer = seen.lab.bitcMarket;
  assert.deepEqual([seen.result, offer.stock, offer.ask], [{ same: true }, 12.5, cents(offer.rate * 1.03)]);
  const money = uah("bob"), bitcBefore = db.read("market/bitc");
  await rejects(call("bob", "coins", { do: "buyBitc", n: 2, most: cents(offer.ask * 2) - 1 }), "failed-precondition", /Курс/);
  await rejects(call("kit", "coins", { do: "buyBitc", n: 1, most: 5000 }), "failed-precondition", /недостатньо/);
  await rejects(call("bob", "coins", { do: "buyBitc", n: 13, most: 50000 }), "failed-precondition", /вже немає/);
  for (const n of [0, -1, 0.001, 1.234, 21, "2", null]) await rejects(call("bob", "coins", { do: "buyBitc", n, most: 50000 }), "invalid-argument");
  assert.deepEqual(db.read("market/bitc"), bitcBefore, "a refusal changes nothing");
  const bought = await call("bob", "coins", { do: "buyBitc", n: 2.5, most: cents(offer.ask * 2.5) }, "buy-bitc-once");
  await call("bob", "coins", { do: "buyBitc", n: 2.5, most: 50000 }, "buy-bitc-once");
  assert.deepEqual([stored("bob").vault.bitc, uah("bob"), bought.lab.vault.bitc, bought.lab.bitcMarket.stock, db.read("market/bitc").stock], [2.5, cents(money - cents(offer.ask * 2.5)), 2.5, 10, 10]);
  assert.equal(db.read("treasury/main").sources.bitcMarket.uah, cents(offer.ask * 2.5));
  change("bob", (value) => { value.electricity.debt = 100; });
  await rejects(call("bob", "coins", { do: "buyBitc", n: 1, most: 5000 }), "failed-precondition", /борг/);
});

test("the exchange of the laboratory: CRYP, Blue and Bitc of the vault for the common rate, the hryvnias into the vault", async () => {
  const { db, call, stored, uah, change } = setup({ ann: { uah: 5 } });
  change("ann", (value) => { value.vault.cryp = 1000.123456; value.vault.blue = 50; value.vault.bitc = 30; });
  const sale = (payload, opId) => call("ann", "coins", { do: "sellMoney", least: 0, ...payload }, opId);
  for (const bad of [{ currency: "uah", n: 1 }, { currency: "constructor", n: 1 }, { currency: "cryp", n: 0 }, { currency: "cryp", n: -5 }, { currency: "cryp", n: "5" }, { currency: "cryp" }, { currency: "bitc", n: 20.01 }, { currency: "cryp", n: 1, least: null }, { currency: "cryp", n: 0.001 }]) await rejects(sale(bad), "invalid-argument");
  await rejects(sale({ currency: "blue", n: 50.01 }), "failed-precondition", /немає/);
  await rejects(sale({ currency: "blue", n: 10, least: 101 }), "failed-precondition", /Курс/);
  assert.deepEqual([uah("ann"), stored("ann").vault.blue], [5, 50]);
  const first = await sale({ currency: "cryp", n: 100, least: 200 }, "sell-money-once");
  await sale({ currency: "cryp", n: 100, least: 200 }, "sell-money-once");
  assert.deepEqual([first.result, uah("ann"), stored("ann").vault.cryp, first.lab.bitcMarket], [{ n: 100, sum: 200, fee: 0 }, 205, 900.123456, undefined]);
  await sale({ currency: "cryp", all: true });
  assert.deepEqual([uah("ann"), stored("ann").vault.cryp], [2005.25, 0]);
  const before = db.read("market/bitc"), gross = cents(bitcMarket.sell(bitcMarket.marketAt(before, clock, Buffer.from(db.read("bitcMarket/key").secret, "base64")), 20).gross);
  const big = await sale({ currency: "bitc", all: true });
  assert.deepEqual([big.result.n, big.result.sum, stored("ann").vault.bitc, big.lab.bitcMarket.stock, db.read("market/bitc").n], [20, gross, 10, 20, 20]);
  assert.equal(big.bitcRate.price, big.lab.bitcMarket.rate);
  change("ann", (value) => { value.electricity.debt = 100000; });
  const money = uah("ann"), owed = await sale({ currency: "blue", n: 10 });
  assert.deepEqual([owed.result, cents(uah("ann") - money), db.read("treasury/main").sources.debtFee.uah], [{ n: 10, sum: 80, fee: 20 }, 80, 20]);
});

test("how often Firestore is asked", async () => {
  const { act, call, db, fns, play } = setup({ ann: { fund: 100000, mined: { c1: 100 }, field: [card("a")] }, bob: { uah: 900000 }, kit: { field: [card("b", { chip: "bitc", chipQ: undefined })] } });
  await call("ann", "state"); await call("bob", "state"); // the access and the key of the noise are read once a minute
  let reads = 0;
  const { collection, runTransaction } = db;
  const counted = (ref) => ({ ...ref, get: async () => { reads += 1; return ref.get(); }, collection: (name) => wrap(ref.collection(name)) });
  const wrap = (source) => ({ ...source, doc: (id) => counted(source.doc(id)) });
  db.collection = (name) => wrap(collection(name));
  db.runTransaction = (run) => runTransaction((transaction) => run({ ...transaction, get: (ref) => { reads += 1; return transaction.get(ref); } }));
  const table = {};
  const note = async (name, run) => { reads = 0; db.writeCount.value = 0; const answer = await run(); table[name] = [reads, db.writeCount.value]; return answer; };
  await note("bind", () => call("ann", "bind", { q: 400, coin: "c1" }));
  await note("issue", () => act("ann", "issue", { id: "c1", n: 100, price: 900, share: 50 }));
  await note("buy", () => act("bob", "buy", { id: "m1", n: 10, most: 9000 }));
  await note("buy again", () => act("bob", "buy", { id: "m1", n: 1, most: 900 }));
  await note("give back", () => act("bob", "giveBack", { id: "m1", n: 1 }));
  const { rev } = (await note("look", () => call("bob", "coinsLook"))).lab.coins;
  assert.deepEqual((await note("nothing new", () => call("bob", "coinsLook", { rev }))).result, { same: true });
  await note("buy Bitc", async () => { db.put("market/bitc", { ...db.read("market/bitc"), stock: 5 }); return call("bob", "coins", { do: "buyBitc", n: 1, most: 1500 }); });
  assert.deepEqual(table["buy Bitc"], [3, 4]);
  delete table["buy Bitc"];
  assert.deepEqual(table, { bind: [4, 4], issue: [3, 3], buy: [5, 5], "buy again": [4, 4], "give back": [4, 4], look: [3, 0], "nothing new": [2, 0] }); // the first purchase gives the card: one number more
  // A coin on the market costs its creator one read and one write an hour of the game: the heartbeat after the hour, next to a player without a coin.
  for (const uid of ["ann", "kit"]) { clock = NOW; await call(uid, "state"); await play(uid, 59 * M); clock += 61000; await note(uid, () => fns.heartbeat({ auth: { uid }, data: {} })); }
  assert.deepEqual([table.ann[0] - table.kit[0], table.ann[1] - table.kit[1]], [1, 1]);
});
