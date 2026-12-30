(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypLabNumbers = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /*
   * Laboratory (browser): the numbers and formulas the player sees before the server answers. The server decides
   * (functions/lib/lab-rules.js, lab-engine.js); tests/lab-numbers.test.js checks that every number here is the server's.
   * Used by the Shop section of game.js and by lab.js / lab-book.js. Quality is q = percent x 4 (0-400), like on the server.
   */
  const Q_MAX = 400;
  const MINUTE_MS = 60000;
  const HOUR_MS = 3600000;
  const MACHINES = ["mem", "cool", "power", "board", "firm"];
  const RAW = ["cu", "al", "pl", "si"];
  const CHIP_IDS = ["cryp", "blue", "bitc"];
  const CRAFT = MACHINES.concat("chip"); // everything that has a machine: the five parts and the chip of a player's own coin
  const MAX_LEVEL = 5;
  const SLOTS_PER_COLUMN = 3;
  const PRICES = {
    lab: 500000,
    multi: 150000,
    servers: [0, 600000, 900000],
    columns: [300000, 500000, 800000],
    levels: [0, 40000, 90000, 180000, 350000],
    chips: { cryp: 2000, blue: 9500, bitc: 100000 },
    raw: { cu: 20000, al: 10000, pl: 5000, si: 60000 }
  };
  const MAX_RAW_KG = 100;
  const LIGHT_PRICE = 10;
  const FUND_RATE = 0.3;
  const FUND_MINED = 0.2; // of the worth of what the cards mine; the worth of a coin here never changes
  const WORTH = { cryp: 4, blue: 9, bitc: 1000 };
  // The auction: the seller pays 5 % up to 50 000 UAH and 10 % of what is above it; the next bid is at least 5 % higher; a bidding lasts
  // 6, 24 or 48 hours and a bid in the last 5 minutes adds 5 more.
  const AUCTION = { feeFree: 50000, feeLow: 0.05, feeHigh: 0.1, step: 0.05, hours: [6, 24, 48], lateMs: 300000 };
  const DEBT_FEE_RATE = 0.25;
  const TOP_UP_FREE = 100000;
  const VAULT_BITC_DAY = 20; // Bitc out of the vault in one Kyiv day; every other currency has no limit there
  const TOP_UP_FEE_RATE = 0.05;
  // Transfers of the vault (functions/lib/transfers.js).
  const MIN_TRANSFER = 0.01;
  const CONTACTS_KEPT = 6; // saved cards per currency
  const COMMENT_MAX = 40; // characters
  const OTHER_BANK_FEE_RATE = 0.1, OTHER_BANK_FREE = 50000;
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
  const FULL_MINUTES = [60, 45, 30, 20, 10];
  const REPAIR_MINUTES = [30, 20, 15, 10, 5];
  const MELT_MINUTES = [10, 7, 5, 3, 2];
  const TIME_MIN = 10;
  const SLIDER_MAX = 100;
  const TRIES_KEPT = 10; // the last attempts of a machine shown to the player
  const CHIPS = {
    cryp: { min: 0.02, max: 0.3, per: "s", kw: 30 },
    blue: { min: 0.015, max: 0.16, per: "s", kw: 60 },
    bitc: { min: 4, max: 12, per: "h", kw: 160 }
  };

  // The chip of an own coin ("own:<id of the coin>"): its success is how many coins an hour it can give, up to `max`; the work on every
  // coin brings `worth` UAH to the Fund.
  const OWN = { max: 100, worth: 120, kw: 160 };
  const isOwnChip = (chip) => typeof chip === "string" && /^own:[A-Za-z0-9_-]{1,40}$/.test(chip);

  const round = (value, digits) => {
    const factor = Math.pow(10, digits);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  };
  const clean = (value) => round(value, 9);
  const improveMs = (level, time) => FULL_MINUTES[level - 1] * time * (MINUTE_MS / 100);
  // A part, or "card": its five parts and the chip of an own coin (a chip from the Shop has no recipe).
  const meltReturn = (part, chip = null) => {
    const melted = part === "card" ? MACHINES.concat(isOwnChip(chip) ? "chip" : []) : [part];
    return Object.fromEntries(RAW.map((item) => [item, melted.reduce((sum, one) => sum + Math.round(RECIPES[one][item] * MELT_RETURN), 0)]));
  };
  const speedPerMs = (chip, speed) => speed / (isOwnChip(chip) || CHIPS[chip].per === "h" ? HOUR_MS : 1000);

  // Every characteristic of a card, or null while a part it needs is not chosen yet (the assembly table counts as you pick).
  // `chipQ`: the success of the chip of an own coin; memory at 0 % takes a half of what the chip can give, at 100 % all of it.
  function cardStats(chip, parts, chipQ = 0) {
    const most = OWN.max * chipQ / Q_MAX;
    const type = isOwnChip(chip) ? { min: most / 2, max: most, kw: OWN.kw } : CHIPS[chip];
    const [mem, cool, power, board, firm] = parts.map((q) => (Number.isInteger(q) ? q / Q_MAX : null));
    const known = (...values) => values.every((value) => value !== null);
    const when = (ready, count) => (ready ? clean(count()) : null);
    return {
      rating: when(known(mem, cool, power, board, firm), () => (mem + cool + power + board + firm) * 20),
      speed: when(type && known(mem, cool), () => type.min + (type.max - type.min) * Math.min(mem, cool)),
      kw: when(type && known(mem, power), () => type.kw * (1 + 0.5 * mem) * (1 - 0.5 * power)),
      offlineMin: when(known(firm), () => 1 + 59 * firm),
      repairFrom: when(known(board), () => 3 + 9 * board),
      repairTo: when(known(board), () => 6 + 18 * board),
      throttled: known(mem, cool) && mem > cool
    };
  }

  // `used`: hryvnias topped up today. The fee is taken from the part above the free amount and withheld from the sum.
  function topUpPrice(amount, used) {
    const excess = Math.max(0, used + amount - TOP_UP_FREE) - Math.max(0, used - TOP_UP_FREE);
    const fee = round(excess * TOP_UP_FEE_RATE, 2);
    return { fee, receive: round(amount - fee, 2) };
  }

  // What the player reads. Names of the raw materials and the chips are shared by the Shop and the laboratory.
  const RAW_NAMES = { cu: "Мідь", al: "Алюміній", pl: "Пластик", si: "Кремній" };
  const CHIP_NAMES = { cryp: "CRYP", blue: "Blue", bitc: "Bitc" };

  // The big pixel pictures (assets/lab/sprites.png, 300 x 465 at scale 1): [x, y, width, height].
  const SPRITES = {
    lift: [0, 0, 40, 104], server: [41, 0, 96, 92], vault: [138, 0, 126, 92], meter: [0, 105, 76, 88], fund: [77, 105, 48, 86],
    multi: [126, 105, 89, 84], mem: [216, 105, 80, 82], store: [0, 194, 82, 82], power: [83, 194, 78, 81], cool: [162, 194, 80, 78],
    board: [0, 277, 78, 76], firm: [79, 277, 84, 74], table: [164, 277, 82, 69], card: [0, 354, 101, 54], pl: [102, 354, 41, 35],
    si: [144, 354, 33, 33], al: [178, 354, 49, 32], ch_cryp: [228, 354, 33, 32], ch_blue: [262, 354, 33, 32], ch_bitc: [0, 409, 33, 32],
    p_cool: [34, 409, 32, 32], p_chip: [67, 409, 33, 32], p_mem: [101, 409, 45, 29], p_board: [147, 409, 44, 28], p_firm: [192, 409, 36, 28],
    p_power: [229, 409, 40, 26], cu: [0, 442, 48, 23], bk0: [49, 442, 26, 22], bk1: [76, 442, 26, 22], bk2: [103, 442, 26, 22], bk3: [130, 442, 26, 22]
  };
  // Inline style of an element that shows one picture at scale `k`.
  function spriteStyle(name, k = 1) {
    const [x, y, w, h] = SPRITES[name];
    return `width:${w * k}px;height:${h * k}px;background:url(assets/lab/sprites.png) ${-x * k}px ${-y * k}px/${300 * k}px ${465 * k}px;image-rendering:pixelated`;
  }

  return {
    Q_MAX, MINUTE_MS, HOUR_MS, MACHINES, CRAFT, RAW, CHIP_IDS, OWN, isOwnChip, MAX_LEVEL, SLOTS_PER_COLUMN, PRICES, MAX_RAW_KG, LIGHT_PRICE, FUND_RATE, FUND_MINED, WORTH, AUCTION, DEBT_FEE_RATE,
    TOP_UP_FREE, TOP_UP_FEE_RATE, VAULT_BITC_DAY, MIN_TRANSFER, CONTACTS_KEPT, COMMENT_MAX, OTHER_BANK_FEE_RATE, OTHER_BANK_FREE, RECIPES, REPAIR_COST, MELT_RETURN, FULL_MINUTES, REPAIR_MINUTES, MELT_MINUTES, TIME_MIN, SLIDER_MAX, TRIES_KEPT, CHIPS,
    round, improveMs, meltReturn, speedPerMs, cardStats, topUpPrice, RAW_NAMES, CHIP_NAMES, SPRITES, spriteStyle
  };
});
