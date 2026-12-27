"use strict";
/* The design floor (lib/lab-design.js): what may be saved, what is paid for and what an issued coin never lets change. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const D = require("../lib/lab-design.js");

const refuses = (run, pattern) => assert.throws(run, (error) => { assert.match(error.message, pattern); assert.ok(error.code); return true; });
const fresh = (over = {}) => ({ ...D.normalizeDesign(null), ...over });
const LOOK = { paint: "violet", pattern: "none", fan: "turbo", c1: "cyan", c2: "pink", glow: "steady", stickers: [], texts: [] };
const text = (over = {}) => ({ v: "JONS", style: "cut", size: "s", color: "cyan", x: 42, y: 14, side: "back", turn: 0, ...over });
// What the browser sends: everything it has, without the purchases.
const sent = (design, over = {}) => { const { own, schema, ...rest } = JSON.parse(JSON.stringify(design)); return { ...rest, ...over }; };

test("a player who has never been there has the free things, one coin and the usual order", () => {
  const design = D.normalizeDesign(null);
  assert.deepEqual([design.own, design.coins.length, design.coins[0].id, design.order], [{}, 1, "c1", D.ROOMS]);
  assert.deepEqual(D.saveDesign(design, sent(design)), design, "saving it back changes nothing");
  assert.equal(design.coins[0].form, "metal");
});

test("the hologram costs 100 000 UAH, everything is bought once", () => {
  const design = fresh();
  assert.equal(D.priceOf(design, { group: "form", id: "holo" }), 100000);
  refuses(() => D.priceOf(design, { group: "form", id: "metal" }), /Невідомий/);
  refuses(() => D.priceOf(design, { group: "form", id: "constructor" }), /Невідомий/);
  refuses(() => D.priceOf(design, { group: "__proto__", id: "x" }), /Невідомий/);
  refuses(() => D.priceOf({ ...design, own: { "form:holo": true } }, { group: "form", id: "holo" }), /вже куплено|уже куплено/);
});

test("nothing that is not paid for gets on a card or a coin", () => {
  const design = fresh();
  for (const over of [{ paint: "gold" }, { pattern: "stars" }, { fan: "vortex" }, { c1: "rain" }, { c2: "red" }, { glow: "storm" }, { stickers: [{ id: "crown", x: 5, y: 5, side: "front" }] }, { texts: [text({ style: "gold" })] }]) {
    refuses(() => D.checkLook(design, { ...LOOK, ...over }), /не куплено/);
  }
  refuses(() => D.saveDesign(design, sent(design, { coins: [{ ...design.coins[0], form: "holo" }] })), /не куплено/);
  const rich = fresh({ own: { "form:holo": true, "paint:gold": true } });
  assert.equal(D.saveDesign(rich, sent(rich, { coins: [{ ...rich.coins[0], form: "holo" }] })).coins[0].form, "holo");
  assert.equal(D.checkLook(rich, { ...LOOK, paint: "gold" }).paint, "gold");
});

test("a look is rebuilt field by field", () => {
  const design = fresh({ paints: { own1: "#5ad85a" }, drawings: { my1: ["r.", ".r"] } });
  const look = D.checkLook(design, { ...LOOK, paint: "own1", evil: 1, stickers: [{ id: "my1", x: 1, y: 2, side: "front", more: 1 }], texts: [text({ v: "a\u0000b".repeat(9), more: 1 })] });
  assert.deepEqual(look, { ...LOOK, paint: "own1", stickers: [{ id: "my1", x: 1, y: 2, side: "front" }], texts: [text({ v: "abababababababab".slice(0, 14) })] });
  assert.deepEqual(D.checkLook(design, { ...LOOK, paint: "mix", mix: [120, 60] }).mix, [120, 60]);
  assert.equal(D.checkLook(design, null), null, "a card may be without paint again");
  for (const over of [{ paint: "own2" }, { paint: "toString" }, { paint: 5 }, { c1: undefined }, { stickers: Array(9).fill({ id: "star", x: 1, y: 1, side: "front" }) }, { stickers: [{ id: "star", x: 1.5, y: 1, side: "front" }] }, { stickers: [null] },
    { texts: [text({ side: "top" })] }, { texts: [text({ turn: 4 })] }, { texts: [text({ v: 7 })] }, { texts: "x" }, { paint: "mix", mix: [360, 50] }, { paint: "mix", mix: [1] }]) {
    refuses(() => D.checkLook(design, { ...LOOK, ...over }), /не збережено/);
  }
  refuses(() => D.checkLook(design, "x"), /не збережено/);
});

test("many coins, several designs of one coin; an issued one stays for ever", () => {
  const first = { ...D.COIN, id: "c1" };
  const issued = { ...D.COIN, id: "c2", name: "Котик", tick: "КІТ", form: "holo", issued: true };
  const design = fresh({ coins: [first, issued] });
  const next = D.saveDesign(design, sent(design, { coins: [{ ...first, metal: "pink" }, { ...first, id: "c3", metal: "sea" }, { ...issued, name: "Інший", metal: "sea", issued: false }] }));
  assert.deepEqual(next.coins.map((coin) => [coin.id, coin.metal]), [["c1", "pink"], ["c3", "sea"], ["c2", "gold"]]);
  assert.deepEqual(next.coins[2], issued, "whatever the browser sends");
  assert.equal(D.saveDesign(design, sent(design, { coins: [{ ...first, issued: true }, issued] })).coins[0].issued, undefined, "the browser cannot issue a coin");
  refuses(() => D.saveDesign(design, sent(design, { coins: [first] })), /Випущену/);
  refuses(() => D.saveDesign(design, sent(design, { coins: [issued, first, first] })), /не збережено/);
  const many = (n, name = "c") => Array.from({ length: n }, (_, i) => ({ ...first, id: name + (i + 10) }));
  refuses(() => D.saveDesign(fresh(), sent(fresh(), { coins: many(21) })), /не збережено/);
  // Only the drafts are counted: 60 issued coins and 20 drafts.
  const crowd = fresh({ coins: Array.from({ length: 60 }, (_, i) => ({ ...first, id: "c" + (i + 100), issued: true })) });
  assert.equal(D.saveDesign(crowd, sent(crowd, { coins: crowd.coins.concat(many(20)) })).coins.length, 80);
  refuses(() => D.saveDesign(crowd, sent(crowd, { coins: crowd.coins.concat(many(21)) })), /не збережено/);
  refuses(() => D.saveDesign(fresh(), sent(fresh(), { coins: [] })), /не збережено/);
});

test("the colours and drawings on issued coins do not take the places of new ones", () => {
  const rows = ["rr", ".k"], ramp = Array(5).fill("#112233"), list = (n, name, value, from = 0) => Object.fromEntries(Array.from({ length: n }, (_, i) => [name + (i + from), value]));
  const coins = Array.from({ length: 30 }, (_, i) => ({ ...D.COIN, id: "c" + i, issued: true, icon: "my" + i, metal: "metal" + i, edge: "metal" + i }));
  const design = fresh({ coins, drawings: list(30, "my", rows), metals: list(30, "metal", ramp) }), save = (more) => D.saveDesign(design, sent(design, more));
  const next = save({ drawings: list(D.MAX.drawings + 30, "my", rows), metals: list(D.MAX.metals + 30, "metal", ramp) });
  assert.deepEqual([Object.keys(next.drawings).length, Object.keys(next.metals).length], [70, 60]);
  refuses(() => save({ drawings: list(D.MAX.drawings + 31, "my", rows) }), /не збережено/);
  refuses(() => save({ metals: list(D.MAX.metals + 31, "metal", ramp) }), /не збережено/);
});

test("own colours, drawings, templates and the order are checked too", () => {
  const design = fresh();
  const made = { paints: { own1: "#112233" }, metals: { metal1: ["#ffffff", "#eeeeee", "#dddddd", "#cccccc", "#000000"] }, drawings: { my1: ["rr", ".k"] }, looks: [{ ...LOOK, paint: "own1", stickers: [{ id: "my1", x: 3, y: 3, side: "back" }] }] };
  const order = [...D.ROOMS].reverse(), exhibit = { kind: "coins", card: null, coin: "c1" };
  const next = D.saveDesign(design, sent(design, { ...made, order, exhibit, coins: [{ ...design.coins[0], metal: "metal1", edge: "mix", mix: [1, 20], icon: "my1" }] }));
  assert.deepEqual([next.paints, next.metals, next.drawings, next.order, next.exhibit, next.coins[0].icon, next.looks.length], [made.paints, made.metals, made.drawings, order, exhibit, "my1", 1]);
  const bad = [{ paints: { own1: "red" } }, { paints: { x: "#112233" } }, { paints: null }, { metals: { metal1: ["#ffffff"] } }, { drawings: { my1: ["rr", "r"] } }, { drawings: { my1: ["<<"] } }, { drawings: { my1: Array(17).fill("r") } },
    { order: ["show"] }, { order: [...D.ROOMS.slice(1), "show"] }, { exhibit: { kind: "x" } }, { exhibit: null }, { exhibit: { kind: "card", card: 5 } }, { looks: [null] }, { looks: Array(21).fill(LOOK) },
    { paints: Object.fromEntries(Array.from({ length: 31 }, (_, i) => ["own" + i, "#112233"])) }];
  for (const over of bad) refuses(() => D.saveDesign(design, sent(design, over)), /не збережено/);
  refuses(() => D.saveDesign(design, null), /не збережено/);
});

test("the letter, the words on the reverse and the bank card of a coin", () => {
  const design = fresh({ own: { "frame:neon": true, "gleam:foil": true } }), [coin] = design.coins;
  const next = D.saveDesign(design, sent(design, { coins: [{ ...coin, sign: "ЮЯ", motto: "МОЯ ПЕРША МОНЕТА!!", back: "words", frame: "neon", ink: "tone", gleam: "foil", sky: "s1" }] })).coins[0];
  assert.deepEqual([next.sign, next.motto, next.back, next.frame, next.ink, next.gleam], ["Ю", "МОЯ ПЕРША МОНЕТА", "words", "neon", "tone", "foil"]);
  for (const over of [{ frame: "lux" }, { ink: "gold" }, { gleam: "scan" }, { sky: "noir" }, { scene: "synth" }]) refuses(() => D.saveDesign(design, sent(design, { coins: [{ ...coin, ...over }] })), /не куплено/);
  for (const over of [{ frame: "x" }, { ink: null }, { sign: 5 }, { motto: null }]) refuses(() => D.saveDesign(design, sent(design, { coins: [{ ...coin, ...over }] })), /не збережено/);
  // A page opened before these came knows nothing about them.
  const { sign, motto, frame, ink, gleam, ...old } = coin;
  assert.deepEqual(D.saveDesign(design, sent(design, { coins: [old] })).coins[0], coin);
});

test("what is deleted leaves the lists but not the issued coins", () => {
  const made = { metals: { metal1: Array(5).fill("#ffffff"), metal2: Array(5).fill("#000000") }, drawings: { my1: ["rr", ".k"], my2: ["g"] }, paints: { own1: "#112233" } };
  const base = fresh(made), issued = { ...base.coins[0], id: "c2", tick: "ONE", metal: "metal1", edge: "metal1", icon: "my1", issued: true }, design = fresh({ ...made, coins: [base.coins[0], issued] });
  const hidden = D.saveDesign(design, sent(design, { gone: ["my2", "own1", "my2", "my9", 7] }));
  assert.deepEqual([hidden.gone, hidden.drawings.my2, hidden.paints.own1], [["my2", "own1"], ["g"], "#112233"], "only what there is, and it stays for the things made of it");
  const thrown = D.saveDesign(design, sent(design, { metals: {}, drawings: { my1: ["k"] }, paints: {}, gone: [] }));
  assert.deepEqual([thrown.metals, thrown.drawings, thrown.paints, thrown.gone], [{ metal1: made.metals.metal1 }, { my1: made.drawings.my1 }, {}, ["metal1"]], "an issued coin keeps its colours and its drawing");
  refuses(() => D.saveDesign(design, sent(design, { gone: "my1" })), /не збережено/);
  assert.deepEqual(D.saveDesign(design, { ...sent(design), gone: undefined }).gone, []);
});

test("Firestore takes it: no list lies directly in a list", () => {
  const design = fresh({ metals: { metal1: Array(5).fill("#ffffff") }, drawings: { my1: ["rr", ".k"] }, looks: [{ ...LOOK, stickers: [{ id: "star", x: 1, y: 1, side: "front" }] }] });
  const walk = (value, inList) => {
    if (Array.isArray(value)) { assert.ok(!inList, JSON.stringify(value)); value.forEach((item) => walk(item, true)); }
    else if (value && typeof value === "object") Object.values(value).forEach((item) => { assert.notEqual(item, undefined); walk(item, false); });
  };
  walk(D.saveDesign(design, sent(design)), false);
});
