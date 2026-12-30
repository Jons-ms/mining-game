"use strict";
/*
 * The laboratory through the real handlers of functions/index.js: access, money, the return to the game from every place
 * that pays mining, the Bitc rate, the account deletion and what the browser gets.
 */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const lab = require("../lib/lab-engine.js");
const rules = require("../lib/lab-rules.js");
const bitcMarket = require("../lib/bitc-market.js");
const { makeFirestore, loadFunctions, withAuth } = require("./support/firestore.js");

const H = 3600000;
const M = 60000;
const NOW = Date.UTC(2026, 11, 22, 12, 0, 0);
let clock = NOW;
let ops = 0;
const as = (uid, data = {}) => ({ auth: { uid }, data });
const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const card = (id, over = {}) => ({ id, chip: "cryp", parts: [0, 0, 0, 0, 400], limitMs: 1000 * H, workedMs: 0, worn: false, madeAt: NOW, ...over });
const bitcCard = { id: "bitc-1", name: "Bitc I", icon: "▰", rate: 4 / 3600, currency: "bitc", cost: 40000 };

// A player with a laboratory; `cards` stand on server 1, `farm` cards on the third field.
function setup({ config = { testers: ["u1"] }, hasLab = true, cards = [], farm = [], player = {}, labData = {}, rate = 0 } = {}) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/exchangeRate", { price: 2 });
  db.put("market/blueExchangeRate", { price: 10 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate, noise: { minute: bitcMarket.minuteOf(NOW), slow: 0, fast: 0 } });
  if (config) db.put("labConfig/access", config);
  const state = { ...engine.newState(NOW), cash: 5000000, hasExtraField: true, extraUnlockedSlots: Array(16).fill(true), hasThirdField: true, thirdUnlockedSlots: Array(8).fill(true), hasLab, ...player };
  farm.forEach((item, index) => { state.thirdSlots[index] = item; });
  db.put("players/u1", { ...state, serverManaged: true, schema: 2 });
  for (const currency of ["uah", "cryp"]) db.put(`bankAccounts/u1_${currency}`, { uid: "u1", currency, cardNumber: "x" });
  if (hasLab) {
    const value = lab.newLab(NOW, () => 50);
    cards.forEach((item, slot) => { value.field[item.id] = item; value.servers[0].slots[slot] = item.id; });
    Object.assign(value, labData);
    value.dRate = lab.bitcRatePerHour(value);
    db.put("labs/u1", value);
  }
  const { exports: fns } = loadFunctions(db);
  const act = (type, payload = {}, opId = "lab-op-" + String(++ops).padStart(6, "0")) => fns.labAction(as("u1", { type, payload, opId }));
  return { db, fns, act, stored: () => db.read("labs/u1"), player: () => db.read("players/u1"), rate: () => db.read("market/bitc").rate };
}
afterEach(() => mock.restoreAll());
const LOOK = { paint: "berry", pattern: "stripe", fan: "turbo", c1: "cyan", c2: "pink", glow: "steady", stickers: [{ id: "star", x: 52, y: 25, side: "front" }], texts: [] };
const rejects = (promise, code, pattern = /./) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, pattern); return true; });

// ---- Access ----

test("without access there is no labOpen and labAction refuses; testers and \"open\" let in", async () => {
  for (const config of [null, {}, { open: false, testers: ["other"] }]) {
    const { fns, act } = setup({ config });
    assert.equal((await fns.initPlayer(as("u1"))).labOpen, false);
    await rejects(act("state"), "permission-denied", /закрита/);
    await rejects(act("buy"), "permission-denied");
  }
  for (const config of [{ open: true }, { open: false, testers: ["u1"] }]) {
    const { fns, act } = setup({ config });
    assert.equal((await fns.initPlayer(as("u1"))).labOpen, true);
    assert.ok((await act("state")).lab);
  }
});

test("the access document is read once a minute", async () => {
  const { db, fns } = setup({ config: null });
  assert.equal((await fns.initPlayer(as("u1"))).labOpen, false);
  db.put("labConfig/access", { open: true });
  clock = NOW + 30000;
  assert.equal((await fns.initPlayer(as("u1"))).labOpen, false);
  clock = NOW + 60000;
  assert.equal((await fns.initPlayer(as("u1"))).labOpen, true);
});

// ---- Money and operations ----

test("buy: 500 000 UAH and the document with secret places, once", async () => {
  const { act, stored, player } = setup({ hasLab: false, player: { cash: 600000 } });
  await rejects(act("state"), "failed-precondition", /ще не куплено/);
  const answer = await act("buy", {}, "buy-operation-1");
  assert.deepEqual([answer.state.cash, answer.state.hasLab, answer.serverNow], [100000, true, NOW]);
  assert.ok(!("recentOps" in answer.state));
  const value = stored();
  for (const id of rules.MACHINES) {
    assert.equal(value.secret[id].length, 3);
    assert.ok(value.secret[id].every((place) => Number.isInteger(place) && place >= 0 && place <= 100));
  }
  assert.deepEqual([player().cash, player().hasLab], [100000, true]);
  const again = await act("buy", {}, "buy-operation-1");
  assert.equal(again.state.cash, 100000, "the same operation: nothing is paid twice");
  assert.deepEqual(stored().secret, value.secret);
  await rejects(act("buy"), "failed-precondition", /вже куплено/);
});

test("buy: needs the third field and the money; a failure writes nothing", async () => {
  for (const player of [{ hasThirdField: false }, { cash: 499999 }]) {
    const { db, act } = setup({ hasLab: false, player });
    const before = db.read("players/u1");
    await rejects(act("buy"), "failed-precondition");
    assert.equal(db.read("labs/u1"), undefined);
    assert.deepEqual(db.read("players/u1"), before);
  }
});

test("the same purchase twice: paid once, from the vault, and the ordinary bank is not touched", async () => {
  const { act, stored, player } = setup({ player: { cash: 900000 }, labData: { vault: { uah: 20000, cryp: 0, blue: 0, bitc: 0 } } });
  await act("buyRaw", { item: "al", kg: 1 }, "raw-operation-1");
  await act("buyRaw", { item: "al", kg: 1 }, "raw-operation-1");
  assert.deepEqual([stored().raw.al, stored().vault.uah, player().cash], [1000, 10000, 900000]);
  await rejects(act("buyRaw", { item: "si", kg: 1 }), "failed-precondition", /У Сховищі недостатньо/);
  assert.deepEqual([stored().vault.uah, player().cash], [10000, 900000]);
});

test("an action that moves no money leaves the save alone, except seenAt", async () => {
  const { act, player } = setup({ player: { cash: 5 } });
  const before = player();
  clock = NOW + 30000;
  const answer = await act("autoPay", { on: true });
  assert.ok(!("state" in answer));
  assert.deepEqual(player(), { ...before, seenAt: clock });
});

test("unknown actions and missing operation ids are refused", async () => {
  const { fns } = setup();
  await rejects(fns.labAction(as("u1", { type: "steal", opId: "operation-1" })), "invalid-argument");
  await rejects(fns.labAction(as("u1", { type: "buyMulti" })), "invalid-argument");
  await rejects(fns.labAction(as("u1")), "invalid-argument");
  await rejects(fns.labAction({ data: { type: "state" } }), "unauthenticated");
});

test("a card goes to the storage, onto a server and back, always in one place", async () => {
  const stock = { chips: { cryp: 0, blue: 0, bitc: 1 }, parts: { mem: { 0: 1 }, cool: { 0: 1 }, power: { 0: 1 }, board: { 0: 1 }, firm: { 0: 1 } } };
  const { db, act, stored, rate } = setup({ labData: stock });
  const made = await act("assemble", { chip: "bitc", parts: { mem: 0, cool: 0, power: 0, board: 0, firm: 0 } });
  const { id } = made.result.card;
  const hidden = db.read(`labs/u1/cards/${id}`);
  assert.ok(hidden.limitMs >= 3 * H && hidden.limitMs <= 6 * H);
  assert.deepEqual((await act("cards")).result.cards.map((item) => item.id), [id]);
  const placed = await act("install", { cardId: id, server: 0, slot: 1 });
  assert.equal(db.read(`labs/u1/cards/${id}`), undefined);
  assert.equal(stored().field[id].limitMs, hidden.limitMs);
  assert.equal(rate(), 4, "the card joined D");
  assert.ok(placed.bitcRate.price > 0);
  assert.deepEqual((await act("cards")).result.cards, []);
  await act("remove", { server: 0, slot: 1 });
  assert.deepEqual(db.read(`labs/u1/cards/${id}`), hidden);
  assert.deepEqual([rate(), stored().field], [0, {}]);
  await rejects(act("install", { cardId: "../../players", server: 0, slot: 0 }), "not-found");
});

// ---- The return to the game ----

const eightHoursLater = NOW + 8 * H;
const returns = {
  "a farm action": ({ fns }) => fns.gameAction(as("u1", { type: "setAutoPay", payload: { on: true }, opId: "farm-operation" })),
  "a bank card": ({ fns }) => fns.openBankAccount(as("u1", { currency: "blue" })),
  "a transfer": async ({ db, fns }) => {
    const cardNumber = require("../lib/bank.js").generateCardNumber("uah");
    db.put(`cardNumbers/${cardNumber}`, { uid: "u2", currency: "uah" });
    db.put("players/u2", { ...engine.newState(NOW), serverManaged: true });
    await fns.bankTransfer(as("u1", { action: "create", currency: "uah", amount: 10, fee: 0, cardNumber, opId: "transfer-operation" }));
  },
  "a deposit": ({ fns }) => fns.bankDeposit(as("u1", { action: "open", currency: "uah", term: Object.keys(require("../lib/deposits.js").TERMS)[0], amount: 100, opId: "deposit-operation" })),
  "a login": ({ fns }) => fns.initPlayer(as("u1")),
  "a heartbeat": ({ fns }) => fns.heartbeat(as("u1")),
  "a laboratory action": ({ act }) => act("state")
};
for (const [name, comeBack] of Object.entries(returns)) {
  test(`eight hours away, then ${name}: the laboratory pays only the card's own hour`, async () => {
    const world = setup({ cards: [card("a")], player: { blue: 5000 } });
    clock = eightHoursLater;
    await comeBack(world);
    near(world.stored().vault.cryp, 0.02 * 3600);
    assert.deepEqual([world.stored().settledAt, world.player().seenAt], [clock, clock]);
    clock += M;
    await world.act("bookOpened");
    near(world.stored().vault.cryp, 0.02 * 3660, 1e-5);
  });
}

test("an empty farm: heartbeats still mark the owner of a laboratory as present", async () => {
  const { fns, act, player, stored } = setup({ cards: [card("a")] });
  for (let minute = 1; minute <= 30; minute += 1) {
    clock = NOW + minute * M;
    await fns.heartbeat(as("u1"));
    assert.equal(player().seenAt, clock);
  }
  await act("bookOpened");
  near(stored().vault.cryp, 0.02 * 1800, 1e-5);
});

test("a heartbeat reads the laboratory, but stores it only when there is something to store", async () => {
  const { db, fns, stored } = setup({ cards: [card("a", { limitMs: 25 * M })] });
  const writes = [];
  for (let minute = 1; minute <= 26; minute += 1) {
    clock = NOW + minute * M;
    const before = stored();
    const answer = await fns.heartbeat(as("u1"));
    const wrote = JSON.stringify(before) !== JSON.stringify(stored());
    assert.equal(Boolean(answer.lab), wrote, "the laboratory comes back exactly when it was settled");
    if (wrote) writes.push(minute);
  }
  assert.deepEqual(writes, [10, 20, 25], "every ten minutes, and when the card broke down");
  assert.equal(stored().field.a.worn, true);
  assert.equal(db.read("market/bitc").rate, 0);
});

test("a player without a laboratory costs no laboratory read and no extra write", async () => {
  const { db, fns, player } = setup({ hasLab: false });
  const before = player();
  clock = NOW + M;
  const writes = db.writeCount.value;
  await fns.heartbeat(as("u1"));
  assert.deepEqual(player(), before, "an empty farm: nothing is stored");
  assert.equal(db.writeCount.value - writes, 2, "only the presence mark and the one-time Bitc key");
});

test("two tabs at the same moment are paid once", async () => {
  const { act, stored } = setup({ cards: [card("a")] });
  clock = NOW + 5 * M;
  await Promise.all([act("bookOpened"), act("bookOpened")]);
  near(stored().vault.cryp, 0.02 * 300, 1e-6);
});

// ---- The Bitc rate ----

const fast = { chip: "bitc", parts: [400, 400, 0, 0, 400] };

test("D: a worn card and a card during a debt leave it, paying the debt brings the card back", async () => {
  const { act, fns, rate, stored } = setup({ cards: [card("a", { ...fast, limitMs: 10 * M }), card("b", fast)], rate: 24, labData: { vault: { uah: 5000, cryp: 0, blue: 0, bitc: 0 } } });
  clock = NOW + 10 * M;
  await fns.heartbeat(as("u1"));
  assert.deepEqual([rate(), stored().dRate], [12, 12], "one card broke down");
  for (let minute = 11; minute <= 120; minute += 1) {
    clock = NOW + minute * M;
    await fns.heartbeat(as("u1"));
  }
  assert.ok(stored().electricity.debt > 0);
  assert.deepEqual([rate(), stored().dRate], [0, 0], "the field stands");
  await act("pay", { all: true });
  assert.equal(stored().electricity.debt, 0);
  assert.equal(rate(), 12);
});

test("D: a farm action after an absence keeps both changes", async () => {
  const { fns, rate } = setup({ cards: [card("a", { ...fast, limitMs: 10 * M })], farm: [bitcCard], rate: 16 });
  clock = eightHoursLater;
  const answer = await fns.gameAction(as("u1", { type: "removeGpu", payload: { field: 2, index: 0 }, opId: "remove-operation" }));
  assert.equal(rate(), 0, "the worn card and the removed one");
  assert.ok(answer.bitcRate);
});

test("S counts the Bitc in the vaults; hidden accounts are in neither S, D nor the Podium", async () => {
  const labData = { vault: { uah: 0, cryp: 0, blue: 0, bitc: 30 } };
  const open = setup({ labData, player: { bitc: 5, playerName: "Адмін" } });
  await open.fns.hourlyPodium();
  assert.equal(open.db.read("market/bitc").s, 35);
  assert.equal(open.db.read("podium/current").entries.length, 1);

  const hidden = setup({ config: { testers: ["u1"], hidden: ["u1"] }, labData, player: { bitc: 5, playerName: "Адмін", inventory: [{ ...bitcCard, inventoryId: "i1" }] } });
  hidden.db.put("labs/u1/cards/x", card("x", fast));
  await hidden.fns.hourlyPodium();
  assert.equal(hidden.db.read("market/bitc").s, 0);
  assert.deepEqual(hidden.db.read("podium/current").entries, []);
  await hidden.act("install", { cardId: "x", server: 0, slot: 0 });
  await hidden.fns.gameAction(as("u1", { type: "installGpu", payload: { field: 2, index: 0, inventoryId: "i1" }, opId: "install-operation" }));
  assert.deepEqual([hidden.rate(), hidden.stored().dRate], [0, 0]);
});

// Every player of this file has both extra fields with every cell open: 5 000 for the second field, eight paid cells of it,
// 300 000 for the third and its eight cells.
const FIELDS = 5000 + 8 * 10000 + 300000 + 8 * 100000;

test("the Podium counts the Vault and the price of the building, but never the Fund", async () => {
  const rich = setup({ labData: { vault: { uah: 1e6, cryp: 1e6, blue: 1e6, bitc: 1e3 }, fund: 1e6 }, player: { cash: 100 } });
  await rich.fns.hourlyPodium();
  // 100 UAH of the farm + the fields + 500 000 for the laboratory (nothing else is bought in it yet) + the Vault at the rates of the
  // snapshot (2, 10 and a fixed 1000). The Fund of a million is left out: it can never be taken out of the laboratory.
  assert.equal(rich.db.read("podium/current").entries[0].totalCapital, 100 + FIELDS + 500000 + (1e6 + 1e6 * 2 + 1e6 * 10 + 1e3 * 1000));
  const poor = setup({ hasLab: false, labData: {}, player: { cash: 100 } });
  await poor.fns.hourlyPodium();
  assert.equal(poor.db.read("podium/current").entries[0].totalCapital, 100 + FIELDS, "without a laboratory only the fields are added");
});

test("the Podium counts the video cards of the farm at half of their price, on the field and in the storage alike", async () => {
  const card = { id: "rtx4090", name: "RTX 4090", icon: "\u25b0", rate: 0.15, currency: "cryp", cost: 1200 };
  const { db, fns } = setup({ hasLab: false, farm: [card], player: { cash: 0, inventory: [{ ...card, inventoryId: "i9" }] } });
  await fns.hourlyPodium();
  assert.equal(db.read("podium/current").entries[0].totalCapital, 1200 + FIELDS);
});

test("the hourly run reads the laboratories once, for the Bitc count and the Podium together", async () => {
  const { db, fns } = setup({ player: { cash: 0 } });
  db.queryReads.value = 0;
  await fns.hourlyPodium();
  // One document per query: labs (shared), players by hasThirdField (the Bitc count) and players by serverManaged (the Podium).
  // A second read of labs would make it four.
  assert.equal(db.queryReads.value, 3);
});

test("the Podium counts the servers, the columns, the multimachine and every level bought in the laboratory", async () => {
  const { db, fns } = setup({
    player: { cash: 0 },
    labData: {
      multi: { level: 3, job: null }, // 150 000 for the machine, 40 000 + 90 000 for the two levels above the first
      machines: { mem: { level: 5, job: null }, cool: { level: 2, job: null } }, // 660 000 and 40 000
      servers: [{ columns: 2, slots: Array(6).fill(null) }, { columns: 1, slots: Array(6).fill(null) }, null]
    }
  });
  await fns.hourlyPodium();
  // The first server comes with the building; its second column costs 300 000 and the second server 600 000.
  const built = 500000 + (150000 + 40000 + 90000) + 660000 + 40000 + 300000 + 600000;
  assert.equal(db.read("podium/current").entries[0].totalCapital, FIELDS + built);
});

// ---- Deletion ----

test("deleting the account removes the laboratory with every stored card and returns D to what it was", async () => {
  const { db, fns, act, rate } = setup({ cards: [card("a", fast)], farm: [bitcCard], rate: 100 + 12 + 4 });
  db.put("labs/u1/cards/x", card("x"));
  db.put("labs/u1/cards/y", card("y"));
  await act("state"); // gives out the card numbers of the vault
  const numbers = () => [...db.docs.keys()].filter((key) => key.startsWith("cardNumbers/"));
  assert.equal(numbers().length, 4);
  db.put("labs/other", { keep: true });
  db.put("labs/other/cards/z", card("z"));
  const deleted = await withAuth(() => fns.deleteAccount(as("u1", { confirm: true })));
  assert.deepEqual(deleted, ["u1"]);
  near(rate(), 100);
  assert.deepEqual(numbers(), []);
  assert.deepEqual([...db.docs.keys()].filter((key) => key.startsWith("labs/") || key.startsWith("players/")), ["labs/other", "labs/other/cards/z"]);
});

// ---- Secrets ----

test("no answer of any handler carries a secret of the laboratory", async () => {
  const stock = { chips: { cryp: 1, blue: 0, bitc: 0 }, parts: { mem: { 0: 3 }, cool: { 0: 2 }, power: { 0: 1 }, board: { 0: 1 }, firm: { 0: 1 } }, multi: { level: 1, job: null },
    raw: { cu: 9000, al: 9000, pl: 9000, si: 9000 }, vault: { uah: 50000000, cryp: 50, blue: 0, bitc: 0 } };
  const { db, fns, act } = setup({ cards: [card("a", { limitMs: 777777777 })], labData: stock });
  db.put("labs/u1/cards/w", card("w", { worn: true, limitMs: 777777777, workedMs: 777777777 }));
  const answers = [];
  const run = async (type, payload) => { const answer = await act(type, payload); answers.push([type, answer]); return answer; };
  await run("state");
  await run("buyRaw", { item: "cu", kg: 1 });
  await run("buyChip", { chip: "cryp" });
  await run("make", { machine: "cool" });
  await run("improve", { machine: "mem", sliders: [10, 1, 2, 3] });
  await run("repair", { cardId: "w" });
  clock += H;
  answers.push(["heartbeat", await fns.heartbeat(as("u1"))]);
  await run("take", { machine: "mem" });
  await run("take", { machine: "multi" });
  await run("melt", { part: "mem", q: 0 });
  await run("upgrade", { machine: "multi" });
  await run("buyServer", { server: 1 });
  await run("buyColumn", { server: 0 });
  const { result } = await run("assemble", { chip: "cryp", parts: { mem: 0, cool: 0, power: 0, board: 0, firm: 0 } });
  await run("cards");
  await run("designBuy", { group: "paint", id: "gold" });
  await run("designSave", { design: answers[0][1].lab.design });
  await run("designCard", { cardId: result.card.id, look: LOOK });
  await run("install", { cardId: result.card.id, server: 0, slot: 1 });
  await run("remove", { server: 0, slot: 1 });
  await run("pay", { all: true });
  await run("autoPay", { on: true });
  await run("prepay", { amount: 1 });
  Object.assign(db.read("labs/u1").parts, { chip: { 320: 1 } });
  db.put("labs/u1", { ...db.read("labs/u1"), parts: { ...db.read("labs/u1").parts, chip: { 320: 1 } }, multi: { level: 2, job: null } });
  const drawn = answers[0][1].lab.design;
  await run("designSave", { design: { ...drawn, coins: drawn.coins.map((coin) => ({ ...coin, name: "Моя", tick: "MYC" })) } });
  await run("bind", { q: 320, coin: drawn.coins[0].id });
  await run("bookOpened");
  await run("bringTries", { tries: { cool: [[100, 50, 1, 2, 3]] } });
  assert.deepEqual([db.read("labs/u1").tries.mem.length, db.read("labs/u1").tries.cool], [1, [{ q: 100, sliders: [50, 1, 2, 3] }]], "the attempts are stored");
  const known = new Set(answers.map(([type]) => type));
  const missing = lab.ACTION_TYPES.filter((type) => !known.has(type) && type !== "buy" && type !== "buyMulti");
  assert.deepEqual(missing, [], "every action was asked");
  const bought = setup({ hasLab: false });
  answers.push(["buy", await bought.act("buy")]);
  bought.db.put("labs/u1", { ...bought.stored(), vault: { ...bought.stored().vault, uah: 150000 } });
  answers.push(["buyMulti", await bought.act("buyMulti")]);
  for (const [type, answer] of answers) {
    const text = JSON.stringify(answer);
    for (const key of ["secret", "limitMs", "workedMs", "dRate", "ops", "recentOps"]) assert.ok(!text.includes(`"${key}"`), `${type}: ${key}`);
    assert.ok(!text.includes("777777777"), type);
    if (type !== "heartbeat") assert.equal(typeof answer.serverNow, "number");
    assert.ok(answer.lab, type);
  }
});

// ---- The design floor ----

test("a template is bought once, for money, and belongs to the design", async () => {
  const { act, db, stored, player } = setup({ player: { cash: 7 }, labData: { vault: { uah: 150000, cryp: 0, blue: 0, bitc: 0 } } });
  assert.deepEqual((await act("state")).lab.design.own, {});
  const answer = await act("designBuy", { group: "form", id: "holo" });
  assert.deepEqual([answer.lab.vault.uah, player().cash, answer.lab.design.own], [50000, 7, { "form:holo": true }]);
  await rejects(act("designBuy", { group: "form", id: "holo" }), "failed-precondition", /уже куплено/);
  await rejects(act("designBuy", { group: "paint", id: "gold" }), "failed-precondition");
  await rejects(act("designBuy", { group: "paint", id: "violet" }), "invalid-argument");
  assert.deepEqual([stored().vault.uah, db.read("labs/u1/design/main").own], [50000, { "form:holo": true }]);
  assert.equal((await act("cards")).lab.design, undefined, "only the actions that need the design read it");
});

test("the coins and the order are kept, and nothing of the player's money moves", async () => {
  const { act, db, player } = setup();
  const { design } = (await act("state")).lab;
  const before = player().cash, coins = [design.coins[0], { ...design.coins[0], id: "c2", metal: "sea" }];
  await act("designSave", { design: { ...design, own: { "form:holo": true }, coins, exhibit: { kind: "coins", card: null, coin: null } } });
  const again = (await act("state")).lab.design;
  assert.deepEqual([again.coins.map((coin) => coin.metal), again.exhibit.kind, again.own], [["gold", "sea"], "coins", {}], "purchases never come from the browser");
  assert.equal(player().cash, before);
  await rejects(act("designSave", { design: { ...design, coins: [{ ...coins[0], form: "holo" }] } }), "failed-precondition", /не куплено/);
  assert.equal(db.read("labs/u1/design/main").coins.length, 2);
});

test("a card is painted only in the storage; its look goes with it and changes nothing else", async () => {
  const { act, db, stored } = setup({ cards: [card("a")], labData: { multi: { level: 1, job: null }, raw: { cu: 9000, al: 9000, pl: 9000, si: 9000 } } });
  db.put("labs/u1/cards/w", card("w", { worn: true }));
  await rejects(act("designCard", { cardId: "a", look: LOOK }), "failed-precondition", /із сервера на склад/);
  await rejects(act("designCard", { cardId: "nobody", look: LOOK }), "not-found");
  await rejects(act("designCard", { look: LOOK }), "not-found");
  const plain = (await act("state")).lab.field.a;
  await act("remove", { server: 0, slot: 0 });
  const { result } = await act("designCard", { cardId: "a", look: LOOK });
  assert.deepEqual(result.card, { ...plain, look: LOOK }, "the same speed, light and rating");
  assert.deepEqual((await act("cards")).result.cards.find((item) => item.id === "a").look, LOOK);
  await act("install", { cardId: "a", server: 0, slot: 2 });
  assert.deepEqual([stored().field.a.look, (await act("state")).lab.field.a.look], [LOOK, LOOK]);
  await act("remove", { server: 0, slot: 2 });
  await act("designCard", { cardId: "a", look: null });
  assert.equal(db.read("labs/u1/cards/a").look, undefined, "without paint again");
  await act("designCard", { cardId: "w", look: LOOK });
  await act("repair", { cardId: "w" });
  await rejects(act("designCard", { cardId: "w", look: null }), "failed-precondition", /ремонті/);
  clock += H;
  await act("take", { machine: "multi" });
  assert.deepEqual(db.read("labs/u1/cards/w").look, LOOK, "the repair keeps the paint");
});

test("the account goes together with its design", async () => {
  const { act, db, fns } = setup({ labData: { vault: { uah: 5000000, cryp: 0, blue: 0, bitc: 0 } } });
  await act("designBuy", { group: "paint", id: "gold" });
  assert.ok(db.read("labs/u1/design/main"));
  await withAuth(() => fns.deleteAccount(as("u1", { confirm: true })));
  assert.equal(db.read("labs/u1/design/main"), undefined);
});
