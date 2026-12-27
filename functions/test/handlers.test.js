"use strict";

/*
 * Contract tests for the REAL Cloud Function handlers in functions/index.js (the engine tests cover only the pure
 * rules). The Firebase SDK is replaced by small in-memory stand-ins, so these run without any SDK, network or
 * credentials. They check what the browser relies on: function names, region, request fields, response shape, error
 * codes, and the documents the browser reads (players, bankAccounts, podium/current).
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const { errorCode } = require("../lib/errors.js");
const CrypBank = require("../../bank.js");

const ROOT = path.join(__dirname, "..", "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const clone = (value) => JSON.parse(JSON.stringify(value));

const { makeFirestore, loadFunctions, withAuth, INDEXES } = require("./support/firestore.js");

const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
let clock = NOW;
const setup = (rates = { cryp: 2, blue: 10 }, preexistingApps = []) => {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  if (rates) {
    db.put("market/exchangeRate", { price: rates.cryp });
    db.put("market/blueExchangeRate", { price: rates.blue });
  }
  return { db, ...loadFunctions(db, preexistingApps) };
};
afterEach(() => mock.restoreAll());

const as = (uid, data = {}) => ({ auth: { uid }, data });
const opId = (() => { let n = 0; return () => "test-op-" + String(++n).padStart(6, "0"); })();
const rejects = async (promise, code) => {
  await assert.rejects(promise, (error) => { assert.equal(error.code, code, error.message); return true; });
};

test("loading index.js does not start the Admin SDK; it starts on the first request", async () => {
  const { exports: fns, calls } = setup();
  assert.equal(calls.initializeApp, 0);
  await fns.initPlayer(as("u1"));
  assert.equal(calls.initializeApp, 1);
  await fns.heartbeat(as("u1"));
  assert.equal(calls.initializeApp, 1, "initialised once, not on every call");
});

test("a callable works when firebase-functions already created its own named app (the production login bug)", async () => {
  // In production firebase-functions verifies the caller's ID token with a named app before the handler runs.
  const { db, exports: fns, calls } = setup(undefined, ["__FIREBASE_FUNCTIONS_SDK__"]);
  const response = await fns.initPlayer(as("u1"));
  assert.equal(response.state.cash, 490, "a new player is created");
  assert.equal(db.read("players/u1").serverManaged, true);
  assert.equal(calls.initializeApp, 1, "the DEFAULT app is started even though another app exists");
  await fns.heartbeat(as("u1"));
  assert.equal(calls.initializeApp, 1);
});

test("exports exactly the thirteen deployable functions the workflow publishes, in the region the browser uses", () => {
  const { exports: fns, calls } = setup();
  const deployable = Object.keys(fns).filter((name) => fns[name].__endpoint).sort();
  assert.deepEqual(deployable, ["adminAction", "adminBot", "bankDeposit", "bankTransfer", "deleteAccount", "gameAction", "heartbeat", "hourlyPodium", "initPlayer", "labAction", "marketClock", "marketTick", "openBankAccount"]);
  const region = /app\.functions\("([a-z0-9-]+)"\)/.exec(read("firebase-config.js"))[1];
  assert.equal(calls.globalOptions.region, region, "functions region == region in firebase-config.js");
});

test("every function the browser calls exists, and every action type it sends is known to the server", () => {
  const { exports: fns } = setup();
  const source = read("game.js") + "\n" + read("bank.js") + "\n" + read("bank-transfer.js") + "\n" + read("bank-deposit.js") + "\n" + read("bank-request.js") + "\n" + read("admin.js");
  const called = [...new Set([...source.matchAll(/httpsCallable\("([A-Za-z]+)"\)/g)].map((match) => match[1]))].sort();
  assert.deepEqual(called, ["adminAction", "bankDeposit", "bankTransfer", "deleteAccount", "gameAction", "heartbeat", "initPlayer", "labAction", "openBankAccount"]);
  for (const name of called) assert.equal(typeof fns[name], "function", name);
  const sent = [...new Set([...read("game.js").matchAll(/serverAction\("([A-Za-z]+)"/g)].map((match) => match[1]))].sort();
  // payElectricity stays on the server for pages cached before the prepaid screen; the new screen sends topUpElectricity.
  const legacy = ["payElectricity"];
  assert.deepEqual(sent, [...engine.ACTION_TYPES].filter((type) => !legacy.includes(type)).sort(), "the browser uses every server action and nothing else");
  for (const type of legacy) assert.ok(engine.ACTION_TYPES.includes(type), type);
});

test("every function refuses a caller who is not signed in", async () => {
  const { exports: fns } = setup();
  for (const name of ["initPlayer", "gameAction", "heartbeat", "openBankAccount", "marketTick", "bankTransfer", "bankDeposit", "deleteAccount", "labAction"]) {
    await rejects(fns[name]({ data: {} }), "unauthenticated");
  }
});

test("initPlayer: a new player gets the start state; the response has the shape the browser reads", async () => {
  const { db, exports: fns } = setup();
  const response = await fns.initPlayer(as("u1"));
  assert.deepEqual(Object.keys(response).sort(), ["bitcRate", "digitPrice", "labOpen", "serverNow", "state"]);
  assert.equal(response.labOpen, false, "no labConfig/access: nobody sees the laboratory");
  assert.ok(response.bitcRate.price >= 600 && response.bitcRate.price <= 1400, "the Bitc rate comes with the login");
  assert.equal(response.bitcRate.at, NOW);
  assert.equal(response.serverNow, NOW);
  assert.equal(response.state.cash, 490);
  assert.equal(response.state.cryp, 0);
  assert.equal(response.state.slots.length, 16);
  assert.ok(!("recentOps" in response.state), "internal bookkeeping is not sent to the browser");
  assert.deepEqual(clone(response), response, "the response is plain JSON");
  const stored = db.read("players/u1");
  assert.equal(stored.serverManaged, true);
  assert.equal(stored.schema, 2);
  assert.deepEqual(stored.updatedAt, { __serverTimestamp: true });
  const again = await fns.initPlayer(as("u1"));
  assert.equal(again.state.cash, 490, "a second login returns the same player, it does not reset it");
});

test("initPlayer: an existing pre-migration document is normalised in place with no mining credit for the past", async () => {
  const { db, exports: fns } = setup();
  db.put("players/old", { playerName: "Стара", cash: 1234.5, cryp: 7, blue: 1, slots: [{ id: "starter", name: "Starter GPU", rate: 0.02, currency: "cryp", cost: 250 }], lastMiningAt: NOW - 3600_000 });
  const response = await fns.initPlayer(as("old"));
  assert.equal(response.state.cash, 1234.5);
  assert.equal(response.state.cryp, 7);
  assert.equal(response.state.playerName, "Стара");
  assert.equal(response.state.slots[0].id, "starter");
  assert.equal(response.state.lastMiningAt, NOW);
  assert.equal(db.read("players/old").serverManaged, true);
});

test("gameAction: buy, install, sell; a repeated operation id changes nothing; errors carry the codes the browser handles", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));

  const buyId = opId();
  const bought = await fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "starter" }, opId: buyId }));
  assert.equal(bought.duplicate, false);
  assert.equal(bought.state.cash, 240);
  assert.equal(bought.state.inventory.length, 1);
  assert.match(bought.state.inventory[0].inventoryId, /\S/);
  assert.ok(!("recentOps" in bought.state));

  const replay = await fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "starter" }, opId: buyId }));
  assert.equal(replay.duplicate, true);
  assert.equal(replay.state.cash, 240, "a retried request is not charged twice");

  const installed = await fns.gameAction(as("u1", { type: "installGpu", payload: { field: 0, index: 3, inventoryId: bought.state.inventory[0].inventoryId }, opId: opId() }));
  assert.equal(installed.state.slots[3].id, "starter");
  assert.equal(installed.state.inventory.length, 0);

  const sold = await fns.gameAction(as("u1", { type: "sellGpu", payload: { field: 0, index: 3 }, opId: opId() }));
  assert.equal(sold.state.cash, 365, "50% of 250 UAH comes back");
  assert.equal(db.read("players/u1").cash, 365);

  const named = await fns.gameAction(as("u1", { type: "setPlayerName", payload: { name: "  Олена  " }, opId: opId() }));
  assert.equal(named.state.playerName, "Олена");

  await rejects(fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "blue-rtx4070" }, opId: opId() })), "failed-precondition");
  await rejects(fns.gameAction(as("u1", { type: "teleport", payload: {}, opId: opId() })), "invalid-argument");
  await rejects(fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "starter" }, opId: "x" })), "invalid-argument");
  await rejects(fns.gameAction(as("nobody", { type: "buyGpu", payload: { gpuId: "starter" }, opId: opId() })), "failed-precondition");
  assert.equal(db.read("players/u1").cash, 365, "refused actions change nothing");
});

test("gameAction sellCurrency: sells at the shared rate the server reads itself; 'all' sells the server balance", async () => {
  const { db, exports: fns } = setup({ cryp: 2, blue: 10 });
  await fns.initPlayer(as("u1"));
  db.put("players/u1", { ...db.read("players/u1"), cryp: 10, blue: 3 });

  const first = await fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "cryp", amount: 4 }, opId: opId() }));
  assert.equal(first.state.cryp, 6);
  assert.equal(first.state.cash, 498);

  const rest = await fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "cryp", all: true }, opId: opId() }));
  assert.equal(rest.state.cryp, 0);
  assert.equal(rest.state.cash, 510);

  const blue = await fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "blue", all: true }, opId: opId() }));
  assert.equal(blue.state.blue, 0);
  assert.equal(blue.state.cash, 540);

  await rejects(fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "cryp", amount: 1 }, opId: opId() })), "failed-precondition");
  db.docs.delete("market/exchangeRate");
  db.put("players/u1", { ...db.read("players/u1"), cryp: 5 });
  await rejects(fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "cryp", amount: 1 }, opId: opId() })), "unavailable");
});

const withCard = (db, uid) => {
  const stored = db.read(`players/${uid}`);
  stored.slots[0] = { id: "starter", name: "Starter GPU", icon: "▰", rate: 0.02, currency: "cryp", cost: 250 };
  db.put(`players/${uid}`, stored);
};

test("heartbeat: needs initPlayer first, pays the real time since the last credit, ignores a too-early repeat", async () => {
  const { db, exports: fns } = setup();
  await rejects(fns.heartbeat(as("ghost")), "failed-precondition");

  await fns.initPlayer(as("u1"));
  withCard(db, "u1");

  clock = NOW + 60_000;
  const paid = await fns.heartbeat(as("u1"));
  assert.deepEqual(Object.keys(paid).sort(), ["bankInboxAt", "bitcRate", "serverNow", "state"]);
  assert.equal(paid.bankInboxAt, 0, "no money requests yet");
  assert.equal(paid.state.cryp, 1.2, "60 s x 0.02 CRYP/s");
  assert.equal(paid.serverNow, clock);

  clock += 5_000;
  const early = await fns.heartbeat(as("u1"));
  assert.equal(early.state.cryp, 1.2, "a heartbeat 5 s after the last one pays nothing");
});

test("a player who already owns Blue cards and a Blue bank card keeps them without the extra field", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  const stored = db.read("players/u1");
  stored.slots[0] = { id: "blue-rtx4060", name: "RTX 4060", icon: "▰", rate: 0.015, currency: "blue", cost: 2400 };
  db.put("players/u1", { ...stored, blue: 50, hasExtraField: false });
  db.put(`bankAccounts/${CrypBank.accountDocId("u1", "blue")}`, { uid: "u1", currency: "blue", cardNumber: "9003000000000000" });

  clock = NOW + 60_000;
  const paid = await fns.heartbeat(as("u1"));
  assert.equal(paid.state.blue, 50.9, "60 s x 0.015 Blue/s still mined without the field");
  assert.equal(paid.state.hasExtraField, false);
  // the card stays and is returned, nothing is taken for it
  const again = await fns.openBankAccount(as("u1", { currency: "blue" }));
  assert.deepEqual([again.created, again.cardNumber], [false, "9003000000000000"]);
  assert.equal(db.read("players/u1").blue, 50.9);
  // the owned card can still be moved: taken off the field and put back
  await fns.gameAction(as("u1", { type: "removeGpu", payload: { field: 0, index: 0 }, opId: opId() }));
  const inv = db.read("players/u1").inventory[0];
  assert.equal(inv.currency, "blue");
  await fns.gameAction(as("u1", { type: "installGpu", payload: { field: 0, index: 1, inventoryId: inv.inventoryId }, opId: opId() }));
  assert.equal(db.read("players/u1").slots[1].id, "blue-rtx4060");
  // but a new Blue card still cannot be bought
  db.put("players/u1", { ...db.read("players/u1"), cash: 20000 });
  await rejects(fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "blue-rtx4060" }, opId: opId() })), "failed-precondition");
});

// The owner's rule: at most 60 s of background mining, whatever the length of the absence.
for (const [awayMs, paidSeconds] of [[20_000, 20], [50_000, 50], [5 * 60_000, 60], [3 * 24 * 3600_000, 60]]) {
  test(`away ${awayMs / 1000} s: the heartbeat credits ${paidSeconds} s`, async () => {
    const { db, exports: fns } = setup();
    await fns.initPlayer(as("u1"));
    withCard(db, "u1");
    clock = NOW + awayMs;
    const response = await fns.heartbeat(as("u1"));
    assert.equal(response.state.cryp, Math.round(paidSeconds * 0.02 * 1e6) / 1e6);
    assert.equal(db.read("players/u1").lastMiningAt, clock, "the clock moves to now, so the same time is never paid twice");
    clock += 30_000;
    const next = await fns.heartbeat(as("u1"));
    assert.equal(next.state.cryp, Math.round((paidSeconds + 30) * 0.02 * 1e6) / 1e6, "afterwards only the real time since the last credit");
  });

  test(`logging in after ${awayMs / 1000} s away credits ${paidSeconds} s and restarts the mining clock`, async () => {
    const { db, exports: fns } = setup();
    await fns.initPlayer(as("u1"));
    withCard(db, "u1");
    clock = NOW + awayMs;
    const login = await fns.initPlayer(as("u1"));
    assert.equal(login.state.cryp, Math.round(paidSeconds * 0.02 * 1e6) / 1e6);
    assert.equal(db.read("players/u1").lastMiningAt, clock);
    clock += 60_000;
    const beat = await fns.heartbeat(as("u1"));
    assert.equal(beat.state.cryp, Math.round((paidSeconds + 60) * 0.02 * 1e6) / 1e6, "the first heartbeat pays the time online since login in full");
  });
}

test("logging in twice in a row (two tabs) pays nothing extra", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  withCard(db, "u1");
  clock = NOW + 5 * 60_000;
  const first = await fns.initPlayer(as("u1"));
  clock += 3_000;
  const second = await fns.initPlayer(as("u1"));
  assert.equal(first.state.cryp, 1.2);
  assert.equal(second.state.cryp, 1.2);
});

test("openBankAccount: the server opens one account per currency with a valid card number the browser accepts", async () => {
  const { db, exports: fns } = setup();
  const ids = CrypBank.CURRENCIES.map((currency) => currency.id).sort();
  assert.deepEqual(ids, ["bitc", "blue", "cryp", "uah"], "the browser and the server know the same currencies");

  const prefixes = { uah: "9001", cryp: "9002", blue: "9003", bitc: "9004" };
  await fns.initPlayer(as("u1"));
  const unlocked = db.read("players/u1").extraUnlockedSlots.map(() => true);
  db.put("players/u1", { ...db.read("players/u1"), cash: 490, cryp: 10000, blue: 1000, bitc: 20, hasExtraField: true, extraUnlockedSlots: unlocked, hasThirdField: true });
  for (const currency of ids) {
    const opened = await fns.openBankAccount(as("u1", { currency }));
    assert.deepEqual(Object.keys(opened).sort(), ["cardNumber", "created", "currency"]);
    assert.equal(opened.created, true);
    assert.equal(opened.currency, currency);
    assert.ok(CrypBank.isValidCardNumber(opened.cardNumber), "the browser's own check accepts the server's number");
    assert.ok(opened.cardNumber.startsWith(prefixes[currency]));

    const account = db.read(`bankAccounts/${CrypBank.accountDocId("u1", currency)}`);
    assert.equal(account.uid, "u1");
    assert.equal(account.currency, currency);
    assert.equal(account.cardNumber, opened.cardNumber, "the document the browser reads holds the same number");
    assert.deepEqual(db.read(`cardNumbers/${opened.cardNumber}`).uid, "u1");

    const again = await fns.openBankAccount(as("u1", { currency }));
    assert.equal(again.created, false);
    assert.equal(again.cardNumber, opened.cardNumber, "opening twice creates nothing new");
  }
  await rejects(fns.openBankAccount(as("u1", { currency: "euro" })), "invalid-argument");
  await rejects(fns.openBankAccount(as("u1", {})), "invalid-argument");
  const paid = db.read("players/u1");
  assert.equal(paid.cryp, 0, "the CRYP card cost 10000 CRYP, once");
  assert.equal(paid.blue, 0, "the Blue card cost 1000 Blue, once");
  assert.equal(paid.cash, 490, "the UAH card is free");
});

test("openBankAccount: a new player gets only the free UAH card; CRYP and Blue cards are bought", async () => {
  const { db, exports: fns } = setup();
  await rejects(fns.openBankAccount(as("u1", { currency: "cryp" })), "failed-precondition"); // no player yet
  assert.equal(db.read("players/u1"), undefined, "nothing is written when the card is refused");
  await fns.initPlayer(as("u1"));

  const uah = await fns.openBankAccount(as("u1", { currency: "uah" }));
  assert.equal(uah.created, true);
  const start = db.read("players/u1");

  db.put("players/u1", { ...start, cryp: 9999.999, blue: 999.9999 });
  await rejects(fns.openBankAccount(as("u1", { currency: "cryp" })), "failed-precondition");
  await rejects(fns.openBankAccount(as("u1", { currency: "blue" })), "failed-precondition");
  assert.equal(db.read(`bankAccounts/${CrypBank.accountDocId("u1", "cryp")}`), undefined);
  assert.equal(db.read(`bankAccounts/${CrypBank.accountDocId("u1", "blue")}`), undefined);
  assert.equal(db.read("players/u1").cryp, 9999.999, "a refused purchase takes nothing");

  db.put("players/u1", { ...start, cryp: 10500, blue: 1200 });
  const cryp = await fns.openBankAccount(as("u1", { currency: "cryp" }));
  assert.equal(cryp.created, true);
  assert.equal(db.read("players/u1").cryp, 500);
  assert.equal(db.read("players/u1").blue, 1200, "buying one card never touches the other balance");
  const again = await fns.openBankAccount(as("u1", { currency: "cryp" }));
  assert.equal(again.created, false);
  assert.equal(db.read("players/u1").cryp, 500, "asking again is not charged again");
});

test("marketTick: creates missing rate documents at their start values; an early repeat writes nothing", async () => {
  const { db, exports: fns } = setup(null);
  const first = await fns.marketTick(as("u1"));
  assert.deepEqual(first.rates, { cryp: { price: 1, lastPriceAt: NOW }, blue: { price: 4.25, lastPriceAt: NOW } });
  assert.deepEqual(first.advanced.sort(), ["blue", "cryp"]);
  assert.equal(first.serverNow, NOW);
  assert.deepEqual(db.read("market/exchangeRate"),
    { price: 1, trendDirection: 0, trendTicksLeft: 0, lastPriceAt: NOW, updatedAt: { __serverTimestamp: true } });
  assert.equal(db.read("market/blueExchangeRate").price, 4.25);
  assert.equal([...db.docs.keys()].filter((key) => key.startsWith("marketHistory/")).length, 0, "creating a rate is not a chart point");

  clock = NOW + 9999;
  const before = clone([...db.docs.entries()]);
  const early = await fns.marketTick(as("u2"));
  assert.deepEqual(early.advanced, [], "less than 10 s of server time: no step, whoever calls");
  assert.deepEqual([...db.docs.entries()], before, "and nothing is written");
});

test("marketTick: one step per 10 s of server time for both rates, in range, with the chart history the browser reads", async () => {
  const { db, exports: fns } = setup(null);
  await fns.marketTick(as("u1"));
  const CrypMarketHistory = require("../../market-history.js");
  const seen = { cryp: [], blue: [] };
  for (let step = 1; step <= 60; step += 1) {
    clock = NOW + step * 10000;
    const response = await fns.marketTick(as(step % 2 ? "u1" : "u2"));
    assert.deepEqual(response.advanced.sort(), ["blue", "cryp"]);
    // A second player asking in the same moment does not move the rate again.
    assert.deepEqual((await fns.marketTick(as("u3"))).advanced, []);
    const cryp = db.read("market/exchangeRate");
    const blue = db.read("market/blueExchangeRate");
    assert.ok(cryp.price >= 0.25 && cryp.price <= 7 && blue.price >= 4.25 && blue.price <= 13.75);
    assert.equal(cryp.lastPriceAt, clock);
    assert.equal(response.rates.cryp.price, cryp.price);
    seen.cryp.push(cryp.price);
    seen.blue.push(blue.price);
  }
  assert.ok(new Set(seen.cryp).size > 10 && new Set(seen.blue).size > 10, "both rates move");

  // History: the chart parser reads back every 10 s point of the hour, and one 5-minute point per 5 minutes.
  const hour = Math.floor(clock / 3600000);
  const fine = CrypMarketHistory.parseDocument("fine", db.read(`marketHistory/h-cryp-${hour}`));
  const fineBefore = CrypMarketHistory.parseDocument("fine", db.read(`marketHistory/h-cryp-${hour - 1}`) || {});
  assert.equal(fine.length + fineBefore.length, 60);
  assert.equal(fine[fine.length - 1].v, seen.cryp[59]);
  const coarse = CrypMarketHistory.parseDocument("coarse", db.read(`marketHistory/d-blue-${Math.floor(clock / 86400000)}`));
  assert.equal(coarse.length, 2, "600 s of play from 12:00:00 crosses two 5-minute boundaries (12:05, 12:10)");
});

test("marketTick: after a long break the rate moves by one step only and the chart keeps the held rate", async () => {
  const { db, exports: fns } = setup(null);
  db.put("market/exchangeRate", { price: 3, trendDirection: 1, trendTicksLeft: 5, lastPriceAt: NOW - 3 * 3600000 - 12000 });
  db.put("market/blueExchangeRate", { price: 8, trendDirection: -1, trendTicksLeft: 2, lastPriceAt: NOW - 1000 });
  const response = await fns.marketTick(as("u1"));
  assert.deepEqual(response.advanced, ["cryp"], "Blue is not due yet");
  const price = db.read("market/exchangeRate").price;
  assert.ok(price > 3 && price <= 3 * 1.045 + 1e-9, "one step up (2.5–4.5%), no replay of missed steps");
  assert.equal(db.read("market/blueExchangeRate").price, 8);
  const anchorAt = (Math.floor((NOW - 3 * 3600000 - 12000) / 5000) + 1) * 5000;
  const anchor = db.read(`marketHistory/h-cryp-${Math.floor(anchorAt / 3600000)}`);
  assert.equal(anchor[`t${Math.floor((anchorAt % 3600000) / 5000)}`], 3, "the held rate is stored at the start of the break");
});

test("gameAction sells at the rate marketTick wrote (the browser cannot write rates any more)", async () => {
  const { db, exports: fns } = setup(null);
  await fns.marketTick(as("u1"));
  await fns.initPlayer(as("u1"));
  const player = db.read("players/u1");
  db.put("players/u1", { ...player, cryp: 10 });
  const response = await fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "cryp", amount: 10 }, opId: opId() }));
  assert.equal(response.state.cash, 490 + 10 * db.read("market/exchangeRate").price);
});

test("marketClock runs every minute, without retries, with time for a minute of live steps", () => {
  const { exports: fns } = setup();
  assert.deepEqual(fns.marketClock.__options, { schedule: "* * * * *", timeZone: "Europe/Kyiv", retryCount: 0, timeoutSeconds: 90 });
});

const NEW = { client: 2 };

test("login and heartbeats mark somebody as online (one shared document, at most every 30 s)", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1", NEW));
  assert.deepEqual(db.read("market/presence"), { lastPlayerAt: NOW });
  clock = NOW + 10000;
  await fns.heartbeat(as("u1", NEW));
  assert.deepEqual(db.read("market/presence"), { lastPlayerAt: NOW }, "not rewritten within 30 s");
  clock = NOW + 40000;
  await fns.heartbeat(as("u1", NEW));
  assert.deepEqual(db.read("market/presence"), { lastPlayerAt: NOW + 40000 });
});

test("a tab with the old game.js (no { client: 2 }) is also marked as an old tab, by the same 30 s rule", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u2", NEW));
  await fns.initPlayer(as("u1"));
  assert.deepEqual(db.read("market/presence"), { lastPlayerAt: NOW, lastLegacyAt: NOW });
  clock = NOW + 10000;
  await fns.heartbeat(as("u2", NEW));
  await fns.heartbeat(as("u1"));
  assert.deepEqual(db.read("market/presence"), { lastPlayerAt: NOW, lastLegacyAt: NOW }, "not rewritten within 30 s");
  clock = NOW + 40000;
  await fns.heartbeat(as("u2", NEW));
  assert.deepEqual(db.read("market/presence"), { lastPlayerAt: NOW + 40000, lastLegacyAt: NOW }, "a new tab keeps the old mark");
});

test("marketClock: with a player online it steps the market every 10 s by itself", async () => {
  const clockLib = require("../lib/market-clock.js");
  const { db, exports: fns } = setup(null);
  clock = Date.UTC(2026, 10, 29, 10, 0, 0); // 12:00 Kyiv
  await fns.initPlayer(as("u1"));
  const original = { ...clockLib.defaults };
  clockLib.defaults.sleep = async (ms) => { clock += ms; };
  try {
    await fns.marketClock(); // creates the rates, then steps every 5 s for ~55 s
  } finally {
    Object.assign(clockLib.defaults, original);
  }
  const cryp = db.read("market/exchangeRate");
  assert.ok(cryp.lastPriceAt > Date.UTC(2026, 10, 29, 10, 0, 45), "the market kept moving during the run");
  const hour = Math.floor(cryp.lastPriceAt / 3600000);
  const points = require("../../market-history.js").parseDocument("fine", db.read(`marketHistory/h-cryp-${hour}`));
  assert.ok(points.length >= 5, "a chart point for every 10 s step");
});

test("marketClock: with nobody online, one step per 5 minutes, and one per hour at night", async () => {
  const { db, exports: fns } = setup(null);
  clock = Date.UTC(2026, 10, 29, 10, 0, 0); // 12:00 Kyiv, nobody online
  await fns.marketClock(); // creates the rates
  const start = clock;
  clock = start + 60000;
  await fns.marketClock();
  assert.equal(db.read("market/rates").cryp.lastPriceAt, start, "a minute after a step: nothing to do");
  clock = start + 300000;
  await fns.marketClock();
  assert.equal(db.read("market/rates").cryp.lastPriceAt, start + 300000, "5 minutes: one step");
  assert.ok(db.read(`marketHistory/h2-${Math.floor(clock / 3600000)}`).blue, "with its chart point");
  assert.equal(db.read("market/exchangeRate"), undefined, "no old tab: the old documents are not written");

  clock = Date.UTC(2026, 10, 29, 23, 0, 0); // 01:00 Kyiv: the first night step
  await fns.marketClock();
  assert.equal(db.read("market/rates").cryp.lastPriceAt, clock, "01:00: one step");
  clock = Date.UTC(2026, 10, 29, 23, 30, 0); // 01:30 Kyiv
  const before = clone([...db.docs.entries()]);
  await fns.marketClock();
  assert.deepEqual([...db.docs.entries()], before, "nothing more within the same hour");
  clock = Date.UTC(2026, 10, 30, 0, 0, 0); // 02:00 Kyiv
  await fns.marketClock();
  assert.equal(db.read("market/rates").cryp.lastPriceAt, clock, "02:00: the next hourly step");
  clock = Date.UTC(2026, 10, 30, 5, 0, 0); // 07:00 Kyiv
  await fns.marketClock();
  assert.equal(db.read("market/rates").cryp.lastPriceAt, clock);
});

const KYIV_NOON = Date.UTC(2026, 10, 29, 10, 0, 0); // 12:00 Kyiv
async function runClock(fns) {
  const clockLib = require("../lib/market-clock.js");
  const original = { ...clockLib.defaults };
  clockLib.defaults.sleep = async (ms) => { clock += ms; };
  try {
    await fns.marketClock();
  } finally {
    Object.assign(clockLib.defaults, original);
  }
}

test("the first market step after the deploy carries the old rates over and copies the chart history of the last days", async () => {
  const { db, exports: fns } = setup(null);
  clock = KYIV_NOON;
  const hour = Math.floor(clock / 3600000);
  const day = Math.floor(clock / 86400000);
  db.put("market/exchangeRate", { price: 3, trendDirection: 1, trendTicksLeft: 5, lastPriceAt: clock - 300000 });
  db.put("market/blueExchangeRate", { price: 8, trendDirection: -1, trendTicksLeft: 2, lastPriceAt: clock - 300000 });
  db.put(`marketHistory/h-cryp-${hour - 1}`, { cur: "cryp", start: (hour - 1) * 3600000, t5: 2.9, t6: 2.95 });
  db.put(`marketHistory/h-blue-${hour - 1}`, { cur: "blue", start: (hour - 1) * 3600000, t5: 8.1 });
  db.put(`marketHistory/d-blue-${day - 2}`, { cur: "blue", start: (day - 2) * 86400000, t3: 7.5 });
  db.put(`marketHistory/h-cryp-${hour - 200}`, { cur: "cryp", start: (hour - 200) * 3600000, t1: 1 }); // 8 days old

  await runClock(fns); // nobody online: one idle step

  const rates = db.read("market/rates");
  assert.ok(rates.cryp.price > 3 && rates.cryp.price <= 3 * 1.045 + 1e-9, "CRYP goes on from 3 (one step up)");
  assert.ok(rates.blue.price < 8 && rates.blue.price >= 8 * 0.97 - 1e-9, "Blue goes on from 8 (one step down)");
  assert.equal(rates.cryp.trendTicksLeft, 4, "the trend goes on as well");
  assert.equal(rates.cryp.lastPriceAt, clock);
  const copied = db.read(`marketHistory/h2-${hour - 1}`).cryp;
  assert.equal(copied.t5, 2.9);
  assert.equal(copied.t6, 2.95);
  assert.equal(copied.t660 ?? copied.t661, 3, "plus the held rate at the start of the 5-minute break, as before");
  assert.equal(db.read(`marketHistory/h2-${hour - 1}`).blue.t5, 8.1);
  assert.equal(db.read(`marketHistory/h2-${hour - 1}`).start, (hour - 1) * 3600000);
  assert.equal(db.read(`marketHistory/d2-${day - 2}`).blue.t3, 7.5);
  assert.equal(db.read(`marketHistory/h2-${hour - 200}`), undefined, "nothing older than the 3 days the chart keeps");
  assert.ok(db.read(`marketHistory/h2-${hour}`).cryp, "the new step has its point too");
  assert.equal(db.read("market/exchangeRate").price, 3, "with no old tab around, the old documents are left as they were");
});

test("while a tab with the old game.js is in the game the old documents move too; without one only market/rates is written", async () => {
  const CrypMarketHistory = require("../../market-history.js");
  const runs = {};
  for (const kind of ["old", "new"]) {
    const { db, exports: fns } = setup(null);
    clock = KYIV_NOON;
    await fns.initPlayer(as("u1", kind === "old" ? {} : NEW));
    await runClock(fns); // creates the rates, then a step every 10 s
    const before = db.writeCount.value;
    const from = db.read("market/rates").cryp.lastPriceAt;
    await runClock(fns);
    const steps = Math.round((db.read("market/rates").cryp.lastPriceAt - from) / 10000);
    runs[kind] = { db, steps, writes: db.writeCount.value - before };
  }
  const old = runs.old.db;
  const rates = old.read("market/rates");
  assert.equal(old.read("market/exchangeRate").price, rates.cryp.price, "the old tab sees the same CRYP rate");
  assert.equal(old.read("market/exchangeRate").lastPriceAt, rates.cryp.lastPriceAt);
  assert.equal(old.read("market/blueExchangeRate").price, rates.blue.price, "and the same Blue rate");
  const hour = Math.floor(rates.cryp.lastPriceAt / 3600000);
  const legacyPoints = CrypMarketHistory.parseDocument("fine", old.read(`marketHistory/h-cryp-${hour}`));
  const combinedDoc = old.read(`marketHistory/h2-${hour}`);
  const combinedPoints = CrypMarketHistory.parseDocument("fine", { start: combinedDoc.start, ...combinedDoc.cryp });
  assert.ok(legacyPoints.length >= 5, "the old chart keeps its 10 s points");
  assert.deepEqual(combinedPoints, legacyPoints, "the combined history holds the same points");

  assert.equal(runs.new.db.read("market/exchangeRate"), undefined, "no old tab: the old documents are not written");
  assert.ok(runs.new.steps >= 5 && runs.old.steps >= 5);
  assert.ok(runs.new.writes <= runs.new.steps * 2 + 2, `2 writes per step (rates + history): ${runs.new.writes} for ${runs.new.steps}`);
  assert.ok(runs.old.writes >= runs.old.steps * 6, "with an old tab: the 4 old writes per step as before, plus the 2 new");
});

test("sellCurrency uses market/rates once it exists", async () => {
  const { db, exports: fns } = setup({ cryp: 2, blue: 10 });
  db.put("market/rates", { cryp: { price: 3, trendDirection: 1, trendTicksLeft: 2, lastPriceAt: NOW }, blue: { price: 9, trendDirection: 1, trendTicksLeft: 2, lastPriceAt: NOW } });
  await fns.initPlayer(as("u1", NEW));
  db.put("players/u1", { ...db.read("players/u1"), cryp: 4, blue: 1 });
  const sold = await fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "cryp", amount: 4 }, opId: opId() }));
  assert.equal(sold.state.cash, 502);
  const blue = await fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "blue", all: true }, opId: opId() }));
  assert.equal(blue.state.cash, 511);
});

test("hourlyPodium is scheduled every hour at :00 Kyiv time except 01:00–06:00 (the market's quiet hours), without retries", () => {
  const { exports: fns } = setup();
  assert.deepEqual(fns.hourlyPodium.__options, { schedule: "0 0,7-23 * * *", timeZone: "Europe/Kyiv", retryCount: 0 });
});

test("hourlyPodium writes podium/current in the format the browser's Podium reads, without any UID", async () => {
  const { db, exports: fns } = setup({ cryp: 2, blue: 10 });
  const state = (name, cash, cryp, blue) => ({ ...engine.newState(NOW), playerName: name, cash, cryp, blue, serverManaged: true, schema: 2 });
  db.put("players/uid-aaa", state("Анна", 1000, 10, 1)); // 1000 + 20 + 10 = 1030
  db.put("players/uid-bbb", state("Богдан", 5000, 0, 0)); // 5000
  db.put("players/uid-ccc", state("Ціна", 100, 100, 0)); // 300
  db.put("players/legacy", { cash: 99999, playerName: "Не мігрований" }); // not serverManaged: not ranked

  await fns.hourlyPodium();
  const podium = db.read("podium/current");
  assert.deepEqual(podium.entries.map((entry) => [entry.rank, entry.nickname, entry.cashBalance, entry.totalCapital]), [
    [1, "Богдан", 5000, 5000], [2, "Анна", 1000, 1030], [3, "Ціна", 100, 300]
  ]);
  for (const entry of podium.entries) assert.deepEqual(Object.keys(entry).sort(), ["cashBalance", "nickname", "rank", "totalCapital"]);
  assert.ok(!/uid-|legacy/.test(JSON.stringify(podium)), "no Firebase UIDs in the public ranking");
  assert.equal(podium.playerCount, 3);
  assert.deepEqual(podium.updatedAt, { __serverTimestamp: true });
});

test("an unexpected Firestore error reaches the browser as internal with its code only, never its message", async () => {
  const { db, exports: fns } = setup();
  db.runTransaction = async () => {
    const error = new Error("7 PERMISSION_DENIED: Missing or insufficient permissions. players/secret-uid");
    error.code = 7;
    throw error;
  };
  mock.method(console, "error", () => {});
  for (const handler of [fns.initPlayer, fns.heartbeat]) {
    await assert.rejects(handler(as("u1")), (error) => {
      assert.equal(error.code, "internal");
      assert.equal(error.message, "Серверна помилка (PERMISSION_DENIED). Спробуй ще раз.");
      assert.ok(!/secret-uid|Missing/.test(error.message));
      return true;
    });
  }
  assert.equal(errorCode({ code: "app/invalid-credential" }), "app/invalid-credential");
  assert.equal(errorCode(new TypeError("x")), "TypeError");
  assert.equal(errorCode({ code: "has spaces and <html>" }), "");
});

test("nicknames: the registration name is used at first login and is unique", async () => {
  const { db, exports: fns } = setup();
  const a = await fns.initPlayer(as("u1", { client: 2, name: "Ann" }));
  assert.equal(a.state.playerName, "Ann");
  const b = await fns.initPlayer(as("u2", { client: 2, name: "ann" }));
  assert.notEqual(b.state.playerName.toLowerCase(), "ann");
  assert.match(b.state.playerName, /^ann_\d{3}$/);
  // A later login keeps the saved name.
  const again = await fns.initPlayer(as("u1", { client: 2, name: "Other" }));
  assert.equal(again.state.playerName, "Ann");
  assert.equal(db.read("players/u1").playerName, "Ann");
});

test("nicknames: renaming to a name another player has is refused; the old name is released", async () => {
  const { exports: fns } = setup();
  await fns.initPlayer(as("u1", { client: 2, name: "Ann" }));
  await fns.initPlayer(as("u2", { client: 2, name: "Bob" }));
  await rejects(fns.gameAction(as("u2", { type: "setPlayerName", payload: { name: " ANN " }, opId: opId() })), "already-exists");
  const renamed = await fns.gameAction(as("u1", { type: "setPlayerName", payload: { name: "Zed" }, opId: opId() }));
  assert.equal(renamed.state.playerName, "Zed");
  const taken = await fns.gameAction(as("u2", { type: "setPlayerName", payload: { name: "Ann" }, opId: opId() }));
  assert.equal(taken.state.playerName, "Ann");
});

// ---- CRYP BANK transfers ----
async function twoPlayers() {
  const context = setup();
  const { db, exports: fns } = context;
  const cards = {};
  for (const uid of ["u1", "u2"]) {
    await fns.initPlayer(as(uid, { name: uid === "u1" ? "Ann" : "Bob" }));
    // The CRYP and Blue cards are bought: give the players enough to pay, then set the balances the tests expect.
    db.put("players/" + uid, { ...db.read("players/" + uid), cash: 200000, cryp: 30000, blue: 6000, hasExtraField: true });
    for (const currency of ["uah", "cryp", "blue"]) {
      cards[uid + currency] = (await fns.openBankAccount(as(uid, { currency }))).cardNumber;
    }
    db.put("players/" + uid, { ...db.read("players/" + uid), cash: 200000, cryp: 20000, blue: 5000 });
  }
  const call = (uid, action, data = {}) => fns.bankTransfer(as(uid, { action, ...data }));
  const send = async (currency, amount, extra = {}) => {
    const input = { currency, amount, cardNumber: cards["u2" + currency] };
    const quoted = await call("u1", "quote", input);
    return call("u1", "create", { ...input, fee: quoted.fee, opId: opId(), ...extra });
  };
  return { ...context, cards, call, send };
}

test("bankTransfer: money is held for 10 s, then reaches the recipient exactly once", async () => {
  const { db, call, send, cards } = await twoPlayers();
  const quoted = await call("u1", "quote", { currency: "uah", amount: 100, cardNumber: cards.u2uah });
  assert.deepEqual([quoted.nickname, quoted.fee, quoted.receive], ["Bob", 0, 100]);
  const created = await send("uah", 100);
  assert.equal(created.status, "pending");
  assert.equal(created.executeAt, NOW + 10000);
  assert.equal(created.state.cash, 199900);
  assert.equal(db.read("players/u2").cash, 200000);
  await call("u1", "complete", { id: created.id });
  await call("u1", "complete", { id: created.id });
  assert.equal(db.read("players/u2").cash, 200100);
  assert.equal(db.read("players/u1").cash, 199900);
});

test("bankTransfer: cancel returns the money and the limit; too late is refused", async () => {
  const { db, call, send } = await twoPlayers();
  const first = await send("blue", 1000);
  assert.equal((await call("u1", "cancel", { id: first.id })).status, "cancelled");
  assert.equal(db.read("players/u1").blue, 5000);
  const second = await send("blue", 1000); // the whole daily limit is free again
  clock += 13000;
  await rejects(call("u1", "cancel", { id: second.id }), "failed-precondition");
  await rejects(call("u2", "cancel", { id: second.id }), "not-found");
});

test("bankTransfer: a repeated create takes the money once; only one transfer may be pending", async () => {
  const { db, send } = await twoPlayers();
  const id = opId();
  await send("uah", 10, { opId: id });
  await send("uah", 10, { opId: id });
  assert.equal(db.read("players/u1").cash, 199990);
  await rejects(send("uah", 10), "failed-precondition");
});

test("bankTransfer: crypto limits are hard; UAH pays 5% above the limit; limits reset at Kyiv midnight", async () => {
  const { db, call, send } = await twoPlayers();
  const finish = async (promise) => call("u1", "complete", { id: (await promise).id });
  await rejects(send("cryp", 10000.01), "failed-precondition");
  await finish(send("cryp", 9000));
  await rejects(send("cryp", 1000.5), "failed-precondition");
  await finish(send("cryp", 1000));
  await rejects(send("cryp", 0.01), "failed-precondition");
  await finish(send("uah", 49000));
  await finish(send("uah", 2000)); // 1000 above the limit: fee 50
  assert.equal(db.read("players/u2").cash, 200000 + 49000 + 1950);
  clock += 10 * 3600_000; // NOW is 14:00 Kyiv, so this is 00:00 of the next day
  await finish(send("cryp", 5));
});

test("bankTransfer: the UAH fee can be paid from the card on top of the amount, else it comes out of the amount", async () => {
  const { db, call, send, cards } = await twoPlayers();
  const quoted = await call("u1", "quote", { currency: "uah", amount: 60000, cardNumber: cards.u2uah });
  assert.deepEqual([quoted.fee, quoted.receive, quoted.feeFromCardPossible], [500, 59500, true]);
  const paid = await send("uah", 60000, { feeFromCard: true });
  assert.deepEqual([paid.feeFromCard, paid.receive, paid.state.cash], [true, 60000, 200000 - 60500], "amount + fee leave the card");
  await call("u1", "complete", { id: paid.id });
  assert.equal(db.read("players/u2").cash, 260000, "the recipient gets the whole amount");

  const cancelled = await send("uah", 10000, { feeFromCard: true }); // all above the limit: fee 500
  assert.equal(cancelled.state.cash, 139500 - 10500);
  await call("u1", "cancel", { id: cancelled.id });
  assert.equal(db.read("players/u1").cash, 139500, "a cancel returns the fee too");

  db.put("players/u1", { ...db.read("players/u1"), cash: 10200 });
  const short = await call("u1", "quote", { currency: "uah", amount: 10000, cardNumber: cards.u2uah });
  assert.deepEqual([short.fee, short.feeFromCardPossible], [500, false]);
  const fallback = await send("uah", 10000, { feeFromCard: true });
  assert.deepEqual([fallback.feeFromCard, fallback.receive, fallback.state.cash], [false, 9500, 200], "not enough on the card: the fee comes out of the amount");
  await call("u1", "complete", { id: fallback.id });
  assert.equal(db.read("players/u2").cash, 269500);

  clock += 10 * 3600_000; // the next Kyiv day: the limit is free again
  const plain = await call("u1", "quote", { currency: "uah", amount: 100, cardNumber: cards.u2uah });
  assert.equal(plain.feeFromCardPossible, false, "no fee, nothing to choose");
});

test("bankTransfer: refuses bad amounts, own card, another currency, unknown card and guessing", async () => {
  const { call, cards } = await twoPlayers();
  const quote = (data) => call("u1", "quote", { currency: "uah", amount: 1, cardNumber: cards.u2uah, ...data });
  await rejects(quote({ amount: 0.009 }), "invalid-argument");
  await rejects(quote({ amount: 1.005 }), "invalid-argument");
  await rejects(quote({ amount: 300000 }), "failed-precondition");
  await rejects(quote({ cardNumber: cards.u1uah }), "failed-precondition");
  await rejects(quote({ cardNumber: cards.u2blue }), "failed-precondition");
  await rejects(quote({ cardNumber: "1234567812345678" }), "not-found");
  await rejects(quote({ cardNumber: "123456781234567" }), "invalid-argument");
  for (let index = 0; index < 13; index += 1) await quote({});
  await rejects(quote({}), "resource-exhausted");
});

test("bankTransfer: the market clock job completes an abandoned transfer; history for both, without UIDs or fee", async () => {
  const { db, exports: fns, call, send } = await twoPlayers();
  const created = await send("uah", 25);
  assert.equal((await call("u1", "history")).pending.id, created.id);
  clock += 60000;
  db.put("market/presence", {});
  const service = require("../lib/transfer-service.js").createService(db, { serverTimestamp: () => 0 });
  assert.equal(await service.settleDue(), 1);
  assert.equal(db.read("players/u2").cash, 200025);
  const [mine, theirs] = [await call("u1", "history"), await call("u2", "history")];
  assert.deepEqual(Object.keys(mine.items[0]).sort(), ["amount", "at", "currency", "nickname", "outgoing"]);
  assert.deepEqual([mine.items[0].nickname, mine.items[0].outgoing, theirs.items[0].nickname, theirs.items[0].outgoing], ["Bob", true, "Ann", false]);
  assert.equal(mine.pending, null);
  db.docs.delete("players/u2"); // deleted account disappears from the other player's history
  assert.equal((await call("u1", "history")).items.length, 0);
});

test("bankTransfer: history reads at most 30 transfers per side, whatever the total; works before the index is built", async () => {
  const { db, call } = await twoPlayers();
  for (let i = 0; i < 80; i += 1) {
    const status = i % 10 === 0 ? "cancelled" : "done";
    db.put(`transfers/u1_old${i}`, { from: "u1", to: "u2", currency: "uah", amount: i + 1, fee: 0, receive: i + 1, status, createdAt: 1000 + i, executeAt: 0 });
  }
  db.queryReads.value = 0;
  const mine = await call("u1", "history");
  assert.equal(mine.items.length, 30);
  assert.equal(mine.items[0].amount, 80, "newest first");
  assert.ok(mine.items.every((item) => item.amount % 10 !== 1), "cancelled transfers are not shown");
  assert.ok(db.queryReads.value <= 60, `query reads: ${db.queryReads.value}`);

  // Right after the deploy the index may still be building: Firestore refuses the query, the full read is used.
  const indexes = JSON.parse(fs.readFileSync(path.join(ROOT, "firestore.indexes.json"), "utf8")).indexes;
  assert.equal(indexes.length, 2);
  const saved = INDEXES.splice(0);
  try {
    const fallback = await call("u1", "history");
    assert.deepEqual(fallback.items, mine.items);
  } finally {
    INDEXES.push(...saved);
  }
});

test("bankTransfer: if the recipient is gone, the money returns to the sender", async () => {
  const { db, call, send } = await twoPlayers();
  const created = await send("uah", 25);
  db.docs.delete("players/u2");
  assert.equal((await call("u1", "complete", { id: created.id })).status, "cancelled");
  assert.equal(db.read("players/u1").cash, 200000);
});

// ---- CRYP BANK money requests ----
const ask = (call, uid, input) => call(uid, "requestCreate", { opId: opId(), ...input });

test("money requests: by nickname (any case), card or contact; the payer sees the asker, the comment and no UIDs", async () => {
  const { db, call, cards } = await twoPlayers();
  const checked = await call("u1", "requestCheck", { currency: "uah", nickname: "bOB", amount: 150, comment: "  за   обмін " });
  assert.deepEqual([checked.nickname, checked.amount, checked.comment, checked.ttlMs], ["Bob", 150, "за обмін", 86400000]);
  assert.equal(db.read("players/u1").cash, 200000, "nothing moves when a request is made");
  const created = await ask(call, "u1", { currency: "uah", nickname: "bob", amount: 150, comment: "за обмін" });
  assert.match(created.id, /^rq[0-9a-f]{30}$/);
  assert.deepEqual(created.outgoing.map((item) => [item.nickname, item.amount, item.status]), [["Bob", 150, "open"]]);
  await ask(call, "u1", { currency: "cryp", cardNumber: cards.u2cryp, amount: 2.5 });
  const inbox = await call("u2", "requests");
  assert.deepEqual(inbox.incoming.map((item) => [item.nickname, item.currency, item.amount, item.comment]).sort(),
    [["Ann", "cryp", 2.5, ""], ["Ann", "uah", 150, "за обмін"]]);
  assert.equal(inbox.incoming[0].expiresAt, NOW + 86400000);
  assert.ok(!JSON.stringify(inbox).includes("u1") && !JSON.stringify(created).includes("u2"), "no UID sent back");
  assert.equal(db.read("bankInbox/u2").at, NOW, "the payer's heartbeat learns about the new request");
});

test("money requests: a repeated create makes one request; 3 per player and 6 in all are active at most", async () => {
  const context = await twoPlayers();
  const { call, exports: fns, db } = context;
  for (const uid of ["u3", "u4"]) {
    await fns.initPlayer(as(uid, { name: uid.toUpperCase() }));
    await fns.openBankAccount(as(uid, { currency: "uah" }));
  }
  const same = { currency: "uah", nickname: "Bob", amount: 1, opId: opId() };
  await call("u1", "requestCreate", same);
  await call("u1", "requestCreate", same);
  assert.equal((await call("u2", "requests")).incoming.length, 1);
  await ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 2 });
  await ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 3 });
  await rejects(ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 4 }), "resource-exhausted");
  clock += 60000; // the per-minute lookup limit is not what is tested here
  await ask(call, "u1", { currency: "uah", nickname: "U3", amount: 1 });
  await ask(call, "u1", { currency: "uah", nickname: "U3", amount: 1 });
  await ask(call, "u1", { currency: "uah", nickname: "U3", amount: 1 });
  await rejects(ask(call, "u1", { currency: "uah", nickname: "U4", amount: 1 }), "resource-exhausted");
  const mine = await call("u1", "requests");
  assert.equal(mine.outgoing.length, 6);
  await call("u1", "requestCancel", { id: mine.outgoing[0].id });
  await ask(call, "u1", { currency: "uah", nickname: "U4", amount: 1 });
  assert.equal(db.read("bankInbox/u4").at, clock);
});

test("money requests: paying is a transfer to the asker's card; a cancelled payment reopens the request", async () => {
  const { db, call } = await twoPlayers();
  const { id } = await ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 300 });
  const quoted = await call("u2", "quote", { requestId: id, currency: "blue", amount: 99999, cardNumber: "0" });
  assert.deepEqual([quoted.nickname, quoted.amount, quoted.fee, quoted.receive], ["Ann", 300, 0, 300], "the request decides, not the browser");
  const first = await call("u2", "create", { requestId: id, fee: quoted.fee, opId: opId() });
  assert.equal(first.state.cash, 199700);
  assert.equal((await call("u2", "requests")).incoming[0].status, "paying");
  await rejects(call("u2", "requestDecline", { id }), "failed-precondition");
  await call("u2", "cancel", { id: first.id });
  assert.equal(db.read("players/u2").cash, 200000);
  assert.equal((await call("u2", "requests")).incoming[0].status, "open");
  const second = await call("u2", "create", { requestId: id, fee: 0, opId: opId() });
  await call("u2", "complete", { id: second.id });
  assert.equal(db.read("players/u1").cash, 200300);
  assert.equal(db.read("moneyRequests/" + id).status, "paid");
  assert.deepEqual([(await call("u2", "requests")).incoming, (await call("u1", "requests")).outgoing], [[], []]);
  await rejects(call("u2", "quote", { requestId: id }), "failed-precondition");
  await rejects(call("u1", "quote", { requestId: id }), "not-found");
});

test("money requests: after 24 h the market clock expires a request and the asker gets a notice", async () => {
  const { db, call, exports: fns } = await twoPlayers();
  const { id } = await ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 5 });
  clock = NOW + 86400000;
  await fns.marketClock();
  assert.equal(db.read("moneyRequests/" + id).status, "expired");
  assert.equal(db.read("bankInbox/u1").at, clock);
  assert.equal((await fns.heartbeat(as("u1", { client: 2 }))).bankInboxAt, clock);
  const mine = await call("u1", "requests");
  assert.deepEqual(mine.notices.map((item) => [item.nickname, item.amount, item.status]), [["Bob", 5, "expired"]]);
  assert.deepEqual((await call("u2", "requests")).incoming, []);
  await rejects(call("u2", "quote", { requestId: id }), "failed-precondition");
  assert.deepEqual((await call("u1", "requestSeen", { id })).notices, []);
});

test("money requests: a request is expired when listed even before the sweep; a payment cancelled too late expires it", async () => {
  const { db, call } = await twoPlayers();
  const late = await ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 5 });
  const paying = await ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 6 });
  clock = NOW + 86400000 - 5000;
  const transfer = await call("u2", "create", { requestId: paying.id, fee: 0, opId: opId() });
  clock = NOW + 86400000 + 1000;
  assert.deepEqual((await call("u2", "requests")).incoming.map((item) => item.amount), [6], "the paying one stays until its transfer ends");
  assert.equal(db.read("moneyRequests/" + late.id).status, "expired");
  await call("u2", "cancel", { id: transfer.id });
  assert.equal(db.read("moneyRequests/" + paying.id).status, "expired");
  assert.equal((await call("u1", "requests")).notices.length, 2);
});

test("money requests: decline tells the asker; block declines the rest and stops new requests until unblocked", async () => {
  const { db, call } = await twoPlayers();
  const one = await ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 1, comment: "раз" });
  const two = await ask(call, "u1", { currency: "cryp", nickname: "Bob", amount: 1 });
  const three = await ask(call, "u1", { currency: "blue", nickname: "Bob", amount: 1 });
  await rejects(call("u1", "requestDecline", { id: one.id }), "not-found");
  await call("u2", "requestDecline", { id: one.id });
  assert.deepEqual((await call("u1", "requests")).notices.map((item) => [item.status, item.comment]), [["declined", "раз"]]);
  const after = await call("u2", "requestBlock", { id: two.id });
  assert.deepEqual(after.incoming, []);
  assert.equal(db.read("moneyRequests/" + three.id).status, "declined");
  await rejects(ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 1 }), "permission-denied");
  const blocked = await call("u2", "blocks");
  assert.deepEqual(blocked.items.map((item) => item.nickname), ["Ann"]);
  assert.match(blocked.items[0].key, /^b[0-9a-f]{20}$/);
  assert.ok(!JSON.stringify(blocked).includes("u1"), "no UID sent back");
  await call("u2", "requestBlock", { id: two.id }); // blocking twice keeps one entry
  assert.equal((await call("u2", "blocks")).items.length, 1);
  assert.deepEqual((await call("u2", "unblock", { key: blocked.items[0].key })).items, []);
  clock += 60000;
  await ask(call, "u1", { currency: "uah", nickname: "Bob", amount: 1 });
});

test("money requests: refuses yourself, unknown players, a player without that card, long comments and bad amounts", async () => {
  const { call, cards, exports: fns } = await twoPlayers();
  await fns.initPlayer(as("u3", { name: "Cid" }));
  const bad = [
    [{ currency: "uah", nickname: "ann", amount: 1 }, "failed-precondition"],
    [{ currency: "uah", cardNumber: cards.u1uah, amount: 1 }, "failed-precondition"],
    [{ currency: "uah", nickname: "Nobody", amount: 1 }, "not-found"],
    [{ currency: "uah", nickname: "Cid", amount: 1 }, "failed-precondition"],
    [{ currency: "cryp", cardNumber: cards.u2uah, amount: 1 }, "failed-precondition"],
    [{ currency: "uah", nickname: "Bob", amount: 1, comment: "x".repeat(41) }, "invalid-argument"],
    [{ currency: "blue", nickname: "Bob", amount: 1001 }, "invalid-argument"],
    [{ currency: "uah", nickname: "Bob", amount: 0 }, "invalid-argument"],
    [{ currency: "gold", nickname: "Bob", amount: 1 }, "invalid-argument"]
  ];
  for (const [input, code] of bad) await rejects(ask(call, "u1", input), code);
  await rejects(fns.bankTransfer(as("u3", { action: "requestCreate", currency: "uah", nickname: "Bob", amount: 1, opId: opId() })), "failed-precondition");
  await rejects(call("u1", "requestCreate", { currency: "uah", nickname: "Bob", amount: 1 }), "invalid-argument");
});

test("money requests: every bankTransfer action the browser sends is known to the server", async () => {
  const { exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  const source = read("bank-transfer.js") + "\n" + read("bank-request.js");
  const actions = [...new Set([...source.matchAll(/action: "([A-Za-z]+)"/g)].map((match) => match[1]))];
  for (const name of ["requestCheck", "requestCreate", "requests", "blocks", "unblock"]) assert.ok(actions.includes(name), name);
  const sentById = [...source.matchAll(/call\("(request[A-Za-z]+)"/g), ...source.matchAll(/act\("(request[A-Za-z]+)"/g)].map((match) => match[1]);
  for (const name of [...actions, ...sentById]) {
    const error = await fns.bankTransfer(as("u1", { action: name })).then(() => null, (failure) => failure);
    assert.ok(!error || error.message !== "Невідома дія.", name);
  }
});

test("money requests: every element bank-request.js uses is in index.html, and the page loads the script", () => {
  const html = read("index.html");
  const ids = [...new Set([...read("bank-request.js").matchAll(/\$\("([A-Za-z]+)"\)/g)].map((match) => match[1]))];
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /<script src="bank-request\.js\?v=[^"]+" defer><\/script>\s*(<script src="login-lights\.js[^>]*><\/script>\s*)?<script src="game\.js/);
});

// ---- CRYP BANK deposits ----
test("bankDeposit: open -> claim through the real callable; the response has the browser's shape and no internals", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1", { name: "Ann" }));
  db.put("players/u1", { ...db.read("players/u1"), cash: 5000 });
  const call = (action, data = {}) => fns.bankDeposit(as("u1", { action, ...data }));
  await rejects(call("open", { currency: "uah", term: "d1", amount: 100, opId: opId() }), "failed-precondition"); // no account yet
  await fns.openBankAccount(as("u1", { currency: "uah" }));
  const opened = await call("open", { currency: "uah", term: "d1", amount: 1000, opId: opId() });
  assert.equal(opened.state.cash, 4000);
  assert.ok(!("recentOps" in opened.state));
  assert.equal(opened.serverNow, NOW);
  assert.deepEqual(Object.keys(opened.items[0]).sort(),
    ["amount", "currency", "days", "id", "interest", "matured", "maturesAt", "openedAt", "payout", "rate", "term"]);
  assert.ok(!JSON.stringify(opened).includes('"uid"'), "no UID sent back");
  clock += 86400000;
  const listed = await call("list");
  assert.deepEqual([listed.activeCount, listed.maturedCount], [1, 1]);
  const claimed = await call("claim", { id: opened.id });
  assert.equal(claimed.state.cash, 5008);
  assert.equal((await call("claim", { id: opened.id })).duplicate, true);
  assert.equal(db.read("players/u1").cash, 5008);
  await rejects(call("steal"), "invalid-argument");
  await rejects(fns.bankDeposit({ data: { action: "list" } }), "unauthenticated");
});

test("hourlyPodium counts the body of unclaimed deposits (also matured ones), not their interest", async () => {
  const { db, exports: fns } = setup({ cryp: 2, blue: 10 });
  const state = (name, cash) => ({ ...engine.newState(NOW), playerName: name, cash, cryp: 0, blue: 0, serverManaged: true, schema: 2 });
  db.put("players/uid-aaa", state("Анна", 1000));
  db.put("players/uid-bbb", state("Богдан", 1500));
  db.put("bankDeposits/uid-aaa", { uid: "uid-aaa", items: [
    { id: "d-1", currency: "uah", amount: 400, payout: 540, maturesAt: NOW - 1 }, // matured, not claimed: body only
    { id: "d-2", currency: "cryp", amount: 50, payout: 51, maturesAt: NOW + 1 },
    { id: "d-3", currency: "blue", amount: 1, payout: 1.3, maturesAt: NOW + 1 }
  ], history: [{ id: "old", kind: "claimed", currency: "uah", amount: 99999, paid: 99999, at: 0 }], ops: [] });
  await fns.hourlyPodium();
  const podium = db.read("podium/current");
  assert.deepEqual(podium.entries.map((entry) => [entry.nickname, entry.cashBalance, entry.totalCapital]), [
    ["Анна", 1000, 1000 + 400 + 100 + 10], ["Богдан", 1500, 1500]
  ]);
});

test("Blue is locked until the extra field is bought: no Blue GPUs and no new Blue card", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  db.put("players/u1", { ...db.read("players/u1"), cash: 20000, blue: 1000 });
  const buy = () => fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "blue-rtx4060" }, opId: opId() }));

  await rejects(buy(), "failed-precondition");
  await rejects(fns.openBankAccount(as("u1", { currency: "blue" })), "failed-precondition");
  assert.equal(db.read("players/u1").cash, 20000);
  assert.equal(db.read("players/u1").blue, 1000);
  assert.equal(db.read(`bankAccounts/${CrypBank.accountDocId("u1", "blue")}`), undefined);

  await rejects(fns.gameAction(as("u1", { type: "buyExtraField", payload: {}, opId: opId() })), "failed-precondition");
  assert.equal(db.read("players/u1").cash, 20000, "no UAH card: no extra field");
  await fns.openBankAccount(as("u1", { currency: "uah" }));
  await fns.gameAction(as("u1", { type: "buyExtraField", payload: {}, opId: opId() }));
  assert.equal((await buy()).state.inventory.length, 1);
  assert.equal((await fns.openBankAccount(as("u1", { currency: "blue" }))).created, true);

  // a Blue card opened before the lock stays, field or not
  db.put("players/u1", { ...db.read("players/u1"), hasExtraField: false });
  assert.equal((await fns.openBankAccount(as("u1", { currency: "blue" }))).created, false);
});

test("initPlayer asks an existing player without the UAH card to open it, and stops once it is open", async () => {
  const { exports: fns } = setup();
  assert.ok(!("needsUahCard" in await fns.initPlayer(as("u1"))), "a player being created is not asked");
  assert.equal((await fns.initPlayer(as("u1"))).needsUahCard, true);
  await fns.openBankAccount(as("u1", { currency: "uah" }));
  assert.ok(!("needsUahCard" in await fns.initPlayer(as("u1"))));
});

test("bankTransfer: with an electricity debt every currency and any amount pays 25%, gone once the debt is paid", async () => {
  const { db, call, send } = await twoPlayers();
  const electricity = (debt) => db.put("players/u1", { ...db.read("players/u1"), cryp: 1000, blue: 100, electricity: { ...engine.newState(NOW).electricity, debt } });
  electricity(10);
  for (const [currency, amount, fee] of [["uah", 100, 25], ["cryp", 0.02, 0.005], ["blue", 40, 10], ["uah", 60000, 15000]]) {
    const input = { currency, amount, cardNumber: db.read(`bankAccounts/u2_${currency}`).cardNumber };
    const quoted = await call("u1", "quote", input);
    assert.deepEqual([quoted.fee, quoted.debtFee, quoted.feeFromCardPossible], [fee, true, true], currency);
  }
  const before = db.read("players/u1").cash;
  const onTop = await send("uah", 100, { feeFromCard: true });
  assert.deepEqual([onTop.receive, before - onTop.state.cash], [100, 125]);
  await call("u1", "cancel", { id: onTop.id });
  const fromAmount = await send("blue", 40);
  assert.deepEqual([fromAmount.receive, fromAmount.state.blue], [30, 60]);
  await call("u1", "complete", { id: fromAmount.id });

  // The debt appears between the confirmation screen and "Підтвердити": the shown fee no longer holds.
  electricity(0);
  const input = { currency: "uah", amount: 100, cardNumber: db.read("bankAccounts/u2_uah").cardNumber };
  const quoted = await call("u1", "quote", input);
  assert.deepEqual([quoted.fee, quoted.debtFee], [0, false]);
  electricity(10);
  await rejects(call("u1", "create", { ...input, fee: quoted.fee, opId: opId() }), "aborted");
});

// ---- Bitc ----
const bitcMarketLib = require("../lib/bitc-market.js");
// A player with Bitc open, one Bitc I card on the third field (4 Bitc/h) and the given balances.
async function bitcPlayer(fns, db, uid, extra = {}) {
  await fns.initPlayer(as(uid));
  const stored = db.read(`players/${uid}`);
  stored.hasExtraField = true;
  stored.extraUnlockedSlots = stored.extraUnlockedSlots.map(() => true);
  stored.hasThirdField = true;
  stored.thirdUnlockedSlots[0] = true;
  stored.thirdSlots[0] = { id: "bitc-1", name: "Bitc I", icon: "▰", rate: 4 / 3600, currency: "bitc", cost: 40000 };
  db.put(`players/${uid}`, { ...stored, ...extra });
}

test("Bitc: neither a heartbeat, a login nor an ordinary action writes market/bitc; S is counted once an hour", async () => {
  const { db, exports: fns } = setup();
  await bitcPlayer(fns, db, "u1");
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 4, noise: { minute: bitcMarketLib.minuteOf(NOW), slow: 0, fast: 0 }, historyAt: NOW });
  const before = db.read("market/bitc");
  for (let minute = 1; minute <= 3; minute += 1) {
    clock = NOW + minute * 60_000;
    const beat = await fns.heartbeat(as("u1", NEW));
    assert.ok(beat.bitcRate.price >= 600 && beat.bitcRate.price <= 1400);
  }
  clock += 20_000;
  await fns.initPlayer(as("u1", NEW));
  await fns.gameAction(as("u1", { type: "setAutoPay", payload: { on: true }, opId: opId() }));
  assert.deepEqual(db.read("market/bitc"), before, "heartbeats, a login and a farm action: market/bitc untouched");
  const mined = db.read("players/u1").bitc;
  assert.ok(Math.abs(mined - 0.2 - 4 / 180) < 1e-4, `3 min 20 s of 4 Bitc/h: ${mined}`);
  assert.ok(!("bitcUnsettled" in db.read("players/u1")));

  // The hourly run (with the Podium) counts S: the Bitc of the players who have Bitc only.
  await bitcPlayer(fns, db, "u2", { bitc: 7.5 });
  await fns.initPlayer(as("u3"));
  db.put("players/u3", { ...db.read("players/u3"), bitc: 100 }); // no third field: not counted
  await fns.hourlyPodium();
  const market = db.read("market/bitc");
  assert.ok(Math.abs(market.s - (mined + 7.5)) < 1e-6, `S = ${market.s}`);
  assert.equal(market.sAt, clock);
  assert.deepEqual([market.n, market.rate], [0, 4], "N and D are not touched by the count");
  assert.ok(db.read("podium/current"), "the Podium is built in the same run");
});

test("Bitc: a sale moves N and S in the same transaction as the player's balance", async () => {
  const { db, exports: fns } = setup();
  await bitcPlayer(fns, db, "u1", { bitc: 150, cash: 0 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 150, rate: 4, noise: { minute: bitcMarketLib.minuteOf(NOW), slow: 0, fast: 0 } });
  const sold = await fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "bitc", amount: 20 }, opId: opId() }));
  const market = db.read("market/bitc");
  assert.equal(sold.state.bitc, 130);
  assert.ok(sold.state.cash > 20 * 600 && sold.state.cash < 20 * 1400);
  assert.equal(market.n, 20);
  assert.ok(Math.abs(market.s - 130) < 1e-9, "150 - 20 sold");
  assert.equal(market.rate, 4, "the installed card is in D");
  assert.ok(sold.bitcRate.price >= 600);
  await rejects(fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "bitc", amount: 21 }, opId: opId() })), "invalid-argument");
  assert.ok(db.read("bitcMarket/key").secret, "the noise key exists only on the server");
});

test("Bitc: installing or removing a Bitc card changes D at once", async () => {
  const { db, exports: fns } = setup();
  await bitcPlayer(fns, db, "u1");
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 4, noise: { minute: bitcMarketLib.minuteOf(NOW), slow: 0, fast: 0 } });
  await fns.gameAction(as("u1", { type: "removeGpu", payload: { field: 2, index: 0 }, opId: opId() }));
  assert.equal(db.read("market/bitc").rate, 0);
  const card = db.read("players/u1").inventory.find((item) => item.id === "bitc-1");
  await fns.gameAction(as("u1", { type: "installGpu", payload: { field: 2, index: 0, inventoryId: card.inventoryId }, opId: opId() }));
  assert.equal(db.read("market/bitc").rate, 4);
});

test("Bitc: the card costs 20 Bitc, which leave the game; it needs Bitc to be open; market/bitc is not written", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u0"));
  db.put("players/u0", { ...db.read("players/u0"), bitc: 50 });
  await rejects(fns.openBankAccount(as("u0", { currency: "bitc" })), "failed-precondition");
  await bitcPlayer(fns, db, "u1", { bitc: 25 });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 25, rate: 4, noise: { minute: bitcMarketLib.minuteOf(NOW), slow: 0, fast: 0 } });
  const before = db.read("market/bitc");
  const opened = await fns.openBankAccount(as("u1", { currency: "bitc" }));
  assert.ok(opened.cardNumber.startsWith("9004"));
  assert.ok(CrypBank.isValidCardNumber(opened.cardNumber));
  assert.ok(Math.abs(db.read("players/u1").bitc - 5) < 1e-3);
  assert.deepEqual(db.read("market/bitc"), before, "the 20 Bitc leave S at the next hourly count");
});

test("Bitc: transfers have a hard limit of 20 Bitc a day and never write market/bitc", async () => {
  const { db, exports: fns } = setup();
  const cards = {};
  for (const uid of ["u1", "u2"]) {
    await bitcPlayer(fns, db, uid, { bitc: 100 });
    cards[uid] = (await fns.openBankAccount(as(uid, { currency: "bitc" }))).cardNumber;
  }
  const call = (action, data) => fns.bankTransfer(as("u1", { action, ...data }));
  const send = async (amount) => {
    const input = { currency: "bitc", amount, cardNumber: cards.u2 };
    const quoted = await call("quote", input);
    const created = await call("create", { ...input, fee: quoted.fee, opId: opId() });
    await call("complete", { id: created.id });
    return quoted;
  };
  await rejects(call("quote", { currency: "bitc", amount: 20.01, cardNumber: cards.u2 }), "failed-precondition");
  db.put("market/bitc", { n: 0, nAt: NOW, s: 160, rate: 8, noise: { minute: bitcMarketLib.minuteOf(NOW), slow: 0, fast: 0 } });
  const before = db.read("market/bitc");
  await send(15);
  assert.ok(Math.abs(db.read("players/u2").bitc - 95) < 1e-3);
  const stored = db.read("players/u1");
  stored.electricity.debt = 10;
  db.put("players/u1", stored);
  const quoted = await send(4);
  assert.equal(quoted.fee, 1, "25 % during a debt");
  assert.deepEqual(db.read("market/bitc"), before, "transfers and their fee reach S at the next hourly count");
  await rejects(call("quote", { currency: "bitc", amount: 1.01, cardNumber: cards.u2 }), "failed-precondition");
});

test("Bitc: no deposits in Bitc", async () => {
  const { db, exports: fns } = setup();
  await bitcPlayer(fns, db, "u1", { bitc: 100 });
  await rejects(fns.bankDeposit(as("u1", { action: "open", currency: "bitc", term: "d1", amount: 10 })), "invalid-argument");
});

test("Bitc: the market clock writes the chart points every 5 minutes, without touching N or S", async () => {
  const { db, exports: fns } = setup(null);
  clock = KYIV_NOON;
  db.put("market/bitc", { n: 50, nAt: clock, s: 300, rate: 40, noise: { minute: bitcMarketLib.minuteOf(clock), slow: 0, fast: 0 }, historyAt: clock });
  clock += 300_000;
  await fns.marketClock();
  const hour = db.read(`marketHistory/hb-${Math.floor(clock / 3600000)}`);
  assert.equal(Object.keys(hour.bitc).length, 5, "one point per minute");
  const market = db.read("market/bitc");
  assert.deepEqual([market.n, market.nAt, market.s, market.historyAt], [50, KYIV_NOON, 300, clock]);
  const writes = db.writeCount.value;
  clock += 60_000;
  await fns.marketClock();
  assert.equal(db.read("market/bitc").historyAt, KYIV_NOON + 300_000, "not again within 5 minutes");
  assert.ok(db.writeCount.value >= writes);
});

// ---- skins of the bank cards ----
test("a card skin is bought and moved through the real gameAction, stays after other actions, and the browser gets it", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1", { name: "Ann" }));
  db.put("players/u1", { ...db.read("players/u1"), cash: 60500 });
  const send = (type, payload) => fns.gameAction(as("u1", { type, payload, opId: opId() }));
  const bought = await send("buyCardSkin", { skin: "storm", currency: "uah" });
  assert.equal(bought.state.cash, 500);
  assert.deepEqual(bought.state.cardSkins, { owned: ["storm"], on: { uah: "storm" } });
  await rejects(send("buyCardSkin", { skin: "web", currency: "uah" }), "failed-precondition");
  await send("setCardSkin", { skin: null, currency: "uah" });
  assert.deepEqual(db.read("players/u1").cardSkins, { owned: ["storm"], on: {} }, "nothing of the old place is left in the save");
  await send("setCardSkin", { skin: "storm", currency: "cryp" });
  const later = await send("buyGpu", { gpuId: "starter" });
  assert.deepEqual(later.state.cardSkins, { owned: ["storm"], on: { cryp: "storm" } });
  await fns.heartbeat(as("u1", { client: 2 }));
  assert.deepEqual(db.read("players/u1").cardSkins, { owned: ["storm"], on: { cryp: "storm" } });
});

// ---- a card number of the player's own ----
const { DIGIT_PRICE, changedDigits } = require("../lib/bank.js");
// `number` with other digits at the end: every one of the last `count` becomes different.
const otherNumber = (number, count) => number.slice(0, 16 - count) + [...number.slice(16 - count)].map((digit) => (Number(digit) + 1) % 10).join("");
const priceOf = (from, to) => changedDigits(from, to) * DIGIT_PRICE;

test("card number: every changed digit costs its price; the card, the registry and the save change together", async () => {
  const { db, call, cards } = await twoPlayers();
  const old = cards.u1uah, number = otherNumber(old, 3);
  assert.deepEqual((await call("u1", "numberCheck", { currency: "uah", number })).free, true);
  const changed = await call("u1", "numberChange", { currency: "uah", number, price: 150000 });
  assert.equal(changed.cardNumber, number);
  assert.equal(changed.state.cash, 50000);
  assert.equal(db.read("players/u1").cash, 50000);
  const account = db.read("bankAccounts/u1_uah");
  assert.deepEqual([account.uid, account.currency, account.cardNumber, account.oldNumbers], ["u1", "uah", number, [old]]);
  assert.deepEqual([db.read("cardNumbers/" + number).uid, db.read("cardNumbers/" + number).currency], ["u1", "uah"]);
  assert.equal(db.read("cardNumbers/" + old).uid, "u1", "the old number stays with the player");
  // The answer was lost and the browser asks again: nothing more is taken.
  const again = await call("u1", "numberChange", { currency: "uah", number, price: 150000 });
  assert.deepEqual([again.cardNumber, again.state.cash, db.read("bankAccounts/u1_uah").oldNumbers.length], [number, 50000, 1]);
});

test("card number: a card of any currency is paid in UAH, and transfers find it by the new and by the old number", async () => {
  const { db, call, cards } = await twoPlayers();
  const old = cards.u2cryp, number = otherNumber(old, 2);
  await call("u2", "addContact", { cardNumber: cards.u1cryp, currency: "cryp" });
  await call("u1", "addContact", { cardNumber: old, currency: "cryp" });
  await call("u2", "numberChange", { currency: "cryp", number, price: 100000 });
  assert.deepEqual([db.read("players/u2").cash, db.read("players/u2").cryp], [100000, 20000]);
  for (const cardNumber of [old, number]) {
    const quoted = await call("u1", "quote", { currency: "cryp", amount: 5, cardNumber });
    assert.equal(quoted.nickname, "Bob");
    const sent = await call("u1", "create", { currency: "cryp", amount: 5, cardNumber, fee: 0, opId: opId() });
    await call("u1", "complete", { id: sent.id });
  }
  assert.equal(db.read("players/u2").cryp, 20010);
  assert.deepEqual((await call("u1", "contacts")).items.map((item) => item.cardNumber), [old], "a saved contact goes on working");
  await rejects(call("u2", "quote", { currency: "cryp", amount: 5, cardNumber: old }), "failed-precondition"); // the player's own card
});

test("card number: a number with any last digit is a card; the first four digits, taken numbers, a wrong price and an empty purse are refused", async () => {
  const { db, call, cards, exports: fns } = await twoPlayers();
  const before = JSON.stringify([db.read("players/u1"), db.read("bankAccounts/u1_uah")]);
  const change = (number, extra = {}) => call("u1", "numberChange", { currency: "uah", number, price: priceOf(cards.u1uah, number), ...extra });
  assert.deepEqual(await call("u1", "numberCheck", { currency: "uah", number: cards.u2uah }).then(({ free, own }) => [free, own]), [false, undefined]);
  db.put("players/u1", { ...db.read("players/u1"), cash: 900000 });
  await rejects(change(cards.u2uah), "already-exists");
  assert.equal(db.read("cardNumbers/" + cards.u2uah).uid, "u2");
  db.put("players/u1", { ...db.read("players/u1"), cash: 200000 });
  await rejects(change("9002" + cards.u1uah.slice(4)), "invalid-argument");
  await rejects(change("3001" + cards.u1uah.slice(4)), "invalid-argument");
  await rejects(change(cards.u1uah.slice(0, 15)), "invalid-argument");
  await rejects(change(cards.u1uah.slice(0, 15) + "x"), "invalid-argument");
  await rejects(change(otherNumber(cards.u1uah, 1), { currency: "euro" }), "invalid-argument");
  await rejects(change(otherNumber(cards.u1uah, 1), { currency: "bitc" }), "invalid-argument");
  await rejects(change(otherNumber(cards.u1uah, 1), { price: 1 }), "aborted");
  await rejects(change(otherNumber(cards.u1uah, 1), { price: undefined }), "aborted");
  await rejects(change(otherNumber(cards.u1uah, 5)), "failed-precondition"); // 250 000 of 200 000
  await rejects(call("u1", "numberChange", { currency: "bitc", number: "9004000000000000", price: 0 }), "failed-precondition"); // the card is not open
  const { updatedAt: a, ...now } = db.read("players/u1"), { updatedAt: b, ...then } = JSON.parse(before)[0]; // eslint-disable-line no-unused-vars
  assert.deepEqual([now, db.read("bankAccounts/u1_uah")], [then, JSON.parse(before)[1]], "nothing has changed");
  await rejects(fns.bankTransfer({ data: { action: "numberChange" } }), "unauthenticated");
});

test("card number: the player may take an old number back; a deleted account frees all of them", async () => {
  const { db, call, cards, exports: fns } = await twoPlayers();
  const old = cards.u1uah, number = otherNumber(old, 1);
  await call("u1", "numberChange", { currency: "uah", number, price: 50000 });
  await rejects(call("u2", "numberChange", { currency: "uah", number: old, price: priceOf(cards.u2uah, old) }), "already-exists");
  assert.equal((await call("u1", "numberCheck", { currency: "uah", number: old })).own, true);
  await call("u1", "numberChange", { currency: "uah", number: old, price: 50000 });
  assert.deepEqual([db.read("bankAccounts/u1_uah").cardNumber, db.read("bankAccounts/u1_uah").oldNumbers], [old, [number]]);
  assert.equal(db.read("players/u1").cash, 100000);
  await withAuth(() => fns.deleteAccount(as("u1", { confirm: true })));
  for (const gone of [old, number]) assert.equal(db.read("cardNumbers/" + gone), undefined, "free again");
  assert.equal(db.read("cardNumbers/" + cards.u2uah).uid, "u2");
});

test("card number: guessing numbers is limited, and the page sends only actions the server knows", async () => {
  const { call, cards } = await twoPlayers();
  const number = otherNumber(cards.u1uah, 1);
  for (let i = 0; i < 20; i += 1) await call("u1", "numberCheck", { currency: "uah", number });
  await rejects(call("u1", "numberCheck", { currency: "uah", number }), "resource-exhausted");
  await rejects(call("u1", "numberChange", { currency: "uah", number, price: 50000 }), "resource-exhausted");
  const actions = [...read("game.js").matchAll(/bankCall\("([A-Za-z]+)"/g)].map((match) => match[1]);
  assert.deepEqual(actions, ["numberCheck", "numberChange"]);
  for (const action of actions) assert.ok(read("functions/index.js").includes(`data.action === "${action}"`), action);
});
