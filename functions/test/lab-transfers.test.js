"use strict";
/*
 * The vault (Сховище) as the second bank: its card numbers, and the transfers between the two banks through the real
 * handlers of functions/index.js. u1 and u2 have a laboratory, u3 has none.
 */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const bank = require("../lib/bank.js");
const engine = require("../lib/engine.js");
const lab = require("../lib/lab-engine.js");
const bitcMarket = require("../lib/bitc-market.js");
const { makeFirestore, loadFunctions } = require("./support/firestore.js");

const H = 3600000;
const NOW = Date.UTC(2026, 11, 22, 12, 0, 0);
let clock = NOW;
let ops = 0;
const opId = () => "vault-op-" + String(++ops).padStart(6, "0");
const as = (uid, data = {}) => ({ auth: { uid }, data });
const rejects = (promise, code, pattern = /./) => assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); assert.match(error.message, pattern); return true; });
const NAMES = { u1: "Ann", u2: "Bob", u3: "Cid" };
const debt = { bills: [{ id: "d", hour: NOW - 2 * H, kwh: 10, amount: 100, paid: 0, dueAt: NOW - H, status: "debt" }], debt: 100, meterHour: NOW };

async function setup({ access = { open: true }, player = {}, labData = {} } = {}) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/exchangeRate", { price: 2 });
  db.put("market/blueExchangeRate", { price: 10 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 0, noise: { minute: bitcMarket.minuteOf(NOW), slow: 0, fast: 0 } });
  db.put("labConfig/access", access);
  const { exports: fns } = loadFunctions(db);
  const cards = {};
  for (const uid of ["u1", "u2", "u3"]) {
    const hasLab = uid !== "u3";
    db.put("players/" + uid, { ...engine.newState(NOW), playerName: NAMES[uid], cash: 500000, cryp: 20000, blue: 3000, bitc: 50, hasExtraField: true, extraUnlockedSlots: Array(16).fill(true), hasThirdField: true, hasLab, ...(uid === "u1" ? player : {}), serverManaged: true, schema: 2 });
    for (const currency of Object.keys(bank.CURRENCIES)) {
      const cardNumber = cards[`${uid}-${currency}`] = bank.generateCardNumber(currency);
      db.put(`bankAccounts/${uid}_${currency}`, { uid, currency, cardNumber });
      db.put("cardNumbers/" + cardNumber, { uid, currency });
    }
    if (!hasLab) continue;
    db.put("labs/" + uid, lab.normalizeLab({ ...lab.newLab(NOW, () => 50), vault: { uah: 200000, cryp: 40000, blue: 5000, bitc: 100 }, ...(uid === "u1" ? labData : {}) }));
    if (access.open) for (const [currency, number] of Object.entries((await fns.labAction(as(uid, { type: "state" }))).lab.numbers)) cards[`${uid}-lab-${currency}`] = number;
  }
  const call = (uid, action, data = {}) => fns.bankTransfer(as(uid, { action, ...data }));
  // From the ordinary bank (quote, then create) and from the vault (the browser counts the fee itself).
  const fromBank = async (to, currency, amount, extra = {}) => {
    const input = { currency, amount, cardNumber: cards[`${to}-${currency}`] };
    const { fee } = await call("u1", "quote", input);
    return { fee, ...(await call("u1", "create", { ...input, fee, opId: opId(), ...extra })) };
  };
  const fromVault = (to, currency, amount, extra = {}) => call("u1", "labCreate", { currency, amount, cardNumber: cards[`${to}-${currency}`], fee: 0, opId: opId(), ...extra });
  const vault = (uid = "u1") => db.read("labs/" + uid).vault;
  return { db, fns, cards, call, fromBank, fromVault, vault, player: (uid = "u1") => db.read("players/" + uid), limits: () => db.read("transferLimits/u1") || {} };
}
afterEach(() => mock.restoreAll());

// ---- Card numbers ----

test("the first visit gives the vault four card numbers: 3001 UAH, 3002 CRYP, 3003 Blue, 3004 Bitc, once", async () => {
  const { db, fns, cards } = await setup();
  const { lab: again } = await fns.labAction(as("u1", { type: "state" }));
  assert.deepEqual(Object.entries(again.numbers).map(([currency, number]) => [currency, number.slice(0, 4)]), [["uah", "3001"], ["cryp", "3002"], ["blue", "3003"], ["bitc", "3004"]]);
  for (const [currency, number] of Object.entries(again.numbers)) {
    assert.ok(bank.isValidCardNumber(number));
    assert.equal(number, cards["u1-lab-" + currency]);
    const { uid, currency: registered, bank: side } = db.read("cardNumbers/" + number);
    assert.deepEqual([uid, registered, side], ["u1", currency, "lab"]);
  }
  assert.equal([...db.docs.keys()].filter((key) => key.startsWith("cardNumbers/3")).length, 8, "two laboratories, four cards each");
});

test("buying the laboratory gives the numbers at once", async () => {
  const { fns } = await setup();
  const { lab: bought } = await fns.labAction(as("u3", { type: "buy", opId: opId() }));
  assert.equal(Object.keys(bought.numbers).length, 4);
});

// ---- Whose card it is ----

test("labFind: the nickname at once, and whether the card is in the other bank or the player's own", async () => {
  const { call, cards } = await setup();
  const find = async (key, currency = "cryp") => { const { serverNow, ...found } = await call("u1", "labFind", { cardNumber: cards[key], currency }); return found; };
  assert.deepEqual(await find("u2-lab-cryp"), { nickname: "Bob", lab: true });
  assert.deepEqual(await find("u2-cryp"), { nickname: "Bob" });
  assert.deepEqual(await find("u1-cryp"), { nickname: "Ann", own: true });
  await rejects(find("u1-lab-cryp"), "failed-precondition", /та сама картка/);
  await rejects(find("u2-lab-blue"), "failed-precondition", /Це картка Blue, а ти переказуєш CRYP/);
  await rejects(call("u1", "labFind", { cardNumber: "300200000000000", currency: "cryp" }), "invalid-argument", /16 цифр/);
  await rejects(call("u1", "labFind", { cardNumber: bank.generateLabCardNumber("cryp", () => 1), currency: "cryp" }), "not-found");
});

test("labFind: at most 20 numbers a minute, against guessing", async () => {
  const { call, cards } = await setup();
  const input = { cardNumber: cards["u2-cryp"], currency: "cryp" };
  for (let i = 0; i < 20; i += 1) await call("u1", "labFind", input);
  await rejects(call("u1", "labFind", input), "resource-exhausted");
});

test("the vault is closed to a player the laboratory is closed to, and to one who has none", async () => {
  const closed = await setup({ access: { open: false } });
  await rejects(closed.call("u1", "labFind", { cardNumber: closed.cards["u2-cryp"], currency: "cryp" }), "permission-denied");
  await rejects(closed.fromVault("u2", "cryp", 1), "permission-denied");
  const { call, cards } = await setup();
  await rejects(call("u3", "labCreate", { currency: "cryp", amount: 1, fee: 0, cardNumber: cards["u2-cryp"], opId: opId() }), "failed-precondition", /ще не куплено/);
});

// ---- Out of the vault ----

test("vault -> another vault: 10 s, no limits and no fee, exactly once", async () => {
  const { call, fromVault, vault, player, limits } = await setup();
  const cash = player().cash;
  const sent = await fromVault("u2-lab", "uah", 150000);
  assert.deepEqual([sent.status, sent.executeAt, sent.receive, sent.lab.vault.uah], ["pending", NOW + 10000, 150000, 50000]);
  assert.deepEqual([vault().uah, vault("u2").uah], [50000, 200000]);
  await call("u1", "complete", { id: sent.id });
  const again = await call("u1", "complete", { id: sent.id });
  assert.deepEqual([again.status, again.lab.vault.uah, vault("u2").uah, player().cash], ["done", 50000, 350000, cash]);
  assert.deepEqual([limits().uah, limits().pending], [undefined, null], "the limits of the ordinary bank are not touched");
});

test("vault -> the ordinary card of another player", async () => {
  const { call, fromVault, vault, player } = await setup();
  const sent = await fromVault("u3", "blue", 3000); // three times the daily limit of the ordinary bank
  await call("u1", "complete", { id: sent.id });
  assert.deepEqual([vault().blue, player("u3").blue], [2000, 6000]);
});

test("a cancelled transfer returns to the vault; the limits of the ordinary bank stay as they were", async () => {
  const { call, fromBank, fromVault, vault, limits } = await setup();
  const first = await fromBank("u2", "cryp", 9000);
  await call("u1", "complete", { id: first.id });
  const sent = await fromVault("u2-lab", "cryp", 30000);
  const back = await call("u1", "cancel", { id: sent.id });
  assert.deepEqual([back.status, back.lab.vault.cryp, vault().cryp, limits().cryp], ["cancelled", 40000, 40000, 9000]);
});

test("vault -> the own ordinary bank: at once, on the balance", async () => {
  const { fromVault, vault, player } = await setup();
  const sent = await fromVault("u1", "blue", 5000);
  assert.deepEqual([sent.status, sent.state.blue, sent.lab.vault.blue], ["done", 8000, 0]);
  assert.deepEqual([player().blue, vault().blue], [8000, 0]);
  await rejects(fromVault("u1", "blue", 1), "failed-precondition", /Недостатньо/);
});

test("Bitc out of the vault: 20 a Kyiv day for all transfers together, apart from the 20 of the ordinary bank; a cancel gives them back", async () => {
  const { db, call, fromBank, fromVault, vault } = await setup();
  await rejects(fromVault("u2-lab", "bitc", 20.01), "failed-precondition", /Добовий ліміт Сховища 20 Bitc/);
  await fromVault("u1", "bitc", 5); // the own bank counts too
  const sent = await fromVault("u2-lab", "bitc", 12);
  assert.deepEqual(sent.lab.sentBitc, { day: "2026-12-22", bitc: 17 });
  const back = await call("u1", "cancel", { id: sent.id });
  assert.deepEqual([back.lab.sentBitc, db.read("labs/u1").sentBitc, vault().bitc], [{ day: "2026-12-22", bitc: 5 }, { day: "2026-12-22", bitc: 5 }, 95]);
  const all = await fromVault("u1", "bitc", 15, { all: true });
  assert.deepEqual([all.amount, vault().bitc], [15, 80], "everything is what the limit still lets out");
  await rejects(fromVault("u1", "bitc", 1), "failed-precondition", /ще можна переказати: 0/);
  await rejects(fromVault("u1", "bitc", 1, { all: true }), "failed-precondition", /ліміт/);
  assert.equal((await fromBank("u2", "bitc", 20)).status, "pending", "the ordinary bank counts its own 20");
  clock = NOW + 11 * H;
  await fromVault("u1", "bitc", 20);
  assert.deepEqual(db.read("labs/u1").sentBitc, { day: "2026-12-23", bitc: 20 });
});

test("a laboratory debt: 25 % of every transfer out of the vault, to the own bank too", async () => {
  const { call, fromVault, vault, player } = await setup({ labData: { electricity: debt } });
  await rejects(fromVault("u1", "cryp", 100), "aborted", /Комісія змінилася/);
  await fromVault("u1", "cryp", 100, { fee: 25 });
  assert.deepEqual([player().cryp, vault().cryp], [20075, 39900]);
  const sent = await fromVault("u2-lab", "cryp", 1000, { fee: 250 });
  await call("u1", "complete", { id: sent.id });
  assert.equal(vault("u2").cryp, 40750);
  const cancelled = await fromVault("u2-lab", "cryp", 1000, { fee: 250 });
  await call("u1", "cancel", { id: cancelled.id });
  assert.equal(vault().cryp, 38900, "a cancel returns the whole sum");
});

test("a farm debt does not touch the vault", async () => {
  const { fromVault, player } = await setup({ player: { electricity: { bills: [{ ...debt.bills[0], amount: 500 }], debt: 500, meterHour: NOW } } });
  await fromVault("u1", "cryp", 100);
  assert.equal(player().cryp, 20100);
});

test("the coins mined up to this moment can be sent", async () => {
  const card = { id: "c", chip: "cryp", parts: [0, 0, 0, 0, 0], limitMs: 1000 * H, workedMs: 0, worn: false, madeAt: NOW };
  const { db, fromVault } = await setup({ labData: { vault: { cryp: 0 }, field: { c: card }, servers: [{ columns: 1, slots: ["c"] }] } });
  clock = NOW + 60000;
  db.put("players/u1", { ...db.read("players/u1"), seenAt: clock });
  const sent = await fromVault("u1", "cryp", 1.2);
  assert.deepEqual([sent.status, sent.lab.vault.cryp], ["done", 0]);
});

test("everything in a wallet: the server says how much there is", async () => {
  const { fromVault, vault, player } = await setup({ labData: { vault: { cryp: 12.3456789, uah: 0.004 } } });
  const sent = await fromVault("u1", "cryp", 99999, { all: true });
  assert.deepEqual([sent.amount, vault().cryp, player().cryp], [12.345679, 0, 20012.345679]);
  await rejects(fromVault("u1", "uah", 5, { all: true }), "failed-precondition", /Недостатньо/);
});

test("a repeated create moves the money once; one transfer to another player at a time, whichever bank it leaves", async () => {
  const { call, fromBank, fromVault, vault } = await setup();
  const same = opId();
  const first = await fromVault("u2", "blue", 10, { opId: same });
  const second = await fromVault("u2", "blue", 10, { opId: same });
  assert.deepEqual([second.id, second.status, second.lab.vault.blue, vault().blue], [first.id, "pending", 4990, 4990]);
  await rejects(fromVault("u2", "blue", 1), "failed-precondition", /ще виконується/);
  await rejects(fromBank("u2", "blue", 1), "failed-precondition", /ще виконується/);
  await fromVault("u1", "blue", 1); // to the own bank it goes at once and waits for nothing
  await call("u1", "cancel", { id: first.id });
  await fromVault("u2", "blue", 1);
});

test("bad sums out of the vault", async () => {
  const { fromVault, vault } = await setup();
  for (const amount of [0, 0.001, -5, "x", null]) await rejects(fromVault("u2", "cryp", amount), "invalid-argument");
  await rejects(fromVault("u2", "uah", 1.234), "invalid-argument", /2 знаків/);
  await rejects(fromVault("u2", "cryp", 40001), "failed-precondition", /Недостатньо/);
  await rejects(fromVault("u2", "gold", 1), "invalid-argument");
  assert.equal(vault().cryp, 40000);
});

// ---- Into a vault out of the ordinary bank ----

test("ordinary bank -> somebody else's vault: 50 000 UAH a day free, then 10 % of the part above", async () => {
  const { call, fromBank, vault, limits } = await setup();
  const first = await fromBank("u2-lab", "uah", 40000);
  assert.deepEqual([first.fee, first.status], [0, "pending"]);
  await call("u1", "complete", { id: first.id });
  const second = await fromBank("u2-lab", "uah", 20000);
  assert.deepEqual([second.fee, second.receive], [1000, 19000]);
  await call("u1", "complete", { id: second.id });
  assert.deepEqual([vault("u2").uah, limits().uah], [259000, 60000]);
  // The limit is one for every transfer to other players; the ordinary bank keeps its 5 %.
  const third = await fromBank("u2", "uah", 1000);
  assert.equal(third.fee, 50);
  await call("u1", "complete", { id: third.id });
  assert.equal((await fromBank("u2-lab", "uah", 1000)).fee, 100);
});

test("ordinary bank -> somebody else's vault: coins keep their hard limits", async () => {
  const { fromBank } = await setup();
  await rejects(fromBank("u2-lab", "bitc", 21), "failed-precondition", /Добовий ліміт 20 Bitc/);
  assert.equal((await fromBank("u2-lab", "bitc", 20)).status, "pending");
});

test("ordinary bank -> the own vault: at once; 100 000 UAH a day free, then 5 %; a new Kyiv day starts anew", async () => {
  const { db, fromBank, vault, player, limits } = await setup();
  const first = await fromBank("u1-lab", "uah", 90000);
  assert.deepEqual([first.status, first.fee, vault().uah], ["done", 0, 290000]);
  const second = await fromBank("u1-lab", "uah", 20000);
  assert.deepEqual([second.fee, second.receive], [500, 19500]);
  const third = await fromBank("u1-lab", "uah", 10000, { feeFromCard: true });
  assert.deepEqual([third.fee, third.receive, third.feeFromCard], [500, 10000, true]);
  assert.deepEqual([vault().uah, player().cash], [319500, 500000 - 90000 - 20000 - 10500]);
  assert.deepEqual([db.read("labs/u1").topUp, limits().uah], [{ day: "2026-12-22", uah: 120000 }, undefined]);
  clock = NOW + 11 * H;
  assert.equal((await fromBank("u1-lab", "uah", 100000)).fee, 0);
  assert.deepEqual(db.read("labs/u1").topUp, { day: "2026-12-23", uah: 100000 });
});

test("ordinary bank -> the own vault: coins share the daily limit of the transfers to others", async () => {
  const { call, fromBank, vault, limits } = await setup();
  await fromBank("u1-lab", "bitc", 15);
  assert.deepEqual([vault().bitc, limits().bitc], [115, 15]);
  await rejects(fromBank("u2", "bitc", 6), "failed-precondition", /ще можна переказати: 5/);
  const rest = await fromBank("u2", "bitc", 5);
  await call("u1", "complete", { id: rest.id });
  await rejects(fromBank("u1-lab", "bitc", 1), "failed-precondition", /ліміт/);
});

test("a farm debt: 25 % to other players, into their vaults too, but not into the own vault", async () => {
  const { fromBank } = await setup({ player: { electricity: { bills: [{ ...debt.bills[0], amount: 500 }], debt: 500, meterHour: NOW } } });
  assert.equal((await fromBank("u2-lab", "cryp", 100)).fee, 25);
  assert.equal((await fromBank("u1-lab", "cryp", 100)).fee, 0);
});

test("a vault that is gone: the money returns to where it came from", async () => {
  const { db, call, fromBank, fromVault, vault, player } = await setup();
  const sent = await fromBank("u2-lab", "cryp", 100);
  const stored = db.read("labs/u2");
  db.docs.delete("labs/u2");
  assert.equal((await call("u1", "complete", { id: sent.id })).status, "cancelled");
  assert.equal(player().cryp, 20000);
  db.put("labs/u2", stored);
  const other = await fromVault("u2-lab", "cryp", 100);
  db.docs.delete("labs/u2");
  assert.equal((await call("u1", "complete", { id: other.id })).status, "cancelled");
  assert.equal(vault().cryp, 40000);
});

test("money into the vault of a player who is away does not settle the laboratory", async () => {
  const { db, call, fromVault } = await setup();
  const before = db.read("labs/u2");
  clock = NOW + 5 * H;
  const sent = await fromVault("u2-lab", "uah", 10);
  await call("u1", "complete", { id: sent.id });
  assert.deepEqual(db.read("labs/u2"), { ...before, vault: { ...before.vault, uah: before.vault.uah + 10 } });
});

test("the market clock finishes a transfer out of the vault when the player has closed the game", async () => {
  const { fns, fromVault, vault } = await setup();
  await fromVault("u2-lab", "blue", 7);
  clock = NOW + 13000;
  mock.timers.enable({ apis: ["setTimeout"] });
  const running = fns.marketClock();
  for (let i = 0; i < 40; i += 1) { await new Promise((resolve) => setImmediate(resolve)); mock.timers.tick(10000); }
  await running;
  mock.timers.reset();
  assert.equal(vault("u2").blue, 5007);
});

// ---- History and contacts ----

test("each bank shows its own part of the history; a transfer to oneself stands in both", async () => {
  const { call, fromBank, fromVault } = await setup();
  const step = async (sent) => { if (sent.status === "pending") await call("u1", "complete", { id: sent.id }); clock += 60000; };
  await step(await fromBank("u2", "cryp", 1));
  await step(await fromBank("u2-lab", "uah", 60000));
  await step(await fromBank("u1-lab", "cryp", 3));
  await step(await fromVault("u2-lab", "cryp", 4));
  await step(await fromVault("u3", "cryp", 5));
  await step(await fromVault("u1", "cryp", 6));
  const read = async (uid, action) => (await call(uid, action)).items.map(({ at, currency, ...item }) => item);
  assert.deepEqual(await read("u1", "history"), [
    { outgoing: false, amount: 6, nickname: "Ann", lab: true, own: true },
    { outgoing: true, amount: 3, nickname: "Ann", lab: true, own: true },
    { outgoing: true, amount: 60000, nickname: "Bob", lab: true },
    { outgoing: true, amount: 1, nickname: "Bob" }
  ]);
  assert.deepEqual(await read("u1", "labHistory"), [
    { outgoing: true, amount: 6, nickname: "Ann", own: true },
    { outgoing: true, amount: 5, nickname: "Cid" },
    { outgoing: true, amount: 4, nickname: "Bob", lab: true },
    { outgoing: false, amount: 3, nickname: "Ann", own: true }
  ]);
  assert.deepEqual(await read("u2", "history"), [{ outgoing: false, amount: 1, nickname: "Ann" }]);
  assert.deepEqual(await read("u2", "labHistory"), [{ outgoing: false, amount: 4, nickname: "Ann", lab: true }, { outgoing: false, amount: 59000, nickname: "Ann" }]);
  assert.deepEqual(await read("u3", "history"), [{ outgoing: false, amount: 5, nickname: "Ann", lab: true }]);
});

test("a comment: both sides see it in the history of their bank, spaces cleaned; none is left out", async () => {
  const { db, call, cards, fromBank, fromVault } = await setup();
  const step = async (sent) => { if (sent.status === "pending") await call("u1", "complete", { id: sent.id }); clock += 60000; };
  await step(await fromBank("u2", "cryp", 1, { comment: "  за   обід\n" }));
  await step(await fromBank("u2-lab", "cryp", 2, { comment: "<b>x</b>" }));
  await step(await fromBank("u1-lab", "cryp", 3, { comment: "на світло" }));
  await step(await fromVault("u2", "cryp", 4, { comment: "зі Сховища" }));
  await step(await fromVault("u2", "cryp", 5, { comment: "   " }));
  const read = async (uid, action) => (await call(uid, action)).items.map((item) => [item.amount, item.comment]);
  assert.deepEqual(await read("u1", "history"), [[3, "на світло"], [2, "<b>x</b>"], [1, "за обід"]]);
  assert.deepEqual(await read("u1", "labHistory"), [[5, undefined], [4, "зі Сховища"], [3, "на світло"]]);
  assert.deepEqual(await read("u2", "history"), [[5, undefined], [4, "зі Сховища"], [1, "за обід"]]);
  assert.deepEqual(await read("u2", "labHistory"), [[2, "<b>x</b>"]]);
  const input = { currency: "cryp", amount: 1, cardNumber: cards["u2-cryp"] };
  assert.equal((await call("u1", "quote", { ...input, comment: " за  обід " })).comment, "за обід");
  assert.equal("comment" in (await call("u1", "quote", input)), false);
  const long = { ...input, comment: "ї".repeat(41) }, before = db.read("players/u1").cryp;
  await rejects(call("u1", "quote", long), "invalid-argument", /до 40 символів/);
  await rejects(call("u1", "create", { ...long, fee: 0, opId: opId() }), "invalid-argument", /до 40 символів/);
  await rejects(call("u1", "labCreate", { ...long, fee: 0, opId: opId() }), "invalid-argument", /до 40 символів/);
  assert.equal(db.read("players/u1").cryp, before, "nothing has moved");
});

test("a waiting transfer is shown only by the bank it leaves, with the recipient", async () => {
  const { call, fromVault } = await setup();
  const sent = await fromVault("u2-lab", "blue", 7);
  assert.equal((await call("u1", "history")).pending, null);
  assert.deepEqual((await call("u1", "labHistory")).pending, { id: sent.id, currency: "blue", amount: 7, executeAt: NOW + 10000, nickname: "Bob", receive: 7, lab: true });
});

test("many transfers of one bank do not push those of the other out of its history", async () => {
  const { db, call } = await setup();
  const put = (i, extra) => db.put("transfers/u1_t" + i, { from: "u1", to: "u2", currency: "uah", amount: i + 1, fee: 0, receive: i + 1, status: "done", createdAt: NOW - 1000 * (100 - i), executeAt: 0, ...extra });
  for (let i = 0; i < 10; i += 1) put(i, {});
  for (let i = 10; i < 60; i += 1) put(i, { fromBank: "lab" });
  assert.deepEqual([(await call("u1", "history")).items.length, (await call("u1", "labHistory")).items.length], [10, 30]);
});

test("contacts: a card of a vault can be saved; the cards of the own vault are always given", async () => {
  const { call, cards } = await setup();
  const { items, own } = await call("u1", "addContact", { cardNumber: cards["u2-lab-cryp"], currency: "cryp" });
  assert.deepEqual(items, [{ cardNumber: cards["u2-lab-cryp"], currency: "cryp", nickname: "Bob", lab: true }]);
  assert.deepEqual(own.find((card) => card.currency === "cryp"), { currency: "cryp", cardNumber: cards["u1-lab-cryp"], lab: true });
  assert.deepEqual((await call("u3", "contacts")).own, []);
});

test("contacts: the own card of the vault can be saved in the ordinary bank, that of the ordinary bank cannot", async () => {
  const { call, cards } = await setup();
  const mine = { cardNumber: cards["u1-lab-uah"], currency: "uah", lab: true, own: true };
  assert.deepEqual((await call("u1", "addContact", { cardNumber: mine.cardNumber, alias: "Моє Сховище", currency: "uah" })).items, [{ ...mine, nickname: "Моє Сховище" }]);
  assert.deepEqual((await call("u1", "contacts")).items, [{ ...mine, nickname: "Моє Сховище" }], "it stays in the list");
  await rejects(call("u1", "addContact", { cardNumber: cards["u1-uah"], currency: "uah" }), "failed-precondition", /власну картку/);
  await rejects(call("u1", "addContact", { cardNumber: cards["u1-lab-cryp"], currency: "uah" }), "failed-precondition", /Це картка CRYP/);
  const sent = await call("u1", "quote", { currency: "uah", amount: 100, cardNumber: mine.cardNumber });
  assert.deepEqual([sent.own, sent.lab, sent.fee], [true, true, 0], "the saved number is good for a transfer");
  assert.deepEqual((await call("u1", "removeContact", { cardNumber: mine.cardNumber })).items, []);
});

test("money can be asked for only on a card of the ordinary bank", async () => {
  const { call, cards } = await setup();
  await rejects(call("u1", "requestCheck", { currency: "cryp", amount: 5, cardNumber: cards["u2-lab-cryp"] }), "failed-precondition", /картка Сховища/);
});

test("no answer about the vault carries an uid or a secret of the laboratory", async () => {
  const { call, cards, fromVault } = await setup();
  const sent = await fromVault("u2-lab", "cryp", 5);
  const answers = [sent, await call("u1", "labFind", { cardNumber: cards["u2-lab-cryp"], currency: "cryp" }), await call("u1", "labHistory"), await call("u1", "complete", { id: sent.id }), await call("u1", "labHistory"), await call("u1", "contacts")];
  for (const { id, pending, ...answer } of answers) {
    const text = JSON.stringify({ ...answer, ...(pending ? { pending: { ...pending, id: "" } } : {}) });
    for (const key of ["secret", "limitMs", "workedMs", "dRate", "ops", "recentOps", "uid", "u2"]) assert.ok(!text.includes(`"${key}"`), key);
  }
});
