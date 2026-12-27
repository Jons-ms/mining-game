"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const bank = require("../lib/bank.js");
const rules = require("../lib/transfers.js");
const { createService } = require("../lib/transfer-service.js");

// A tiny in-memory Firestore: enough for the contacts actions (doc get, set, transactions).
function fakeDb(initial = {}) {
  const store = new Map(Object.entries(initial));
  const ref = (path) => ({ path, get: async () => ({ exists: store.has(path), data: () => store.get(path) }) });
  return {
    store,
    collection: (name) => ({ doc: (id) => ref(`${name}/${id}`) }),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, value) => store.set(r.path, value) }),
  };
}

// Player u1 is the sender; every other player gets one card per currency given in `cards`.
function seed(others) {
  const initial = { "players/u1": { playerName: "Alpha", serverManaged: true, cash: 100, cryp: 0, blue: 0 } };
  const numbers = [];
  for (const { uid, name, currency } of others) {
    initial[`players/${uid}`] = { playerName: name, serverManaged: true };
    const number = bank.generateCardNumber(currency);
    initial[`cardNumbers/${number}`] = { uid, currency };
    numbers.push(number);
  }
  return { db: fakeDb(initial), numbers };
}

const FieldValue = {};

test("a saved contact shows the nickname the player gave it, or the game nickname when none is given", async () => {
  const { db, numbers } = seed([{ uid: "u2", name: "Bravo", currency: "uah" }, { uid: "u3", name: "Charlie", currency: "uah" }]);
  const service = createService(db, FieldValue);
  const named = await service.addContact("u1", { cardNumber: numbers[0].replace(/(\d{4})/g, "$1 ").trim(), alias: "  Мій   друг ", currency: "uah" });
  assert.deepEqual(named.items, [{ cardNumber: numbers[0], currency: "uah", nickname: "Мій друг" }]);
  const plain = await service.addContact("u1", { cardNumber: numbers[1], currency: "uah" });
  assert.equal(plain.items[1].nickname, "Charlie");
});

test("the alias is limited to 20 characters", async () => {
  const { db, numbers } = seed([{ uid: "u2", name: "Bravo", currency: "uah" }]);
  const service = createService(db, FieldValue);
  await assert.rejects(service.addContact("u1", { cardNumber: numbers[0], alias: "x".repeat(21), currency: "uah" }), { code: "invalid-argument" });
});

test("adding your own card, an unknown card or a bad number is refused", async () => {
  const { db, numbers } = seed([{ uid: "u2", name: "Bravo", currency: "uah" }]);
  const service = createService(db, FieldValue);
  await assert.rejects(service.addContact("u2", { cardNumber: numbers[0], currency: "uah" }), { code: "failed-precondition" });
  await assert.rejects(service.addContact("u1", { cardNumber: bank.generateCardNumber("blue"), currency: "blue" }), { code: "not-found" });
  await assert.rejects(service.addContact("u1", { cardNumber: "123", currency: "uah" }), { code: "invalid-argument" });
});

test("adding the same card again changes its nickname and keeps one contact", async () => {
  const { db, numbers } = seed([{ uid: "u2", name: "Bravo", currency: "uah" }]);
  const service = createService(db, FieldValue);
  await service.addContact("u1", { cardNumber: numbers[0], alias: "Один", currency: "uah" });
  const again = await service.addContact("u1", { cardNumber: numbers[0], alias: "Два", currency: "uah" });
  assert.deepEqual(again.items, [{ cardNumber: numbers[0], currency: "uah", nickname: "Два" }]);
});

test("the limit is 6 contacts per card, so a card in another currency still has its own 6", async () => {
  const others = [];
  for (let i = 0; i < 7; i += 1) others.push({ uid: `p${i}`, name: `Player${i}`, currency: "uah" });
  others.push({ uid: "c1", name: "Crypto", currency: "cryp" });
  const { db, numbers } = seed(others);
  const service = createService(db, FieldValue);
  const uahNumbers = numbers.slice(0, 7);
  // Fill the saved list directly: each add is also a card lookup, which is rate-limited per minute on its own.
  assert.equal(rules.MAX_CONTACTS_PER_CARD, 6);
  db.store.set("bankContacts/u1", { list: uahNumbers.slice(0, 6).map((cardNumber) => ({ cardNumber, currency: "uah", alias: "x" })) });
  await assert.rejects(service.addContact("u1", { cardNumber: uahNumbers[6], currency: "uah" }), { code: "failed-precondition" });
  const cryp = await service.addContact("u1", { cardNumber: numbers[7], currency: "cryp" });
  assert.equal(cryp.items.filter((item) => item.currency === "cryp").length, 1);
});

test("removing a contact takes it off", async () => {
  const { db, numbers } = seed([{ uid: "u2", name: "Bravo", currency: "uah" }, { uid: "u3", name: "Charlie", currency: "uah" }]);
  const service = createService(db, FieldValue);
  await service.addContact("u1", { cardNumber: numbers[0], currency: "uah" });
  await service.addContact("u1", { cardNumber: numbers[1], currency: "uah" });
  const after = await service.removeContact("u1", numbers[0]);
  assert.deepEqual(after.items.map((item) => item.cardNumber), [numbers[1]]);
});

test("a contact whose card no longer exists drops out of the list", async () => {
  const { db, numbers } = seed([{ uid: "u2", name: "Bravo", currency: "uah" }]);
  const service = createService(db, FieldValue);
  await service.addContact("u1", { cardNumber: numbers[0], currency: "uah" });
  db.store.delete(`cardNumbers/${numbers[0]}`);
  assert.deepEqual((await service.contacts("u1")).items, []);
});

test("a card keeps contacts of its own currency only: a card of another currency is refused", async () => {
  const { db, numbers } = seed([{ uid: "u2", name: "Bravo", currency: "cryp" }]);
  const service = createService(db, FieldValue);
  await assert.rejects(service.addContact("u1", { cardNumber: numbers[0], currency: "uah" }), { code: "failed-precondition", message: /CRYP/ });
  await assert.rejects(service.addContact("u1", { cardNumber: numbers[0] }), { code: "invalid-argument" });
  assert.equal(db.store.has("bankContacts/u1"), false);
  const saved = await service.addContact("u1", { cardNumber: numbers[0], currency: "cryp" });
  assert.deepEqual(saved.items, [{ cardNumber: numbers[0], currency: "cryp", nickname: "Bravo" }]);
});

test("the same nickname may be saved for several cards: one player's card in each currency, or two cards of one currency", async () => {
  const { db, numbers } = seed([
    { uid: "u2", name: "Bravo", currency: "uah" }, { uid: "u2", name: "Bravo", currency: "cryp" }, { uid: "u2", name: "Bravo", currency: "blue" },
    { uid: "u3", name: "Charlie", currency: "uah" },
  ]);
  const service = createService(db, FieldValue);
  await service.addContact("u1", { cardNumber: numbers[0], currency: "uah" });
  await service.addContact("u1", { cardNumber: numbers[1], currency: "cryp" });
  await service.addContact("u1", { cardNumber: numbers[2], currency: "blue" });
  const all = await service.addContact("u1", { cardNumber: numbers[3], alias: "Bravo", currency: "uah" });
  assert.deepEqual(all.items.map((item) => [item.currency, item.nickname, item.cardNumber]), [
    ["uah", "Bravo", numbers[0]], ["cryp", "Bravo", numbers[1]], ["blue", "Bravo", numbers[2]], ["uah", "Bravo", numbers[3]],
  ]);
  const after = await service.removeContact("u1", numbers[0]);
  assert.deepEqual(after.items.map((item) => item.cardNumber), [numbers[1], numbers[2], numbers[3]]);
});

test("the limits screen: what was sent today counts, yesterday's total and an unused currency read as zero", async () => {
  const today = rules.dayKey(Date.now());
  const { db } = seed([]);
  db.store.set("transferLimits/u1", { day: today, uah: 12000.5, blue: 250 });
  const service = createService(db, FieldValue);
  const answer = await service.limits("u1");
  assert.equal(answer.day, today);
  const by = Object.fromEntries(answer.items.map((item) => [item.currency, item]));
  assert.deepEqual(by.uah, { currency: "uah", limit: 50000, used: 12000.5, left: 37999.5, hard: false });
  assert.deepEqual(by.blue, { currency: "blue", limit: 1000, used: 250, left: 750, hard: true });
  assert.deepEqual(by.cryp, { currency: "cryp", limit: 10000, used: 0, left: 10000, hard: true });
  assert.deepEqual(by.bitc, { currency: "bitc", limit: 20, used: 0, left: 20, hard: true });
  db.store.set("transferLimits/u1", { day: "2000-01-01", uah: 99999 });
  assert.equal((await service.limits("u1")).items.find((item) => item.currency === "uah").used, 0);
  assert.equal((await createService(fakeDb(), FieldValue).limits("nobody")).items.length, 4);
});
