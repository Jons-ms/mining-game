"use strict";
/* Electricity system, stage 1: meter, hourly bills, debt, auto-pay, debt cap (functions/lib/engine.js). */
const assert = require("node:assert/strict");
const test = require("node:test");
const E = require("../lib/engine.js");

const H = E.HOUR_MS;
const T0 = 1765000000000 - (1765000000000 % H) + 5 * H; // a clock hour start

function card(id) {
  const type = E.GPU_TYPES.find((gpu) => gpu.id === id);
  return { id: type.id, name: type.name, icon: type.icon, rate: type.rate, currency: type.currency, cost: type.price };
}

function player({ cards = [], cash = 100000, now = T0 } = {}) {
  const state = E.newState(now);
  state.cash = cash;
  state.hasExtraField = true;
  cards.forEach((id, index) => { state.extraSlots[index] = card(id); });
  return state;
}

// Heartbeats every `stepMs` from the state's lastMiningAt up to `toMs`, like an open game.
function play(state, toMs, stepMs = 60000) {
  let current = state;
  for (let at = current.lastMiningAt + stepMs; at <= toMs; at += stepMs) current = E.settleMining(current, at).state;
  return current;
}

test("card power: CRYP cards use nothing, Blue I/II/III use 10/36/44 kW", () => {
  const kw = Object.fromEntries(E.GPU_TYPES.map((gpu) => [gpu.id, gpu.kw]));
  assert.deepEqual(kw, { starter: 0, rtx3060: 0, rtx4090: 0, "blue-rtx4060": 10, "blue-rtx3070": 36, "blue-rtx4070": 44 });
  assert.equal(E.ELECTRICITY_PRICE, 10);
  assert.equal(E.DEBT_CAP, 50000);
});

test("CRYP cards never produce a bill", () => {
  const state = play(player({ cards: ["rtx4090", "rtx4090"] }), T0 + 3 * H);
  assert.equal(state.electricity.meterKwMs, 0);
  assert.deepEqual(state.electricity.bills, []);
  assert.equal(state.electricity.debt, 0);
});

test("one hour of Blue III: 44 kWh, a bill of 440 UAH at the next clock hour, due one hour later", () => {
  let state = play(player({ cards: ["blue-rtx4070"] }), T0 + H);
  const bills = state.electricity.bills;
  assert.equal(bills.length, 1);
  assert.equal(bills[0].hour, T0);
  assert.equal(bills[0].kwh, 44);
  assert.equal(bills[0].amount, 440);
  assert.equal(bills[0].status, "unpaid");
  assert.equal(bills[0].dueAt, T0 + 2 * H);
  assert.equal(state.cash, 100000, "manual payment: nothing is taken without the player");
  // Blue was mined for the whole hour as before.
  assert.ok(Math.abs(state.blue - 0.08 * 3600) < 1e-6);
});

test("mining time is cut at the clock hour: each hour gets its own kWh", () => {
  // Starts 30 min into the hour and mines for one hour: half an hour in each clock hour.
  let state = play(player({ cards: ["blue-rtx4060"], now: T0 + H / 2 }), T0 + H + H / 2);
  assert.equal(state.electricity.bills.length, 1);
  assert.equal(state.electricity.bills[0].kwh, 5);
  assert.equal(state.electricity.bills[0].amount, 50);
  assert.equal(E.kwhOf(state.electricity.meterKwMs), 5);
});

test("a bill not paid before the next bill becomes debt, without any extra penalty", () => {
  let state = play(player({ cards: ["blue-rtx3070"] }), T0 + H);
  state = E.settleMining(state, T0 + 2 * H).state;
  const bill = state.electricity.bills.find((item) => item.hour === T0);
  assert.equal(bill.status, "debt");
  assert.equal(state.electricity.debt, 360);
});

test("auto-pay: paid at once when the UAH balance covers the bill", () => {
  const start = player({ cards: ["blue-rtx4070"], cash: 1000 });
  start.electricity.autoPay = true;
  const state = play(start, T0 + H);
  assert.equal(state.electricity.bills[0].status, "paid");
  assert.equal(state.electricity.bills[0].paid, 440);
  assert.equal(state.cash, 560);
  assert.equal(state.electricity.debt, 0);
});

test("auto-pay without enough UAH: the bill becomes debt at once and the balance is untouched", () => {
  const start = player({ cards: ["blue-rtx4070"], cash: 100 });
  start.electricity.autoPay = true;
  const state = play(start, T0 + H);
  assert.equal(state.electricity.bills[0].status, "debt");
  assert.equal(state.electricity.debt, 440);
  assert.equal(state.cash, 100);
});

test("background mining is billed, and only those 60 s: away for hours gives one small bill", () => {
  // The player leaves right after a heartbeat at T0 and comes back 5 hours later.
  const state = E.settleMining(player({ cards: ["blue-rtx4070"] }), T0 + 5 * H).state;
  const bills = state.electricity.bills;
  assert.equal(bills.length, 1);
  assert.equal(bills[0].kwh, E.round(44 * 60 / 3600, 6));
  assert.equal(bills[0].amount, 7.33);
  assert.equal(bills[0].status, "debt", "issued at T0+1h and due at T0+2h, both while the player was away");
  assert.equal(state.electricity.meterHour, T0 + 5 * H);
});

test("cards in the inventory use no power", () => {
  const start = player();
  start.inventory.push({ ...card("blue-rtx4070"), inventoryId: "inv-1" });
  const state = play(start, T0 + 2 * H);
  assert.deepEqual(state.electricity.bills, []);
});

test("at the debt cap Blue stops mining and consuming; CRYP keeps mining", () => {
  const start = player({ cards: ["blue-rtx4070", "rtx4090"] });
  start.electricity.debt = E.DEBT_CAP;
  const state = play(start, T0 + 30 * 60000);
  assert.equal(state.blue, 0);
  assert.equal(state.electricity.meterKwMs, 0);
  assert.ok(Math.abs(state.cryp - 0.15 * 1800) < 1e-6);
  assert.equal(E.blueStopped(state), true);
});

test("below the cap Blue keeps mining during debt", () => {
  const start = player({ cards: ["blue-rtx4070"] });
  start.electricity.debt = E.DEBT_CAP - 0.01;
  const state = play(start, T0 + 10 * 60000);
  assert.ok(state.blue > 0);
  assert.ok(state.electricity.meterKwMs > 0);
});

test("a player saved before the release gets no bill for the past, not even for the background seconds", () => {
  const legacy = JSON.parse(JSON.stringify(player({ cards: ["blue-rtx4070"] })));
  delete legacy.electricity;
  legacy.lastMiningAt = T0 - 10 * H + 30000;
  let state = E.settleMining(E.normalizeState(legacy, T0), T0).state;
  assert.deepEqual(state.electricity.bills, []);
  assert.equal(state.electricity.debt, 0);
  assert.ok(state.blue > 0, "the background Blue is still credited as before");
  // From now on the player is metered normally.
  state = play(state, T0 + H);
  assert.equal(state.electricity.bills.length, 1);
  assert.equal(state.electricity.bills[0].amount, 440);
});

test("electricity survives a save/load round trip", () => {
  const state = play(player({ cards: ["blue-rtx4070"] }), T0 + H + 5 * 60000);
  const loaded = E.normalizeState(JSON.parse(JSON.stringify(state)), T0 + 2 * H);
  assert.deepEqual(loaded.electricity, state.electricity);
});

test("the bill history keeps at most MAX_BILLS entries", () => {
  const state = play(player({ cards: ["blue-rtx4060"] }), T0 + (E.MAX_BILLS + 6) * H);
  assert.equal(state.electricity.bills.length, E.MAX_BILLS);
  assert.equal(state.electricity.debt, E.round((E.MAX_BILLS + 5) * 100, 2));
});
