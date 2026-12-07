"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const clock = require("../lib/market-clock.js");
const market = require("../lib/market.js");

function fakeMarket(start) {
  let now = start;
  const runs = [];
  return {
    runs,
    deps: (presence) => ({
      now: () => now,
      sleep: async (ms) => { now += ms; },
      readPresence: async () => presence,
      runStep: async (step) => {
        runs.push({ step, at: now });
        return { rates: { cryp: { lastPriceAt: now }, blue: { lastPriceAt: now } } };
      }
    })
  };
}

test("online: a step every 10 s for about a minute, then the next run takes over", async () => {
  const start = Date.UTC(2026, 11, 2, 10, 0, 0);
  const fake = fakeMarket(start);
  const result = await clock.runMarketClock(fake.deps({ lastPlayerAt: start - 60000 }));
  assert.equal(result.mode, "live");
  assert.equal(result.steps, 6);
  assert.ok(fake.runs.every((run) => run.step === market.tickMarket));
  for (let i = 1; i < fake.runs.length; i += 1) assert.equal(fake.runs[i].at - fake.runs[i - 1].at, 10050);
  assert.ok(fake.runs[fake.runs.length - 1].at - start < clock.LIVE_BUDGET_MS);
});

test("offline (no heartbeat for 2.5 min, or never): a single idle step", async () => {
  const start = Date.UTC(2026, 11, 2, 10, 0, 0);
  for (const presence of [undefined, { lastPlayerAt: start - 151000 }]) {
    const fake = fakeMarket(start);
    const result = await clock.runMarketClock(fake.deps(presence));
    assert.equal(result.mode, "idle");
    assert.deepEqual(fake.runs.map((run) => run.step), [market.tickIdleMarket]);
  }
});

test("presence is written at most every 30 s", () => {
  assert.deepEqual(clock.presenceUpdate(undefined, 1000), { lastPlayerAt: 1000 });
  assert.equal(clock.presenceUpdate({ lastPlayerAt: 1000 }, 30999), null);
  assert.deepEqual(clock.presenceUpdate({ lastPlayerAt: 1000 }, 31000), { lastPlayerAt: 31000 });
});

test("old-format documents are written only while a tab with the old game.js is around", () => {
  const now = Date.UTC(2026, 11, 7, 12, 0, 0);
  assert.equal(clock.legacyMirror(undefined, now, true), false);
  assert.equal(clock.legacyMirror({ lastPlayerAt: now }, now, true), false);
  assert.equal(clock.legacyMirror({ lastLegacyAt: now - 150000 }, now, true), true, "live: an old tab in the game");
  assert.equal(clock.legacyMirror({ lastLegacyAt: now - 151000 }, now, true), false);
  assert.equal(clock.legacyMirror({ lastLegacyAt: now - 23 * 3600000 }, now, false), true, "idle: for a day after the old tab was seen");
  assert.equal(clock.legacyMirror({ lastLegacyAt: now - 25 * 3600000 }, now, false), false);
  assert.deepEqual(clock.presenceUpdate(undefined, 1000, true), { lastPlayerAt: 1000, lastLegacyAt: 1000 });
  assert.deepEqual(clock.presenceUpdate({ lastPlayerAt: 1000 }, 2000, true), { lastPlayerAt: 1000, lastLegacyAt: 2000 }, "a first old tab is marked at once");
  assert.equal(clock.presenceUpdate({ lastPlayerAt: 1000, lastLegacyAt: 1000 }, 2000, true), null);
});
