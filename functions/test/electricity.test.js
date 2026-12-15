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

test("card power: CRYP cards use nothing, Blue I/II/III use 10/36/44 kW, Bitc I/II/III 60/75/90 kW", () => {
  const kw = Object.fromEntries(E.GPU_TYPES.map((gpu) => [gpu.id, gpu.kw]));
  assert.deepEqual(kw, {
    starter: 0, rtx3060: 0, rtx4090: 0, "blue-rtx4060": 10, "blue-rtx3070": 36, "blue-rtx4070": 44,
    "bitc-1": 60, "bitc-2": 75, "bitc-3": 90
  });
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

test("auto-pay without enough UAH: the card gives all it has, the rest becomes debt at once", () => {
  const start = player({ cards: ["blue-rtx4070"], cash: 100.37 });
  start.electricity.autoPay = true;
  const state = play(start, T0 + H);
  const bill = state.electricity.bills[0];
  assert.equal(bill.status, "debt");
  assert.equal(bill.paid, 100.37);
  assert.equal(bill.card, 100.37);
  assert.equal(state.electricity.debt, 339.63);
  assert.equal(state.cash, 0);
});

test("auto-pay with an empty card: the whole bill becomes debt, nothing goes below zero", () => {
  const start = player({ cards: ["blue-rtx4070"], cash: 0 });
  start.electricity.autoPay = true;
  const state = play(start, T0 + H);
  assert.equal(state.electricity.bills[0].status, "debt");
  assert.equal(state.electricity.bills[0].card, 0);
  assert.equal(state.electricity.debt, 440);
  assert.equal(state.cash, 0);
});

test("auto-pay records what the card paid; a bill from the balance records 0; old bills keep no such field", () => {
  const start = player({ cards: ["blue-rtx4070"], cash: 1000 });
  start.electricity.autoPay = true;
  let state = play(start, T0 + H);
  assert.equal(state.electricity.bills[0].card, 440);
  state = act(state, "topUpElectricity", { amount: 500 }, state.lastMiningAt + 1000);
  state = play(state, T0 + 2 * H + 60000);
  assert.equal(state.electricity.bills.at(-1).card, 0);
  const old = E.normalizeState({ electricity: { bills: [{ id: "1", hour: T0, kwh: 1, amount: 10, paid: 10, dueAt: T0 + 2 * H, status: "paid" }] } }, T0 + 3 * H);
  assert.equal("card" in old.electricity.bills[0], false);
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

// Stage 2: payments and auto-pay (gameAction types payElectricity / setAutoPay).
let opCounter = 0;
const act = (state, type, payload, nowMs) =>
  E.applyAction(state, { type, payload, opId: "electricity-op-" + (opCounter += 1) }, { nowMs, rates: {}, random: Math.random }).state;

// A player with 360 UAH of debt (hour T0) and an unpaid 360 UAH bill (hour T0+1h), at T0+2h.
function indebted(cash = 1000) {
  let state = play(player({ cards: ["blue-rtx3070"], cash }), T0 + 2 * H);
  return state;
}

test("the debt and the unpaid bill add up to what is owed", () => {
  const state = indebted();
  assert.equal(state.electricity.debt, 360);
  assert.equal(state.electricity.bills.at(-1).status, "unpaid");
  assert.equal(E.electricityOwed(state), 720);
});

test("a partial payment goes to the debt first", () => {
  const state = act(indebted(), "payElectricity", { amount: 100 }, T0 + 2 * H + 1000);
  assert.equal(state.electricity.debt, 260);
  assert.equal(state.electricity.bills.at(-1).paid, 0);
  assert.equal(E.round(state.cash, 2), 900);
});

test("a payment larger than the debt pays the rest of the bill, partly or fully", () => {
  let state = act(indebted(), "payElectricity", { amount: 400 }, T0 + 2 * H + 1000);
  assert.equal(state.electricity.debt, 0);
  assert.equal(state.electricity.bills.at(-1).paid, 40);
  assert.equal(state.electricity.bills.at(-1).status, "unpaid");
  state = act(state, "payElectricity", { amount: 320 }, T0 + 2 * H + 2000);
  assert.equal(state.electricity.bills.at(-1).status, "paid");
  assert.equal(E.electricityOwed(state), 0);
  assert.equal(state.cash, 280);
});

test("a partly paid bill turns only its unpaid rest into debt", () => {
  let state = act(indebted(), "payElectricity", { amount: 400 }, T0 + 2 * H + 1000);
  state = E.settleMining(state, T0 + 3 * H).state;
  const bill = state.electricity.bills.find((item) => item.hour === T0 + H);
  assert.equal(bill.status, "debt");
  assert.equal(state.electricity.debt, 320 + 0, "only the 320 UAH left of the earlier bill; the T0+2h bill is still within its hour");
});

test("all: pays everything owed, or as much as the balance allows", () => {
  let state = act(indebted(), "payElectricity", { all: true }, T0 + 2 * H + 1000);
  assert.equal(E.electricityOwed(state), 0);
  assert.equal(state.cash, 280);
  state = act(indebted(500), "payElectricity", { all: true }, T0 + 2 * H + 1000);
  assert.equal(state.cash, 0);
  assert.equal(E.electricityOwed(state), 220);
});

test("payments are refused when they are invalid", () => {
  const state = indebted(100);
  assert.throws(() => act(state, "payElectricity", { amount: 0 }, T0 + 2 * H + 1000), { code: "invalid-argument" });
  assert.throws(() => act(state, "payElectricity", { amount: 1.234 }, T0 + 2 * H + 1000), { code: "invalid-argument" });
  assert.throws(() => act(state, "payElectricity", { amount: 721 }, T0 + 2 * H + 1000), { code: "invalid-argument" });
  assert.throws(() => act(state, "payElectricity", { amount: 200 }, T0 + 2 * H + 1000), { code: "failed-precondition" });
  const broke = indebted(0);
  assert.throws(() => act(broke, "payElectricity", { all: true }, T0 + 2 * H + 1000), { code: "failed-precondition" });
  const clean = player();
  assert.throws(() => act(clean, "payElectricity", { amount: 10 }, T0 + 1000), { code: "failed-precondition" });
});

test("paying below the cap restarts Blue at once", () => {
  let start = player({ cards: ["blue-rtx4070"], cash: 100 });
  start.electricity.debt = E.DEBT_CAP;
  let state = play(start, T0 + 5 * 60000);
  assert.equal(state.blue, 0);
  state = act(state, "payElectricity", { amount: 0.01 }, state.lastMiningAt + 1000);
  state = play(state, state.lastMiningAt + 5 * 60000);
  assert.ok(state.blue > 0);
});

test("a retried payment with the same opId is applied once", () => {
  const state = indebted();
  const action = { type: "payElectricity", payload: { amount: 100 }, opId: "electricity-retry-1" };
  const once = E.applyAction(state, action, { nowMs: T0 + 2 * H + 1000, rates: {}, random: Math.random }).state;
  const twice = E.applyAction(once, action, { nowMs: T0 + 2 * H + 2000, rates: {}, random: Math.random });
  assert.equal(twice.duplicate, true);
  assert.equal(twice.state.electricity.debt, 260);
});

test("setAutoPay turns auto-pay on and off; the next bills follow it", () => {
  let state = act(player({ cards: ["blue-rtx4070"], cash: 1000 }), "setAutoPay", { on: true }, T0 + 1000);
  assert.equal(state.electricity.autoPay, true);
  state = E.settleMining(play(state, T0 + H), T0 + H).state;
  assert.equal(state.electricity.bills[0].status, "paid");
  state = act(state, "setAutoPay", { on: false }, state.lastMiningAt + 1000);
  state = E.settleMining(play(state, T0 + 2 * H), T0 + 2 * H).state;
  assert.equal(state.electricity.bills.at(-1).status, "unpaid");
  assert.throws(() => act(state, "setAutoPay", { on: "yes" }, T0 + 2 * H + 1000), { code: "invalid-argument" });
});

test("debt: the exchange withholds 20% of a sale; a bill still within its hour costs nothing", () => {
  const sell = (electricity, payload = {}) => {
    const state = player({ cash: 100 });
    state.cryp = 10;
    Object.assign(state.electricity, electricity);
    return E.applyAction(state, { type: "sellCurrency", payload: { currency: "cryp", amount: 10, ...payload }, opId: "sale-000001" },
      { nowMs: T0, rates: { cryp: 3 }, random: Math.random }).state;
  };
  assert.equal(sell({}).cash, 130);
  assert.equal(sell({ debt: 0.01 }).cash, 124);
  assert.equal(sell({ bills: [{ id: "a", hour: T0 - H, kwh: 1, amount: 10, paid: 0, dueAt: T0 + H, status: "unpaid" }] }).cash, 130);
  assert.equal(sell({ bills: [{ id: "a", hour: T0 - 2 * H, kwh: 1, amount: 10, paid: 0, dueAt: T0, status: "unpaid" }] }).cash, 124, "overdue at this very moment");
  assert.throws(() => sell({ debt: 5 }, { debtFeeShown: false }), (error) => error.code === "aborted");
  assert.equal(sell({}, { debtFeeShown: false }).cash, 130);
});

test("buyExtraField needs the UAH card", () => {
  const state = player({ cash: 6000 });
  state.hasExtraField = false;
  const buy = (hasUahCard) => E.applyAction(state, { type: "buyExtraField", opId: "field-000001" }, { nowMs: T0, hasUahCard, random: Math.random });
  assert.throws(() => buy(false), (error) => error.code === "failed-precondition");
  assert.equal(buy(true).state.cash, 1000);
});

// Review fix: a player who took every card off the field still gets the last hour's bill on time. The heartbeat used to
// skip the save when no card was installed, so the bill was issued only at the next action, already overdue (debt at once).
test("heartbeat with no cards installed still issues the bill and turns overdue bills into debt", () => {
  let state = play(player({ cards: ["blue-rtx4070"] }), T0 + 30 * 60000);
  state = E.applyAction(state, { type: "removeGpu", payload: { field: 1, index: 0 }, opId: "remove-card-1" },
    { nowMs: T0 + 30 * 60000 + 1000, random: () => 0.5 }).state;
  assert.equal(E.totalPowerKw(state), 0);

  const billed = E.applyHeartbeat(state, T0 + H + 5 * 60000);
  assert.equal(billed.changed, true, "the new bill must be saved");
  assert.equal(billed.state.electricity.bills.length, 1);
  assert.equal(billed.state.electricity.bills[0].status, "unpaid");
  assert.equal(billed.state.electricity.bills[0].dueAt, T0 + 2 * H);

  const overdue = E.applyHeartbeat(billed.state, T0 + 2 * H + 60000);
  assert.equal(overdue.changed, true, "the bill turning into debt must be saved");
  assert.equal(overdue.state.electricity.bills[0].status, "debt");
  assert.equal(overdue.state.electricity.debt, billed.state.electricity.bills[0].amount);

  // Nothing new to save: no write (protects the free write quota).
  assert.equal(E.applyHeartbeat(overdue.state, T0 + 2 * H + 5 * 60000).changed, false);
});

// Prepayment: the electricity balance (owner's rules 19-27, project doc ELECTRICITY_SYSTEM_DRAFT.md).
test("a top-up pays the debt, then the unpaid bill, and keeps the rest as prepaid", () => {
  const state = act(indebted(), "topUpElectricity", { amount: 1000 }, T0 + 2 * H + 1000);
  assert.equal(state.electricity.debt, 0);
  assert.equal(state.electricity.bills.at(-1).status, "paid");
  assert.equal(state.electricity.prepaid, 280);
  assert.equal(state.cash, 0);
  assert.equal(E.electricityOwed(state), 0);
});

test("a small top-up is a partial payment: nothing is prepaid while something is owed", () => {
  const state = act(indebted(), "topUpElectricity", { amount: 100 }, T0 + 2 * H + 1000);
  assert.equal(state.electricity.debt, 260);
  assert.equal(state.electricity.prepaid, 0);
});

test("top-ups: minimum 0,01 UAH, two decimals, no maximum but not more than the card holds", () => {
  const state = player({ cash: 500 });
  assert.throws(() => act(state, "topUpElectricity", { amount: 0 }, T0 + 1000), { code: "invalid-argument" });
  assert.throws(() => act(state, "topUpElectricity", { amount: 0.001 }, T0 + 1000), { code: "invalid-argument" });
  assert.throws(() => act(state, "topUpElectricity", { amount: 1.234 }, T0 + 1000), { code: "invalid-argument" });
  assert.throws(() => act(state, "topUpElectricity", { amount: 500.01 }, T0 + 1000), { code: "failed-precondition" });
  assert.equal(act(state, "topUpElectricity", { amount: 0.01 }, T0 + 1000).electricity.prepaid, 0.01);
  assert.equal(act(state, "topUpElectricity", { amount: 500 }, T0 + 1000).electricity.prepaid, 500);
});

test("a new bill is taken from the prepaid balance first", () => {
  let state = act(player({ cards: ["blue-rtx4070"], cash: 1000 }), "topUpElectricity", { amount: 1000 }, T0);
  state = play(state, T0 + H);
  const bill = state.electricity.bills.at(-1);
  assert.equal(bill.status, "paid");
  assert.equal(bill.paid, 440);
  assert.equal(state.electricity.prepaid, 560);
  assert.equal(state.cash, 0);
});

test("prepaid short, auto-pay off: the balance is used up and the rest becomes debt at once", () => {
  let state = act(player({ cards: ["blue-rtx4070"], cash: 1000 }), "topUpElectricity", { amount: 100 }, T0);
  state = play(state, T0 + H);
  const bill = state.electricity.bills.at(-1);
  assert.equal(bill.status, "debt");
  assert.equal(bill.paid, 100);
  assert.equal(state.electricity.prepaid, 0);
  assert.equal(state.electricity.debt, 340);
  assert.equal(state.cash, 900, "the UAH card is not touched without auto-pay");
});

test("prepaid short, auto-pay on: the balance is used up and the rest comes from the UAH card", () => {
  let start = player({ cards: ["blue-rtx4070"], cash: 1000 });
  start.electricity.autoPay = true;
  let state = act(start, "topUpElectricity", { amount: 100 }, T0);
  state = play(state, T0 + H);
  assert.equal(state.electricity.bills.at(-1).status, "paid");
  assert.equal(state.electricity.prepaid, 0);
  assert.equal(state.cash, 560);
  assert.equal(state.electricity.debt, 0);
});

test("prepaid short, auto-pay on, card short too: the card gives all it has, the rest becomes debt", () => {
  let start = player({ cards: ["blue-rtx4070"], cash: 150 });
  start.electricity.autoPay = true;
  let state = act(start, "topUpElectricity", { amount: 100 }, T0);
  state = play(state, T0 + H);
  const bill = state.electricity.bills.at(-1);
  assert.equal(bill.status, "debt");
  assert.equal(bill.paid, 150);
  assert.equal(bill.card, 50);
  assert.equal(state.electricity.debt, 290);
  assert.equal(state.cash, 0);
});

test("nothing prepaid, auto-pay off: the usual hour to pay still applies", () => {
  const state = play(player({ cards: ["blue-rtx4070"] }), T0 + H);
  assert.equal(state.electricity.bills.at(-1).status, "unpaid");
  assert.equal(state.electricity.debt, 0);
});

test("prepaid money is not part of the Podium capital and survives normalization", () => {
  const state = act(player({ cash: 1000 }), "topUpElectricity", { amount: 400 }, T0 + 1000);
  assert.equal(E.capitalOf(state, { cryp: 1, blue: 1 }), 600);
  assert.equal(E.normalizeState(JSON.parse(JSON.stringify(state)), T0 + 2000).electricity.prepaid, 400);
  assert.equal(E.normalizeState({}, T0).electricity.prepaid, 0);
});

test("a top-up retried with the same opId is applied once", () => {
  const state = player({ cash: 1000 });
  const action = { type: "topUpElectricity", payload: { amount: 250.55 }, opId: "electricity-topup-retry" };
  const ctx = { nowMs: T0 + 1000, rates: {}, random: Math.random };
  const once = E.applyAction(state, action, ctx).state;
  const again = E.applyAction(once, action, { ...ctx, nowMs: T0 + 2000 });
  assert.equal(again.duplicate, true);
  assert.equal(again.state.electricity.prepaid, 250.55);
  assert.equal(again.state.cash, 749.45);
});

test("an old save without `prepaid` tops up and pays bills like a new one", () => {
  const old = JSON.parse(JSON.stringify(indebted()));
  delete old.electricity.prepaid;
  const state = act(E.normalizeState(old, T0 + 2 * H + 500), "topUpElectricity", { amount: 720.01 }, T0 + 2 * H + 1000);
  assert.equal(state.electricity.debt, 0);
  assert.equal(state.electricity.prepaid, 0.01);
});

test("kopecks: many small top-ups and bills never drift", () => {
  let state = player({ cards: ["blue-rtx4060"], cash: 1000 });
  for (let i = 0; i < 30; i += 1) state = act(state, "topUpElectricity", { amount: 0.1 }, T0 + 1000 + i);
  assert.equal(state.electricity.prepaid, 3);
  assert.equal(state.cash, 997);
  state = play(state, T0 + H + 60000); // a 100 UAH bill: 3 from the balance, 97 debt (auto-pay off)
  assert.equal(state.electricity.prepaid, 0);
  assert.equal(state.electricity.debt, 97);
  assert.equal(state.electricity.bills.at(-1).paid, 3);
});

test("paying the shown amount as a top-up never takes more than confirmed when a new bill arrives first", () => {
  const shown = E.electricityOwed(indebted()); // 720 seen on the screen
  const later = play(indebted(), T0 + 3 * H); // another hour: one more bill, more debt
  assert.ok(E.electricityOwed(later) > shown);
  const cashBefore = later.cash;
  const state = act(later, "topUpElectricity", { amount: shown }, T0 + 3 * H + 1000);
  assert.equal(state.cash, E.roundCash(cashBefore - shown));
  assert.equal(state.electricity.prepaid, 0);
  assert.ok(E.electricityOwed(state) > 0);
});
