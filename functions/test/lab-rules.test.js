"use strict";
/* Laboratory numbers and formulas (functions/lib/lab-rules.js) against docs/lab/RULES.md and the examples of docs/lab/PLAN.md. */
const assert = require("node:assert/strict");
const test = require("node:test");
const R = require("../lib/lab-rules.js");

const q = (...percents) => percents.map((percent) => percent * 4);
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message || ""} ${actual} != ${expected}`);

test("prices", () => {
  assert.equal(R.PRICES.lab, 500000);
  assert.equal(R.PRICES.multi, 150000);
  assert.deepEqual(R.PRICES.servers, [0, 600000, 900000]);
  assert.deepEqual(R.PRICES.columns, [300000, 500000, 800000]);
  assert.deepEqual(R.PRICES.levels.slice(1), [40000, 90000, 180000, 350000]);
  assert.deepEqual(R.PRICES.chips, { cryp: 2000, blue: 9500, bitc: 100000 });
  assert.deepEqual(R.PRICES.raw, { cu: 20000, al: 10000, pl: 5000, si: 60000 });
  assert.equal(R.LIGHT_PRICE, 10);
  assert.deepEqual([R.FUND_RATE, R.DEBT_FEE_RATE, R.TOP_UP_FREE, R.TOP_UP_FEE_RATE], [0.3, 0.25, 100000, 0.05]);
});

test("recipes, and what the raw material costs", () => {
  assert.deepEqual(R.RECIPES, {
    mem: { cu: 60, al: 0, pl: 40, si: 150 },
    cool: { cu: 150, al: 400, pl: 60, si: 0 },
    power: { cu: 250, al: 60, pl: 50, si: 30 },
    board: { cu: 120, al: 0, pl: 250, si: 30 },
    firm: { cu: 20, al: 0, pl: 30, si: 80 },
    chip: { cu: 40, al: 0, pl: 20, si: 300 }
  });
  const cost = (grams) => R.RAW.reduce((sum, item) => sum + grams[item] * R.PRICES.raw[item] / 1000, 0);
  near(R.MACHINES.reduce((sum, part) => sum + cost(R.RECIPES[part]), 0), 36150, "five parts");
  near(cost(R.RECIPES.chip), 18900, "the chip of an own coin");
  near(cost(R.REPAIR_COST), 1635, "repair");
  near(R.RAW.reduce((sum, item) => sum + R.PRICES.raw[item], 0), 95000, "1 kg of each");
});

test("melting returns 30 % of the recipe, in whole grams", () => {
  for (const part of R.MACHINES) {
    const back = R.meltReturn(part);
    for (const item of R.RAW) near(back[item], R.RECIPES[part][item] * 0.3, `${part} ${item}`);
  }
  assert.deepEqual(R.meltReturn("cool"), { cu: 45, al: 120, pl: 18, si: 0 });
});

test("success: exact place 25 %, then evenly down to 0 at a distance of 50", () => {
  const secret = [70, 30, 90];
  const percent = (...sliders) => R.successOf(sliders, secret) / 4;
  assert.equal(percent(100, 70, 30, 90), 100);
  assert.equal(percent(100, 60, 30, 90), 95);
  assert.equal(percent(60, 50, 50, 50), 50);
  assert.equal(percent(10, 0, 100, 20), 2.5);
  assert.equal(R.successOf([100, 0, 0, 0], [0, 0, 0]), R.Q_MAX);
  assert.equal(R.successOf([10, 50, 50, 50], [0, 100, 0]), 10, "a distance of 50 gives nothing");
});

test("time of the work", () => {
  const minutes = (ms) => ms / R.MINUTE_MS;
  assert.deepEqual([1, 2, 3, 4, 5].map((level) => minutes(R.fullMs(level))), [60, 45, 30, 20, 10]);
  assert.equal(minutes(R.improveMs(3, 50)), 15);
  assert.equal(minutes(R.improveMs(1, 10)), 6);
  assert.equal(minutes(R.improveMs(5, 10)), 1);
  assert.deepEqual([1, 2, 3, 4, 5].map((level) => minutes(R.repairMs(level))), [30, 20, 15, 10, 5]);
  assert.deepEqual([1, 2, 3, 4, 5].map((level) => minutes(R.meltMs(level))), [10, 7, 5, 3, 2]);
  assert.ok(Number.isInteger(R.improveMs(2, 33)), "whole milliseconds");
});

test("cards: rating, speed, power, time without the player, repair interval", () => {
  const cases = [
    ["bitc", q(88, 74, 62, 51, 90), [73, 9.92, 158.976, 54.1, 7.59, 15.18]],
    ["blue", q(80, 75, 70, 60, 70), [71, 0.12375, 54.6, 42.3, 8.4, 16.8]],
    ["cryp", q(0, 0, 0, 0, 0), [0, 0.02, 30, 1, 3, 6]],
    ["cryp", q(100, 100, 100, 100, 100), [100, 0.3, 22.5, 60, 12, 24]],
    ["bitc", q(0, 0, 0, 0, 0), [0, 4, 160, 1, 3, 6]],
    ["bitc", q(100, 100, 100, 100, 100), [100, 12, 120, 60, 12, 24]]
  ];
  for (const [chip, parts, expected] of cases) {
    const s = R.cardStats(chip, parts);
    [s.rating, s.speed, s.kw, s.offlineMin, s.repairFrom, s.repairTo].forEach((value, index) => near(value, expected[index], `${chip} ${parts} #${index}`));
  }
});

test("throttling: memory works only up to the cooling, the light is paid for the whole memory", () => {
  const weak = R.cardStats("cryp", q(80, 50, 0, 0, 0));
  assert.equal(weak.throttled, true);
  near(weak.speed, R.cardStats("cryp", q(50, 50, 0, 0, 0)).speed);
  near(weak.kw, 30 * 1.4);
  assert.equal(R.cardStats("cryp", q(50, 50, 0, 0, 0)).throttled, false);
  assert.equal(R.cardStats("cryp", q(50, 80, 0, 0, 0)).throttled, false);
});

test("speeds follow the shop cards: from the weakest one to twice the best one", () => {
  const { GPU_TYPES } = require("../lib/engine.js");
  for (const chip of R.CHIP_IDS) {
    const rates = GPU_TYPES.filter((gpu) => gpu.currency === chip).map((gpu) => gpu.rate * (R.CHIPS[chip].per === "h" ? 3600 : 1));
    near(R.CHIPS[chip].min, Math.min(...rates), chip);
    near(R.CHIPS[chip].max, 2 * Math.max(...rates), chip);
  }
});
