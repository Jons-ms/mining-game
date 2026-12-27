"use strict";
const test = require("node:test");
const assert = require("node:assert");
const C = require("../lib/lab-coins.js");
const DAY = C.DAY_MS;

function start({ share = 100, n = 7800, price = 150, fund = 936000 } = {}) {
  const b = C.newBoard();
  C.create(b, "A", { id: "x", name: "Ікс", tick: "X" });
  C.work(b, "x", n);
  C.inflow(b, "A", fund, 0);
  C.issue(b, "A", { id: "x", n, price, share }, 0);
  b.cash.B = 1e7; b.cash.C = 1e7;
  return b;
}

test("the creator names any price, and the whole batch is on sale at it; the reserve is the share of the Fund", () => {
  for (const [price, share] of [[0.01, 100], [150, 50], [99999.99, 0]]) {
    const b = start({ price, share }), { x } = b.coins;
    assert.deepStrictEqual([x.issued, x.start, x.reserve, b.fund.A], [7800, price, 9360 * share, 936000 - 9360 * share]);
    assert.deepStrictEqual(b.offers.map(({ n, price: at }) => [n, at]), [[7800, price]]);
    assert.strictEqual(C.handOf(b, "A", "x").n, 0);
  }
  const b = C.newBoard(); C.create(b, "A", { id: "x" }); C.work(b, "x", 0.9);
  assert.throws(() => C.issue(b, "A", { id: "x", n: 1, price: 5 }, 0), /намайни/);
  C.work(b, "x", 1.35);
  for (const price of [0, -1, NaN, 1.005, undefined]) assert.throws(() => C.issue(b, "A", { id: "x", n: 2, price }, 0), /ціну/);
  C.issue(b, "A", { id: "x", n: 2, price: 5 }, 0);
  assert.deepStrictEqual([b.coins.x.issued, b.coins.x.mined], [2, 0.25], "a part of a coin waits for the next batch");
});

test("the creator chooses how many coins go out; the others wait for the next batch and do not share the reserve", () => {
  const b = C.newBoard();
  C.create(b, "A", { id: "x" }); C.work(b, "x", 1416.5); C.inflow(b, "A", 1000, 0);
  for (const n of [0, -5, 1.5, NaN, undefined, "500"]) assert.throws(() => C.issue(b, "A", { id: "x", n, price: 5 }, 0), /кількість/);
  assert.throws(() => C.issue(b, "A", { id: "x", n: 1417, price: 5 }, 0), /лише 1416/);
  assert.deepStrictEqual([b.coins.x.batch, b.coins.x.mined, b.fund.A], [0, 1416.5, 1000], "a refusal changes nothing");
  C.issue(b, "A", { id: "x", n: 500, price: 5, share: 100 }, 0);
  const { x } = b.coins;
  assert.deepStrictEqual([x.issued, x.left, x.mined, C.priceOf(x), b.offers[0].n], [500, 500, 916.5, 2, 500]);
  C.work(b, "x", 10);
  C.close(b, "A", { id: "x" }, 30 * DAY);
  C.issue(b, "A", { id: "x", n: 926, price: 7 }, 30 * DAY);
  assert.deepStrictEqual([x.batch, x.issued, x.mined, x.reserve], [2, 926, 0.5, 1000], "the next batch gets the coins and the reserve of the unsold ones");
});

test("a month of 6 cards of 80 % with a chip of 80 %: 6480 coins and 2 086 848 UAH of the Fund are 322 UAH a coin", () => {
  const b = start({ n: 6480, fund: 777600 });
  for (let d = 1; d <= 30; d += 1) C.inflow(b, "A", 1309248 / 30, d * DAY);
  assert.strictEqual(C.cents(C.priceOf(b.coins.x)), 322.04);
});

test("the share of the Fund only grows and never exceeds the whole; a bigger share brings its part of the Fund at once", () => {
  const b = start({ share: 60, fund: 1000 });
  assert.deepStrictEqual([b.coins.x.reserve, b.fund.A], [600, 400]);
  assert.throws(() => C.promise(b, "A", { id: "x", share: 50 }, 1), /збільшити/);
  C.promise(b, "A", { id: "x", share: 70 }, 1);
  assert.deepStrictEqual([b.coins.x.reserve, b.fund.A], [640, 360]);
  C.create(b, "A", { id: "y" }); C.work(b, "y", 10);
  assert.throws(() => C.issue(b, "A", { id: "y", n: 10, price: 9, share: 31 }, 0), /частки/);
  C.issue(b, "A", { id: "y", n: 10, price: 9, share: 30 }, 0);
  assert.deepStrictEqual([b.coins.y.reserve, b.fund.A], [108, 252]);
  C.inflow(b, "A", 1000, DAY);
  assert.deepStrictEqual([b.coins.x.reserve, b.coins.y.reserve, b.fund.A], [1340, 408, 252]);
});

test("the creator changes the price of everything that is not sold yet", () => {
  const b = start({ price: 150 });
  C.buy(b, "B", { id: "x", n: 800, most: 120000 }, 1);
  C.reprice(b, "A", { id: "x", price: 90.5 });
  assert.deepStrictEqual(b.offers.map(({ n, price }) => [n, price]), [[7000, 90.5]]);
  C.take(b, "A", { offer: b.offers[0].id });
  assert.deepStrictEqual([b.offers.length, C.handOf(b, "A", "x").n], [0, 7000], "taken off the market");
  C.reprice(b, "A", { id: "x", price: 200 });
  assert.deepStrictEqual(b.offers.map(({ n, price }) => [n, price]), [[7000, 200]]);
  assert.throws(() => C.offer(b, "A", { id: "x", n: 1, price: 5 }), /одна на всю партію/);
  assert.throws(() => C.reprice(b, "B", { id: "x", price: 5 }), /не твоя/);
  C.buy(b, "B", { id: "x", n: 7000, most: 1400000 }, 1);
  assert.throws(() => C.reprice(b, "A", { id: "x", price: 5 }), /продано/);
});

test("players trade without a fee; the reserve takes 3 % for the creator and keeps its price", () => {
  const b = start();
  assert.throws(() => C.buy(b, "A", { id: "x", n: 1, most: 999 }, 1), /Свою/);
  assert.throws(() => C.buy(b, "B", { id: "x", n: 10, most: 1400 }, 1), /змінилась/);
  C.buy(b, "B", { id: "x", n: 10, most: 1500 }, 1);
  assert.strictEqual(b.cash.A, 1500); assert.strictEqual(b.cash.B, 1e7 - 1500);
  const before = C.priceOf(b.coins.x);
  assert.strictEqual(C.giveBack(b, "B", { id: "x", n: 10 }, 2), 1164);
  assert.strictEqual(b.cash.A, 1536);
  assert.ok(C.priceOf(b.coins.x) >= before);
  assert.throws(() => C.giveBack(b, "A", { id: "x", n: 1 }, 2), /Творець/);
});

test("a player sells at any price, also below the reserve; the cheapest coins go first", () => {
  const b = start({ price: 5000 });
  C.buy(b, "C", { id: "x", n: 30, most: 150000 }, 1);
  C.offer(b, "C", { id: "x", n: 10, price: 0.01 });
  C.offer(b, "C", { id: "x", n: 10, price: 50 });
  assert.strictEqual(C.basket(b, "B", "x", 21).sum, 0.1 + 500 + 5000);
  assert.throws(() => C.offer(b, "C", { id: "x", n: 1, price: 0 }), /ціну/);
  const before = C.priceOf(b.coins.x);
  C.buy(b, "B", { id: "x", n: 20, most: 500.1 }, 1);
  assert.strictEqual(C.priceOf(b.coins.x), before, "a trade never changes the reserve");
});

test("a coin without a share of the Fund has nothing behind it: only other players buy it", () => {
  const b = start({ share: 0 });
  C.buy(b, "B", { id: "x", n: 10, most: 1500 }, 1);
  assert.deepStrictEqual([C.priceOf(b.coins.x), C.returnOf(b.coins.x, 10).get], [0, 0]);
});

test("closing: not before 30 days, the others get the full price of the reserve, the money of the creator's coins goes to the next batch", () => {
  const b = start({ price: 100 });
  C.buy(b, "B", { id: "x", n: 4000, most: 4e5 }, 1);
  C.offer(b, "B", { id: "x", n: 500, price: 900 });
  C.inflow(b, "A", 624000, DAY); // 200 UAH a coin
  C.work(b, "x", 2500);
  assert.throws(() => C.close(b, "A", { id: "x" }, 30 * DAY - 1), /30 днів/);
  const cash = b.cash.B;
  C.close(b, "A", { id: "x" }, 30 * DAY);
  assert.strictEqual(b.cash.B - cash, 4000 * 200);
  assert.deepStrictEqual([b.coins.x.rest, b.coins.x.mined, b.offers.length], [3800 * 200, 2500, 0]);
  C.issue(b, "A", { id: "x", n: Math.floor(b.coins.x.mined), price: 400, share: 10 }, 31 * DAY);
  assert.deepStrictEqual([b.coins.x.batch, b.coins.x.issued, b.coins.x.start, C.priceOf(b.coins.x)], [2, 2500, 400, 3800 * 200 / 2500]);
});

test("a player makes as many coins as they like, but only 5 of them are on the market at a time", () => {
  const b = C.newBoard();
  for (let i = 0; i < 40; i += 1) { C.create(b, "A", { id: "c" + i, tick: "T" + i }); C.work(b, "c" + i, 10); }
  for (let i = 0; i < 5; i += 1) C.issue(b, "A", { id: "c" + i, n: 1, price: 1 }, 0);
  assert.throws(() => C.issue(b, "A", { id: "c5", n: 1, price: 1 }, 0), /до 5 твоїх монет/);
  C.create(b, "B", { id: "other" }); C.work(b, "other", 1);
  C.issue(b, "B", { id: "other", n: 1, price: 1 }, 0);
  C.close(b, "A", { id: "c2" }, 30 * DAY);
  C.issue(b, "A", { id: "c5", n: 1, price: 1 }, 30 * DAY);
  assert.throws(() => C.issue(b, "A", { id: "c2", n: 1, price: 1 }, 30 * DAY), /до 5 твоїх монет/, "a closed one needs a place again");
});

test("the board has room: no new coin when it is nearly full, and it always fits into one document", () => {
  const b = C.newBoard(), rows = Array(16).fill("rycgvwkobpemrycg"), design = { ...require("../lib/lab-design.js").COIN, made: { metals: { metal1: Array(5).fill("#112233"), metal2: Array(5).fill("#112233") }, drawings: { my1: rows } } };
  let n = 0;
  assert.throws(() => { for (; n < 5000; n += 1) C.create(b, "uid-of-a-player-number-" + (n % 50), { name: "Довга назва 14", tick: "Т" + n, design }); }, /немає вільного місця/);
  assert.ok(n > 300, String(n));
  // The worst: five open batches of each of the 50 players, every one with the longest chart.
  Object.values(b.coins).slice(0, 250).forEach((coin) => { coin.left = 1; coin.hist = Array.from({ length: C.MARKS }, (_, i) => [1798000000000 + i * 1800000, 123456.78]); });
  assert.ok(Buffer.byteLength(C.pack(b).data) < 1040000, String(Buffer.byteLength(C.pack(b).data)));
});

test("every coin has the first four digits of its cards; the coins from before the cards get them in their order", () => {
  const b = C.newBoard();
  C.create(b, "A", {}); C.create(b, "B", {});
  assert.deepStrictEqual(Object.values(b.coins).map((coin) => coin.code), ["3005", "3006"]);
  C.removePlayer(b, "B", 0);
  assert.strictEqual(C.create(C.unpack(C.pack(b)), "B", {}).code, "3007", "the digits of a coin that is gone are not given again");
  const old = JSON.parse(C.pack(b).data);
  delete old.codes; delete old.sent; Object.values(old.coins).forEach((coin) => { delete coin.code; });
  const back = C.unpack({ rev: 3, data: JSON.stringify(old) });
  assert.deepStrictEqual([back.coins.m1.code, back.codes, back.sent], ["3005", 3005, []]);
  assert.deepStrictEqual([C.idOf("coin:m12"), C.idOf("coin:x"), C.idOf("uah"), C.idOf(undefined), C.currencyOf("m12")], ["m12", null, null, null, "coin:m12"]);
});

test("a transfer: the coins wait, then they are the other player's, or come back; the creator takes no part", () => {
  const b = start({ share: 0, fund: 0 });
  b.cash.B = 1e6;
  C.buy(b, "B", { id: "x", n: 10, most: 1e6 }, 1);
  const cost = b.hold.B.x.cost, go = (over) => C.send(b, { id: "t1", from: "B", to: "C", coin: "x", n: 4, fee: 0, ...over });
  assert.throws(() => go({ n: 11 }), /Стільки монет/);
  assert.throws(() => go({ n: 1.5 }), /цілу кількість/);
  assert.throws(() => go({ from: "A" }), /Свої монети не переказують/);
  assert.throws(() => go({ to: "A" }), /Творець не приймає/);
  go();
  assert.deepStrictEqual([b.hold.B.x.n, C.hasPlayer(b, "C"), C.unpack(C.pack(b)).sent.length], [6, true, 1]);
  assert.strictEqual(C.land(b, "t1", "cancelled", 2), "cancelled");
  assert.deepStrictEqual([b.hold.B.x, b.sent], [{ n: 10, cost }, []]);
  go(); assert.strictEqual(C.land(b, "t1", "done", 2), "done");
  assert.deepStrictEqual([b.hold.B.x, b.hold.C.x], [{ n: 6, cost: C.cents(cost * 0.6) }, { n: 4, cost: 0 }]);
  assert.strictEqual(C.land(b, "t1", "done", 2), "cancelled", "nothing is given twice");
});

test("a debt: a quarter of the coins, rounded up, burns, and the reserve stays for the others", () => {
  assert.deepStrictEqual([2, 3, 4, 5, 100].map((n) => C.sendPrice(n, true).fee), [1, 1, 1, 2, 25]);
  assert.deepStrictEqual(C.sendPrice(7, false), { fee: 0, receive: 7 });
  assert.throws(() => C.sendPrice(1, true), /щонайменше 2/);
  const b = start({ share: 100, fund: 10000 }), { x } = b.coins, { left, reserve } = x;
  b.cash.B = 1e6;
  C.buy(b, "B", { id: "x", n: 10, most: 1e6 }, 1);
  C.send(b, { id: "t", from: "B", to: "C", coin: "x", n: 8, fee: 2 }); C.land(b, "t", "done", 2);
  assert.deepStrictEqual([b.hold.C.x.n, x.left, x.reserve], [6, left - 2, reserve]);
});

test("a batch closed while coins are on the way pays their sender; a deleted account gives them back", () => {
  const b = start({ share: 100, fund: 10000 });
  b.cash.B = 1e6;
  C.buy(b, "B", { id: "x", n: 10, most: 1e6 }, 1);
  const cash = b.cash.B, price = C.priceOf(b.coins.x), go = () => C.send(b, { id: "t", from: "B", to: "C", coin: "x", n: 4, fee: 0 });
  go(); C.removePlayer(b, "C", 2);
  assert.deepStrictEqual([b.hold.B.x.n, b.sent], [10, []]);
  go(); C.close(b, "A", { id: "x" }, 30 * DAY);
  assert.deepStrictEqual([b.sent, b.cash.B], [[], C.cents(cash + Math.floor(10 * price * 100 + 1e-6) / 100)]);
  assert.strictEqual(C.land(b, "t", "done", 30 * DAY), "cancelled");
});

test("whoever has bought a coin gets a card for it, also when all the coins are on sale; the creator does not", () => {
  const b = start({ share: 0, fund: 0 });
  b.cash.B = 1e6;
  C.buy(b, "B", { id: "x", n: 2, most: 1e6 }, 1);
  assert.deepStrictEqual([C.withoutCard(b, "B", {}), C.withoutCard(b, "B", { x: "1" }), C.withoutCard(b, "A", {}), C.withoutCard(b, "C", {})], [["x"], [], [], []]);
  C.offer(b, "B", { id: "x", n: 2, price: 5 });
  assert.deepStrictEqual(C.withoutCard(b, "B", {}), ["x"]);
});

test("20 000 random actions of five players: every hryvnia and every coin is where it should be, and the price of the reserve never falls", () => {
  let seed = 42;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = (list) => list[Math.floor(rnd() * list.length)];
  const nicks = ["A", "B", "C", "D", "E"], b = C.newBoard();
  let came = 0, at = 0, done = 0, sent = 0;
  nicks.forEach((nick) => { b.cash[nick] = 1e6; came += 1e6; for (let i = 0; i < 2; i += 1) C.create(b, nick, { id: nick + i }); });
  const ids = Object.keys(b.coins);
  for (let i = 0; i < 20000; i += 1) {
    at += rnd() * DAY / 4;
    const nick = pick(nicks), id = pick(ids), coin = b.coins[id], hand = C.handOf(b, nick, id), was = Object.fromEntries(ids.map((one) => [one, [b.coins[one].batch, b.coins[one].left, C.priceOf(b.coins[one])]]));
    try {
      const what = rnd();
      if (what < 0.12) C.work(b, id, rnd() * 400);
      else if (what < 0.24) { const sum = C.cents(rnd() * 5e4); C.inflow(b, nick, sum, at); came += sum; }
      else if (what < 0.34) C.issue(b, coin.uid, { id, n: Math.ceil(Math.floor(coin.mined) * rnd()), price: C.cents(0.01 + rnd() * 500), share: Math.floor(rnd() * 60) }, at);
      else if (what < 0.38) C.promise(b, coin.uid, { id, share: Math.floor(rnd() * 100) }, at);
      else if (what < 0.41) C.reprice(b, coin.uid, { id, price: C.cents(0.01 + rnd() * 500) });
      else if (what < 0.58) C.offer(b, nick, { id, n: 1 + Math.floor(rnd() * hand.n), price: C.cents(0.01 + C.priceOf(coin) * (0.7 + rnd())) });
      else if (what < 0.62) { const mine = b.offers.filter((one) => one.uid === nick); C.take(b, nick, { offer: (pick(mine) || {}).id }); }
      else if (what < 0.84) { const n = 1 + Math.floor(rnd() * 60); C.buy(b, nick, { id, n, most: C.basket(b, nick, id, n).sum }, at); }
      else if (what < 0.9) C.giveBack(b, nick, { id, n: 1 + Math.floor(rnd() * hand.n) }, at);
      else if (what < 0.93) { const n = 1 + Math.floor(rnd() * hand.n), { fee } = C.sendPrice(n, rnd() < 0.3); C.send(b, { id: "t" + i, from: nick, to: pick(nicks.filter((one) => one !== nick)), coin: id, n, fee }); sent += 1; }
      else if (what < 0.96) { if (b.sent.length) C.land(b, pick(b.sent).id, rnd() < 0.7 ? "done" : "cancelled", at); }
      else if (what < 0.985) C.close(b, coin.uid, { id }, at);
      else { const fee = C.cents(coin.rest - C.takeRest(b, coin.uid, { id, to: rnd() < 0.5 ? "fund" : "vault" })); came -= fee; }
      done += 1;
    } catch (error) { if (!/[А-ЯІЇЄ]/.test(error.message)) throw error; }
    const sum = (list) => list.reduce((total, value) => total + value, 0);
    const money = sum(Object.values(b.cash)) + sum(Object.values(b.fund)) + sum(ids.map((one) => b.coins[one].reserve + b.coins[one].rest));
    assert.ok(Math.abs(money - came) < 0.5, `step ${i}: ${money - came}`);
    for (const one of ids) {
      const now = b.coins[one], out = sum(Object.values(b.hold).map((hands) => (hands[one] ? hands[one].n : 0))) + sum(b.offers.concat(b.sent).filter((item) => item.coin === one).map((item) => item.n));
      assert.strictEqual(out, now.left, `step ${i}: coins of ${one}`);
      assert.ok(now.reserve >= 0 && now.rest >= 0 && now.mined >= 0);
      if (was[one][0] === now.batch && was[one][1] && now.left) assert.ok(C.priceOf(now) >= was[one][2] - 1e-9, `step ${i}: the price of ${one} fell`);
    }
    nicks.forEach((one) => assert.ok((b.cash[one] || 0) >= 0));
  }
  assert.ok(done > 8000 && sent > 100, `${done} ${sent}`);
});

test("the chart of a batch keeps its first and its newest point and never more than 64", () => {
  const b = start({ share: 100, fund: 0 }), { hist } = b.coins.x;
  for (let at = 600000; at <= 60 * DAY; at += 600000) C.inflow(b, "A", 1, at);
  assert.deepStrictEqual([hist.length, hist[0][0], hist[hist.length - 1]], [C.MARKS, 0, [60 * DAY, C.cents(C.priceOf(b.coins.x))]]);
  const gaps = hist.slice(1).map(([at], i) => at - hist[i][0]);
  assert.ok(Math.max(...gaps) < 4 * DAY, String(Math.max(...gaps) / DAY));
});

test("what the Fund brings a day: the average of the last week, or of the days since the first money", () => {
  const noon = Date.UTC(2026, 11, 26, 12), perDay = (days, at = noon) => C.perDayOf(C.flowOf(days, noon), at);
  assert.strictEqual(perDay({}), 0);
  assert.strictEqual(perDay({ "2026-12-26": 900 }), 900);
  assert.strictEqual(perDay({ "2026-12-24": 300, "2026-12-26": 900 }), 400);
  assert.strictEqual(perDay({ "2026-12-01": 7e6, "2026-12-19": 7e6, "2026-12-20": 700, "2026-12-26": 700 }), 200, "older days do not count");
  assert.strictEqual(perDay({ "2026-12-20": 700, "2026-12-26": 700 }, noon + 3 * DAY), 100);
  assert.deepStrictEqual(C.divide({ a: 33, b: 33 }, 0.1), { parts: { a: 0.03, b: 0.03 }, rest: 0.04 });
});

test("the rest of a reserve: back to the Fund whole, or to the vault without 15 %; only between batches", () => {
  const b = start({ share: 100, n: 100, price: 1, fund: 10000 });
  b.cash.B = 1e6;
  C.buy(b, "B", { id: "x", n: 40, most: 1e6 }, 1);
  assert.throws(() => C.takeRest(b, "A", { id: "x", to: "fund" }), /коли партію закрито/);
  C.close(b, "A", { id: "x" }, 30 * DAY);
  assert.strictEqual(b.coins.x.rest, 6000, "60 unsold coins of 100 had 60 % of the reserve");
  assert.throws(() => C.takeRest(b, "B", { id: "x", to: "vault" }), /не твоя/);
  assert.throws(() => C.takeRest(b, "A", { id: "x", to: "bank" }), /Невідома/);
  const fund = b.fund.A || 0, cash = b.cash.A || 0;
  assert.strictEqual(C.takeRest(b, "A", { id: "x", to: "vault" }), 5100);
  assert.deepStrictEqual([b.cash.A, b.fund.A || 0, b.coins.x.rest], [cash + 5100, fund, 0]);
  assert.throws(() => C.takeRest(b, "A", { id: "x", to: "fund" }), /немає/);
  const c = start({ share: 100, n: 10, price: 1, fund: 1000 });
  C.close(c, "A", { id: "x" }, 30 * DAY);
  assert.strictEqual(C.takeRest(c, "A", { id: "x", to: "fund" }), 1000);
  assert.strictEqual(c.fund.A, 1000);
});

test("the board survives the database: one string without empty hands and forgotten names", () => {
  const b = start();
  Object.assign(b.names, { A: "Ann", B: "Bob", gone: "Gone" });
  C.buy(b, "B", { id: "x", n: 10, most: 1500 }, 1); C.handOf(b, "C", "x");
  const back = C.unpack(JSON.parse(JSON.stringify(C.pack(b))));
  assert.deepStrictEqual([back.names, back.hold, back.coins, back.offers, back.cash], [{ A: "Ann", B: "Bob" }, { B: { x: { n: 10, cost: 1500 } } }, b.coins, b.offers, {}]);
  assert.deepStrictEqual(C.unpack(null), C.newBoard());
  for (const bad of [null, "buy", { do: "constructor" }, { do: "create", id: "x" }]) assert.throws(() => C.checkRequest(bad), /Невідома дія/);
  assert.deepStrictEqual(C.checkRequest({ do: "close", id: "x", uid: "B" }), { do: "close", id: "x" });
});
