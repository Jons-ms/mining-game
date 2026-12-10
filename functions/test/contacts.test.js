"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const bank = require("../lib/bank.js");
const rules = require("../lib/transfers.js");
const { createService } = require("../lib/transfer-service.js");

// A tiny in-memory Firestore: enough for the contacts actions (doc get, set, transactions).
function fakeDb(initial = {}) {
  const store = new Map(Object.entries(initial));
  const ref = (path) => ({
    path,
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
  });
  const db = {
    store,
    collection: (name) => ({ doc: (id) => ref(`${name}/${id}`) }),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, value) => store.set(r.path, value) }),
  };
  return db;
}

const FieldValue = {};

function seed({ owner = "u1", others = {} } = {}) {
  const cardOf = (uid, currency) => bank.generateCardNumber(currency);
  const initial = { "players/u1": { playerName: "Alpha", serverManaged: true, cash: 100, cryp: 0, blue: 0 } };
  const cards = {};
  for (const [uid, name] of Object.entries(others)) {
    initial[`players/${uid}`] = { playerName: name, serverManaged: true };
    const number = cardOf(uid, "uah");
    cards[number] = { uid, currency: "uah" };
    initial[`cardNumbers/${number}`] = { uid, currency: "uah" };
  }
  return { db: fakeDb(initial), cards, owner };
}

test("a saved contact shows the recipient's nickname and is looked up again on every list", async () => {
  const { db, cards } = seed({ others: { u2: "Bravo" } });
  const service = createService(db, FieldValue);
  const [cardNumber] = Object.keys(cards);
  const added = await service.addContact("u1", { cardNumber: cardNumber.replace(/(\d{4})/g, "$1 ").trim() });
  assert.deepEqual(added.items, [{ cardNumber, currency: "uah", nickname: "Bravo" }]);

  db.store.get("players/u2").playerName = "Bravo2";
  assert.equal((await service.contacts("u1")).items[0].nickname, "Bravo2");
});

test("adding your own card, an unknown card or a bad number is refused", async () => {
  const { db, cards } = seed({ others: { u2: "Bravo" } });
  const service = createService(db, FieldValue);
  const [cardNumber] = Object.keys(cards);
  await assert.rejects(service.addContact("u2", { cardNumber }), { code: "failed-precondition" });
  await assert.rejects(service.addContact("u1", { cardNumber: bank.generateCardNumber("blue") }), { code: "not-found" });
  await assert.rejects(service.addContact("u1", { cardNumber: "123" }), { code: "invalid-argument" });
});

test("adding the same card twice keeps one contact", async () => {
  const { db, cards } = seed({ others: { u2: "Bravo" } });
  const service = createService(db, FieldValue);
  const [cardNumber] = Object.keys(cards);
  await service.addContact("u1", { cardNumber });
  const again = await service.addContact("u1", { cardNumber });
  assert.equal(again.items.length, 1);
});

test("the list is capped, and removing a contact takes it off", async () => {
  const others = {};
  for (let i = 0; i < rules.MAX_CONTACTS + 1; i += 1) others[`p${i}`] = `Player${i}`;
  const { db, cards } = seed({ others });
  const service = createService(db, FieldValue);
  const numbers = Object.keys(cards);
  // Fill the saved list directly: each add is also a card lookup, which is rate-limited per minute on its own.
  db.store.set("bankContacts/u1", { list: numbers.slice(0, rules.MAX_CONTACTS).map((cardNumber) => ({ cardNumber, currency: "uah" })) });
  await assert.rejects(service.addContact("u1", { cardNumber: numbers[rules.MAX_CONTACTS] }), { code: "failed-precondition" });

  const after = await service.removeContact("u1", numbers[0]);
  assert.equal(after.items.length, rules.MAX_CONTACTS - 1);
  assert.ok(!after.items.some((item) => item.cardNumber === numbers[0]));
});

test("a contact whose card no longer exists drops out of the list", async () => {
  const { db, cards } = seed({ others: { u2: "Bravo" } });
  const service = createService(db, FieldValue);
  const [cardNumber] = Object.keys(cards);
  await service.addContact("u1", { cardNumber });
  db.store.delete(`cardNumbers/${cardNumber}`);
  assert.deepEqual((await service.contacts("u1")).items, []);
});
