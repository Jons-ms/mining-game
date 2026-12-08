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

test("a rate moves only when 10 s of server time have passed, and by exactly one step", () => {
  assert.equal(market.PRICE_UPDATE_INTERVAL, 10000);
  const stored = { cryp: { price: 2, trendDirection: 1, trendTicksLeft: 3, lastPriceAt: 5000 },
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
  const later = market.tickMarket(stored, 5000 + 86400000, sequence(0.5));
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

test("history: a point per 10 s step and per 5 min step, in the documents and slots the chart reads", () => {
  const at = Date.UTC(2026, 11, 5, 10, 0, 0); // exactly on a 5-minute boundary
  const step = market.tickMarket({ cryp: { price: 2, lastPriceAt: at - 10000 }, blue: { price: 5, lastPriceAt: at } }, at, sequence(0.5));
  const ids = step.historyWrites.map((write) => write.id).sort();
  assert.deepEqual(ids, [`d-cryp-${Math.floor(at / 86400000)}`, `h-cryp-${Math.floor(at / 3600000)}`]);
  const fine = step.historyWrites.find((write) => write.id.startsWith("h-")).data;
  assert.equal(fine.cur, "cryp");
  assert.equal(fine.start, Math.floor(at / 3600000) * 3600000);
  assert.equal(fine.t0, step.rates.cryp.price);
  assert.equal(fine.expireAt.getTime(), fine.start + 3 * 86400000);
  const coarse = step.historyWrites.find((write) => write.id.startsWith("d-")).data;
  assert.equal(coarse[`t${(at % 86400000) / 300000}`], step.rates.cryp.price);

  // 10 s later: a new fine point (slot 2 of the 5 s grid the chart reads), but the same 5-minute step, so no coarse point.
  const next = market.tickMarket({ cryp: { ...step.rates.cryp }, blue: { price: 5, lastPriceAt: at + 1000 } }, at + 10000, sequence(0.5));
  assert.deepEqual(next.historyWrites.map((write) => write.id), [`h-cryp-${Math.floor(at / 3600000)}`]);
  assert.ok("t2" in next.historyWrites[0].data);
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

test("quiet hours are 01:00–07:00 Kyiv time (winter UTC+2, summer UTC+3)", () => {
  const at = (iso) => market.isQuietHour(Date.parse(iso));
  assert.equal(at("2026-12-01T22:59:00Z"), false, "00:59");
  assert.equal(at("2026-12-01T23:00:00Z"), true, "01:00");
  assert.equal(at("2026-12-02T04:59:00Z"), true, "06:59");
  assert.equal(at("2026-12-02T05:00:00Z"), false, "07:00");
  assert.equal(at("2026-07-01T21:30:00Z"), false, "00:30 in summer");
  assert.equal(at("2026-07-01T22:00:00Z"), true, "01:00 in summer");
});

test("tickIdleMarket steps only after 4.5 min of stillness, and once per clock hour in the quiet hours", () => {
  const day = Date.UTC(2026, 11, 2, 10, 0, 0);
  const stored = { cryp: { price: 2, trendDirection: 1, trendTicksLeft: 5, lastPriceAt: day },
    blue: { price: 6, trendDirection: -1, trendTicksLeft: 5, lastPriceAt: day } };
  assert.deepEqual(market.tickIdleMarket(stored, day + 269999, sequence(0.5)).rateWrites, {});
  assert.deepEqual(Object.keys(market.tickIdleMarket(stored, day + 270000, sequence(0.5)).rateWrites).sort(), ["blue", "cryp"]);
  const night = Date.UTC(2026, 11, 2, 0, 0, 0); // 02:00 Kyiv
  // Last moved at 01:00: due at 02:00, not before.
  const old = { cryp: { ...stored.cryp, lastPriceAt: night - 3600000 }, blue: { ...stored.blue, lastPriceAt: night - 3600000 } };
  assert.deepEqual(market.tickIdleMarket(old, night - 60000, sequence(0.5)).rateWrites, {}, "01:59: same clock hour");
  const result = market.tickIdleMarket(old, night, sequence(0.5));
  assert.deepEqual(Object.keys(result.rateWrites).sort(), ["blue", "cryp"]);
  assert.ok(result.historyWrites.length > 0, "with its chart points");
  // Moved at 02:00: nothing more until 03:00, and only the currency that is due moves.
  const moved = { cryp: result.rateWrites.cryp, blue: old.blue };
  const later = market.tickIdleMarket(moved, night + 1800000, sequence(0.5));
  assert.deepEqual(Object.keys(later.rateWrites), ["blue"]);
  assert.equal(later.rates.cryp.price, result.rateWrites.cryp.price);
  assert.ok(later.historyWrites.every((write) => !write.id.includes("-cryp-")));
});

test("combined documents: both currencies of a step go into one rate document and one history document per bucket", () => {
  const at = Date.UTC(2026, 11, 5, 10, 0, 0);
  const step = market.tickMarket({ cryp: { price: 2, lastPriceAt: at - 10000 }, blue: { price: 5, lastPriceAt: at - 10000 } }, at, sequence(0.5));
  assert.deepEqual(market.combinedRates(step.rates), {
    cryp: { ...step.rates.cryp }, blue: { ...step.rates.blue }
  });
  assert.equal(market.combinedRates({ cryp: step.rates.cryp }), null, "never a document with one currency missing");
  const writes = market.combinedHistoryWrites(step.historyWrites);
  const hour = Math.floor(at / 3600000);
  const day = Math.floor(at / 86400000);
  assert.deepEqual(writes.map((write) => write.id).sort(), [`d2-${day}`, `h2-${hour}`]);
  const fine = writes.find((write) => write.id === `h2-${hour}`).data;
  assert.deepEqual(fine.cryp, { t0: step.rates.cryp.price });
  assert.deepEqual(fine.blue, { t0: step.rates.blue.price });
  assert.equal(fine.start, hour * 3600000);
  assert.equal(fine.expireAt.getTime(), fine.start + 3 * 86400000);
  assert.deepEqual(market.storedFromCombined({ cryp: { price: 2 }, updatedAt: 1 }), { cryp: { price: 2 } });
  assert.deepEqual(market.combinedHistoryWrites([{ id: "h2-1", data: { start: 1, cryp: { t0: 1 } } }]), [], "only old ids are converted");
});
