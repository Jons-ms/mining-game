"use strict";
/* Bitc rate model (lib/bitc-market.js): the owner's expected behaviour, the curve, the sale integral and the noise. */
const assert = require("node:assert/strict");
const test = require("node:test");
const M = require("../lib/bitc-market.js");

const H = M.HOUR_MS;
const near = (actual, expected, tolerance, message) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message}: ${actual.toFixed(1)}, expected ${expected} ± ${tolerance}`);
};

/*
 * The owner's scenario: two players mining 33.6 and 24 Bitc/h for 96 h, on the curve alone (no noise).
 * `policy(hour, held, sell)` acts at the start of every whole hour; sales are capped at 100 Bitc each, so a bigger amount
 * is sold in several sales one after another, and each sale moves along the curve (M.sell).
 * Returns the price after each hour's actions ({ hour: price }).
 */
function scenario(policy, hours = 96) {
  const rates = [33.6, 24];
  const rate = rates.reduce((a, b) => a + b);
  let market = { n: 0, s: 0, rate, noise: { minute: 1, slow: 0, fast: 0 } };
  const held = [0, 0];
  const prices = {};
  const stepMs = M.MINUTE_MS;
  const sell = (player, amount) => {
    let left = amount;
    while (left > 1e-9) {
      const q = Math.min(M.MAX_SELL, left);
      market = M.sell(market, q).market;
      held[player] -= q;
      left -= q;
    }
  };
  for (let minute = 0; minute <= hours * 60; minute += 1) {
    if (minute % 60 === 0) {
      policy(minute / 60, held, sell);
      prices[minute / 60] = M.curvePrice(market.n, market.s, market.rate);
    }
    market.n = M.decayN(market.n, stepMs);
    rates.forEach((r, k) => {
      held[k] += r / 60;
      market.s += r / 60;
    });
  }
  return prices;
}

test("both players hold: 1097 at hour 12, 1228 at hour 96", () => {
  const prices = scenario(() => {});
  near(prices[12], 1097, 11, "hour 12");
  near(prices[96], 1228, 12, "hour 96");
  assert.ok(prices[96] > prices[48] && prices[48] > prices[12], "holding pushes the rate up");
});

test("both players sell every hour: about 812 right after the sales", () => {
  const prices = scenario((hour, held, sell) => {
    if (hour > 0) held.forEach((amount, player) => sell(player, amount));
  });
  near(prices[48], 812, 9, "hour 48");
  near(prices[96], 812, 9, "hour 96");
});

test("the 24 Bitc/h player dumps everything at hour 48: 1184 -> 654, about 1160 a day later", () => {
  const prices = scenario((hour, held, sell) => {
    if (hour === 48) sell(1, held[1]);
  });
  near(scenario(() => {})[48], 1184, 12, "before the dump");
  near(prices[48], 654, 7, "right after the dump");
  near(prices[72], 1160, 12, "24 h later");
});

test("the curve: 1305 at the top, 643 at the bottom; D never below 20", () => {
  assert.equal(M.curvePrice(0, 0, 0).toFixed(2), (1305 * Math.pow(643 / 1305, 1 / 3)).toFixed(2), "f = 0 -> e = 1/3");
  assert.equal(M.curvePrice(1e9, 0, 10), 643, "a full counter: the bottom");
  near(M.curvePrice(0, 1e12, 10), 1305, 1e-6, "everything held, nothing sold: the top");
  assert.equal(M.demand(0), 20);
  assert.equal(M.demand(10), 20);
  near(M.demand(100), 70, 1e-9, "0.7 x 100");
});

test("the counter N is taken away with tau = 8 h", () => {
  near(M.decayN(100, 8 * H), 100 / Math.E, 1e-9, "after tau");
  assert.equal(M.decayN(100, 0), 100);
  assert.equal(M.decayN(100, -5), 100, "a clock going back never grows N");
});

test("a sale moves along the curve: less than q x the price before, more than q x the price after", () => {
  const market = { n: 0, s: 500, rate: 40, noise: { minute: 1, slow: 0, fast: 0 } };
  const before = M.priceOf(market);
  const sale = M.sell(market, 100);
  const after = M.priceOf(sale.market);
  assert.ok(sale.gross < 100 * before && sale.gross > 100 * after, `${sale.gross} between ${100 * after} and ${100 * before}`);
  assert.equal(sale.market.n, 100);
  assert.equal(sale.market.s, 400);
  // Two sales of 50 give the same as one of 100 (one transaction, no shortcut by splitting).
  const half = M.sell(market, 50);
  const second = M.sell(half.market, 50);
  near(half.gross + second.gross, sale.gross, 1e-6, "50 + 50 = 100");
});

test("the rate shown and paid stays within 600-1400", () => {
  const top = { n: 0, s: 1e12, rate: 0, noise: { minute: 1, slow: 0.5, fast: 0.5 } };
  const bottom = { n: 1e9, s: 0, rate: 0, noise: { minute: 1, slow: -0.5, fast: -0.5 } };
  assert.ok(M.priceOf(top) <= 1400);
  assert.ok(M.priceOf(bottom) >= 600);
  near(M.priceOf(top), 1305 * Math.exp(0.07 * Math.tanh(1 / 0.07)), 1e-6, "the tanh cap: at most +7 %");
});

test("noise: the same key gives the same path, another key another path; nobody can step it without the key", () => {
  const start = { minute: 1000, slow: 0, fast: 0 };
  const a = M.advanceNoise(start, Buffer.from("key-a"), 1000 + 600);
  const again = M.advanceNoise(start, Buffer.from("key-a"), 1000 + 600);
  const b = M.advanceNoise(start, Buffer.from("key-b"), 1000 + 600);
  assert.deepEqual(a, again);
  assert.notDeepEqual(a, b);
  // Stepping in two parts gives exactly the same as in one (lazy reads in between change nothing).
  const half = M.advanceNoise(start, Buffer.from("key-a"), 1000 + 250);
  assert.deepEqual(M.advanceNoise(half, Buffer.from("key-a"), 1000 + 600), a);
});

test("noise: about 2.5 % and 1 % spread, news about once per 48 h, never more than 7 % in total", () => {
  const key = Buffer.from("statistics");
  let noise = { minute: 1, slow: 0, fast: 0 };
  const slow = [];
  const fast = [];
  let maxLog = 0;
  let news = 0;
  const minutes = 60 * 24 * 400; // 400 days
  const chance = 1 - Math.exp(-M.NOISE.newsPerHour / 60);
  for (let index = 0; index < minutes; index += 1) {
    const minute = noise.minute + 1;
    if (M.minuteUnits(key, minute)[4] < chance) news += 1;
    noise = M.stepMinute(noise, key, minute);
    if (index > 5000) {
      slow.push(noise.slow);
      fast.push(noise.fast);
    }
    maxLog = Math.max(maxLog, Math.abs(M.noiseLog(noise)));
  }
  const sd = (list) => Math.sqrt(list.reduce((sum, x) => sum + x * x, 0) / list.length);
  near(sd(fast), 0.01, 0.0015, "fast OU spread");
  // The slow one carries the news jumps too, so it spreads a little more than 2.5 %.
  assert.ok(sd(slow) > 0.02 && sd(slow) < 0.04, `slow OU spread ${sd(slow)}`);
  near(news, 400 * 24 / 48, 60, "news count over 400 days");
  assert.ok(maxLog < 0.07, "the soft cap");
});

test("a long silence is crossed in one exact step plus three days minute by minute", () => {
  const key = Buffer.from("k");
  const start = { minute: 10, slow: 0.02, fast: 0.01 };
  const far = M.advanceNoise(start, key, 10 + 30 * 1440);
  assert.equal(far.minute, 10 + 30 * 1440);
  assert.ok(Number.isFinite(far.slow) && Number.isFinite(far.fast));
});

test("marketAt moves N to now and the noise to the current minute; a missing document starts empty", () => {
  const key = Buffer.from("k");
  const now = 1_000 * H;
  const fresh = M.marketAt(undefined, now, key);
  assert.deepEqual([fresh.n, fresh.s, fresh.rate], [0, 0, 0]);
  const stored = { n: 80, nAt: now - 8 * H, s: 300, rate: 50, noise: { minute: M.minuteOf(now) - 10, slow: 0, fast: 0 } };
  const moved = M.marketAt(stored, now, key);
  near(moved.n, 80 / Math.E, 1e-9, "N decayed");
  assert.equal(moved.nAt, now);
  assert.equal(moved.noise.minute, M.minuteOf(now));
  assert.equal(moved.s, 300, "S never changes by itself");
});

test("chart history: one point per minute in the hour document, one per 5 minutes in the day document", () => {
  const key = Buffer.from("k");
  const now = 1_000 * H + 30 * M.MINUTE_MS;
  const stored = M.storedMarket({ ...M.newMarket(now - 20 * M.MINUTE_MS), historyAt: now - 20 * M.MINUTE_MS });
  const result = M.historyWrites(stored, now, key);
  const fine = result.writes.filter((write) => write.id.startsWith("hb-"));
  const coarse = result.writes.filter((write) => write.id.startsWith("db-"));
  assert.equal(fine.reduce((sum, write) => sum + Object.keys(write.data.bitc).length, 0), 20);
  assert.equal(coarse.reduce((sum, write) => sum + Object.keys(write.data.bitc).length, 0), 4);
  for (const write of result.writes) {
    for (const price of Object.values(write.data.bitc)) assert.ok(price >= 600 && price <= 1400);
  }
  assert.equal(result.market.historyAt, now);
  assert.ok(M.historyDue({ historyAt: now - 5 * M.MINUTE_MS }, now));
  assert.ok(!M.historyDue({ historyAt: now - 4 * M.MINUTE_MS }, now));
});

test("the Podium counts Bitc at (600 + 1400) / 2", () => {
  assert.equal(M.PODIUM_RATE, 1000);
});

test("the stock: a sale adds to it, only a purchase takes from it; a market from before it starts with N", () => {
  const key = Buffer.alloc(32, 1), now = Date.UTC(2026, 11, 30), old = { n: 7.5, nAt: now, s: 10, rate: 0, noise: { minute: M.minuteOf(now), slow: 0, fast: 0 }, historyAt: now };
  assert.equal(M.marketAt(old, now, key).stock, 7.5);
  const sold = M.storedMarket(M.sell(M.marketAt({ ...old, stock: 3 }, now, key), 10).market), later = M.marketAt(sold, now + 72 * H, key);
  assert.ok(later.n < 0.01);
  assert.equal(later.stock, 13);
  assert.equal(M.historyWrites(sold, now + H, key).market.stock, 13, "the chart keeps it");
  const { sum, market } = M.buy(later, 4);
  assert.deepEqual([market.stock, market.n, market.s, sum], [9, 0, later.s + 4, Math.round(400 * M.offerOf(later).ask) / 100]);
});

test("buying to sell at once always loses, however much and in whatever market", () => {
  for (const rate of [0, 60, 400]) for (const n of [0, 100, 400, 3000]) for (const s of [0, 200, 5000]) for (const slow of [-0.1, 0, 0.1]) for (const times of [1, 5, 40]) {
    const noise = { minute: 1, slow, fast: 0 };
    let market = { n, s, rate, stock: 1e6, noise }, paid = 0, got = 0;
    for (let i = 0; i < times; i += 1) { const done = M.buy(market, M.MAX_BUY); paid += done.sum; market = done.market; }
    for (let i = 0; i < times; i += 1) { const done = M.sell(market, M.MAX_SELL); got += done.gross; market = done.market; }
    assert.ok(got < paid, `${[rate, n, s, slow, times]}: paid ${paid}, got ${got}`);
  }
});
