"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { buildPodiumSnapshot } = require("../lib/podium.js");

// `combined`: market/rates ({ cryp: {...}, blue: {...} }); `cryp` / `blue`: the old per-currency documents.
function fakeDb({ players, cryp, blue, combined, deposits }) {
  const writes = [];
  const market = { rates: combined, exchangeRate: cryp, blueExchangeRate: blue };
  const doc = (collection, id) => ({
    get: async () => {
      const data = collection === "market" ? market[id] : undefined;
      return { exists: data !== undefined, data: () => data };
    },
    set: async (value) => { writes.push({ path: `${collection}/${id}`, value }); }
  });
  return {
    writes,
    collection: (name) => ({
      doc: (id) => doc(name, id),
      get: async () => {
        assert.equal(name, "bankDeposits");
        const docs = (deposits || []).map(({ id, data }) => ({ id, data: () => data }));
        return { docs, size: docs.length };
      },
      where: (field, op, value) => ({
        get: async () => {
          assert.deepEqual([name, field, op, value], ["players", "serverManaged", "==", true]);
          const docs = players.map(({ id, data }) => ({ id, data: () => data }));
          return { docs, size: docs.length };
        }
      })
    })
  };
}

test("the snapshot ranks only migrated players with the current rates and writes one document", async () => {
  const db = fakeDb({
    players: [
      { id: "a", data: { playerName: "Alpha", cash: 100, cryp: 10, blue: 1 } },
      { id: "b", data: { playerName: "Bravo", cash: 500, cryp: 0, blue: 0 } }
    ],
    cryp: { price: 2 }, blue: { price: 10 }
  });
  const marker = { serverTimestamp: true };
  const rows = await buildPodiumSnapshot(db, { serverTimestamp: () => marker });
  assert.equal(rows, 2);
  assert.equal(db.writes.length, 1);
  assert.equal(db.writes[0].path, "podium/current");
  assert.deepEqual(db.writes[0].value.entries.map((e) => [e.rank, e.nickname, e.totalCapital]), [[1, "Bravo", 500], [2, "Alpha", 130]]);
  assert.equal(db.writes[0].value.updatedAt, marker);
  assert.ok(db.writes[0].value.entries.every((e) => !("uid" in e)));
});

test("missing rate documents fall back to the start rates instead of failing", async () => {
  const db = fakeDb({ players: [{ id: "a", data: { playerName: "Alpha", cash: 0, cryp: 4, blue: 0 } }] });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  assert.deepEqual(db.writes[0].value.rates, { cryp: 0.25, blue: 4.25, bitc: 1000 });
  assert.equal(db.writes[0].value.entries[0].totalCapital, 1);
});

test("the combined rate document market/rates is used when it exists (and the old documents are then ignored)", async () => {
  const db = fakeDb({
    players: [{ id: "a", data: { playerName: "Alpha", cash: 0, cryp: 4, blue: 1 } }],
    cryp: { price: 99 }, blue: { price: 99 },
    combined: { cryp: { price: 2, lastPriceAt: 1 }, blue: { price: 10, lastPriceAt: 1 } }
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  assert.deepEqual(db.writes[0].value.rates, { cryp: 2, blue: 10, bitc: 1000 });
  assert.equal(db.writes[0].value.entries[0].totalCapital, 18);
});
