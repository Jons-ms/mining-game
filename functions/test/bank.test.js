"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const bank = require("../lib/bank.js");

test("card numbers have 16 digits and the currency prefix", () => {
  for (const [currency, prefix] of Object.entries(bank.CURRENCIES)) {
    for (let i = 0; i < 100; i += 1) {
      const number = bank.generateCardNumber(currency);
      assert.match(number, /^[0-9]{16}$/);
      assert.ok(number.startsWith(prefix));
      assert.ok(bank.isValidCardNumber(number));
    }
  }
});

test("unknown currencies (EURO) get no card; any 16 digits can be a card, since players choose numbers of their own", () => {
  assert.equal(bank.generateCardNumber("euro"), null);
  const valid = bank.generateCardNumber("uah");
  assert.equal(bank.isValidCardNumber(valid.slice(0, 15) + String((Number(valid[15]) + 1) % 10)), true);
  for (const wrong of ["abc", valid.slice(1), valid + "0", valid.slice(0, 15) + " ", Number(valid), null]) assert.equal(bank.isValidCardNumber(wrong), false);
});

test("a number of the player's own costs 50 000 UAH for every digit that differs", () => {
  assert.equal(bank.DIGIT_PRICE, 50000);
  assert.equal(bank.changedDigits("9001123412341234", "9001123412341234"), 0);
  assert.equal(bank.changedDigits("9001123412341234", "9001777712341235"), 5);
});

test("the account id is tied to one player and currency", () => {
  assert.equal(bank.accountId("u1", "cryp"), "u1_cryp");
});

test("the same numbers are valid in the browser and on the server", () => {
  const Browser = require("../../bank.js");
  for (let i = 0; i < 50; i += 1) {
    const number = bank.generateCardNumber("blue");
    assert.ok(Browser.isValidCardNumber(number));
  }
  assert.deepEqual(Browser.CURRENCIES.map((c) => [c.id, c.prefix]), Object.entries(bank.CURRENCIES));
});
