"use strict";
/* Laboratory engine (functions/lib/lab-engine.js): time, light, debt, actions and what the browser sees. */
const assert = require("node:assert/strict");
const test = require("node:test");
const R = require("../lib/lab-rules.js");
const L = require("../lib/lab-engine.js");
const { newState } = require("../lib/engine.js");

const H = 3600000;
const M = 60000;
const DAY = Date.UTC(2026, 11, 22);
const clock = (hours, minutes = 0) => DAY + hours * H + minutes * M; // whole hours, like Kyiv's
const near = (actual, expected, tolerance = 1e-6) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

let ids = 0;
const opId = () => "op-test-" + (ids += 1);
const cardOf = (over = {}) => ({ id: "c" + (ids += 1), chip: "bitc", parts: [0, 0, 0, 0, 0], limitMs: 1000 * H, workedMs: 0, worn: false, madeAt: 1, ...over });

// A laboratory with the given cards on server 1, settled at `at`.
function labWith(cards = [], { at = clock(14), ...over } = {}) {
  const lab = L.normalizeLab({ openedAt: at, settledAt: at, secret: Object.fromEntries(R.MACHINES.map((id) => [id, [70, 30, 90]])), ...over });
  cards.forEach((card, slot) => { lab.field[card.id] = card; lab.servers[0].slots[slot] = card.id; });
  return lab;
}

const player = (over = {}) => ({ ...newState(clock(14)), cash: 10000000, hasThirdField: true, hasLab: true, ...over });

// What the Fund has from the light: without the 20 % of the Bitc that were mined (1000 UAH each).
const ofLight = (lab) => Math.round((lab.fund - lab.vault.bitc * 200) * 100) / 100;

// Applies one action and returns everything it gave.
function act(world, type, payload = {}, ctx = {}) {
  const at = ctx.nowMs || world.lab && world.lab.settledAt || clock(14);
  return L.applyLabAction(world, { type, payload, opId: ctx.opId || opId() }, { nowMs: at, randomInt: (min) => min, newId: () => "card-" + (ids += 1), ...ctx });
}
const refuses = (run, pattern) => assert.throws(run, (error) => error.constructor.name === "GameError" && pattern.test(error.message));

// ---- Time and bills: the examples of docs/lab/PLAN.md ----

const FIRM_FULL = [0, 0, 0, 0, 400];
const bills = (lab) => lab.electricity.bills.map((bill) => [new Date(bill.hour).getUTCHours(), bill.amount, bill.status, new Date(bill.dueAt).getUTCHours()]);

test("away with firmware 0 %: the card works one more minute; the bill waits until the next hour after the return", () => {
  const lab = L.settleLab(labWith([cardOf()]), { seenAt: clock(14, 40), nowMs: clock(18, 20) });
  near(lab.vault.bitc, 2.733333);
  assert.deepEqual(bills(lab), [[14, 1093.33, "unpaid", 19]]);
  assert.equal(lab.electricity.debt, 0);
});

test("away with firmware 100 %: sixty more minutes, two bills, both until 19:00", () => {
  const lab = L.settleLab(labWith([cardOf({ parts: FIRM_FULL })]), { seenAt: clock(14, 40), nowMs: clock(18, 20) });
  near(lab.vault.bitc, 6.666667);
  assert.deepEqual(bills(lab), [[14, 1600, "unpaid", 19], [15, 1066.67, "unpaid", 19]]);
  assert.equal(lab.electricity.debt, 0);
});

test("a bill issued before leaving becomes debt at its time and stops the field", () => {
  const old = { id: "old", hour: clock(13), kwh: 80, amount: 800, paid: 0, dueAt: clock(15), status: "unpaid" };
  const lab = labWith([cardOf({ parts: FIRM_FULL })]);
  lab.electricity.bills.push(old);
  const after = L.settleLab(lab, { seenAt: clock(14, 40), nowMs: clock(18, 20) });
  near(after.vault.bitc, 4);
  assert.deepEqual(bills(after), [[13, 800, "debt", 15], [14, 1600, "unpaid", 19]]);
  assert.equal(after.electricity.debt, 800);
});

test("in the game with every bill paid: the card breaks down at the exact moment", () => {
  let world = { lab: labWith([cardOf({ limitMs: 3 * H + 10 * M })], { vault: { uah: 100000 } }), state: player() };
  for (let at = clock(15); at <= clock(18); at += H) {
    world.lab = L.settleLab(world.lab, { seenAt: at, nowMs: at });
    if (L.lightOwed(world.lab) > 0) world = act(world, "pay", { all: true });
  }
  near(world.lab.vault.bitc, 12.666667);
  const [card] = Object.values(world.lab.field);
  assert.deepEqual([card.worn, card.workedMs], [true, 3 * H + 10 * M]);
  assert.deepEqual(world.lab.electricity.bills.map((bill) => bill.amount), [1600, 1600, 1600, 266.67]);
});

test("one settle over the whole span gives the same coins and bills as many small ones", () => {
  const start = labWith([cardOf({ parts: [352, 296, 248, 204, 360] }), cardOf({ chip: "cryp", parts: [100, 40, 0, 0, 0], limitMs: 50 * M })]);
  const whole = L.settleLab(start, { seenAt: clock(15, 30), nowMs: clock(15, 30) });
  let small = start;
  for (let at = clock(14, 7); at < clock(15, 30); at += 7 * M) small = L.settleLab(small, { seenAt: at, nowMs: at });
  small = L.settleLab(small, { seenAt: clock(15, 30), nowMs: clock(15, 30) });
  near(small.vault.bitc, whole.vault.bitc, 1e-5);
  near(small.vault.cryp, whole.vault.cryp, 1e-5);
  assert.deepEqual(bills(small), bills(whole));
  assert.equal(Object.values(small.field)[1].worn, true);
});

test("in the game and nothing paid: the first bill becomes debt at 16:00, the second at 17:00", () => {
  const lab = L.settleLab(labWith([cardOf()]), { seenAt: clock(18), nowMs: clock(18) });
  near(lab.vault.bitc, 8);
  assert.equal(lab.electricity.debt, 3200);
  assert.deepEqual([ofLight(lab), lab.fund], [0, 1600]);
  assert.deepEqual(bills(lab), [[14, 1600, "debt", 16], [15, 1600, "debt", 17]]);
  assert.equal(L.bitcRatePerHour(lab), 0);
});

test("auto-pay gives what the vault has, the rest is debt at once, 30 % goes to the Fund", () => {
  const start = labWith([cardOf()], { vault: { uah: 500 }, electricity: { autoPay: true } });
  let world = { lab: L.settleLab(start, { seenAt: clock(15), nowMs: clock(15) }), state: player() };
  assert.deepEqual([world.lab.vault.uah, ofLight(world.lab), world.lab.electricity.debt], [0, 150, 1100]);
  assert.equal(L.bitcRatePerHour(world.lab), 0, "the field stands");
  world.lab.vault.uah = 5000;
  world = act(world, "pay", { amount: 1000 });
  assert.deepEqual([ofLight(world.lab), world.lab.electricity.debt, L.bitcRatePerHour(world.lab)], [450, 100, 0]);
  world = act(world, "pay", { amount: 100 });
  assert.deepEqual([ofLight(world.lab), world.lab.electricity.debt, L.bitcRatePerHour(world.lab)], [480, 0, 4]);
  assert.equal(world.lab.electricity.bills[0].status, "paid");
});

test("auto-pay with enough money leaves no debt", () => {
  const lab = L.settleLab(labWith([cardOf()], { vault: { uah: 2000 }, electricity: { autoPay: true } }), { seenAt: clock(15, 1), nowMs: clock(15, 1) });
  assert.deepEqual([lab.vault.uah, ofLight(lab), lab.electricity.debt, lab.electricity.bills[0].status], [400, 480, 0, "paid"]);
});

// One simple Bitc card takes 1 600 UAH of light an hour.
const lightAt15 = (over) => L.settleLab(labWith([cardOf()], over), { seenAt: clock(15), nowMs: clock(15) });
const money = (lab) => [lab.electricity.prepaid, lab.vault.uah, lab.electricity.debt, ofLight(lab), lab.electricity.bills[0].status];

test("a bill takes the prepaid money first, with auto-pay off too; the Fund gets its share then", () => {
  assert.deepEqual(money(lightAt15({ vault: { uah: 50 }, electricity: { prepaid: 2000 } })), [400, 50, 0, 480, "paid"]);
  assert.deepEqual(money(lightAt15({ vault: { uah: 5000 }, electricity: { prepaid: 1000, autoPay: true } })), [0, 4400, 0, 480, "paid"]);
});

test("too little prepaid: with auto-pay the vault adds, what is still missing is debt at once, as on the farm", () => {
  assert.deepEqual(money(lightAt15({ vault: { uah: 100 }, electricity: { prepaid: 1000, autoPay: true } })), [0, 0, 500, 330, "debt"]);
  const alone = lightAt15({ vault: { uah: 5000 }, electricity: { prepaid: 1000 } });
  assert.deepEqual(money(alone), [0, 5000, 600, 300, "debt"], "without auto-pay the vault is not touched");
  assert.equal(L.bitcRatePerHour(alone), 0, "the field stands");
  assert.deepEqual(money(lightAt15({ vault: { uah: 5000 } })), [0, 5000, 0, 0, "unpaid"], "nothing prepaid: the usual hour to pay");
});

test("prepaid money works while the player is away", () => {
  const lab = L.settleLab(labWith([cardOf({ parts: FIRM_FULL })], { electricity: { prepaid: 10000 } }), { seenAt: clock(14, 40), nowMs: clock(18, 20) });
  assert.deepEqual(bills(lab), [[14, 1600, "paid", 19], [15, 1066.67, "paid", 19]]);
  assert.deepEqual([lab.electricity.prepaid, ofLight(lab)], [7333.33, 800]);
});

test("during a debt nothing mines, takes light or wears out, but the workshop goes on", () => {
  const lab = labWith([cardOf(), cardOf({ chip: "cryp" })], { vault: { uah: 5 } });
  lab.electricity.debt = 10;
  lab.electricity.bills.push({ id: "x", hour: clock(12), kwh: 1, amount: 10, paid: 0, dueAt: clock(14), status: "debt" });
  lab.machines.mem.job = { kind: "make", startedAt: clock(14), endsAt: clock(15) };
  const after = L.settleLab(lab, { seenAt: clock(16), nowMs: clock(16) });
  assert.deepEqual([after.vault.bitc, after.vault.cryp, after.electricity.meterKwMs, after.electricity.bills.length], [0, 0, 0, 1]);
  assert.ok(Object.values(after.field).every((card) => card.workedMs === 0));
  assert.equal(act({ lab: after, state: player() }, "take", { machine: "mem" }).result.q, 0);
});

test("a card with a CRYP chip pays for the light too", () => {
  const lab = L.settleLab(labWith([cardOf({ chip: "cryp" })]), { seenAt: clock(15), nowMs: clock(15) });
  assert.equal(lab.electricity.bills[0].amount, 300);
  near(lab.vault.cryp, 72);
});

test("a silence of up to 90 seconds is still the game, a longer one is not", () => {
  const start = labWith([cardOf({ chip: "cryp" })]);
  near(L.settleLab(start, { seenAt: clock(14, 10), nowMs: clock(14, 10) + 90000 }).vault.cryp, 0.02 * 690);
  near(L.settleLab(start, { seenAt: clock(14, 10), nowMs: clock(14, 10) + 90001 }).vault.cryp, 0.02 * 660);
});

test("eight hours away give only each card's own time without the player", () => {
  const cards = [cardOf({ chip: "cryp", parts: FIRM_FULL }), cardOf({ chip: "blue", parts: [0, 0, 0, 0, 200] })];
  const lab = L.settleLab(labWith(cards), { seenAt: clock(14), nowMs: clock(22) });
  near(lab.vault.cryp, 0.02 * 3600);
  near(lab.vault.blue, 0.015 * 30.5 * 60);
});

test("two tabs: the second settle of the same time adds nothing", () => {
  const start = labWith([cardOf()]);
  const first = L.settleLab(start, { seenAt: clock(14, 5), nowMs: clock(14, 5) });
  assert.deepEqual(L.settleLab(first, { seenAt: clock(14, 5), nowMs: clock(14, 5) }), first);
  assert.deepEqual(L.settleLab(first, { seenAt: clock(14, 5), nowMs: clock(14, 4) }), first, "the clock never goes back");
});

test("a worn card stands: no coins, no light, no rate", () => {
  const lab = L.settleLab(labWith([cardOf({ worn: true, limitMs: 5, workedMs: 5 })]), { seenAt: clock(17), nowMs: clock(17) });
  assert.deepEqual([lab.vault.bitc, lab.electricity.bills.length, L.bitcRatePerHour(lab)], [0, 0, 0]);
});

test("the bill history is 24 bills long, but an unpaid one is never dropped", () => {
  const lab = labWith([cardOf()], { vault: { uah: 1e6 }, electricity: { autoPay: true } });
  lab.electricity.bills.push({ id: "late", hour: clock(1), kwh: 1, amount: 10, paid: 0, dueAt: clock(14) + 60 * H, status: "unpaid" });
  const after = L.settleLab(lab, { seenAt: clock(14) + 40 * H, nowMs: clock(14) + 40 * H });
  assert.equal(after.electricity.bills.length, 24);
  assert.equal(after.electricity.bills[0].id, "late");
});

test("a heartbeat stores the laboratory only when something happened", () => {
  const lab = labWith([cardOf({ limitMs: 5 * M })], { at: clock(14, 20) });
  const due = (minutes, seen, over = lab) => L.settleDue(over, { seenAt: clock(14, seen), nowMs: clock(14, minutes) });
  assert.equal(due(21, 20), false);
  assert.equal(due(25, 24), true, "a card has worked its time");
  assert.equal(due(22, 20), true, "a break longer than 90 s");
  const calm = labWith([cardOf()], { at: clock(14, 20) });
  assert.equal(due(29, 28, calm), false);
  assert.equal(due(30, 29, calm), true, "ten minutes");
  assert.equal(L.settleDue(labWith([], { at: clock(14, 59) }), { seenAt: clock(14, 59), nowMs: clock(15) }), true, "a new hour");
  const late = labWith([], { at: clock(14, 20) });
  late.electricity.bills.push({ id: "x", hour: clock(12), kwh: 1, amount: 10, paid: 0, dueAt: clock(14, 21), status: "unpaid" });
  assert.equal(due(21, 20, late), true, "an overdue bill");
});

// ---- Actions ----

test("buying the laboratory: third field, 500 000 UAH, once; what comes with it", () => {
  refuses(() => act({ lab: null, state: player({ hasLab: false, hasThirdField: false }) }, "buy"), /поле Bitc/);
  refuses(() => act({ lab: null, state: player({ hasLab: false, cash: 499999.99 }) }, "buy"), /Недостатньо/);
  refuses(() => act({ lab: null, state: player() }, "buy"), /вже куплено/);
  refuses(() => act({ lab: null, state: player({ hasLab: false }) }, "buyRaw", { item: "cu", kg: 1 }), /ще не куплено/);
  const seen = [];
  const { lab, state } = act({ lab: null, state: player({ hasLab: false, cash: 500000 }) }, "buy", {}, { randomInt: (min, max) => { seen.push([min, max]); return seen.length; } });
  assert.deepEqual([state.cash, state.hasLab], [0, true]);
  assert.deepEqual(lab.secret, { mem: [1, 2, 3], cool: [4, 5, 6], power: [7, 8, 9], board: [10, 11, 12], firm: [13, 14, 15] });
  assert.ok(seen.every(([min, max]) => min === 0 && max === 101));
  assert.deepEqual(lab.servers, [{ columns: 1, slots: Array(6).fill(null) }, null, null]);
  assert.equal(lab.multi, null);
  assert.ok(R.MACHINES.every((id) => lab.machines[id].level === 1 && lab.machines[id].job === null));
});

test("raw material: whole kilograms from 1 to 100, for the hryvnias of the vault", () => {
  const world = { lab: labWith([], { vault: { uah: 100000 } }), state: player({ cash: 7 }) };
  const { lab, state } = act(world, "buyRaw", { item: "si", kg: 1 });
  assert.deepEqual([lab.raw.si, lab.vault.uah, state.cash], [1000, 40000, 7]);
  for (const kg of [0, -1, 1.5, 101, "2", null]) refuses(() => act(world, "buyRaw", { item: "pl", kg }), /цілими кілограмами/);
  refuses(() => act(world, "buyRaw", { item: "gold", kg: 1 }), /Невідома/);
  refuses(() => act(world, "buyRaw", { item: "constructor", kg: 1 }), /Невідома/);
  refuses(() => act(world, "buyRaw", { item: "si", kg: 2 }), /У Сховищі недостатньо/);
});

test("chips", () => {
  const { lab, state } = act({ lab: labWith([], { vault: { uah: 100000 } }), state: player({ cash: 7 }) }, "buyChip", { chip: "bitc" });
  assert.deepEqual([lab.chips.bitc, lab.vault.uah, state.cash], [1, 0, 7]);
  // The ordinary bank never helps out, however full it is.
  refuses(() => act({ lab: labWith([], { vault: { uah: 1999 } }), state: player() }, "buyChip", { chip: "cryp" }), /У Сховищі недостатньо гривень/);
});

test("make: takes the recipe, works the full time, waits for \"take\"", () => {
  let world = { lab: labWith([], { raw: { cu: 1000, al: 0, pl: 1000, si: 1000 } }), state: player() };
  world = act(world, "make", { machine: "mem" });
  assert.deepEqual(world.lab.raw, { cu: 940, al: 0, pl: 960, si: 850 });
  assert.equal(world.lab.machines.mem.job.endsAt - world.lab.machines.mem.job.startedAt, 60 * M);
  refuses(() => act(world, "make", { machine: "mem" }), /зайнятий/);
  refuses(() => act(world, "take", { machine: "mem" }, { nowMs: clock(15) - 1 }), /ще не закінчилась/);
  refuses(() => act(world, "make", { machine: "cool" }), /сировини/);
  refuses(() => act(world, "take", { machine: "firm" }), /немає роботи/);
  refuses(() => act(world, "make", { machine: "multi" }), /Невідомий станок/);
  world.lab = L.settleLab(world.lab, { seenAt: clock(14), nowMs: clock(20) });
  assert.ok(world.lab.machines.mem.job, "the finished part waits in the machine");
  const taken = act(world, "take", { machine: "mem" });
  assert.deepEqual(taken.result, { kind: "make", machine: "mem", q: 0 });
  assert.deepEqual([taken.lab.parts.mem, taken.lab.machines.mem.job], [{ 0: 1 }, null]);
});

test("improve: needs a simple part, once, honest time, exact percent", () => {
  let world = { lab: labWith([], { parts: { mem: { 0: 1 } }, machines: { mem: { level: 3 } } }), state: player() };
  world = act(world, "improve", { machine: "mem", sliders: [50, 70, 30, 85] });
  assert.deepEqual(world.lab.parts.mem, {});
  assert.equal(world.lab.machines.mem.job.endsAt - clock(14), 15 * M);
  const taken = act(world, "take", { machine: "mem" }, { nowMs: clock(14, 15) });
  assert.deepEqual(taken.result, { kind: "improve", machine: "mem", q: 340, sliders: [50, 70, 30, 85] });
  assert.deepEqual(taken.lab.parts.mem, { 340: 1 });
  refuses(() => act({ lab: taken.lab, state: player() }, "improve", { machine: "mem", sliders: [50, 0, 0, 0] }), /простої деталі немає/);
});

test("the last attempts: every finished improvement is kept, the newest first, 10 for each machine", () => {
  let world = { lab: labWith([], { parts: { mem: { 0: 12 } } }), state: player() };
  assert.deepEqual(L.publicLab(world.lab).tries, { mem: [], cool: [], power: [], board: [], firm: [], chip: [] }, "a laboratory from before the list");
  for (let time = 10; time < 22; time += 1) {
    world = act(world, "improve", { machine: "mem", sliders: [time, 70, 30, 85] });
    assert.equal(world.lab.tries.mem.length, Math.min(10, time - 10), "nothing is told before the part is taken");
    world = act(world, "take", { machine: "mem" }, { nowMs: clock(20) });
  }
  assert.deepEqual(world.lab.tries.mem[0], { q: 21 + 290, sliders: [21, 70, 30, 85] });
  const shown = L.publicLab(world.lab).tries;
  assert.deepEqual([shown.mem.length, shown.mem[0], shown.mem[9][1], shown.cool], [10, [311, 21, 70, 30, 85], 12, []]);
  assert.deepEqual(L.normalizeLab(JSON.parse(JSON.stringify(world.lab))).tries, world.lab.tries);
  assert.ok(!Object.values(world.lab.tries).flat().some(Array.isArray), "Firestore stores no list inside a list");
});

test("the last attempts of a device move to the server once: behind its own, without repeats and nonsense", () => {
  const first = { q: 300, sliders: [50, 1, 2, 3] };
  const world = { lab: labWith([], { tries: { mem: [first] } }), state: player() };
  const mine = [[300, 50, 1, 2, 3], [200, 40, 1, 2, 3], [200, 40, 1, 2, 3], [401, 40, 1, 2, 3], [1, 9, 1, 2, 3], [1, 40, 1, 2], "x", null, [1.5, 40, 1, 2, 3]];
  const moved = act(world, "bringTries", { tries: { mem: mine, cool: [[8, 10, 0, 0, 0]], secret: [[1]] } });
  const second = { q: 200, sliders: [40, 1, 2, 3] };
  assert.deepEqual(moved.lab.tries, { mem: [first, second, second], cool: [{ q: 8, sliders: [10, 0, 0, 0] }], power: [], board: [], firm: [], chip: [] });
  assert.deepEqual(act(moved, "bringTries", { tries: { mem: mine } }).lab.tries, moved.lab.tries, "the same list again adds nothing");
  assert.deepEqual([moved.lab.parts, moved.state], [world.lab.parts, world.state], "only the list changes");
  assert.equal(act(world, "bringTries", { tries: { mem: Array(50).fill([4, 40, 1, 2, 3]) } }).lab.tries.mem.length, 10);
  for (const tries of [undefined, null, "x", { mem: 5 }]) assert.deepEqual(act(world, "bringTries", { tries }).lab.tries, world.lab.tries);
});

test("improve: whole sliders inside their limits", () => {
  const world = { lab: labWith([], { parts: { mem: { 0: 1 } } }), state: player() };
  for (const sliders of [[9, 0, 0, 0], [101, 0, 0, 0], [10, -1, 0, 0], [10, 0, 0, 101], [10.5, 0, 0, 0], [10, 0, 0], [10, 0, 0, 0, 0], ["10", 0, 0, 0], null]) {
    refuses(() => act(world, "improve", { machine: "mem", sliders }), /повзунки/);
  }
});

test("levels: one by one, 40 / 90 / 180 / 350 thousand, a running job keeps its time", () => {
  let world = { lab: labWith([], { raw: { cu: 60, pl: 40, si: 150 }, vault: { uah: 660000 } }), state: player() };
  world = act(world, "make", { machine: "mem" });
  for (const left of [620000, 530000, 350000, 0]) {
    world = act(world, "upgrade", { machine: "mem" });
    assert.equal(world.lab.vault.uah, left);
  }
  assert.equal(world.lab.machines.mem.level, 5);
  assert.equal(world.lab.machines.cool.level, 1);
  assert.equal(world.lab.machines.mem.job.endsAt, clock(15));
  refuses(() => act(world, "upgrade", { machine: "mem" }), /найвищий/);
  refuses(() => act(world, "upgrade", { machine: "multi" }), /ще не куплено/);
});

const fullStock = () => ({ chips: { cryp: 1, blue: 0, bitc: 1 }, parts: { mem: { 352: 1 }, cool: { 296: 2 }, power: { 248: 1 }, board: { 204: 1, 0: 1 }, firm: { 360: 1 } } });

test("assemble: six parts from the storage become one card with a random time before its repair", () => {
  const world = { lab: labWith([], fullStock()), state: player() };
  const parts = { mem: 352, cool: 296, power: 248, board: 204, firm: 360 };
  const asked = [];
  const done = act(world, "assemble", { chip: "bitc", parts }, { newId: () => "new-card", randomInt: (min, max) => { asked.push(min, max); return max - 1; } });
  assert.deepEqual(asked, [Math.round(7.59 * H), Math.round(15.18 * H) + 1]);
  assert.deepEqual(done.saved, [{ id: "new-card", chip: "bitc", parts: [352, 296, 248, 204, 360], limitMs: Math.round(15.18 * H), workedMs: 0, worn: false, madeAt: clock(14) }]);
  assert.deepEqual([done.lab.chips.bitc, done.lab.parts], [0, { mem: {}, cool: { 296: 1 }, power: {}, board: { 0: 1 }, firm: {}, chip: {} }]);
  assert.equal(done.result.card.rating, 73);
  refuses(() => act({ lab: done.lab, state: player() }, "assemble", { chip: "cryp", parts }), /немає на складі/);
  refuses(() => act(world, "assemble", { chip: "blue", parts }), /чипа/);
  for (const bad of [{ ...parts, mem: undefined }, { ...parts, mem: "352" }, { ...parts, mem: 401 }, { ...parts, mem: 1.5 }]) refuses(() => act(world, "assemble", { chip: "bitc", parts: bad }), /Невірна деталь/);
  refuses(() => act(world, "assemble", { chip: "bitc" }), /6 деталей/);
});

test("servers: free placing and removing, closed and occupied slots", () => {
  const card = cardOf();
  let world = { lab: labWith(), state: player() };
  const placed = act(world, "install", { cardId: card.id, server: 0, slot: 2 }, { card });
  assert.deepEqual([placed.dropped, placed.saved, placed.lab.servers[0].slots[2]], [[card.id], [], card.id]);
  assert.equal(L.bitcRatePerHour(placed.lab), 4);
  assert.equal(placed.state.cash, world.state.cash);
  refuses(() => act({ lab: placed.lab, state: player() }, "install", { cardId: "x", server: 0, slot: 2 }, { card: cardOf() }), /зайнятий/);
  refuses(() => act(world, "install", { cardId: card.id, server: 0, slot: 3 }, { card }), /закритий/);
  refuses(() => act(world, "install", { cardId: card.id, server: 1, slot: 0 }, { card }), /не куплено/);
  refuses(() => act(world, "install", { cardId: card.id, server: 0, slot: 6 }, { card }), /Невірний слот/);
  refuses(() => act(world, "install", { cardId: card.id, server: 0, slot: 0 }), /немає на складі/);
  world = act({ lab: placed.lab, state: player() }, "remove", { server: 0, slot: 2 });
  assert.deepEqual([world.saved.map((item) => item.id), world.lab.field, world.lab.servers[0].slots], [[card.id], {}, Array(6).fill(null)]);
  refuses(() => act(world, "remove", { server: 0, slot: 2 }), /немає карти/);
});

test("taking a card off and putting it back resets neither its wear nor the time without the player", () => {
  const card = cardOf({ chip: "cryp", limitMs: 90 * M });
  let world = { lab: L.settleLab(labWith([card]), { seenAt: clock(14, 50), nowMs: clock(14, 50) }), state: player() };
  world = act(world, "remove", { server: 0, slot: 0 });
  assert.equal(world.saved[0].workedMs, 50 * M);
  world = act(world, "install", { cardId: card.id, server: 0, slot: 1 }, { card: world.saved[0] });
  const later = L.settleLab(world.lab, { seenAt: clock(14, 50), nowMs: clock(17) });
  assert.equal(later.field[card.id].workedMs, 51 * M);
  assert.equal(later.field[card.id].limitMs, 90 * M);
});

test("servers 2 and 3 and the second columns", () => {
  let world = { lab: labWith([], { vault: { uah: 3100000 } }), state: player() };
  refuses(() => act(world, "buyColumn", { server: 2 }), /не куплено/);
  refuses(() => act(world, "buyServer", { server: 0 }), /уже куплено/);
  refuses(() => act(world, "buyServer", { server: 3 }), /Невідомий/);
  const steps = [["buyServer", 1, 600000], ["buyServer", 2, 900000], ["buyColumn", 0, 300000], ["buyColumn", 1, 500000], ["buyColumn", 2, 800000]];
  for (const [type, server, price] of steps) {
    const before = world.lab.vault.uah;
    world = act(world, type, { server });
    assert.equal(before - world.lab.vault.uah, price, type + server);
  }
  assert.ok(world.lab.servers.every((server) => server.columns === 2));
  refuses(() => act(world, "buyColumn", { server: 0 }), /уже куплено/);
  const card = cardOf();
  assert.equal(act(world, "install", { cardId: card.id, server: 2, slot: 5 }, { card }).lab.servers[2].slots[5], card.id);
});

test("multi-machine: repairs only a worn card from the storage and starts its time anew", () => {
  const card = cardOf({ worn: true, limitMs: 4 * H, workedMs: 4 * H, parts: [0, 0, 0, 400, 0] });
  let world = { lab: labWith([], { raw: { cu: 36, pl: 75, si: 9 }, vault: { uah: 150000 } }), state: player() };
  refuses(() => act(world, "repair", { cardId: card.id }, { card }), /Мультистанок ще не куплено/);
  world = act(world, "buyMulti");
  assert.equal(world.lab.vault.uah, 0);
  refuses(() => act(world, "buyMulti"), /уже куплено/);
  refuses(() => act(world, "repair", { cardId: card.id }, { card: { ...card, worn: false } }), /ще працює/);
  refuses(() => act(world, "repair", { cardId: card.id }), /немає на складі/);
  world = act(world, "repair", { cardId: card.id }, { card });
  assert.deepEqual(world.lab.raw, { cu: 0, al: 0, pl: 0, si: 0 });
  assert.equal(world.lab.multi.job.endsAt - clock(14), 30 * M);
  refuses(() => act(world, "install", { cardId: card.id, server: 0, slot: 0 }, { card }), /у ремонті/);
  assert.equal(L.neededCardId(world.lab, { type: "take", payload: { machine: "multi" } }), card.id);
  const done = act(world, "take", { machine: "multi" }, { nowMs: clock(14, 30), card, randomInt: (min, max) => (min + max - 1) / 2 });
  assert.deepEqual(done.saved, [{ ...card, worn: false, workedMs: 0, limitMs: 18 * H }]);
  assert.equal(done.result.card.rating, 20);
  assert.equal(done.lab.multi.job, null);
});

test("multi-machine: a card from the storage is melted whole, worn or not, for the time of a repair", () => {
  const melt = (item, over = {}) => act({ lab: labWith([], { multi: { level: 2 }, ...over }), state: player() }, "melt", { cardId: item.id }, { card: item });
  for (const [item, raw] of [[cardOf({ chip: "bitc", worn: true }), { cu: 180, al: 138, pl: 129, si: 87 }], [cardOf({ chip: "own:c1", chipQ: 320 }), { cu: 192, al: 138, pl: 135, si: 177 }]]) {
    const done = melt(item);
    assert.deepEqual([done.dropped, done.saved, done.lab.multi.job], [[item.id], [], { kind: "melt", part: "card", chip: item.chip, startedAt: clock(14), endsAt: clock(14) + 20 * 60000 }]);
    assert.deepEqual(L.publicLab(done.lab).multi.job.chip, item.chip);
    refuses(() => act({ lab: done.lab, state: player() }, "melt", { cardId: "z" }, { card: cardOf() }), /зайнятий/);
    const after = act({ lab: done.lab, state: player() }, "take", { machine: "multi" }, { nowMs: clock(14) + 20 * 60000 });
    assert.deepEqual([after.result, after.lab.raw], [{ kind: "melt", machine: "multi", part: "card", chip: item.chip, raw }, raw]);
  }
  refuses(() => act({ lab: labWith([], { multi: { level: 1 } }), state: player() }, "melt", { cardId: "gone" }), /немає на складі/);
  refuses(() => act({ lab: labWith([], { multi: { level: 1 } }), state: player() }, "melt", { part: "card", q: 0 }), /не можна переплавити/);
  assert.equal(L.neededCardId(null, { type: "melt", payload: { cardId: "a" } }), "a");
  assert.equal(L.neededCardId(null, { type: "melt", payload: { part: "mem", q: 0 } }), null);
});

test("multi-machine: melting any part returns 30 % of its material; a bought chip cannot be melted", () => {
  let world = { lab: labWith([], { multi: { level: 5 }, parts: { board: { 204: 2 } } }), state: player() };
  world = act(world, "melt", { part: "board", q: 204 });
  assert.deepEqual([world.lab.parts.board, world.lab.multi.job.endsAt - clock(14)], [{ 204: 1 }, 2 * M]);
  refuses(() => act(world, "melt", { part: "board", q: 204 }), /зайнятий/);
  refuses(() => act(world, "melt", { part: "bitc", q: 0 }), /не можна переплавити/);
  const done = act(world, "take", { machine: "multi" }, { nowMs: clock(14, 2) });
  assert.deepEqual(done.lab.raw, { cu: 36, al: 0, pl: 75, si: 9 });
  assert.deepEqual(done.result, { kind: "melt", machine: "multi", part: "board", q: 204, raw: { cu: 36, al: 0, pl: 75, si: 9 } });
  refuses(() => act({ lab: done.lab, state: player() }, "melt", { part: "mem", q: 0 }), /немає на складі/);
});

test("ordinary bank into the own vault: 100 000 UAH a day free, then 5 % of the excess out of the amount", () => {
  assert.deepEqual(L.topUpPrice(20000, 90000), { fee: 500, receive: 19500 });
  assert.deepEqual(L.topUpPrice(10000, 110000), { fee: 500, receive: 9500 });
  assert.deepEqual(L.topUpPrice(100000, 0), { fee: 0, receive: 100000 });
});

test("the vault neither takes money out of the ordinary bank nor gives it back by itself: that is a transfer", () => {
  for (const type of ["topUp", "withdraw"]) refuses(() => act({ lab: labWith([], { vault: { uah: 100 } }), state: player() }, type, { currency: "uah", amount: 1 }), /Невідома дія/);
});

test("the Fund gets 20 % of the worth of what is mined, and the whole work of a card with an own chip", () => {
  const hour = (card, over = {}) => L.settleLab(labWith([cardOf(card)], over), { seenAt: clock(14, 30), nowMs: clock(14, 30) }); // half an hour, no bill yet
  assert.equal(hour({}).fund, 400, "2 Bitc by 1000 UAH");
  assert.equal(hour({ chip: "blue" }).fund, 48.6, "27 Blue by 9 UAH");
  assert.equal(hour({ chip: "cryp" }).fund, 28.8, "36 CRYP by 4 UAH");
  const own = { chip: "own:c1", chipQ: 400, parts: [400, 400, 0, 0, 0] }, lab = hour(own);
  assert.deepEqual([lab.mined, lab.fund], [{ c1: 50 }, 50 * 120 * 1.2], "as a perfect Bitc card: 6000 UAH of work and 20 % of it");
  assert.deepEqual(lab.days["2026-12-22"], { fund: 7200 });
  assert.equal(L.publicLab(lab).fundDay, 7200);
  const debt = labWith([cardOf()]); debt.electricity.debt = 10;
  assert.equal(L.settleLab(debt, { seenAt: clock(16), nowMs: clock(16) }).fund, 0, "during a debt nothing is mined");
});

test("the coins on the market get their shares of everything that comes into the Fund", () => {
  const feeds = { c1: { share: 40, due: 5 }, c2: { share: 7, due: 0 } };
  const lab = L.settleLab(labWith([cardOf()], { fund: 1000, feeds, fedAt: clock(13), vault: { uah: 5000 }, electricity: { autoPay: true } }), { seenAt: clock(15), nowMs: clock(15) });
  const came = 4 * 200 + 480; // an hour of a Bitc card and its light
  assert.deepEqual([lab.feeds.c1.due, lab.feeds.c2.due, lab.fund], [517, 89.6, 1000 + came - 512 - 89.6]);
  assert.deepEqual([lab.fedAt, L.normalizeLab(JSON.parse(JSON.stringify(lab))).feeds], [clock(13), lab.feeds]);
  assert.ok(!JSON.stringify(L.publicLab(lab)).includes("feeds"));
});

test("the totals of a day: what was mined, by Kyiv days, and what the vault gave for the light", () => {
  // Kyiv is two hours ahead in December: 22:00 UTC is midnight.
  const card = cardOf({ chip: "cryp", parts: [0, 0, 0, 0, 0] });
  const lab = labWith([card], { at: clock(21), vault: { uah: 5000 }, electricity: { autoPay: true, meterHour: clock(21) } });
  const night = L.settleLab(lab, { seenAt: clock(23), nowMs: clock(23) });
  near(night.days["2026-12-22"].cryp, 72);
  near(night.days["2026-12-23"].cryp, 72);
  assert.deepEqual([night.days["2026-12-22"].light, night.days["2026-12-23"].light], [undefined, 600], "both bills came at or after midnight");
  assert.equal(night.vault.uah, 4400);
  const paid = act({ lab: night, state: player() }, "prepay", { amount: 100 });
  assert.equal(paid.lab.days["2026-12-23"].light, 700);
  assert.deepEqual(L.publicLab(paid.lab).days, paid.lab.days);
});

test("the totals of a day are kept for 14 days", () => {
  const days = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`2026-12-${String(i + 1).padStart(2, "0")}`, { cryp: i + 1, junk: 5, light: 0 }]));
  const kept = L.normalizeLab({ days: { ...days, nonsense: { cryp: 1 } } }).days;
  assert.deepEqual([Object.keys(kept).length, Object.keys(kept)[0], kept["2026-12-20"]], [14, "2026-12-07", { cryp: 20 }]);
  assert.deepEqual(L.normalizeLab({}).days, {}, "a laboratory from before the totals");
});

test("pay: the debt first, then the bills from the oldest; not more than is owed or than the vault has", () => {
  const bill = (id, amount, status) => ({ id, hour: clock(1), kwh: 1, amount, paid: 0, dueAt: clock(23), status });
  const lab = labWith([], { vault: { uah: 1000 }, electricity: { debt: 100, bills: [bill("a", 50, "unpaid"), bill("b", 100, "debt"), bill("c", 70, "unpaid")] } });
  const world = { lab, state: player() };
  const paid = act(world, "pay", { amount: 160 }).lab;
  assert.deepEqual(paid.electricity.bills.map((item) => [item.id, item.paid, item.status]), [["a", 50, "paid"], ["b", 100, "paid"], ["c", 10, "unpaid"]]);
  assert.deepEqual([paid.electricity.debt, paid.vault.uah, paid.fund], [0, 840, 48]);
  refuses(() => act(world, "pay", { amount: 220.01 }), /більша/);
  const poor = { lab: { ...lab, vault: { ...lab.vault, uah: 30 } }, state: player() };
  refuses(() => act(poor, "pay", { amount: 31 }), /недостатньо/);
  assert.equal(act(poor, "pay", { all: true }).lab.electricity.debt, 70);
  refuses(() => act({ lab: labWith(), state: player() }, "pay", { all: true }), /Немає/);
});

test("prepay: the debt and the bills first, the rest waits; only from the vault and never back", () => {
  const bill = (id, hour, amount, status) => ({ id, hour: clock(hour), kwh: 1, amount, paid: 0, dueAt: clock(23), status });
  const lab = labWith([], { vault: { uah: 1000 }, electricity: { debt: 100, bills: [bill("a", 1, 100, "debt"), bill("b", 2, 50, "unpaid")] } });
  const world = { lab, state: player({ cash: 7 }) };
  const some = act(world, "prepay", { amount: 120 });
  assert.deepEqual(some.result, { amount: 120, parts: [{ hour: clock(1), amount: 100, debt: true }, { hour: clock(2), amount: 20, debt: false }], owed: 30, prepaid: 0 });
  const more = act(some, "prepay", { amount: 500 });
  assert.deepEqual([more.result.prepaid, more.result.owed, more.lab.vault.uah, more.lab.electricity.debt, more.state.cash], [470, 0, 380, 0, 7]);
  assert.equal(more.lab.fund, 45, "30 % of the 150 paid; the 470 are counted when a bill takes them");
  assert.equal(L.publicLab(more.lab).electricity.prepaid, 470);
  assert.equal(L.normalizeLab(more.lab).electricity.prepaid, 470);
  assert.equal(L.normalizeLab({}).electricity.prepaid, 0, "a laboratory from before the prepayment");
  refuses(() => act(more, "prepay", { amount: 380.01 }), /недостатньо/);
  for (const amount of [0, -5, "x", null]) refuses(() => act(more, "prepay", { amount }), /Введи суму/);
});

test("auto-pay switch and the book", () => {
  const world = { lab: labWith(), state: player() };
  assert.equal(world.lab.electricity.autoPay, false);
  assert.equal(act(world, "autoPay", { on: true }).lab.electricity.autoPay, true);
  refuses(() => act(world, "autoPay", { on: "yes" }), /автооплати/);
  assert.equal(act(world, "bookOpened").lab.bookOpened, true);
});

test("the same operation twice changes nothing the second time; bad requests are refused", () => {
  const world = { lab: labWith([], { vault: { uah: 10000 } }), state: player() };
  const first = act(world, "buyRaw", { item: "pl", kg: 1 }, { opId: "same-operation" });
  const second = act(first, "buyRaw", { item: "pl", kg: 1 }, { opId: "same-operation" });
  assert.deepEqual([second.duplicate, second.lab, second.state], [true, first.lab, first.state]);
  assert.equal(world.lab.raw.pl, 0, "the input is never changed");
  refuses(() => L.applyLabAction(world, { type: "buyRaw", payload: { item: "pl", kg: 1 } }, {}), /ідентифікатор/);
  refuses(() => L.applyLabAction(world, { type: "toString", opId: opId() }, {}), /Невідома дія/);
  let many = world;
  for (let i = 0; i < 40; i += 1) many = act(many, "autoPay", { on: true });
  assert.equal(many.lab.ops.length, 30);
});

// ---- Secrets ----

const SECRET_KEYS = ["secret", "ops", "dRate", "limitMs", "workedMs"];
function keysOf(value, found = new Set()) {
  if (value && typeof value === "object") Object.entries(value).forEach(([key, inner]) => { if (!Array.isArray(value)) found.add(key); keysOf(inner, found); });
  return found;
}

test("the browser never gets a secret, neither in the laboratory nor in a result", () => {
  const card = cardOf({ workedMs: 12345, limitMs: 67890 });
  const lab = { ...labWith([card], { raw: { cu: 5000, pl: 5000, si: 5000 }, multi: { level: 1 }, ...fullStock() }), dRate: 4, ops: ["op-secret-1"] };
  lab.multi.job = { kind: "repair", cardId: "z", startedAt: 1, endsAt: 2 };
  lab.machines.mem.job = { kind: "improve", sliders: [50, 1, 2, 3], startedAt: 1, endsAt: 2 };
  const world = { lab, state: player() };
  const stored = cardOf({ id: "z", worn: true });
  const answers = [
    L.publicLab(lab), L.publicCard(card),
    act(world, "take", { machine: "mem" }), act(world, "take", { machine: "multi" }, { card: stored }),
    act(world, "assemble", { chip: "bitc", parts: { mem: 352, cool: 296, power: 248, board: 204, firm: 360 } })
  ].map((answer) => (answer.lab ? [L.publicLab(answer.lab), answer.result] : answer));
  for (const answer of answers) {
    const keys = keysOf(answer);
    SECRET_KEYS.forEach((key) => assert.ok(!keys.has(key), key));
    assert.ok(!JSON.stringify(answer).includes("67890") && !JSON.stringify(answer).includes("12345"));
  }
  const shown = L.publicLab(lab);
  assert.deepEqual([shown.field[card.id].repairFrom, shown.field[card.id].repairTo], [3, 6]);
  assert.deepEqual(shown.multi.job, { kind: "repair", cardId: "z", startedAt: 1, endsAt: 2 });
});

test("a stored document survives normalizing unchanged", () => {
  let world = act({ lab: null, state: player({ hasLab: false }) }, "buy", {}, { randomInt: () => 50 });
  world.lab.vault.uah = 100000;
  world = act(world, "buyRaw", { item: "cu", kg: 3 });
  world.lab.field.a = cardOf({ id: "a" });
  world.lab.servers[0].slots[1] = "a";
  const settled = L.settleLab(world.lab, { seenAt: clock(16, 5), nowMs: clock(16, 5) });
  assert.deepEqual(L.normalizeLab(JSON.parse(JSON.stringify(settled))), settled);
});

// ---- The chip of an own coin (the owner's scheme of 26.12.2026) ----

const drafts = (n = 1) => ({ coins: Array.from({ length: n }, (_, i) => ({ id: "c" + (i + 1), name: "Монета " + (i + 1), tick: "M" + (i + 1) })) });

test("the way of an own coin: make a chip, improve it, bind it to the coin, assemble a card, mine", () => {
  let world = { lab: labWith([], { multi: { level: 1 }, raw: { cu: 40, al: 0, pl: 20, si: 300 }, parts: { mem: { 320: 1 }, cool: { 320: 1 }, power: { 0: 1 }, board: { 0: 1 }, firm: { 400: 1 } } }), state: player(), design: drafts() };
  const next = (type, payload, ctx) => { const done = act(world, type, payload, ctx); world = { lab: done.lab, state: done.state, design: done.design || world.design }; return done; };
  assert.equal(world.lab.secret.chip, undefined, "a laboratory from before the chip machine");
  next("make", { machine: "chip" }, { randomInt: () => 40 });
  assert.deepEqual([world.lab.secret.chip, world.lab.raw], [[40, 40, 40], { cu: 0, al: 0, pl: 0, si: 0 }]);
  next("take", { machine: "chip" }, { nowMs: clock(15) });
  refuses(() => act(world, "bind", { q: 0, coin: "c1" }), /покращ/);
  next("improve", { machine: "chip", sliders: [80, 40, 40, 40] });
  assert.deepEqual(next("take", { machine: "chip" }, { nowMs: clock(16) }).result.q, 380);
  refuses(() => act(world, "bind", { q: 380, coin: "c9" }), /монети немає/);
  assert.deepEqual(next("bind", { q: 380, coin: "c1" }).result, { kind: "bind", coin: "c1", q: 380 });
  assert.equal(world.design.coins[0].issued, true, "the name and the look stay for ever");
  assert.deepEqual([world.lab.parts.chip, world.lab.bound], [{}, { c1: { 380: 1 } }]);
  refuses(() => act(world, "assemble", { chip: "own:c1:400", parts: { mem: 320, cool: 320, power: 0, board: 0, firm: 400 } }), /чипа немає/);
  const made = next("assemble", { chip: "own:c1:380", parts: { mem: 320, cool: 320, power: 0, board: 0, firm: 400 } });
  // 95 coins an hour at most; memory 80 % gives 0.5 + 0.5 x 0.8 of it.
  assert.deepEqual([made.result.card.chip, made.result.card.chipQ, made.result.card.speed, world.lab.bound], ["own:c1", 380, 85.5, { c1: {} }]);
  next("install", { cardId: made.saved[0].id, server: 0, slot: 0 }, { card: made.saved[0] });
  const lab = L.settleLab(world.lab, { seenAt: clock(16), nowMs: clock(16) });
  assert.deepEqual([lab.mined, lab.vault.bitc], [{ c1: 171 }, 0], "two hours; nothing goes to the wallets");
  assert.deepEqual(L.normalizeLab(JSON.parse(JSON.stringify(lab))).mined, { c1: 171 });
  assert.deepEqual(L.publicLab(lab).field[made.saved[0].id].chipQ, 380);
});

test("a chip is bound for ever, to any of as many coins as the player likes, and only when the coin has a name", () => {
  const world = { lab: labWith([], { multi: { level: 1 }, parts: { chip: { 200: 9 } } }), state: player(), design: drafts(8) };
  let now = world;
  for (let i = 1; i <= 8; i += 1) { const done = act(now, "bind", { q: 200, coin: "c" + i }); now = { ...done, design: done.design }; }
  assert.equal(now.design.coins.filter((one) => one.issued).length, 8);
  assert.deepEqual(act(now, "bind", { q: 200, coin: "c1" }).lab.bound.c1, { 200: 2 }, "one more chip for a coin that is there");
  refuses(() => act({ ...world, design: { coins: [{ id: "c1", name: " ", tick: "X" }] } }, "bind", { q: 200, coin: "c1" }), /назву/);
  refuses(() => act({ ...world, lab: labWith([], { parts: { chip: { 200: 1 } } }) }, "bind", { q: 200, coin: "c1" }), /Мультистанок/);
});
