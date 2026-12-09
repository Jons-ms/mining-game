"use strict";
/* CRYP BANK transfers: the fee rules (lib/transfers.js) as pure functions. The Firestore side is in handlers.test.js. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const rules = require("../lib/transfers.js");

const code = (fn) => { try { fn(); } catch (error) { return error.code; } return "no error"; };

test("fee threshold: 50 000 ₴ pays nothing, 50 000,01 ₴ pays 5% of the whole amount", () => {
  assert.equal(rules.price("uah", 50000, 0).fee, 0);
  assert.equal(rules.price("uah", 49999.99, 0).fee, 0);
  assert.equal(rules.price("uah", 50000.01, 0).fee, 2500); // 2 500,0005 -> 2 500,00
  assert.equal(rules.price("uah", 60000, 0).fee, 3000); // the whole amount, not only the 10 000 above the threshold
});

test("the threshold is per transfer, not per day: what was sent earlier today changes nothing", () => {
  assert.equal(rules.price("uah", 2000, 49000).fee, 0);
  assert.equal(rules.price("uah", 40000, 1_000_000).fee, 0);
  assert.equal(rules.price("uah", 60000, 1_000_000).fee, 3000);
  assert.equal(rules.RULES.uah.dailyLimit, null, "UAH has no daily cap");
});

test("CRYP and Blue never pay a fee; their hard daily limits stay", () => {
  assert.equal(rules.price("cryp", 10000, 0).fee, 0);
  assert.equal(rules.price("blue", 1000, 0).fee, 0);
  assert.equal(code(() => rules.price("cryp", 10000.000001, 0)), "failed-precondition");
  assert.equal(code(() => rules.price("cryp", 1, 9999.5)), "failed-precondition");
  assert.equal(code(() => rules.price("blue", 1000.000001, 0)), "failed-precondition");
  assert.deepEqual(rules.settle("cryp", 9000, 0), { mode: null, debit: 9000, receive: 9000 });
});

test("mode A (top): the sender pays amount + fee, the recipient gets the amount", () => {
  assert.deepEqual(rules.settle("uah", 60000, 3000, "top"), { mode: "top", debit: 63000, receive: 60000 });
  assert.deepEqual(rules.settle("uah", 50000.01, 2500, "top"), { mode: "top", debit: 52500.01, receive: 50000.01 });
});

test("mode B (deduct): the sender pays the amount, the recipient gets amount - fee", () => {
  assert.deepEqual(rules.settle("uah", 60000, 3000, "deduct"), { mode: "deduct", debit: 60000, receive: 57000 });
  assert.deepEqual(rules.settle("uah", 50000.01, 2500, "deduct"), { mode: "deduct", debit: 50000.01, receive: 47500.01 });
});

test("with a fee there is no default mode: a missing or unknown mode is refused", () => {
  assert.equal(code(() => rules.settle("uah", 60000, 3000)), "invalid-argument");
  assert.equal(code(() => rules.settle("uah", 60000, 3000, "half")), "invalid-argument");
});

test("options: both modes with exact sums; A is unavailable, with the missing sum, when the balance is short", () => {
  assert.deepEqual(rules.options("uah", 60000, 3000, 100000), [
    { mode: "top", debit: 63000, receive: 60000, available: true, short: 0 },
    { mode: "deduct", debit: 60000, receive: 57000, available: true, short: 0 }
  ]);
  assert.deepEqual(rules.options("uah", 60000, 3000, 63000)[0].available, true, "exactly enough is enough");
  assert.deepEqual(rules.options("uah", 60000, 3000, 62000.5), [
    { mode: "top", debit: 63000, receive: 60000, available: false, short: 999.5 },
    { mode: "deduct", debit: 60000, receive: 57000, available: true, short: 0 }
  ]);
});

test("rounding: the fee is computed in kopecks and rounded to the kopeck, half up", () => {
  const cases = [
    [50000.1, 2500.01], // 2 500,005 -> half up
    [50000.09, 2500], // 2 500,0045
    [50000.3, 2500.02], // 2 500,015
    [50001.23, 2500.06], // 2 500,0615
    [99999.99, 5000], // 4 999,9995
    [123456.78, 6172.84], // 6 172,839
    [100000.01, 5000] // 5 000,0005
  ];
  for (const [amount, fee] of cases) assert.equal(rules.price("uah", amount, 0).fee, fee, String(amount));
  // Every kopeck of a range: the sums are whole kopecks and debit/receive differ from the amount by exactly the fee.
  for (let kopecks = 5_000_001; kopecks <= 5_002_000; kopecks += 1) {
    const amount = kopecks / 100;
    const { fee } = rules.price("uah", amount, 0);
    assert.equal(fee, rules.feeKopecks(kopecks) / 100);
    assert.equal(rules.feeKopecks(kopecks), Math.floor((kopecks * 5 + 50) / 100));
    const top = rules.settle("uah", amount, fee, "top");
    const deduct = rules.settle("uah", amount, fee, "deduct");
    assert.equal(Math.round(top.debit * 100), kopecks + rules.feeKopecks(kopecks));
    assert.equal(Math.round(deduct.receive * 100), kopecks - rules.feeKopecks(kopecks));
    assert.ok(Number.isInteger(Math.round(top.debit * 100)) && Math.abs(top.debit * 100 - Math.round(top.debit * 100)) < 1e-6);
  }
});
