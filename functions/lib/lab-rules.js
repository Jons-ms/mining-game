"use strict";
/*
 * Laboratory: the owner's numbers and formulas (docs/lab/RULES.md). Pure functions, no Firebase.
 * The browser has a copy in lab-numbers.js; tests/lab-numbers.test.js compares the two. Do not change a number here
 * without the owner's approval.
 *
 * Quality is kept as a whole number of quarters of a percent: q = percent x 4, from 0 to 400 (the success step is 0.25 %).
 */

const Q_MAX = 400;
const MINUTE_MS = 60000;
const HOUR_MS = 3600000;

// The parts a machine makes, in the order they are stored in a card: Card.parts = [mem, cool, power, board, firm].
const MACHINES = ["mem", "cool", "power", "board", "firm"];
const RAW = ["cu", "al", "pl", "si"];
const CHIP_IDS = ["cryp", "blue", "bitc"];
const CRAFT = MACHINES.concat("chip"); // everything that has a machine: the five parts and the chip of a player's own coin
const MAX_LEVEL = 5;
const SERVER_COUNT = 3;
const SLOTS_PER_COLUMN = 3;
const SLOTS_PER_SERVER = 6; // two columns

const PRICES = {
  lab: 500000,
  multi: 150000,
  servers: [0, 600000, 900000], // the first one comes with the laboratory
  columns: [300000, 500000, 800000], // the second column of each server
  levels: [0, 40000, 90000, 180000, 350000], // price of the level at index + 1 (levels are bought one after another)
  chips: { cryp: 2000, blue: 9500, bitc: 100000 },
  raw: { cu: 20000, al: 10000, pl: 5000, si: 60000 } // UAH per kg
};
const MAX_RAW_KG = 100; // one purchase
const LIGHT_PRICE = 10; // UAH per kWh
const FUND_RATE = 0.3; // this share of every payment for the light goes to the Fund
// The game adds this share of the worth of everything the cards of the laboratory mine. The worth of a coin here never changes (UAH): the rate
// jumps, and the Fund must not.
const FUND_MINED = 0.2;
const WORTH = { cryp: 4, blue: 9, bitc: 1000 };
// The auction: the seller pays 5 % up to 50 000 UAH and 10 % of what is above it; the next bid is at least 5 % higher; a bidding lasts
// 6, 24 or 48 hours and a bid in the last 5 minutes adds 5 more.
const AUCTION = { feeFree: 50000, feeLow: 0.05, feeHigh: 0.1, step: 0.05, hours: [6, 24, 48], lateMs: 300000 };
const DEBT_FEE_RATE = 0.25; // withheld from a withdrawal while there is a laboratory debt
const TOP_UP_FREE = 100000; // UAH a day (Kyiv) without a fee
const TOP_UP_FEE_RATE = 0.05; // of the part above TOP_UP_FREE
const MIN_AMOUNT = 0.01;
const MAX_BILLS = 24;
const ONLINE_GAP_MS = 90000; // a longer silence means that the player has left

// Grams of raw material for one part.
const RECIPES = {
  mem: { cu: 60, al: 0, pl: 40, si: 150 },
  cool: { cu: 150, al: 400, pl: 60, si: 0 },
  power: { cu: 250, al: 60, pl: 50, si: 30 },
  board: { cu: 120, al: 0, pl: 250, si: 30 },
  firm: { cu: 20, al: 0, pl: 30, si: 80 },
  chip: { cu: 40, al: 0, pl: 20, si: 300 }
};
const REPAIR_COST = { cu: 36, al: 0, pl: 75, si: 9 };
const MELT_RETURN = 0.3;

// Minutes at level 1..5.
const FULL_MINUTES = [60, 45, 30, 20, 10];
const REPAIR_MINUTES = [30, 20, 15, 10, 5];
const MELT_MINUTES = [10, 7, 5, 3, 2];

// Success sliders: [time, hidden, hidden, hidden]. Time is honest, the other three have a right place of their own.
const TIME_MIN = 10;
const SLIDER_MAX = 100;
const HIDDEN_SLIDERS = 3;
const TRIES_KEPT = 10; // the last attempts of a machine shown to the player

// `min`/`max`: speed of the card in its own unit (`per`: second or hour); `kw`: base power.
const CHIPS = {
  cryp: { min: 0.02, max: 0.3, per: "s", kw: 30 },
  blue: { min: 0.015, max: 0.16, per: "s", kw: 60 },
  bitc: { min: 4, max: 12, per: "h", kw: 160 }
};

// The chip of an own coin: its success is how many coins an hour it can give, up to `max`; the work on every coin brings `worth` UAH to
// the Fund of the player, so a perfect card is worth the best Bitc card (12 x 1000). A bound chip is called "own:<id of the coin>".
const OWN = { max: 100, worth: 120, kw: 160 };
const isOwnChip = (chip) => typeof chip === "string" && /^own:[A-Za-z0-9_-]{1,40}$/.test(chip);

const round = (value, digits) => {
  const factor = Math.pow(10, digits);
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
const clean = (value) => round(value, 9); // drops the floating-point tail of the formulas

const jobMs = (minutes, percent = 100) => minutes * percent * (MINUTE_MS / 100);
const fullMs = (level) => jobMs(FULL_MINUTES[level - 1]);
const improveMs = (level, time) => jobMs(FULL_MINUTES[level - 1], time);
const repairMs = (level) => jobMs(REPAIR_MINUTES[level - 1]);
const meltMs = (level) => jobMs(MELT_MINUTES[level - 1]);

// Success of an improvement in quarters of a percent: 0.25 % per step of the time slider, and for every hidden slider
// max(0, 25 - 0.5 x distance) %.
function successOf(sliders, secret) {
  return sliders.slice(1).reduce((sum, value, index) => sum + Math.max(0, 100 - 2 * Math.abs(value - secret[index])), sliders[0]);
}

// 30 % of the raw material of a part (whole grams for every recipe), or of a whole card: its five parts and the chip of an own coin.
// A chip from the Shop has no recipe, so it gives nothing back.
function meltReturn(part, chip = null) {
  const melted = part === "card" ? MACHINES.concat(isOwnChip(chip) ? "chip" : []) : [part];
  return Object.fromEntries(RAW.map((item) => [item, melted.reduce((sum, one) => sum + Math.round(RECIPES[one][item] * MELT_RETURN), 0)]));
}

/*
 * Everything a card can do, from its chip and its five qualities [mem, cool, power, board, firm] (quarters of a percent).
 *  rating %, speed in the chip's own unit, kw, offlineMin (works without the player), repairFrom / repairTo (hours).
 * Throttling: memory works only up to the cooling, but the light is paid for the whole memory.
 * `chipQ`: the success of the chip of an own coin; memory at 0 % lets the card take a half of what the chip can, at 100 % all of it.
 */
function cardStats(chip, parts, chipQ = 0) {
  const most = OWN.max * chipQ / Q_MAX;
  const type = isOwnChip(chip) ? { min: most / 2, max: most, kw: OWN.kw } : CHIPS[chip];
  const [mem, cool, power, board, firm] = parts.map((q) => q / Q_MAX);
  return {
    rating: clean(parts.reduce((sum, q) => sum + q, 0) / (4 * parts.length)),
    speed: clean(type.min + (type.max - type.min) * Math.min(mem, cool)),
    kw: clean(type.kw * (1 + 0.5 * mem) * (1 - 0.5 * power)),
    offlineMin: clean(1 + 59 * firm),
    repairFrom: clean(3 + 9 * board),
    repairTo: clean(6 + 18 * board),
    throttled: mem > cool
  };
}

// UAH that one mined coin brings to the Fund. A card with an own chip brings all of its work there: the coin itself has no price yet.
const fundOf = (chip) => (isOwnChip(chip) ? OWN.worth * (1 + FUND_MINED) : WORTH[chip] * FUND_MINED);

const speedPerMs = (chip, speed) => speed / (isOwnChip(chip) || CHIPS[chip].per === "h" ? HOUR_MS : 1000);

module.exports = {
  Q_MAX, MINUTE_MS, HOUR_MS, MACHINES, CRAFT, RAW, CHIP_IDS, OWN, isOwnChip, MAX_LEVEL, SERVER_COUNT, SLOTS_PER_COLUMN, SLOTS_PER_SERVER, PRICES, MAX_RAW_KG,
  LIGHT_PRICE, FUND_RATE, FUND_MINED, WORTH, AUCTION, DEBT_FEE_RATE, TOP_UP_FREE, TOP_UP_FEE_RATE, MIN_AMOUNT, MAX_BILLS, ONLINE_GAP_MS, RECIPES, REPAIR_COST,
  MELT_RETURN, FULL_MINUTES, REPAIR_MINUTES, MELT_MINUTES, TIME_MIN, SLIDER_MAX, HIDDEN_SLIDERS, TRIES_KEPT, CHIPS,
  fullMs, improveMs, repairMs, meltMs, successOf, meltReturn, cardStats, fundOf, speedPerMs
};
