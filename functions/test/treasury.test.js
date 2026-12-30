"use strict";
/*
 * Казна гри (lib/treasury.js, lib/treasury-store.js): чисті правила, документ-лічильник і те, що справді потрапляє
 * до казни через справжні обробники з functions/index.js (стенди Firestore — test/support/firestore.js).
 */
const assert = require("node:assert/strict");
const { afterEach, mock, test } = require("node:test");
const treasury = require("../lib/treasury.js");
const treasuryStore = require("../lib/treasury-store.js");
const engine = require("../lib/engine.js");
const { makeFirestore, loadFunctions, fieldValue } = require("./support/firestore.js");

const NOW = Date.UTC(2026, 11, 27, 12, 0, 0);
let clock = NOW;
const setup = () => {
  clock = NOW;
  mock.method(Date, "now", () => clock);
  const db = makeFirestore();
  db.put("market/exchangeRate", { price: 2 });
  db.put("market/blueExchangeRate", { price: 10 });
  return { db, ...loadFunctions(db) };
};
afterEach(() => mock.restoreAll());
const as = (uid, data = {}) => ({ auth: { uid }, data });
const opId = (() => { let n = 0; return () => "treasury-op-" + String(++n).padStart(6, "0"); })();
const vaultOf = (db) => treasury.normalize(db.read("treasury/main"));

// ---- Чисті правила ----

test("раковина збирає лише те, що справді вийшло з гри", () => {
  const sink = treasury.newSink();
  assert.equal(treasury.isEmpty(sink), true);
  treasury.uah(sink, "light", 120.5);
  treasury.uah(sink, "light", 0.5);
  treasury.add(sink, "cardOpen", "cryp", 10000);
  assert.deepEqual(sink.items.light, { n: 2, uah: 121 });
  assert.deepEqual(sink.items.cardOpen, { n: 1, cryp: 10000 });
  assert.deepEqual(treasury.sumOf(sink), { uah: 121, cryp: 10000 });
  assert.equal(treasury.isEmpty(sink), false);
  // Нуль, відʼємне, невідома стаття й невідома валюта нічого не роблять: облік не має ламати дію гравця.
  const quiet = treasury.newSink();
  treasury.uah(quiet, "light", 0);
  treasury.uah(quiet, "light", -50);
  treasury.uah(quiet, "нема такої статті", 100);
  treasury.add(quiet, "light", "coin:m3", 100);
  treasury.uah(quiet, "light", NaN);
  assert.equal(treasury.isEmpty(quiet), true);
  // Викликати з null теж можна: так працює кожна чиста функція, коли казни ніхто не рахує.
  assert.doesNotThrow(() => treasury.uah(null, "light", 10));
});

test("документ казни читається з будь-якого сміття, а консоль бачить статті від найбільшої", () => {
  const empty = treasury.normalize(null);
  assert.deepEqual(empty.totals, { uah: 0, cryp: 0, blue: 0, bitc: 0 });
  assert.equal(empty.operations, 0);
  assert.equal(empty.last, null);
  const value = treasury.publicTreasury({
    sources: {
      light: { uah: 1000, n: 10 },
      shop: { uah: 7500, n: 3 },
      debtFee: { uah: 250, n: 2 },
      transferFee: { uah: 250, n: 1 },
      cardOpen: { cryp: 10000, n: 1 },
      нема: { uah: 999999 } // невідома стаття не потрапляє ні в підсумок, ні в таблицю
    },
    last: { at: NOW, source: "shop", currency: "uah", amount: 2500 },
    updatedAt: NOW
  }, { capital: 9000 });
  assert.deepEqual(value.totals, { uah: 9000, cryp: 10000, blue: 0, bitc: 0 });
  assert.equal(value.operations, 17);
  assert.deepEqual(value.rows.map((row) => row.id), ["shop", "light", "debtFee", "transferFee", "cardOpen"]);
  assert.deepEqual(value.groups.map((group) => [group.id, group.uah]), [["light", 1000], ["fee", 250], ["penalty", 250], ["shop", 7500]]);
  assert.deepEqual([value.inGame, value.share], [9000, 50]);
  assert.deepEqual(value.last, { at: NOW, source: "shop", currency: "uah", amount: 2500 });
});

test("казна пишеться лише приростами: жодного читання й жодного запису, коли нічого не вийшло", async () => {
  const db = makeFirestore();
  const store = treasuryStore.storeFor(db, fieldValue());
  const sink = treasury.add(treasury.uah(treasury.newSink(), "light", 40), "cardOpen", "bitc", 20);
  const patch = store.patchOf(sink, NOW);
  assert.deepEqual(patch.totals.uah, { __increment: 40 });
  assert.deepEqual(patch.sources.light, { n: { __increment: 1 }, uah: { __increment: 40 } });
  assert.deepEqual(patch.last, { at: NOW, source: "cardOpen", currency: "bitc", amount: 20 });
  // Двічі поспіль: лічильники складаються, а не перезаписуються.
  await store.drop(sink, NOW);
  await store.drop(sink, NOW);
  const stored = await store.read();
  assert.deepEqual(stored.totals, { uah: 80, cryp: 0, blue: 0, bitc: 40 });
  assert.equal(stored.sources.light.n, 2);
  // Порожня раковина не пише нічого.
  db.writeCount.value = 0;
  assert.equal(await store.drop(treasury.newSink()), false);
  assert.equal(db.writeCount.value, 0);
});

// ---- Через справжні обробники ----

test("магазин ферми: покупка відеокарти йде в казну, повтор тієї самої операції — ні", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  assert.equal(db.read("treasury/main"), undefined, "поки нічого не куплено, документа казни немає");
  const op = opId();
  await fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "starter" }, opId: op }));
  const after = vaultOf(db);
  assert.deepEqual(after.sources.shop, { n: 1, uah: 250, cryp: 0, blue: 0, bitc: 0 });
  assert.equal(after.totals.uah, 250);
  assert.deepEqual(after.last, { at: NOW, source: "shop", currency: "uah", amount: 250 });
  // Той самий opId: гра нічого не змінює — і казна теж.
  await fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "starter" }, opId: op }));
  assert.equal(vaultOf(db).sources.shop.uah, 250);
  // Відмовлена покупка (не вистачає грошей) не рахується.
  await assert.rejects(fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "rtx4090" }, opId: opId() })));
  assert.equal(vaultOf(db).sources.shop.uah, 250);
  assert.equal(vaultOf(db).sources.shop.n, 1);
});

test("електроенергія: і автосписання по рахунку, і оплата руками потрапляють у казну рівно один раз", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  // Гравець із картою Blue на полі (10 кВт), увімкненим автосписанням і грошима на картці.
  const saved = db.read("players/u1");
  const card = { id: "blue-rtx4060", name: "RTX 4060", icon: "▰", rate: 0.015, currency: "blue", cost: 2400 };
  db.put("players/u1", {
    ...saved, cash: 5000, hasExtraField: true,
    slots: [card, ...Array(15).fill(null)],
    electricity: { ...saved.electricity, autoPay: true, since: NOW - 3600000, meterHour: NOW - 3600000, meterKwMs: 0 }
  });
  clock = NOW + 3600000; // ціла година майнінгу: 10 кВт·год = 100 ₴
  await fns.heartbeat(as("u1", { client: 2 }));
  const paid = vaultOf(db);
  assert.ok(paid.sources.light.uah > 0, "рахунок закрився й оплатився з картки");
  assert.equal(paid.sources.light.uah, engine.roundCash(5000 - db.read("players/u1").cash));
  // Повторний heartbeat у тій самій годині нічого не доплачує: у казні лишається та сама сума.
  clock += 60000;
  await fns.heartbeat(as("u1", { client: 2 }));
  assert.equal(vaultOf(db).sources.light.uah, paid.sources.light.uah);
  // Борг, сплачений руками, теж іде в казну — і нічого, крім нього.
  const before = vaultOf(db).sources.light.uah;
  const now = db.read("players/u1");
  db.put("players/u1", { ...now, cash: 1000, electricity: { ...now.electricity, debt: 300 } });
  await fns.gameAction(as("u1", { type: "payElectricity", payload: { amount: 120 }, opId: opId() }));
  assert.equal(vaultOf(db).sources.light.uah, engine.roundCash(before + 120));
  assert.equal(db.read("players/u1").electricity.debt, 180);
});

test("передоплата світла рахується тоді, коли нею платять рахунок, а не коли її внесли", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  const saved = db.read("players/u1");
  db.put("players/u1", { ...saved, cash: 5000, electricity: { ...saved.electricity, debt: 100 } });
  // 400 ₴: сотня гасить борг (це вже вийшло з гри), 300 лишаються на балансі світла.
  await fns.gameAction(as("u1", { type: "topUpElectricity", payload: { amount: 400 }, opId: opId() }));
  assert.equal(vaultOf(db).sources.light.uah, 100);
  assert.equal(db.read("players/u1").electricity.prepaid, 300);
});

test("штраф за борг: біржа утримує 20 %, і вони йдуть у казну окремою статтею", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  const saved = db.read("players/u1");
  db.put("players/u1", { ...saved, cryp: 100, electricity: { ...saved.electricity, debt: 500 } });
  const sold = await fns.gameAction(as("u1", { type: "sellCurrency", payload: { currency: "cryp", amount: 50 }, opId: opId() }));
  const gross = 50 * 2;
  assert.equal(sold.state.cash, engine.roundCash(saved.cash + gross * 0.8));
  const after = vaultOf(db);
  assert.equal(after.sources.debtFee.uah, engine.roundCash(gross * 0.2));
  assert.equal(after.sources.light.uah, 0, "штраф не плутається з оплатою світла");
});

test("відкриття платної картки виводить із гри саму криптовалюту, а не гривні", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  db.put("players/u1", { ...db.read("players/u1"), cryp: 15000 });
  await fns.openBankAccount(as("u1", { currency: "uah" })); // безкоштовна: у казні нічого
  assert.equal(db.read("treasury/main"), undefined);
  await fns.openBankAccount(as("u1", { currency: "cryp" }));
  const after = vaultOf(db);
  assert.deepEqual([after.totals.uah, after.totals.cryp], [0, 10000]);
  assert.equal(after.sources.cardOpen.n, 1);
});

test("комісія переказу виходить із гри аж тоді, коли переказ справді відбувся", async () => {
  const { db, exports: fns } = setup();
  for (const uid of ["u1", "u2"]) {
    await fns.initPlayer(as(uid, { name: uid }));
    db.put("players/" + uid, { ...db.read("players/" + uid), cash: 200000 });
    await fns.openBankAccount(as(uid, { currency: "uah" }));
  }
  const cardNumber = db.read("bankAccounts/u2_uah").cardNumber;
  const call = (uid, action, data = {}) => fns.bankTransfer(as(uid, { action, ...data }));
  // 60 000 ₴ за добового ліміту 50 000: комісія 5 % з перевищення, тобто 500 ₴.
  const input = { currency: "uah", amount: 60000, cardNumber };
  const quoted = await call("u1", "quote", input);
  assert.equal(quoted.fee, 500);
  const created = await call("u1", "create", { ...input, fee: quoted.fee, opId: opId() });
  assert.equal(db.read("treasury/main"), undefined, "переказ ще висить 10 с: комісія поки нікуди не поділась");
  clock += 10000;
  await call("u1", "complete", { id: created.id });
  assert.equal(vaultOf(db).sources.transferFee.uah, 500);
  // Скасований переказ не забирає нічого.
  const second = await call("u1", "create", { ...input, amount: 20000, fee: (await call("u1", "quote", { ...input, amount: 20000 })).fee, opId: opId() });
  await call("u1", "cancel", { id: second.id });
  assert.equal(vaultOf(db).sources.transferFee.uah, 500);
  assert.equal(vaultOf(db).sources.transferFee.n, 1);
});

test("консоль адміністратора показує казну, і тільки адміністраторові", async () => {
  const { db, exports: fns } = setup();
  await fns.initPlayer(as("u1"));
  await fns.gameAction(as("u1", { type: "buyGpu", payload: { gpuId: "starter" }, opId: opId() }));
  await assert.rejects(fns.adminAction(as("u1", { payload: { do: "treasury" } })), (error) => {
    assert.equal(error.code, "permission-denied");
    return true;
  });
  db.put("adminConfig/main", { admins: ["u1"], banned: [] });
  clock += 120000; // кеш adminConfig/main живе хвилину (lib/admin.js, CONFIG_CACHE_MS)
  const answer = await fns.adminAction(as("u1", { payload: { do: "treasury" } }));
  assert.equal(answer.treasury.totals.uah, 250);
  assert.deepEqual(answer.treasury.rows.map((row) => [row.id, row.uah]), [["shop", 250]]);
  assert.ok(answer.treasury.inGame > 0, "консоль бачить і скільки грошей лишилось у гравців");
  assert.ok(answer.treasury.share > 0 && answer.treasury.share < 100);
});

// ---- Лабораторія й Аукціон ----

test("лабораторія: закупівлі йдуть у казну повністю, а зі світла — все, крім частки Фонду", () => {
  const labEngine = require("../lib/lab-engine.js");
  const labRules = require("../lib/lab-rules.js");
  const sink = treasury.newSink();
  const state = { ...engine.newState(NOW), cash: 100000, hasThirdField: true };
  const value = labEngine.newLab(NOW, () => 50);
  value.vault.uah = 100000;
  // Чип купується за гривні зі Сховища: вони виходять із гри.
  const done = labEngine.applyLabAction({ lab: value, state }, { type: "buyChip", payload: { chip: "cryp" }, opId: "treasury-lab-01" }, { nowMs: NOW, randomInt: () => 50, newId: () => "x", sink });
  assert.deepEqual([done.lab.vault.uah, done.state.cash], [100000 - labRules.PRICES.chips.cryp, 100000]);
  assert.equal(sink.items.labShop.uah, labRules.PRICES.chips.cryp);
  // Світло: Фонд лабораторії лишає собі 30 %, решта виходить із гри.
  const lit = treasury.newSink();
  const withBill = labEngine.normalizeLab({
    ...value, settledAt: NOW, vault: { ...value.vault, uah: 10000 },
    electricity: { ...value.electricity, autoPay: true, meterHour: NOW - labRules.HOUR_MS, meterKwMs: 10 * labRules.HOUR_MS }
  });
  const settled = labEngine.settleLab(withBill, { seenAt: NOW, nowMs: NOW + labRules.HOUR_MS, sink: lit });
  const paid = engine.roundCash(10000 - settled.vault.uah);
  assert.ok(paid > 0, "рахунок за світло закрився й оплатився зі Сховища");
  assert.equal(lit.items.labLight.uah, engine.roundCash(paid * (1 - labRules.FUND_RATE)));
  assert.equal(settled.fund, engine.roundCash(paid * labRules.FUND_RATE), "частка Фонду лишається в грі");
});

test("Аукціон: комісія продавця потрапляє в казну і при купівлі, і коли впав молоток", () => {
  const market = require("../lib/lab-market.js");
  const labEngine = require("../lib/lab-engine.js");
  const seller = labEngine.newLab(NOW, () => 50);
  seller.parts.mem["400"] = 1;
  const ctx = { nowMs: NOW, newId: (() => { let n = 0; return () => "lot-" + (++n); })(), design: null };
  // Продавець виставляє деталь за 100 000 ₴, інший гравець її купує.
  const listed = market.trade({ board: market.normalizeBoard(null), lab: seller, uid: "u1", nick: "ANN" }, { do: "sell", mode: "lot", price: 100000, part: "mem", q: 400 }, { ...ctx, sink: treasury.newSink() });
  const buyer = labEngine.newLab(NOW, () => 50);
  buyer.vault.uah = 200000;
  const sink = treasury.newSink();
  market.trade({ board: listed.board, lab: buyer, uid: "u2", nick: "BOB" }, { do: "buy", id: listed.board.lots[0].id }, { ...ctx, sink });
  assert.equal(sink.items.auctionFee.uah, market.feeOf(100000));
  // Торги, час яких вийшов: комісія теж виходить із гри, коли hammer падає.
  const bidding = market.trade({ board: market.normalizeBoard(null), lab: seller, uid: "u1", nick: "ANN" }, { do: "sell", mode: "bid", price: 1000, hours: 6, part: "mem", q: 400 }, { ...ctx, sink: treasury.newSink() });
  const bid = market.trade({ board: bidding.board, lab: buyer, uid: "u2", nick: "BOB" }, { do: "bid", id: bidding.board.lots[0].id, amount: 60000 }, { ...ctx, sink: treasury.newSink() });
  const hammer = treasury.newSink();
  market.settleBoard(bid.board, { ...ctx, nowMs: NOW + 7 * 3600000, sink: hammer });
  assert.equal(hammer.items.auctionFee.uah, market.feeOf(60000));
});

// ---- Сторінка консолі ----

test("консоль і її скрипт не розходяться: кожна вкладка має свій розділ, кожен $(\"id\") — свій елемент", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "..", "..");
  const html = fs.readFileSync(path.join(root, "admin.html"), "utf8");
  const script = fs.readFileSync(path.join(root, "admin.js"), "utf8");
  // Елементи сторінки плюс ті, які сам скрипт малює у вікні підтвердження (id="..." у його рядках).
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map(([, id]) => id).concat([...script.matchAll(/id="([^"]+)"/g)].map(([, id]) => id)));
  for (const [, id] of script.matchAll(/\$\("([^"]+)"\)/g)) assert.ok(ids.has(id), `admin.js шукає #${id}, а в admin.html такого немає`);
  const tabs = [...html.matchAll(/data-tab="([^"]+)"/g)].map(([, name]) => name);
  assert.ok(tabs.includes("treasury"), "у консолі є вкладка Казни");
  for (const name of tabs) assert.ok(ids.has("tab-" + name), `вкладка ${name} не має розділу #tab-${name}`);
  // Казна лише читається: консоль не має жодної дії, яка щось із нею робить.
  assert.ok(!/do: "treasury", /.test(script), "консоль не надсилає казні жодних параметрів");
  assert.equal(treasury.SOURCE_IDS.length, Object.keys(treasury.SOURCES).length);
});
