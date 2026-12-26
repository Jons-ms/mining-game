"use strict";
/* scripts/admin-account.js: what the owner's admin account gets, and that the real handlers go on with it (the auction too). */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const engine = require("../lib/engine.js");
const lab = require("../lib/lab-engine.js");
const bitcMarket = require("../lib/bitc-market.js");
const { makeFirestore, loadFunctions } = require("./support/firestore.js");
const { run, parseArgs, GIFT } = require("../../scripts/admin-account.js");

const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);
const FieldValue = { serverTimestamp: () => ({ __serverTimestamp: true }) };
const bitcCard = { id: "bitc-1", name: "Bitc I", icon: "▰", rate: 4 / 3600, currency: "bitc", cost: 40000 };
const as = (uid, data = {}) => ({ auth: { uid }, data });
let clock = NOW;

function setup({ player = {}, config = { open: true, testers: ["t1"], hidden: ["h1"] }, name = "Admin2" } = {}) {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/rates", { cryp: { price: 2 }, blue: { price: 10 } });
  db.put("market/bitc", { n: 0, nAt: NOW, s: 0, rate: 100, noise: { minute: bitcMarket.minuteOf(NOW), slow: 0, fast: 0 } });
  db.put("bitcMarket/key", { secret: Buffer.alloc(32, 7).toString("base64") });
  if (config) db.put("labConfig/access", config);
  for (const [uid, nick] of [["u1", name], ["u2", "Ann"]]) {
    db.put(`players/${uid}`, { ...engine.newState(NOW), playerName: nick, serverManaged: true, schema: 2, ...(uid === "u1" ? player : {}) });
    db.put(`playerNames/n_${nick.toLowerCase()}`, { uid });
    db.put(`bankAccounts/${uid}_uah`, { uid, currency: "uah", cardNumber: `900100000000000${uid[1]}` });
  }
  const lines = [];
  const go = (apply = true, nickname = "Admin2") => run({ db, FieldValue, nickname, apply, log: (line) => lines.push(line) });
  return { db, go, lines };
}
const cardsOf = (db, uid = "u1") => [...db.docs.keys()].filter((key) => key.startsWith(`labs/${uid}/cards/`)).map((key) => db.read(key));
afterEach(() => mock.restoreAll());

test("a dry run says what would change and writes nothing", async () => {
  const { db, go } = setup();
  const before = JSON.stringify([...db.docs]);
  const report = await go(false);
  assert.equal(report.mode, "dry-run");
  assert.deepEqual(report.changes.bankCardsOpened, ["cryp", "blue", "bitc"]);
  assert.equal(report.changes.laboratoryCreated, true);
  assert.equal(JSON.stringify([...db.docs]), before);
  assert.equal(db.writeCount.value, 0);
});

test("a new player gets everything except Bitc; other players stay as they are", async () => {
  const { db, go } = setup();
  const other = db.read("players/u2");
  assert.equal((await go()).result, "ok");
  const player = db.read("players/u1");
  assert.deepEqual([player.cash, player.cryp, player.blue, player.bitc], [100000000, 10000000, 1000000, 0]);
  assert.ok(player.hasExtraField && player.hasThirdField && player.hasLab);
  assert.deepEqual([player.extraUnlockedSlots, player.thirdUnlockedSlots], [Array(16).fill(true), Array(8).fill(true)]);
  for (const [currency, prefix] of [["cryp", "9002"], ["blue", "9003"], ["bitc", "9004"]]) {
    const { cardNumber } = db.read(`bankAccounts/u1_${currency}`);
    assert.ok(cardNumber.startsWith(prefix));
    assert.equal(db.read(`cardNumbers/${cardNumber}`).uid, "u1");
  }
  assert.equal(db.read("bankAccounts/u1_uah").cardNumber, "9001000000000001");
  const value = lab.normalizeLab(db.read("labs/u1"));
  assert.deepEqual([...Object.values(value.machines), value.multi].map(({ level }) => level), Array(6).fill(5));
  assert.deepEqual(value.vault, { ...GIFT.vault, bitc: 0 });
  assert.deepEqual(value.parts.firm, { 180: 1, 312: 1, 400: 1 });
  assert.ok(Object.values(value.secret).every((places) => places.length === 3));
  const cards = cardsOf(db);
  assert.deepEqual([cards.length, cards.filter(({ worn }) => worn).length, cards.some(({ chip }) => chip === "bitc")], [4, 1, false]);
  assert.ok(cards.every(({ limitMs }) => limitMs > 0));
  assert.deepEqual(db.read("labConfig/access"), { open: true, testers: ["t1"], hidden: ["h1", "u1"] });
  assert.deepEqual(db.read("players/u2"), other);
});

test("a second run changes nothing: no money, parts or cards twice", async () => {
  const { db, go } = setup();
  await go();
  const parts = db.read("labs/u1").parts;
  const report = await go();
  assert.deepEqual(report.changes, {
    balancesRaised: [], vaultRaised: [], fieldsOpened: [], bankCardsOpened: [], laboratoryCreated: false, machinesRaised: [], partsAdded: 0,
    ownCardsAdded: 0, hiddenFromPodiumAndBitcRate: false, laboratoryAccessGiven: false
  });
  assert.deepEqual([db.read("labs/u1").parts, cardsOf(db).length, db.read("players/u1").cash], [parts, 4, 100000000]);
  assert.deepEqual(db.read("labConfig/access").hidden, ["h1", "u1"]);
});

test("what the player already has stays: more money, Bitc, a running job, cards and parts; its Bitc rate leaves D", async () => {
  const thirdSlots = [bitcCard, ...Array(7).fill(null)];
  const { db, go } = setup({ player: { cash: 250000000, bitc: 7, hasExtraField: true, extraUnlockedSlots: Array(16).fill(true), hasThirdField: true, thirdSlots, hasLab: true, seenAt: NOW - 5000 } });
  const value = lab.newLab(NOW - 1000, () => 50);
  const job = { kind: "make", startedAt: NOW - 1000, endsAt: NOW + 60000 };
  value.machines.mem = { level: 2, job };
  value.parts.mem = { 7: 3, 400: 2 };
  value.vault.bitc = 3;
  value.dRate = 6;
  db.put("labs/u1", value);
  db.put("labs/u1/cards/mine", { id: "mine", chip: "bitc", parts: [1, 2, 3, 4, 5], limitMs: 9, workedMs: 0, worn: false, madeAt: NOW });
  await go();
  const player = db.read("players/u1"), after = db.read("labs/u1");
  assert.deepEqual([player.cash, player.bitc, player.seenAt, player.thirdSlots[0].id], [250000000, 7, NOW - 5000, "bitc-1"]);
  assert.deepEqual([after.machines.mem, after.multi], [{ level: 5, job }, { level: 5, job: null }]);
  assert.deepEqual([after.parts.mem, after.vault.bitc, after.settledAt, after.secret], [{ 7: 3, 180: 1, 312: 1, 400: 2 }, 3, NOW - 1000, value.secret]);
  assert.deepEqual([cardsOf(db).length, db.read("labs/u1/cards/mine").parts], [4, [1, 2, 3, 4, 5]]);
  assert.deepEqual([db.read("market/bitc").rate, after.dRate], [90, 0]); // 100 - 4 on the farm - 6 in the laboratory
});

test("a closed laboratory lets the account in as a tester", async () => {
  const { db, go } = setup({ config: null });
  await go();
  assert.deepEqual(db.read("labConfig/access"), { hidden: ["u1"], testers: ["u1"] });
});

test("an unknown, an empty or a doubtful nickname stops the run without a write", async () => {
  const { db, go } = setup();
  db.put("players/u3", { ...engine.newState(NOW), playerName: "Ann", serverManaged: true });
  for (const [nickname, reason] of [["Nobody", /no player/], [" ", /1 to 20/], ["Гравець 1", /1 to 20/], ["Ann", /more than one/]]) {
    const report = await go(true, nickname);
    assert.equal(report.exitCode, 1);
    assert.match(report.result, reason);
  }
  db.put("playerNames/n_old", { uid: "u1" });
  assert.match((await go(true, "old")).result, /another name now/);
  assert.equal(db.writeCount.value, 0);
});

test("the public log has no UID, nickname, card number or balance", async () => {
  const { db, go, lines } = setup();
  await go(false);
  await go();
  const numbers = ["cryp", "blue", "bitc"].map((currency) => db.read(`bankAccounts/u1_${currency}`).cardNumber);
  for (const secret of ["u1", "Admin2", "100000000", ...numbers]) assert.ok(!lines.join("\n").includes(secret), secret);
});

test("the game goes on: the account sells a card and a part on the auction, another player buys", async () => {
  const { db, go } = setup();
  await go();
  // The second player: the same gift, only to have a laboratory and money in the vault.
  await go(true, "Ann");
  const { exports: fns } = loadFunctions(db);
  let ops = 0;
  const act = (uid, type, payload) => fns.labAction(as(uid, { type, payload, opId: `admin-op-${String(ops += 1).padStart(4, "0")}` }));
  clock += 5 * 60000;
  assert.equal((await fns.initPlayer(as("u1"))).labOpen, true);
  const { lab: seen } = await act("u1", "state");
  assert.ok(Object.values(seen.numbers).every((number) => number.length === 16), "the vault has its four cards");
  const { result: { cards } } = await act("u1", "cards");
  assert.equal(cards.length, 4);
  await act("u1", "market", { do: "sell", mode: "lot", price: 1000, cardId: cards.find(({ worn }) => !worn).id });
  await act("u1", "market", { do: "sell", mode: "bid", price: 1000, hours: 6, cardId: cards.find(({ worn }) => worn).id });
  const { lab: { market } } = await act("u1", "market", { do: "sell", mode: "lot", price: 500, part: "mem", q: 400 });
  assert.equal(market.lots.length, 3);
  for (const lot of market.lots) await act("u2", "market", lot.mode === "bid" ? { do: "bid", id: lot.id, amount: 1000 } : { do: "buy", id: lot.id });
  assert.equal(db.read("labs/u1").vault.uah, 100000000 + 1500 * 0.95);
  assert.equal(cardsOf(db, "u2").length, 5);
  await fns.hourlyPodium();
  assert.deepEqual(db.read("podium/current").entries, []);
});

test("arguments", () => {
  assert.deepEqual(parseArgs(["--nickname", "A b", "--apply"]), { nickname: "A b", apply: true });
  assert.deepEqual(parseArgs(["--nickname", "A"]), { nickname: "A", apply: false });
  for (const args of [[], ["--apply"], ["--nickname"], ["--nickname", ""], ["--nickname", "A", "--force"]]) assert.equal(parseArgs(args), null);
});
