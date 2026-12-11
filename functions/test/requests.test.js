"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const rules = require("../lib/requests.js");

test("the owner's numbers: 24 h, 3 per player, 6 in all, a comment of up to 40 characters", () => {
  assert.deepEqual([rules.TTL_MS, rules.MAX_PER_TARGET, rules.MAX_ACTIVE, rules.COMMENT_MAX], [86400000, 3, 6, 40]);
});

test("the comment is trimmed, its spaces and control or direction characters collapse, and 40 characters is the limit", () => {
  assert.equal(rules.cleanComment("  за\n\tобмін‮  "), "за обмін");
  assert.equal(rules.cleanComment(undefined), "");
  assert.equal(rules.cleanComment("ї".repeat(40)), "ї".repeat(40));
  assert.throws(() => rules.cleanComment("ї".repeat(41)), { code: "invalid-argument" });
});

test("amounts: at least 0,01, the currency's decimals, crypto at most its daily transfer limit", () => {
  assert.equal(rules.checkAmount("uah", "12.5"), 12.5);
  assert.equal(rules.checkAmount("cryp", 10000), 10000);
  for (const [currency, amount] of [["uah", 0.001], ["uah", 0], ["uah", -5], ["uah", NaN], ["cryp", 10000.5], ["blue", 1001], ["uah", 2e9]]) {
    assert.throws(() => rules.checkAmount(currency, amount), { code: "invalid-argument" }, currency + " " + amount);
  }
  assert.throws(() => rules.checkAmount("gold", 1), { code: "invalid-argument" });
});

test("limits count active requests only: open and not past 24 h, or being paid", () => {
  const now = 1000;
  const open = (to, extra = {}) => ({ to, status: "open", expiresAt: now + 1, ...extra });
  assert.doesNotThrow(() => rules.checkLimits([open("a"), open("a"), open("a", { expiresAt: now })], "a", now));
  assert.throws(() => rules.checkLimits([open("a"), open("a"), open("a", { status: "paying" })], "a", now), { code: "resource-exhausted" });
  assert.doesNotThrow(() => rules.checkLimits([open("a"), open("a"), open("a")], "b", now));
  assert.throws(() => rules.checkLimits(["a", "b", "c", "d", "e", "f"].map((to) => open(to)), "g", now), { code: "resource-exhausted" });
});

test("ids are opaque and stable: the same operation gives the same request, a block key differs per owner", () => {
  assert.equal(rules.requestId("u1", "op12345678"), rules.requestId("u1", "op12345678"));
  assert.notEqual(rules.requestId("u1", "op12345678"), rules.requestId("u2", "op12345678"));
  assert.ok(!rules.requestId("u1", "op12345678").includes("u1"));
  assert.notEqual(rules.blockKey("a", "b"), rules.blockKey("c", "b"));
  assert.equal(rules.nameKey(" Bob "), rules.nameKey("bob"));
});
