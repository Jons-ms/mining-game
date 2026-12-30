"use strict";
/*
 * The design floor of the laboratory: what the player has bought, the designs of coins and the looks of cards, as pure
 * functions (no Firebase). Rules: docs/lab/RULES.md, "Дизайн". Firestore side: lab-service.js.
 *
 *  - labs/{uid}/design/main is the design of a player: normalizeDesign() is its shape. It holds no secrets.
 *  - The look of a card lives in the card itself (`look`), so it goes wherever the card goes: to a server, to repair and,
 *    one day, to another player. It changes only while the card lies in the storage.
 *  - A look changes nothing but the picture: no rule of the laboratory reads it.
 *  - Everything that comes from the browser is rebuilt field by field: an unknown thing, a thing that is not bought or a
 *    number out of its place never gets into the database.
 *  - An issued coin ({ issued: true }) never changes: saveDesign() keeps it as it is stored, whatever the browser sends.
 */
const { GameError } = require("./engine.js");

// What can be chosen and its price in UAH, paid once for all cards and coins; 0 is free. The browser has the same list with
// names and drawings (lab-paint.js, LISTS); tests/lab-design.test.js compares them.
const PRICES = {
  paint: { violet: 0, ink: 0, berry: 0, sea: 0, snow: 25000, lime: 25000, sun: 45000, chrome: 60000, gold: 120000 },
  pattern: { none: 0, stripe: 0, wave: 20000, camo: 30000, carbon: 35000, stars: 60000 },
  fan: { turbo: 0, cross: 0, star: 30000, vortex: 45000 },
  light: { cyan: 0, pink: 0, green: 0, gold: 0, white: 15000, red: 15000, rain: 80000 },
  glow: { steady: 0, breath: 0, flow: 0, pulse: 20000, sign: 25000, run: 35000, comet: 45000, storm: 50000, sparks: 55000, equal: 60000, glitch: 70000, fire: 90000 },
  tstyle: { cut: 0, flat: 0, neon: 20000, gold: 40000 },
  tsize: { s: 0, m: 0, l: 0 },
  sticker: {
    star: 0, heart: 0, bolt: 0, skull: 0, flame: 0, cat: 0, ghost: 25000, rose: 30000, rocket: 35000, crown: 40000, hodl: 40000, gem: 50000, bull: 50000, bear: 50000, katana: 55000,
    astro: 60000, eye: 65000, ufo: 70000, chest: 80000, inferno: 100000, dragon: 120000
  },
  form: { metal: 0, holo: 100000 },
  size: { l: 0, s: 0 },
  shape: { round: 0, octa: 0, hex: 15000, flower: 25000, square: 25000, gear: 35000 },
  metal: { gold: 0, silver: 0, bronze: 0, pink: 0, sea: 0, green: 15000, violet: 15000, ruby: 25000, night: 40000, rain: 90000 },
  rim: { studs: 0, smooth: 0, double: 0, ticks: 15000, dash: 15000, beads: 25000, gems: 60000 },
  field: { shine: 0, plain: 0, rays: 0, rings: 15000, checks: 15000, waves: 20000, circuit: 40000, stars: 30000 },
  finish: { relief: 0, enamel: 0, cut: 20000 },
  fx: { shine: 0, none: 0, sparks: 25000, halo: 40000, orbit: 70000 },
  back: { one: 0, sign: 0, words: 0, chip: 20000, gpu: 40000 },
  scene: { planet: 0, city: 0, fire: 40000, forest: 40000, light: 40000, sakura: 40000, island: 40000, castle: 40000, synth: 50000, aurora: 50000, jelly: 50000, launch: 60000 },
  sky: { s0: 0, s1: 0, s2: 20000, s3: 20000, s4: 20000, mint: 20000, term: 30000, noir: 35000, duo: 45000, lux: 60000 },
  frame: { thin: 0, none: 0, double: 15000, corners: 20000, neon: 35000, board: 40000, lux: 60000 },
  ink: { white: 0, tone: 0, ice: 15000, gold: 25000, neon: 40000 },
  gleam: { none: 0, sheen: 0, stars: 30000, scan: 35000, foil: 70000 }
};
// Of the coins only the drafts are counted, and of the colours and drawings only what is not on an issued coin.
const MAX = { coins: 20, looks: 20, paints: 30, metals: 30, drawings: 40, stickers: 8, texts: 8 };
const LETTERS = { text: 14, name: 14, tick: 5, tape: 8, sign: 1, motto: 16 };
const ROOMS = ["view", "print", "press", "grave", "plot", "neon", "paint", "show"]; // from left to right, until the player moves them
const EXHIBITS = ["card", "coin", "bank", "coins"];
const INKS = "rycgvwkobpem"; // the colours of a drawing; "." is empty
const DRAWING_SIDE = 16;
const COIN = {
  name: "Моя монета", tick: "MYC", tape: "", form: "metal", shape: "round", metal: "gold", edge: "gold", rim: "studs", field: "shine", icon: "crypto",
  finish: "relief", size: "l", fx: "shine", halo: "cyan", back: "one", scene: "planet", sky: "s0", mix: [200, 52],
  sign: "", motto: "", frame: "thin", ink: "white", gleam: "none"
};

const fail = (code, message) => { throw new GameError(code, message); };
const broken = () => fail("invalid-argument", "Дизайн не збережено: у ньому є те, чого гра не знає. Онови сторінку.");
const own = (object, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(object, key);
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const whole = (value, low, high) => (Number.isInteger(value) && value >= low && value <= high ? value : broken());
// What the player has typed: no control signs, not longer than the field.
const typed = (value, most) => (typeof value === "string" ? [...value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "")].slice(0, most).join("") : broken());
const listOf = (value, most) => (Array.isArray(value) && value.length <= most ? value : broken());
const isColour = (value) => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);

// One thing of a list: a known one, and paid for. `made`: the player's own ones, free.
function thing(design, group, id, made = {}) {
  if (own(made, id)) return id;
  if (!own(PRICES[group], id)) broken();
  if (PRICES[group][id] > 0 && design.own[`${group}:${id}`] !== true) fail("failed-precondition", "Цей шаблон ще не куплено.");
  return id;
}
const mixOf = (value, usual) => (value === undefined ? usual.slice() : Array.isArray(value) && value.length === 2 ? [whole(value[0], 0, 359), whole(value[1], 15, 85)] : broken());

// What came on a card that was bought from another player: { own: ["sticker:dragon", ...] paid templates, paints, drawings: the
// colours and drawings the other player had made, under names of their own (x1, x2 ...) }. All of it may be used on this card only.
function withCame(design, came) {
  if (!isObject(came)) return design;
  const bought = Object.fromEntries((Array.isArray(came.own) ? came.own : []).map((key) => [key, true]));
  return { ...design, own: { ...design.own, ...bought }, paints: { ...design.paints, ...came.paints }, drawings: { ...design.drawings, ...came.drawings } };
}

/*
 * A card leaves its owner (the auction): the look as the next one gets it, { look, came }. The paid templates that are on it are
 * noted, the colours and drawings an owner has made are put into the card: the next one has none of them. What is not on the
 * card any more does not go with it, so `came` never grows from owner to owner.
 */
function packLook(design, look, before) {
  if (!isObject(look)) return null;
  const old = isObject(before) ? before : {}, bought = new Set(), came = { paints: {}, drawings: {} };
  let last = 0;
  const use = (group, id) => { if (own(PRICES[group], id) && PRICES[group][id] > 0) bought.add(`${group}:${id}`); return id; };
  const take = (list, id) => {
    const made = { ...design[list], ...old[list] };
    if (!own(made, id)) return id;
    const known = Object.keys(came[list]).find((key) => JSON.stringify(came[list][key]) === JSON.stringify(made[id]));
    if (known) return known;
    last += 1;
    came[list][`x${last}`] = made[id];
    return `x${last}`;
  };
  const packed = {
    ...look, paint: use("paint", take("paints", look.paint)), pattern: use("pattern", look.pattern), fan: use("fan", look.fan), c1: use("light", look.c1), c2: use("light", look.c2), glow: use("glow", look.glow),
    stickers: (look.stickers || []).map((item) => ({ ...item, id: use("sticker", take("drawings", item.id)) })),
    texts: (look.texts || []).map((one) => ({ ...one, style: use("tstyle", one.style), color: use("light", one.color) }))
  };
  return { look: packed, came: { own: [...bought].sort(), ...came } };
}
// Whether packLook() needs the design of the owner: only when the card has something the owner has made.
const hasMade = (look) => isObject(look) && (/^own\d+$/.test(look.paint) || (look.stickers || []).some((item) => /^my\d+$/.test(item.id)));

// An issued coin as all players see it (the market of coins): its look, and the colours and the drawing of its creator that are on it.
function packCoin(design, { id, name, tick, issued, ...look }) { // eslint-disable-line no-unused-vars
  const pick = (list, ids) => Object.fromEntries(ids.filter((one) => own(design[list], one)).map((one) => [one, design[list][one]]));
  return { ...look, made: { metals: pick("metals", [look.metal, look.edge]), drawings: pick("drawings", [look.icon]) } };
}

// The look of a card, rebuilt from what the browser has sent; null takes the paint off. `came`: what came with this card.
function checkLook(mine, look, came = null) {
  if (look === null) return null;
  const design = withCame(mine, came);
  if (!isObject(look)) broken();
  const side = (value) => (value === "front" || value === "back" ? value : broken());
  const clean = {
    paint: look.paint === "mix" ? "mix" : thing(design, "paint", look.paint, design.paints), pattern: thing(design, "pattern", look.pattern), fan: thing(design, "fan", look.fan),
    c1: thing(design, "light", look.c1), c2: thing(design, "light", look.c2), glow: thing(design, "glow", look.glow),
    stickers: listOf(look.stickers, MAX.stickers).map((item) => (isObject(item) ? { id: thing(design, "sticker", item.id, design.drawings), x: whole(item.x, 0, 100), y: whole(item.y, 0, 50), side: side(item.side) } : broken())),
    texts: listOf(look.texts, MAX.texts).map((one) => (isObject(one) ? {
      v: typed(one.v, LETTERS.text), style: thing(design, "tstyle", one.style), size: thing(design, "tsize", one.size), color: thing(design, "light", one.color),
      x: whole(one.x, 0, 100), y: whole(one.y, 0, 50), side: side(one.side), turn: whole(one.turn, 0, 3)
    } : broken()))
  };
  if (clean.paint === "mix") clean.mix = mixOf(look.mix, [280, 52]);
  return clean;
}

function checkCoin(design, sent) {
  if (!isObject(sent) || typeof sent.id !== "string" || !/^c\d{1,4}$/.test(sent.id)) broken();
  const coin = { sign: COIN.sign, motto: COIN.motto, frame: COIN.frame, ink: COIN.ink, gleam: COIN.gleam, ...sent }; // a page opened before these came does not send them
  const metal = (id) => (id === "mix" ? id : thing(design, "metal", id, design.metals));
  return {
    id: coin.id, name: typed(coin.name, LETTERS.name), tick: typed(coin.tick, LETTERS.tick), tape: typed(coin.tape, LETTERS.tape),
    form: thing(design, "form", coin.form), shape: thing(design, "shape", coin.shape), metal: metal(coin.metal), edge: metal(coin.edge), rim: thing(design, "rim", coin.rim),
    field: thing(design, "field", coin.field), icon: coin.icon === "crypto" || coin.icon === "letter" ? coin.icon : thing(design, "sticker", coin.icon, design.drawings),
    finish: thing(design, "finish", coin.finish), size: thing(design, "size", coin.size), fx: thing(design, "fx", coin.fx), halo: thing(design, "light", coin.halo),
    back: thing(design, "back", coin.back), scene: thing(design, "scene", coin.scene), sky: thing(design, "sky", coin.sky), mix: mixOf(coin.mix, COIN.mix),
    sign: typed(coin.sign, LETTERS.sign), motto: typed(coin.motto, LETTERS.motto), frame: thing(design, "frame", coin.frame), ink: thing(design, "ink", coin.ink), gleam: thing(design, "gleam", coin.gleam)
  };
}

// The look of a coin of the market maker (coin-bot.js), rebuilt like that of a player, as packCoin() gives it. Every template may be used.
const EVERYTHING = Object.fromEntries(Object.entries(PRICES).flatMap(([group, list]) => Object.keys(list).map((id) => [`${group}:${id}`, true])));
function checkBotCoin(look) {
  const design = { own: EVERYTHING, metals: {}, drawings: {} };
  const coin = checkCoin(design, { ...COIN, ...(isObject(look) ? look : {}), name: COIN.name, tick: COIN.tick, id: "c1" });
  // Words that nobody has written would be drawn as «ТВІЙ ТЕКСТ» (lab-paint.js, coinSides).
  if (coin.back === "words" && !coin.motto.trim()) coin.back = "one";
  return packCoin(design, coin);
}

// The things the player has made: { own1: "#6554C5" }, { metal1: [5 colours] }, { my1: [rows of a drawing] }.
function checkMade(source, most, name, good) {
  if (!isObject(source)) broken();
  const entries = Object.entries(source);
  if (entries.length > most || !entries.every(([id, value]) => new RegExp(`^${name}\\d{1,4}$`).test(id) && good(value))) broken();
  return Object.fromEntries(entries.map(([id, value]) => [id, Array.isArray(value) ? value.slice() : value]));
}
const isRamp = (value) => Array.isArray(value) && value.length === 5 && value.every(isColour);
const isDrawing = (value) => Array.isArray(value) && value.length > 0 && value.length <= DRAWING_SIDE && value.every((row) => typeof row === "string" && row.length === value[0].length && row.length > 0 && row.length <= DRAWING_SIDE && [...row].every((ink) => ink === "." || INKS.includes(ink)));

// The stored document. A player who has never been on the floor has one coin to begin with.
function normalizeDesign(saved) {
  const source = isObject(saved) ? saved : {};
  const map = (value) => (isObject(value) ? value : {});
  const order = Array.isArray(source.order) && source.order.slice().sort().join() === ROOMS.slice().sort().join() ? source.order.slice() : ROOMS.slice();
  const coins = (Array.isArray(source.coins) ? source.coins : []).filter(isObject).map((coin) => ({ ...COIN, ...coin }));
  const exhibit = map(source.exhibit);
  return {
    schema: 1,
    own: Object.fromEntries(Object.entries(map(source.own)).filter(([, bought]) => bought === true)),
    order,
    exhibit: { kind: EXHIBITS.includes(exhibit.kind) ? exhibit.kind : "card", card: typeof exhibit.card === "string" ? exhibit.card : null, coin: typeof exhibit.coin === "string" ? exhibit.coin : null },
    coins: coins.length ? coins : [{ ...COIN, id: "c1" }],
    paints: map(source.paints), metals: map(source.metals), drawings: map(source.drawings),
    looks: Array.isArray(source.looks) ? source.looks.filter(isObject) : [],
    gone: Array.isArray(source.gone) ? source.gone.filter((id) => typeof id === "string") : []
  };
}

// Everything but the purchases and the cards, as the browser has it now. Issued coins stay as they are stored.
function saveDesign(design, sent) {
  if (!isObject(sent)) broken();
  const issued = new Map(design.coins.filter((coin) => coin.issued).map((coin) => [coin.id, coin]));
  const kept = (list, fields) => new Set([...issued.values()].flatMap((coin) => fields.map((field) => coin[field])).filter((id) => own(design[list], id))).size;
  const metals = MAX.metals + kept("metals", ["metal", "edge"]), drawings = MAX.drawings + kept("drawings", ["icon"]);
  const next = {
    ...design,
    paints: checkMade(sent.paints, MAX.paints, "own", isColour), metals: checkMade(sent.metals, metals, "metal", isRamp), drawings: checkMade(sent.drawings, drawings, "my", isDrawing)
  };
  // What the player has deleted: out of the lists, but kept while something is made of it (lab-studio.js, tidy()).
  next.gone = [...new Set(listOf(sent.gone === undefined ? [] : sent.gone, MAX.paints + metals + drawings))].filter((id) => typeof id === "string" && [next.paints, next.metals, next.drawings].some((made) => own(made, id)));
  if (!Array.isArray(sent.order) || sent.order.slice().sort().join() !== ROOMS.slice().sort().join()) broken();
  next.order = sent.order.slice();
  next.coins = listOf(sent.coins, MAX.coins + issued.size).map((coin) => (isObject(coin) && issued.get(coin.id)) || checkCoin(next, coin));
  const ids = new Set(next.coins.map((coin) => coin.id));
  if (!next.coins.length || ids.size !== next.coins.length) broken();
  if ([...issued.keys()].some((id) => !ids.has(id))) fail("failed-precondition", "Випущену монету не можна прибрати.");
  // An issued coin keeps its own colours and its own drawing, whatever the browser has thrown away or drawn anew.
  for (const coin of issued.values()) for (const [group, id] of [["metals", coin.metal], ["metals", coin.edge], ["drawings", coin.icon]]) {
    if (!own(design[group], id)) continue;
    if (!own(next[group], id)) next.gone.push(id);
    next[group] = { ...next[group], [id]: design[group][id] };
  }
  next.looks = listOf(sent.looks, MAX.looks).map((look) => checkLook(next, look) || broken());
  const { kind, card = null, coin = null } = isObject(sent.exhibit) ? sent.exhibit : {};
  if (!EXHIBITS.includes(kind) || ![card, coin].every((id) => id === null || (typeof id === "string" && id.length <= 64))) broken();
  next.exhibit = { kind, card, coin };
  return next;
}

// A template is bought once. Returns its price.
function priceOf(design, { group, id }) {
  if (!own(PRICES, group) || !own(PRICES[group], id) || !PRICES[group][id]) fail("invalid-argument", "Невідомий шаблон.");
  if (design.own[`${group}:${id}`]) fail("failed-precondition", "Цей шаблон уже куплено.");
  return PRICES[group][id];
}

module.exports = { PRICES, MAX, LETTERS, ROOMS, COIN, normalizeDesign, saveDesign, checkLook, packLook, packCoin, checkBotCoin, hasMade, priceOf };
