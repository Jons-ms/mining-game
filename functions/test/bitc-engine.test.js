"use strict";
/* Bitc in the game engine: access, the third field, card placement, mining, electricity, the sale and the Podium. */
const assert = require("node:assert/strict");
const test = require("node:test");
const E = require("../lib/engine.js");
const M = require("../lib/bitc-market.js");

const T0 = 1_700_000_000_000;
let opCounter = 0;
const act = (type, payload = {}) => ({ type, payload, opId: "bitc-op-" + String(++opCounter).padStart(8, "0") });
const ctxAt = (nowMs, bitc = null) => ({ nowMs, rates: {}, hasUahCard: true, random: () => 0.5, bitc });
const run = (state, type, payload, nowMs = T0, bitc = null) => E.applyAction(state, act(type, payload), ctxAt(nowMs, bitc)).state;
const market = (extra = {}) => ({ market: { n: 0, nAt: T0, s: 0, rate: 0, noise: { minute: 1, slow: 0, fast: 0 }, ...extra } });

// A player with every cell of the second field open and lots of money.
function richPlayer(extra = {}) {
  const state = E.newState(T0);
  state.cash = 2_000_000;
  state.hasExtraField = true;
  state.extraUnlockedSlots = state.extraUnlockedSlots.map(() => true);
  return Object.assign(state, extra);
}
const bitcCard = (id = "bitc-1") => {
  const type = E.GPU_TYPES.find((gpu) => gpu.id === id);
  return { id, name: type.name, icon: "▰", rate: type.rate, currency: "bitc", cost: type.price };
};

test("catalog: Bitc I/II/III cost 40 000/70 000/110 000, mine 4/5/6 Bitc per hour, use 60/75/90 kW", () => {
  const rows = E.GPU_TYPES.filter((gpu) => gpu.currency === "bitc").map((gpu) => [gpu.id, gpu.price, Math.round(gpu.rate * 3600 * 1e9) / 1e9, gpu.kw]);
  assert.deepEqual(rows, [["bitc-1", 40000, 4, 60], ["bitc-2", 70000, 5, 75], ["bitc-3", 110000, 6, 90]]);
});

test("the third field: 300 000 UAH, only after every cell of the second field; 8 closed cells of 100 000", () => {
  const partial = E.newState(T0);
  partial.cash = 1_000_000;
  partial.hasExtraField = true;
  assert.throws(() => run(partial, "buyThirdField"), /всі клітинки другого поля|усі клітинки другого поля/);
  const state = run(richPlayer(), "buyThirdField");
  assert.equal(state.hasThirdField, true);
  assert.equal(state.cash, 1_700_000);
  assert.deepEqual(state.thirdUnlockedSlots, Array(8).fill(false));
  assert.equal(state.thirdSlots.length, 8);
  assert.throws(() => run(state, "buyThirdField"), /вже придбано/);
  const cell = run(state, "buyThirdCell", { index: 7 });
  assert.equal(cell.cash, 1_600_000);
  assert.equal(cell.thirdUnlockedSlots[7], true);
  assert.throws(() => run(cell, "buyThirdCell", { index: 7 }), /не можна придбати/);
  assert.throws(() => run(cell, "buyThirdCell", { index: 8 }), /Невірна клітинка/);
  assert.equal(E.bitcUnlocked(cell), true);
});

test("Bitc cards are sold only once Bitc is open", () => {
  assert.throws(() => run(richPlayer(), "buyGpu", { gpuId: "bitc-1" }), /Bitc відкриваються/);
  const state = run(richPlayer({ hasThirdField: true }), "buyGpu", { gpuId: "bitc-3" });
  assert.equal(state.inventory[0].currency, "bitc");
  assert.equal(state.cash, 2_000_000 - 110000);
});

test("Bitc cards go only on the third field and only on an open cell; other cards may go there too", () => {
  let state = richPlayer({ hasThirdField: true });
  state.thirdUnlockedSlots[0] = true;
  state.inventory.push({ inventoryId: "b1", ...bitcCard() }, { inventoryId: "c1", id: "rtx4090", name: "RTX 4090", icon: "▰", rate: 0.15, currency: "cryp", cost: 1200 });
  assert.throws(() => run(state, "installGpu", { field: 0, index: 0, inventoryId: "b1" }), /лише на третє поле/);
  assert.throws(() => run(state, "installGpu", { field: 1, index: 0, inventoryId: "b1" }), /лише на третє поле/);
  assert.throws(() => run(state, "installGpu", { field: 2, index: 1, inventoryId: "b1" }), /заблокована/);
  // Installing a Bitc card changes D: the shared market must come with it.
  assert.throws(() => run(state, "installGpu", { field: 2, index: 0, inventoryId: "b1" }), /Курс Bitc/);
  const bitc = market();
  state = run(state, "installGpu", { field: 2, index: 0, inventoryId: "b1" }, T0, bitc);
  assert.equal(state.thirdSlots[0].id, "bitc-1");
  assert.equal(bitc.market.rate, 4, "D gets the card's 4 Bitc/h");
  state.thirdUnlockedSlots[1] = true;
  state = run(state, "installGpu", { field: 2, index: 1, inventoryId: "c1" }, T0, market());
  assert.equal(state.thirdSlots[1].id, "rtx4090");
  const removed = market({ rate: 4 });
  state = run(state, "removeGpu", { field: 2, index: 0 }, T0, removed);
  assert.equal(removed.market.rate, 0, "taking the card off takes its rate out of D");
});

test("mining: Bitc goes to the balance (S counts it at the next hourly count); Bitc cards consume power", () => {
  const state = richPlayer({ hasThirdField: true, lastMiningAt: T0 });
  state.thirdSlots[0] = bitcCard("bitc-3");
  const { state: after, credited } = E.settleMining(state, T0 + 60_000);
  assert.equal(credited.bitc, E.roundCoin(6 / 60));
  assert.equal(after.bitc, credited.bitc);
  assert.equal(after.electricity.meterKwMs, 90 * 60_000);
});

test("at the debt cap Bitc cards stop like Blue cards", () => {
  const state = richPlayer({ hasThirdField: true, lastMiningAt: T0 });
  state.thirdSlots[0] = bitcCard();
  state.electricity.debt = E.DEBT_CAP;
  const { state: after } = E.settleMining(state, T0 + 60_000);
  assert.equal(after.bitc, 0);
  assert.equal(after.electricity.meterKwMs, 0);
});

test("an action that changes neither N, S nor D leaves the market unchanged and says so", () => {
  const state = richPlayer({ hasThirdField: true, bitc: 3 });
  state.thirdUnlockedSlots[0] = true;
  state.inventory.push({ inventoryId: "c1", id: "rtx4090", name: "RTX 4090", icon: "▰", rate: 0.15, currency: "cryp", cost: 1200 });
  const bitc = market({ s: 10, rate: 4 });
  run(state, "installGpu", { field: 2, index: 0, inventoryId: "c1" }, T0, bitc);
  assert.equal(bitc.changed, false);
  assert.deepEqual([bitc.market.s, bitc.market.rate], [10, 4]);
});

test("sale: along the curve, at most 20 per sale ('all' sells up to 20), 20 % withheld during a debt", () => {
  const state = richPlayer({ hasThirdField: true, bitc: 250, cash: 0 });
  const bitc = market({ s: 200, rate: 40 });
  assert.throws(() => run(state, "sellCurrency", { currency: "bitc", amount: 20.01 }, T0, market({ s: 200 })), /не більше 20 Bitc/);
  const expected = M.sell({ ...bitc.market }, 20);
  const after = run(state, "sellCurrency", { currency: "bitc", all: true }, T0, bitc);
  assert.equal(after.bitc, 230);
  assert.equal(after.cash, E.roundCash(expected.gross));
  assert.equal(bitc.market.s, 180, "200 - 20 sold");
  assert.equal(bitc.changed, true);
  assert.equal(bitc.market.n, 20);
  assert.ok(after.cash < 20 * M.priceOf({ ...bitc.market, n: 0, s: 200 }), "the price falls during the sale");

  const indebted = richPlayer({ hasThirdField: true, bitc: 10, cash: 0 });
  indebted.electricity.debt = 5;
  const debtMarket = market({ s: 10, rate: 40 });
  const gross = E.roundCash(M.sell({ ...debtMarket.market }, 10).gross);
  const sold = run(indebted, "sellCurrency", { currency: "bitc", amount: 10 }, T0, debtMarket);
  assert.equal(sold.cash, E.roundCash(gross - E.roundCash(gross * 0.2)));
  assert.throws(() => run(indebted, "sellCurrency", { currency: "bitc", amount: 10, debtFeeShown: false }, T0, market({ s: 10 })), /утримує 20%/);
  assert.throws(() => run(indebted, "sellCurrency", { currency: "bitc", amount: 10 }), /Курс Bitc ще не завантажився/);
});

test("the shared market is read only by a Bitc sale or a change of the cards on the third field", () => {
  const third = richPlayer({ hasThirdField: true, bitc: 5 });
  assert.equal(E.needsBitcMarket(E.newState(T0), act("buyGpu", { gpuId: "starter" })), false);
  assert.equal(E.needsBitcMarket(E.newState(T0), act("sellCurrency", { currency: "bitc" })), true);
  assert.equal(E.needsBitcMarket(third, act("sellCurrency", { currency: "cryp" })), false);
  assert.equal(E.needsBitcMarket(third, act("setAutoPay", { on: true })), false);
  assert.equal(E.needsBitcMarket(third, act("buyGpu", { gpuId: "bitc-1" })), false);
  assert.equal(E.needsBitcMarket(third, act("removeGpu", { field: 0, index: 0 })), false);
  for (const type of ["installGpu", "removeGpu", "sellGpu"]) assert.equal(E.needsBitcMarket(third, act(type, { field: 2, index: 0 })), true, type);
});

test("Podium: Bitc counts at 1000 UAH", () => {
  const rows = E.buildPodium([{ uid: "a", state: { playerName: "A", cash: 10, cryp: 0, blue: 0, bitc: 2.5 } }], { cryp: 1, blue: 1 });
  assert.equal(rows[0].totalCapital, 2510);
});

test("an old save gets the Bitc fields with nothing in them", () => {
  const state = E.normalizeState({ cash: 5, slots: [] }, T0);
  assert.equal(state.bitc, 0);
  assert.equal(state.hasThirdField, false);
  assert.equal(state.thirdSlots.length, 8);
});
