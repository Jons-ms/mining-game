"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const market = require("../lib/market.js");

// Deterministic "random" sequence for reproducible steps.
const sequence = (...values) => { let i = 0; return () => values[i++ % values.length]; };

test("missing rate documents start at 1 UAH (CRYP) and 4.25 UAH (Blue), with no history point", () => {
  const step = market.tickMarket({}, 1000);
  assert.deepEqual(step.rates.cryp, { price: 1, trendDirection: 0, trendTicksLeft: 0, lastPriceAt: 1000 });
  assert.deepEqual(step.rates.blue, { price: 4.25, trendDirection: 0, trendTicksLeft: 0, lastPriceAt: 1000 });
  assert.deepEqual(Object.keys(step.rateWrites).sort(), ["blue", "cryp"]);
  assert.deepEqual(step.historyWrites, []);
});

test("a rate moves only when 5 s of server time have passed, and by exactly one step", () => {
  const stored = { cryp: { price: 2, trendDirection: 1, trendTicksLeft: 3, lastPriceAt: 10000 },
    blue: { price: 6, trendDirection: -1, trendTicksLeft: 3, lastPriceAt: 12000 } };
  const early = market.tickMarket(stored, 14999, sequence(0.5));
  assert.deepEqual(early.rateWrites, {});
  assert.deepEqual(early.historyWrites, []);
  assert.equal(early.rates.cryp.price, 2);

  const due = market.tickMarket(stored, 15000, sequence(0.5));
  assert.deepEqual(Object.keys(due.rateWrites), ["cryp"], "only CRYP is due");
  assert.equal(due.rates.cryp.price, Number((2 * 1.035).toFixed(4)), "an ongoing up-trend: +2.5% + 0.5 × 2%");
  assert.equal(due.rates.cryp.trendTicksLeft, 2);
  assert.equal(due.rates.cryp.lastPriceAt, 15000);

  // A break of a whole day still moves the rate by one step only.
  const later = market.tickMarket(stored, 10000 + 86400000, sequence(0.5));
  assert.equal(later.rates.cryp.price, due.rates.cryp.price);
});

test("CRYP: trends of 4–10 steps, steps of 2.5–4.5%, always inside 0.25–7 and turning away from the limits", () => {
  for (const [random, expectDirection, expectTicks] of [[sequence(0.1, 0, 0), 1, 3], [sequence(0.99, 0.999, 0), -1, 9]]) {
    const next = market.nextCrypPrice({ price: 1, trendDirection: 0, trendTicksLeft: 0 }, random);
    assert.equal(next.trendDirection, expectDirection);
    assert.equal(next.trendTicksLeft, expectTicks);
  }
  const top = market.nextCrypPrice({ price: 7, trendDirection: 1, trendTicksLeft: 5 }, sequence(0.5));
  assert.equal(top.trendDirection, -1);
  assert.ok(top.price < 7);
  const bottom = market.nextCrypPrice({ price: 0.25, trendDirection: -1, trendTicksLeft: 5 }, sequence(0.5));
  assert.equal(bottom.trendDirection, 1);
  assert.ok(bottom.price > 0.25);

  let rate = { price: 1, trendDirection: 0, trendTicksLeft: 0 };
  for (let i = 0; i < 5000; i += 1) {
    const next = market.nextCrypPrice(rate, Math.random);
    const change = Math.abs(next.price / market.RATES.cryp.clamp(rate.price) - 1);
    assert.ok(next.price >= 0.25 && next.price <= 7);
    assert.ok(change <= 0.0451 || next.price === 0.25 || next.price === 7, `step ${change}`);
    assert.ok(next.trendTicksLeft >= 0 && next.trendTicksLeft <= 9);
    rate = next;
  }
});

test("Blue: steps of 1.25–3%, always inside 4.25–13.75 and turning away from the limits", () => {
  const top = market.nextBluePrice({ price: 13.75, trendDirection: 1, trendTicksLeft: 5 }, sequence(0.5));
  assert.equal(top.trendDirection, -1);
  const bottom = market.nextBluePrice({ price: 4.25, trendDirection: -1, trendTicksLeft: 5 }, sequence(0.5));
  assert.equal(bottom.trendDirection, 1);
  assert.equal(bottom.price, Number((4.25 * (1 + 0.0125 + 0.5 * 0.0175)).toFixed(4)));
  let rate = { price: 4.25, trendDirection: 0, trendTicksLeft: 0 };
  for (let i = 0; i < 5000; i += 1) {
    const next = market.nextBluePrice(rate, Math.random);
    assert.ok(next.price >= 4.25 && next.price <= 13.75);
    assert.ok(Math.abs(next.price / rate.price - 1) <= 0.0301);
    rate = next;
  }
});

test("a broken or poisoned stored rate is repaired instead of freezing or escaping the range", () => {
  const now = 1_800_000_000_000;
  assert.deepEqual(market.normalizeRate("cryp", { price: "x", trendDirection: 5, trendTicksLeft: -2, lastPriceAt: now + 86400000 }, now),
    { price: 1, trendDirection: 0, trendTicksLeft: 0, lastPriceAt: 0 });
  assert.equal(market.normalizeRate("blue", { price: 99 }, now).price, 13.75);
  assert.equal(market.normalizeRate("blue", { price: -1 }, now).price, 4.25);
  // A timestamp up to 60 s ahead (allowed for old clients) is kept: it only delays the next step.
  assert.equal(market.normalizeRate("cryp", { price: 2, lastPriceAt: now + 30000 }, now).lastPriceAt, now + 30000);
  const step = market.tickMarket({ cryp: { price: 2, lastPriceAt: now + 86400000 }, blue: { price: 5, lastPriceAt: now } }, now);
  assert.deepEqual(Object.keys(step.rateWrites), ["cryp"], "a far-future timestamp cannot freeze the rate");
});

test("history: a point per 5 s step and per 5 min step, in the documents and slots the chart reads", () => {
  const at = Date.UTC(2026, 11, 5, 10, 0, 0); // exactly on a 5-minute boundary
  const step = market.tickMarket({ cryp: { price: 2, lastPriceAt: at - 5000 }, blue: { price: 5, lastPriceAt: at } }, at, sequence(0.5));
  const ids = step.historyWrites.map((write) => write.id).sort();
  assert.deepEqual(ids, [`d-cryp-${Math.floor(at / 86400000)}`, `h-cryp-${Math.floor(at / 3600000)}`]);
  const fine = step.historyWrites.find((write) => write.id.startsWith("h-")).data;
  assert.equal(fine.cur, "cryp");
  assert.equal(fine.start, Math.floor(at / 3600000) * 3600000);
  assert.equal(fine.t0, step.rates.cryp.price);
  assert.equal(fine.expireAt.getTime(), fine.start + 3 * 86400000);
  const coarse = step.historyWrites.find((write) => write.id.startsWith("d-")).data;
  assert.equal(coarse[`t${(at % 86400000) / 300000}`], step.rates.cryp.price);

  // 5 s later: a new fine point, but the same 5-minute step, so no coarse point.
  const next = market.tickMarket({ cryp: { ...step.rates.cryp }, blue: { price: 5, lastPriceAt: at + 1000 } }, at + 5000, sequence(0.5));
  assert.deepEqual(next.historyWrites.map((write) => write.id), [`h-cryp-${Math.floor(at / 3600000)}`]);
  assert.ok("t1" in next.historyWrites[0].data);
});

test("history: the first step after a break also stores the held rate at the start of the break", () => {
  const previousAt = Date.UTC(2026, 11, 5, 7, 0, 2);
  const now = previousAt + 3 * 3600000 + 10000;
  const step = market.tickMarket({ cryp: { price: 3.5, lastPriceAt: previousAt }, blue: { price: 5, lastPriceAt: now } }, now, sequence(0.5));
  const boundary = Date.UTC(2026, 11, 5, 7, 0, 5);
  const anchor = step.historyWrites.find((write) => write.id === `h-cryp-${Math.floor(boundary / 3600000)}`);
  assert.equal(anchor.data.t1, 3.5);
  const coarseAnchor = step.historyWrites.find((write) => write.id.startsWith("d-") && write.data.t85 !== undefined);
  assert.equal(coarseAnchor.data.t85, 3.5, "07:05 is 5-minute slot 85");
  // No anchor when the gap is shorter than 3 steps.
  assert.equal(market.gapAnchorWrite("fine", "cryp", { previousAt: now - 10000, previousPrice: 3, now }), null);
});

test("advanceMarket replays every missed 5 s step on the grid, never past now, and merges history per document", () => {
  const stored = { cryp: { price: 2, trendDirection: 1, trendTicksLeft: 50, lastPriceAt: 1000 },
    blue: { price: 6, trendDirection: -1, trendTicksLeft: 50, lastPriceAt: 1000 } };
  const result = market.advanceMarket(stored, 1000 + 12 * 5000 + 4999, sequence(0.5));
  assert.equal(result.rates.cryp.lastPriceAt, 1000 + 12 * 5000);
  assert.ok(result.rates.cryp.price > 2 && result.rates.blue.price < 6, "trends continue step after step");
  const ids = result.historyWrites.map((write) => write.id);
  assert.equal(new Set(ids).size, ids.length, "one write per history document");
  const fine = result.historyWrites.find((write) => write.id.startsWith("h-cryp-"));
  assert.equal(Object.keys(fine.data).filter((key) => /^t\d+$/.test(key)).length, 12);
  assert.deepEqual(market.advanceMarket(stored, 1000 + 4999, sequence(0.5)).rateWrites, {}, "nothing is due yet");
});

test("advanceMarket replays at most maxSteps, ending at the latest step, and creates missing rates", () => {
  const stored = { cryp: { price: 2, trendDirection: 1, trendTicksLeft: 5, lastPriceAt: 1000 },
    blue: { price: 6, trendDirection: -1, trendTicksLeft: 5, lastPriceAt: 1000 } };
  const result = market.advanceMarket(stored, 1000 + 100 * 5000, sequence(0.5), 10);
  assert.equal(result.rates.cryp.lastPriceAt, 1000 + 100 * 5000);
  assert.equal(market.advanceMarket({}, 5000).rates.cryp.price, 1);
});
