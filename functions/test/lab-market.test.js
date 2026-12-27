"use strict";
/*
 * The auction of the laboratory through the real labAction (functions/index.js, lib/lab-service.js, lib/lab-market.js): bids, lots,
 * orders, the fee, what goes to whom, the design that goes with a card, and that no hryvnia and no thing appears or is lost.
 */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const lab = require("../lib/lab-engine.js");
const market = require("../lib/lab-market.js");
const designs = require("../lib/lab-design.js");
const bitcMarket = require("../lib/bitc-market.js");
const { makeFirestore, loadFunctions, withAuth } = require("./support/firestore.js");

const M = 60000, H = 60 * M, NOW = Date.UTC(2026, 11, 26, 12, 0, 0);
let clock = NOW, ops = 0;
afterEach(() => mock.restoreAll());
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.005, `${actual} != ${expected}`);
const rejects = (promise, code, pattern = /./) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, pattern); return true; });
const card = (id, over = {}) => ({ id, chip: "bitc", parts: [320, 320, 320, 320, 320], limitMs: 1000 * H, workedMs: 0, worn: false, madeAt: NOW, ...over });
const TEXT = { v: "МОЯ", style: "gold", size: "s", color: "rain", x: 40, y: 20, side: "back", turn: 0 };
const LOOK = { paint: "berry", pattern: "none", fan: "turbo", c1: "cyan", c2: "pink", glow: "steady", stickers: [], texts: [] };

// Players with a laboratory each: { name: { uah, cards, parts, design, lab } }.
function setup(players) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/exchangeRate", { price: 2 });
  db.put("market/blueExchangeRate", { price: 10 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 0, noise: { minute: bitcMarket.minuteOf(NOW), slow: 0, fast: 0 } });
  db.put("labConfig/access", { open: true });
  for (const [uid, { uah = 0, cards = [], parts = {}, design = null, more = {} }] of Object.entries(players)) {
    db.put(`players/${uid}`, { ...engine.newState(NOW), playerName: uid.toUpperCase(), hasThirdField: true, hasLab: true, serverManaged: true, schema: 2 });
    const value = lab.newLab(NOW, () => 50);
    value.vault.uah = uah;
    Object.assign(value.parts, parts);
    Object.assign(value, more);
    db.put(`labs/${uid}`, value);
    cards.forEach((item) => db.put(`labs/${uid}/cards/${item.id}`, item));
    if (design) db.put(`labs/${uid}/design/main`, design);
  }
  const { exports: fns } = loadFunctions(db);
  const call = (uid, type, payload = {}, opId = "market-" + String(++ops).padStart(6, "0")) => fns.labAction({ auth: { uid }, data: { type, payload, opId } });
  const act = (uid, name, payload = {}, opId) => call(uid, "market", { ...payload, do: name }, opId);
  const stored = (uid) => db.read(`labs/${uid}`), uah = (uid) => stored(uid).vault.uah;
  const cardsOf = (uid) => [...db.docs.keys()].filter((key) => key.startsWith(`labs/${uid}/cards/`)).map((key) => db.read(key));
  return { db, fns, call, act, stored, uah, cardsOf, board: () => db.read("labMarket/main"), news: (uid) => (stored(uid).news || []).map(({ kind }) => kind) };
}
const lotOf = (answer) => answer.lab.market.lots.find((lot) => lot.mine);

// ---- Rules ----

test("the fee: 5 % up to 50 000, 10 % only from what is above it", () => {
  assert.deepEqual([1000, 50000, 52000, 100000, 300000].map(market.feeOf), [50, 2500, 2700, 7500, 27500]);
  assert.ok(52000 - market.feeOf(52000) > 50000 - market.feeOf(50000), "a dearer thing always brings more");
});

test("a request is rebuilt field by field; what makes no sense is refused", () => {
  assert.deepEqual(market.checkRequest({ do: "sell", mode: "bid", price: 5, hours: 6, part: "mem", q: 400, uid: "x" }), { do: "sell", mode: "bid", price: 5, hours: 6, part: "mem", q: 400 });
  for (const bad of [null, {}, { do: "constructor" }, { do: "bid", id: "a", amount: 1.5 }, { do: "bid", id: "a", amount: -5 }, { do: "bid", id: "a/b", amount: 5 }, { do: "bid", id: "a", amount: 1e12 }, { do: "sell", mode: "bid", price: 5, hours: 7, part: "mem", q: 1 },
    { do: "sell", mode: "lot", price: 5, part: "bitc", q: 1 }, { do: "sell", mode: "lot", price: 5, part: "mem", q: 401 }, { do: "order", want: { type: "card", chip: "x", min: 5 }, price: 5 }, { do: "order", want: { type: "part", part: "mem", min: 101 }, price: 5 }, { do: "order", want: null, price: 5 }]) {
    assert.throws(() => market.checkRequest(bad), engine.GameError, JSON.stringify(bad));
  }
});

// ---- Lots ----

test("a lot: the buyer pays from the vault and gets the card, the seller gets the price without the fee", async () => {
  const { act, uah, cardsOf, board, news, db } = setup({ ann: { cards: [card("c1", { workedMs: 7.9 * H })] }, bob: { uah: 300000 } });
  const sent = await act("ann", "sell", { mode: "lot", price: 215000, cardId: "c1" });
  assert.deepEqual(sent.result.dropped, ["c1"]);
  assert.equal(cardsOf("ann").length, 0, "the card is on the board and nowhere else");
  const { id } = lotOf(sent);
  await rejects(act("ann", "buy", { id }), "failed-precondition", /твоя річ/);
  const bought = await act("bob", "buy", { id }, "buy-operation-1");
  assert.deepEqual([bought.lab.vault.uah, bought.lab.market.lots.length, bought.result.saved[0].id], [85000, 0, "c1"]);
  near(uah("ann"), 215000 - 2500 - 16500);
  assert.deepEqual([cardsOf("bob")[0].workedMs, cardsOf("bob")[0].limitMs], [7.9 * H, 1000 * H], "the card goes on working where it stopped");
  assert.deepEqual([news("ann"), news("bob"), board().lots], [["sold"], [], []]);
  const again = await act("bob", "buy", { id }, "buy-operation-1");
  assert.equal(again.lab.vault.uah, 85000, "the same operation: nothing is paid twice");
  await rejects(act("bob", "buy", { id }), "not-found", /уже купили/);
  assert.equal(db.read("players/bob").seenAt, NOW);
});

test("a lot has no end and goes back to the storage when its owner wants it", async () => {
  const { act, call, stored, board } = setup({ ann: { parts: { mem: { 396: 2 } } }, bob: { uah: 10 } });
  const { id } = lotOf(await act("ann", "sell", { mode: "lot", price: 34000, part: "mem", q: 396 }));
  assert.deepEqual(stored("ann").parts.mem, { 396: 1 });
  clock += 400 * 24 * H;
  assert.equal((await call("bob", "marketLook")).lab.market.lots.length, 1);
  await rejects(act("bob", "buy", { id }), "failed-precondition", /недостатньо/);
  await rejects(act("bob", "drop", { id }), "not-found");
  await act("ann", "drop", { id });
  assert.deepEqual([stored("ann").parts.mem, board().lots], [{ 396: 2 }, []]);
});

// ---- Bidding ----

test("a bid leaves the vault at once and comes back when somebody gives more; the highest one wins", async () => {
  const { act, call, uah, cardsOf, news, stored } = setup({ ann: { cards: [card("c1")] }, bob: { uah: 200000 }, kit: { uah: 200000 } });
  const { id, endsAt } = lotOf(await act("ann", "sell", { mode: "bid", price: 100000, hours: 6, cardId: "c1" }));
  assert.equal(endsAt, NOW + 6 * H);
  await rejects(act("bob", "bid", { id, amount: 99999 }), "failed-precondition", /стартову/);
  await act("bob", "bid", { id, amount: 100000 });
  assert.equal(uah("bob"), 100000);
  await rejects(act("bob", "bid", { id, amount: 150000 }), "failed-precondition", /найбільша/);
  await rejects(act("kit", "bid", { id, amount: 104999 }), "failed-precondition", /більше/);
  await rejects(act("ann", "bid", { id, amount: 200000 }), "failed-precondition", /твоя річ/);
  await rejects(act("ann", "drop", { id }), "failed-precondition", /Ставка вже є/);
  const answer = await act("kit", "bid", { id, amount: 105000 });
  assert.deepEqual([uah("bob"), uah("kit"), news("bob")], [200000, 95000, ["outbid"]]);
  const seen = (await call("bob", "marketLook")).lab;
  assert.deepEqual([seen.market.lots[0].was, seen.market.lots[0].bids.map(({ nick, amount, mine }) => [nick, amount, mine]), seen.news[0].back], [true, [["BOB", 100000, true], ["KIT", 105000, false]], 100000]);
  assert.equal(answer.lab.market.lots[0].endsAt, NOW + 6 * H, "a bid long before the end changes no time");
  clock = NOW + 6 * H;
  await rejects(act("bob", "bid", { id, amount: 200000 }), "not-found", /закінчились/);
  assert.equal(cardsOf("kit").length, 0, "the refused action has changed nothing");
  await call("bob", "marketLook"); // anybody who looks lets the hammer fall
  assert.deepEqual([cardsOf("kit").map((item) => item.id), uah("kit"), news("kit"), news("ann"), uah("bob")], [["c1"], 95000, ["won"], ["sold"], 200000]);
  near(uah("ann"), 105000 - 2500 - 5500);
  assert.equal(stored("kit").news[0].amount, 105000);
});

test("a bid in the last 5 minutes adds 5 more; nobody has bid: the thing comes back", async () => {
  const { act, call, stored, news } = setup({ ann: { parts: { cool: { 400: 1 }, firm: { 80: 1 } } }, bob: { uah: 9000 } });
  const { id } = lotOf(await act("ann", "sell", { mode: "bid", price: 1000, hours: 6, part: "cool", q: 400 }));
  await act("ann", "sell", { mode: "bid", price: 1000, hours: 6, part: "firm", q: 80 });
  clock = NOW + 6 * H - 4 * M;
  const answer = await act("bob", "bid", { id, amount: 1000 });
  assert.equal(answer.lab.market.lots.find((lot) => lot.id === id).endsAt, NOW + 6 * H + 5 * M);
  clock = NOW + 6 * H + M;
  await call("ann", "state");
  assert.deepEqual([stored("ann").parts.firm, news("ann")], [{ 80: 1 }, ["unsold"]]);
  assert.equal((await call("ann", "marketLook")).lab.market.lots.length, 1);
  clock = NOW + 6 * H + 5 * M;
  const won = await call("bob", "state");
  assert.deepEqual([won.lab.parts.cool, won.lab.news.map(({ kind }) => kind), won.lab.market.lots, won.lab.vault.uah], [{ 400: 1 }, ["won"], [], 8000], "the winner finds it on the way in");
});

// ---- Orders ----

test("an order: the money waits on the board, a thing that suits is paid at once", async () => {
  const { act, uah, stored, board, news, cardsOf } = setup({ ann: { uah: 500000 }, bob: { cards: [card("good"), card("weak", { parts: [400, 0, 400, 400, 400] }), card("worn", { worn: true }), card("blue", { chip: "blue" })], parts: { board: { 380: 1, 379: 1 } } } });
  const sent = await act("ann", "order", { want: { type: "card", chip: "bitc", min: 80 }, price: 205000 });
  assert.equal(uah("ann"), 295000);
  const [{ id }] = sent.lab.market.orders;
  for (const cardId of ["weak", "worn", "blue"]) await rejects(act("bob", "give", { id, cardId }), "failed-precondition", /не підходить/);
  await rejects(act("bob", "give", { id, cardId: "none" }), "not-found");
  await rejects(act("ann", "give", { id, part: "mem", q: 0 }), "failed-precondition");
  await act("bob", "give", { id, cardId: "good" });
  near(uah("bob"), 187000);
  assert.deepEqual([cardsOf("ann").map((item) => item.id), news("ann"), board().orders, cardsOf("bob").length], [["good"], ["brought"], [], 3]);
  const part = (await act("ann", "order", { want: { type: "part", part: "board", min: 95 }, price: 27000 })).lab.market.orders[0].id;
  await rejects(act("bob", "give", { id: part, part: "board", q: 379 }), "failed-precondition", /не підходить/);
  await act("bob", "give", { id: part, part: "board", q: 380 });
  assert.deepEqual([stored("ann").parts.board, stored("bob").parts.board], [{ 380: 1 }, { 379: 1 }]);
  const last = (await act("ann", "order", { want: { type: "part", part: "mem", min: 0 }, price: 100 })).lab.market.orders[0].id;
  await rejects(act("bob", "undo", { id: last }), "not-found");
  await act("ann", "undo", { id: last });
  assert.equal(uah("ann"), 295000 - 27000);
});

// ---- Limits ----

test("during a debt of the laboratory only selling is possible", async () => {
  const debt = { electricity: { ...lab.newLab(NOW, () => 1).electricity, debt: 100 } };
  const { act, uah } = setup({ ann: { uah: 90000, parts: { mem: { 0: 1 } }, more: debt }, bob: { uah: 90000, parts: { mem: { 400: 2 } } } });
  const lots = [await act("bob", "sell", { mode: "lot", price: 10, part: "mem", q: 400 }), await act("bob", "sell", { mode: "bid", price: 10, hours: 6, part: "mem", q: 400 })].map((answer) => answer.lab.market.lots.at(-1).id);
  await rejects(act("ann", "buy", { id: lots[0] }), "failed-precondition", /борг/);
  await rejects(act("ann", "bid", { id: lots[1], amount: 10 }), "failed-precondition", /борг/);
  await rejects(act("ann", "order", { want: { type: "part", part: "mem", min: 0 }, price: 10 }), "failed-precondition", /борг/);
  const { id } = lotOf(await act("ann", "sell", { mode: "lot", price: 1000, part: "mem", q: 0 }));
  await act("bob", "buy", { id });
  assert.equal(uah("ann"), 90950);
});

test("a card on a server or in repair cannot be sold; ten lots and ten orders at a time", async () => {
  const on = card("on"), more = { field: { on }, servers: [{ columns: 1, slots: ["on", null, null, null, null, null] }, null, null], multi: { level: 1, job: { kind: "repair", cardId: "fix", startedAt: NOW, endsAt: NOW + H } } };
  const { act, stored } = setup({ ann: { uah: 1000, cards: [card("fix", { worn: true })], parts: { mem: { 4: 11 } }, more } });
  await rejects(act("ann", "sell", { mode: "lot", price: 5, cardId: "on" }), "not-found");
  await rejects(act("ann", "sell", { mode: "lot", price: 5, cardId: "fix" }), "failed-precondition", /ремонті/);
  await rejects(act("ann", "sell", { mode: "lot", price: 5, part: "mem", q: 8 }), "failed-precondition", /немає на складі/);
  for (let n = 0; n < 10; n += 1) { await act("ann", "sell", { mode: "lot", price: 5, part: "mem", q: 4 }); await act("ann", "order", { want: { type: "part", part: "mem", min: 1 }, price: 5 }); }
  await rejects(act("ann", "sell", { mode: "lot", price: 5, part: "mem", q: 4 }), "failed-precondition", /не більше 10/);
  await rejects(act("ann", "order", { want: { type: "part", part: "mem", min: 1 }, price: 5 }), "failed-precondition", /не більше 10/);
  assert.equal(stored("ann").parts.mem["4"], 1);
});

test("a deleted account: its things leave the board, the money of the others comes back", async () => {
  const { act, fns, board, uah, news } = setup({ ann: { uah: 700, parts: { mem: { 400: 1 } } }, bob: { uah: 900, parts: { cool: { 400: 1 } } } });
  const { id } = lotOf(await act("ann", "sell", { mode: "bid", price: 500, hours: 6, part: "mem", q: 400 }));
  await act("ann", "order", { want: { type: "part", part: "mem", min: 1 }, price: 5 });
  await act("bob", "sell", { mode: "lot", price: 5, part: "cool", q: 400 });
  await act("bob", "bid", { id, amount: 500 });
  await withAuth(() => fns.deleteAccount({ auth: { uid: "ann" }, data: { confirm: true } }));
  assert.deepEqual([board().lots.map((lot) => lot.nick), board().orders, uah("bob"), news("bob")], [["BOB"], [], 900, ["removed"]]);
});

// ---- The design goes with the card ----

test("paid templates and own drawings go with the card; the buyer may use them on it, and only on it", async () => {
  const design = { own: { "sticker:dragon": true, "glow:fire": true, "tstyle:gold": true, "light:rain": true }, paints: { own3: "#123456" }, drawings: { my2: ["r.", ".r"] } };
  const look = { ...LOOK, paint: "own3", glow: "fire", stickers: [{ id: "dragon", x: 20, y: 20, side: "front" }, { id: "my2", x: 60, y: 20, side: "front" }], texts: [TEXT] };
  const { act, call, cardsOf, db } = setup({ ann: { cards: [card("c1", { look })], design }, bob: { uah: 100000, cards: [card("c2")], design: { drawings: { my2: ["g"] } } }, kit: { uah: 100000 } });
  const offered = lotOf(await act("ann", "sell", { mode: "lot", price: 1000, cardId: "c1" }));
  assert.deepEqual([offered.item.card.look.paint, offered.item.card.came.paints, offered.item.card.came.drawings], ["x1", { x1: "#123456" }, { x2: ["r.", ".r"] }]);
  await act("bob", "buy", { id: offered.id });
  const [mine] = cardsOf("bob").filter((item) => item.id === "c1");
  assert.deepEqual(mine.came.own, ["glow:fire", "light:rain", "sticker:dragon", "tstyle:gold"]);
  // The buyer takes the dragon off and puts it back, with a drawing of their own beside it.
  const moved = { ...mine.look, texts: [], stickers: [{ id: "my2", x: 10, y: 10, side: "back" }] };
  await call("bob", "designCard", { cardId: "c1", look: moved });
  await call("bob", "designCard", { cardId: "c1", look: { ...moved, stickers: moved.stickers.concat({ id: "dragon", x: 20, y: 20, side: "front" }) } });
  await rejects(call("bob", "designCard", { cardId: "c2", look: { ...LOOK, glow: "fire" } }), "failed-precondition", /не куплено/);
  await rejects(call("bob", "designCard", { cardId: "c2", look: { ...LOOK, paint: "x1" } }), "invalid-argument");
  await call("bob", "designCard", { cardId: "c1", look: { ...cardsOf("bob").find((item) => item.id === "c1").look, glow: "steady" } });
  // Sold on: the drawing of the second owner goes with it, under a name of its own.
  const again = lotOf(await act("bob", "sell", { mode: "lot", price: 1000, cardId: "c1" }));
  assert.deepEqual([again.item.card.came, again.item.card.look.stickers.map(({ id }) => id)], [{ own: ["sticker:dragon"], paints: { x1: "#123456" }, drawings: { x2: ["g"] } }, ["x2", "dragon"]], "what was taken off stays behind");
  await act("bob", "drop", { id: again.id });
  assert.equal(cardsOf("bob").find((item) => item.id === "c1").look.stickers[0].id, "my2", "back in the storage it is as it was");
  assert.equal(db.read("labs/ann/design/main").own["sticker:dragon"], true);
  assert.equal(designs.packLook(designs.normalizeDesign(null), undefined, undefined), null);
});

// ---- What the browser gets ----

test("nothing secret leaves the server", async () => {
  const { act, call } = setup({ ann: { cards: [card("c1", { limitMs: 777 * H, workedMs: 90 * M })], uah: 5 }, bob: { uah: 5000 } });
  const { id } = lotOf(await act("ann", "sell", { mode: "bid", price: 10, hours: 6, cardId: "c1" }));
  await act("bob", "bid", { id, amount: 10 });
  const seen = JSON.stringify((await call("bob", "state")).lab);
  for (const secret of ["limitMs", "workedMs", "secret", "bidders", '"uid"', '"ann"', '"bob"']) assert.ok(!seen.includes(secret), secret);
  assert.equal((await call("bob", "marketLook")).lab.market.lots[0].item.card.workedH, 1);
});

// ---- Nothing appears and nothing is lost ----

test("4 000 random actions of 5 players: every hryvnia and every thing is accounted for", async () => {
  let seed = 7;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  const pick = (list) => list[random(list.length)];
  const names = ["ann", "bob", "kit", "leo", "mia"];
  const { act, call, db, uah, cardsOf, stored } = setup(Object.fromEntries(names.map((name, i) => [name, { uah: 400000, cards: [0, 1, 2].map((n) => card(`${name}${n}`, { chip: ["bitc", "blue", "cryp"][(i + n) % 3], parts: Array(5).fill(100 * ((i + n) % 5)) })), parts: { mem: { 400: 2, 0: 3 }, cool: { 200: 3 } } }])));
  const things = () => names.reduce((sum, name) => sum + cardsOf(name).length + Object.values(stored(name).parts).reduce((all, piles) => all + Object.values(piles).reduce((n, count) => n + count, 0), 0), 0);
  const before = things();
  let fees = 0, done = 0, refused = 0;
  const known = new Set();
  const count = () => names.forEach((name) => (stored(name).news || []).filter((item) => item.kind === "sold" && !known.has(item.id)).forEach((item) => { known.add(item.id); fees += market.feeOf(item.price); }));
  for (let step = 0; step < 4000; step += 1) {
    const name = pick(names), board = market.normalizeBoard(db.read("labMarket/main")), lot = pick(board.lots.length ? board.lots : [{ id: "no", bids: [], start: 1 }]), order = pick(board.orders.length ? board.orders : [{ id: "no", price: 0 }]);
    const own = cardsOf(name), piles = Object.entries(stored(name).parts).flatMap(([part, all]) => Object.keys(all).map((q) => ({ part, q: Number(q) })));
    const thing = random(2) && own.length ? { cardId: pick(own).id } : pick(piles.length ? piles : [{ part: "mem", q: 1 }]);
    const [type, payload] = pick([["bid", { id: lot.id, amount: market.leastOf({ bids: lot.bids, start: lot.start || 1 }) + random(5000) }], ["bid", { id: lot.id, amount: 1 + random(60000) }], ["buy", { id: lot.id }], ["drop", { id: lot.id }], ["undo", { id: order.id }], ["give", { id: order.id, ...thing }],
      ["order", { want: random(2) ? { type: "card", chip: pick(["bitc", "blue", "cryp"]), min: random(60) } : { type: "part", part: pick(["mem", "cool"]), min: random(90) }, price: 1 + random(90000) }], ["sell", { mode: "lot", price: 1 + random(120000), ...thing }], ["sell", { mode: "bid", price: 1 + random(60000), hours: 6, ...thing }]]);
    if (type === "give" && order.uid && order.uid !== name) { try { await act(name, type, payload); fees += market.feeOf(order.price); done += 1; } catch (error) { refused += 1; } }
    else try { await act(name, type, payload); done += 1; } catch (error) { assert.ok(["failed-precondition", "not-found", "invalid-argument"].includes(error.code), error.stack); refused += 1; }
    count();
    if (random(12) === 0) { clock += random(3 * H); await call(pick(names), "marketLook"); count(); }
  }
  const board = market.normalizeBoard(db.read("labMarket/main"));
  const held = board.orders.reduce((sum, order) => sum + order.price, 0) + board.lots.reduce((sum, lot) => sum + (lot.bids.length ? lot.bids[lot.bids.length - 1].amount : 0), 0);
  near(names.reduce((sum, name) => sum + uah(name), 0) + held + fees, 2000000);
  assert.equal(things() + board.lots.length, before);
  assert.ok(done > 800 && refused > 300 && known.size > 100, `${done} done, ${refused} refused, ${known.size} sold`);
});

test("how often Firestore is asked: looking again costs one read and no write", async () => {
  const { act, call, db } = setup({ ann: { uah: 900000, cards: [card("c1"), card("c2")] }, bob: { uah: 900000 }, kit: { uah: 900000 } });
  let reads = 0;
  const { collection, runTransaction } = db;
  const counted = (ref) => ({ ...ref, get: async () => { reads += 1; return ref.get(); }, collection: (name) => wrap(ref.collection(name)) });
  const wrap = (source) => ({ ...source, doc: (id) => counted(source.doc(id)) });
  db.collection = (name) => wrap(collection(name));
  db.runTransaction = (run) => runTransaction((transaction) => run({ ...transaction, get: (ref) => { reads += 1; return transaction.get(ref); } }));
  const cost = async (run) => { reads = 0; db.writeCount.value = 0; const answer = await run(); return [answer, reads, db.writeCount.value]; };
  await call("ann", "state"); await call("bob", "state"); await call("kit", "state"); // the access and the key of the noise are read once a minute
  const table = {};
  const note = (name, [answer, r, w]) => { table[name] = [r, w]; return answer; };
  note("enter", await cost(() => call("ann", "state")));
  const sold = note("sell", await cost(() => act("ann", "sell", { mode: "lot", price: 100000, cardId: "c1" })));
  note("buy", await cost(() => act("bob", "buy", { id: lotOf(sold).id })));
  const { id } = lotOf(note("sell again", await cost(() => act("ann", "sell", { mode: "bid", price: 100000, hours: 6, cardId: "c2" }))));
  note("first bid", await cost(() => act("bob", "bid", { id, amount: 100000 })));
  note("higher bid", await cost(() => act("kit", "bid", { id, amount: 120000 })));
  const { rev } = note("look", await cost(() => call("ann", "marketLook"))).lab.market;
  assert.deepEqual(note("nothing new", await cost(() => call("ann", "marketLook", { rev }))).result, { same: true });
  clock = NOW + 6 * H;
  note("hammer", await cost(() => call("ann", "marketLook")));
  // "hammer" is the first call after the clock jumped 6 hours, so the cached adminConfig/main (the list of banned
  // accounts every handler checks, lib/admin-service.js) is read once more there: 7 instead of 6.
  // "buy" and "hammer" write one document more than the others: the fee of the auction leaves the game, and the
  // treasury (treasury/main, lib/treasury-store.js) is a write with no read of its own. Nothing else here takes a fee.
  assert.deepEqual(table, { enter: [5, 1], sell: [4, 4], buy: [4, 6], "sell again": [4, 4], "first bid": [3, 3], "higher bid": [4, 4], look: [2, 0], "nothing new": [1, 0], hammer: [7, 5] });
});
