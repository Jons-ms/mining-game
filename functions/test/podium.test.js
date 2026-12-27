"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { buildPodiumSnapshot } = require("../lib/podium.js");

// `combined`: market/rates ({ cryp: {...}, blue: {...} }); `cryp` / `blue`: the old per-currency documents.
// `labs`: [{ id, data }] for labs/{uid}; `market`: labMarket/main; `coins`: labCoins/main (already packed).
function fakeDb({ players, cryp, blue, combined, deposits, labs, market, coins }) {
  const writes = [];
  const rates = { rates: combined, exchangeRate: cryp, blueExchangeRate: blue };
  const singles = { labMarket: { main: market }, labCoins: { main: coins } };
  const lists = { bankDeposits: deposits, labs };
  const doc = (collection, id) => ({
    get: async () => {
      const data = collection === "market" ? rates[id] : (singles[collection] || {})[id];
      return { exists: data !== undefined, data: () => data };
    },
    set: async (value) => { writes.push({ path: `${collection}/${id}`, value }); }
  });
  return {
    writes,
    collection: (name) => ({
      doc: (id) => doc(name, id),
      get: async () => {
        assert.ok(Object.prototype.hasOwnProperty.call(lists, name), `unexpected query on ${name}`);
        const docs = (lists[name] || []).map(({ id, data }) => ({ id, data: () => data }));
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

// ---- What the laboratory and the farm add (owner's rule of 27.12.2026) ----

const packCoins = (board) => ({ rev: 1, data: JSON.stringify(board) });
// A coin of the market: the price of its reserve is `reserve / left`.
const coin = (id, uid, { reserve, left }) => ({ id, uid, code: "3005", tick: id.toUpperCase(), reserve, left, share: 50, rest: 0, earned: 0, last: 0, hist: [], flow: [] });
const openLab = (extra = {}) => ({ schema: 1, openedAt: 1, settledAt: 1, ...extra });

test("the Vault of the laboratory counts at the rates of the snapshot, and the building adds 500 000 once", async () => {
  const db = fakeDb({
    players: [
      { id: "a", data: { playerName: "Alpha", cash: 0 } },
      { id: "b", data: { playerName: "Bravo", cash: 0 } }
    ],
    cryp: { price: 2 }, blue: { price: 10 },
    labs: [{ id: "a", data: openLab({ vault: { uah: 1000, cryp: 100, blue: 10, bitc: 2 } }) }]
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  // 500 000 for the building + 1000 UAH + 100 x 2 + 10 x 10 + 2 x 1000 = 503 300. Bravo has no laboratory at all.
  assert.deepEqual(db.writes[0].value.entries.map((e) => [e.nickname, e.totalCapital]), [["Alpha", 503300], ["Bravo", 0]]);
});

test("the Fund is never capital, and a laboratory that was never opened adds nothing", async () => {
  const db = fakeDb({
    players: [{ id: "a", data: { playerName: "Alpha", cash: 7 } }],
    labs: [{ id: "a", data: { schema: 1, openedAt: 0, fund: 9999999, vault: { uah: 500 } } }]
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  assert.equal(db.writes[0].value.entries[0].totalCapital, 7);
});

test("the money frozen in the Auction counts: the leading bid of a bidding and the whole price of an order", async () => {
  const db = fakeDb({
    players: [
      { id: "a", data: { playerName: "Alpha", cash: 0 } },
      { id: "b", data: { playerName: "Bravo", cash: 0 } },
      { id: "c", data: { playerName: "Cesar", cash: 0 } }
    ],
    market: {
      schema: 1, rev: 3,
      // Alpha was outbid, so her money is back in the Vault already; only Bravo's last bid is still on the board.
      lots: [{ id: "l1", mode: "bid", uid: "c", bids: [{ uid: "a", amount: 1000 }, { uid: "b", amount: 1500 }] },
             { id: "l2", mode: "lot", uid: "c", price: 8000, bids: [] }],
      orders: [{ id: "o1", uid: "a", price: 400 }]
    }
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  // Cesar's own lot and bidding are things, not money: the Podium does not count the goods of the Auction.
  assert.deepEqual(db.writes[0].value.entries.map((e) => [e.nickname, e.totalCapital]), [["Bravo", 1500], ["Alpha", 400], ["Cesar", 0]]);
});

test("the coins of other players count at the price of the reserve; the coins of the creator never do", async () => {
  const db = fakeDb({
    players: [
      { id: "maker", data: { playerName: "Maker", cash: 0 } },
      { id: "buyer", data: { playerName: "Buyer", cash: 0 } }
    ],
    labs: [{ id: "maker", data: openLab({ mined: { m1: 500 }, fund: 1e6 }) }],
    coins: packCoins({
      rev: 1, ids: 9, codes: 3005, names: {},
      coins: { m1: coin("m1", "maker", { reserve: 2000, left: 100 }) }, // the price of the reserve is 20 UAH
      hold: { buyer: { m1: { n: 3, cost: 90 } } },
      offers: [
        { id: "f1", uid: "buyer", coin: "m1", n: 2, price: 25, cost: 60 }, // bought coins put up for sale again
        { id: "f2", uid: "maker", coin: "m1", n: 40, price: 30, cost: 0 }  // the unsold part of the creator's own batch
      ],
      sent: [{ id: "s1", from: "buyer", to: "maker", coin: "m1", n: 1, fee: 0, cost: 30 }]
    })
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  // Buyer: 3 on the card + 2 on sale + 1 on the way = 6 x 20 = 120. Maker gets only the 500 000 of the building: neither the
  // 500 mined coins, nor the 40 unsold ones of the batch, nor the Fund are capital.
  assert.deepEqual(db.writes[0].value.entries.map((e) => [e.nickname, e.totalCapital]), [["Maker", 500000], ["Buyer", 120]]);
});

test("the video cards count at half their price, on every field and in the storage", async () => {
  const gpu = (id, cost) => ({ id, name: id, icon: "▰", rate: 0.1, currency: "cryp", cost });
  const db = fakeDb({
    players: [{
      id: "a",
      data: {
        playerName: "Alpha", cash: 0, hasExtraField: true, hasThirdField: true,
        slots: [gpu("rtx4090", 1200), null],
        extraSlots: [gpu("rtx3060", 600)],
        thirdSlots: [gpu("bitc-1", 40000)],
        inventory: [gpu("starter", 250), { id: "rtx4090" }] // a card without a stored cost falls back to the price list
      }
    }]
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  // The two fields are bought but no cell of them is open beyond the eight free ones: 5 000 + 300 000.
  assert.equal(db.writes[0].value.entries[0].totalCapital, (1200 + 600 + 40000 + 250 + 1200) / 2 + 5000 + 300000);
});

test("the fields of the farm count once at their full price, and the eight free cells add nothing", async () => {
  const open = (n, length) => Array.from({ length }, (_, index) => index < n);
  const db = fakeDb({
    players: [
      { id: "none", data: { playerName: "None", cash: 0 } },
      { id: "free", data: { playerName: "Free", cash: 0, hasExtraField: true, extraUnlockedSlots: open(8, 16) } },
      { id: "paid", data: { playerName: "Paid", cash: 0, hasExtraField: true, extraUnlockedSlots: open(11, 16) } },
      { id: "all", data: { playerName: "All", cash: 0, hasExtraField: true, extraUnlockedSlots: open(16, 16), hasThirdField: true, thirdUnlockedSlots: open(3, 8) } }
    ]
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  assert.deepEqual(db.writes[0].value.entries.map((e) => [e.nickname, e.totalCapital]), [
    ["All", 5000 + 8 * 10000 + 300000 + 3 * 100000],
    ["Paid", 5000 + 3 * 10000],
    ["Free", 5000],
    ["None", 0]
  ]);
});

test("the third field counts only once it is bought, whatever its cells say", async () => {
  // A document that says the cells are open while the field is not bought cannot happen in the game; the Podium still ignores it.
  const db = fakeDb({
    players: [{ id: "a", data: { playerName: "Alpha", cash: 0, hasExtraField: true, hasThirdField: false, thirdUnlockedSlots: Array(8).fill(true) } }]
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  assert.equal(db.writes[0].value.entries[0].totalCapital, 5000);
});

test("everything bought in the laboratory counts once: servers, columns, the multimachine and the levels", async () => {
  const db = fakeDb({
    players: [
      { id: "bare", data: { playerName: "Bare", cash: 0 } },
      { id: "full", data: { playerName: "Full", cash: 0 } }
    ],
    labs: [
      { id: "bare", data: openLab({ servers: [{ columns: 1, slots: [] }, null, null] }) },
      { id: "full", data: openLab({
        multi: { level: 2, job: null },
        machines: { mem: { level: 5, job: null }, cool: { level: 1, job: null }, chip: { level: 4, job: null } },
        servers: [{ columns: 2, slots: [] }, { columns: 2, slots: [] }, { columns: 2, slots: [] }]
      }) }
    ]
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  const full = 500000
    + 150000 + 40000              // the multimachine and its second level
    + 660000 + 0 + 310000         // mem at 5, cool at 1 (free), chip at 4
    + 0 + 600000 + 900000         // the first server comes with the building
    + 300000 + 500000 + 800000;   // the second column of each server
  assert.deepEqual(db.writes[0].value.entries.map((e) => [e.nickname, e.totalCapital]), [["Full", full], ["Bare", 500000]]);
});

test("a deposit of the bank counts by its body alone, never by the interest it has earned", async () => {
  const db = fakeDb({
    players: [{ id: "a", data: { playerName: "Alpha", cash: 100 } }],
    cryp: { price: 2 },
    deposits: [{ id: "a", data: { items: [{ id: "d1", currency: "uah", amount: 5000, term: 30, rate: 0.2, openedAt: 1, maturesAt: 2 }] } }]
  });
  await buildPodiumSnapshot(db, { serverTimestamp: () => 0 });
  assert.equal(db.writes[0].value.entries[0].totalCapital, 5100);
  assert.equal(db.writes[0].value.entries[0].cashBalance, 100, "the ₴ column stays the player's own cash");
});
