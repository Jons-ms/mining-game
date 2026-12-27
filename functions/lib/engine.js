"use strict";
/*
 * CRYP Mining: server-side game engine. Pure functions only (no Firebase), so every rule can be unit-tested.
 * Numbers mirror the client code in game.js; do not change prices, rates or mechanics here without
 * changing them everywhere and getting the owner's approval.
 */

const bitcMarket = require("./bitc-market.js");
const cardSkins = require("./card-skins.js");
const treasury = require("./treasury.js");

const SLOT_COUNT = 16;
const FIELD_PRICE = 5000;
const FIELD_CELL_PRICE = 10000;
const INITIAL_EXTRA_UNLOCKED = 8;
// Third field (Bitc): bought after every cell of the extra field is open; 8 cells, all closed at first.
// Bitc cards go only on this field; any other card may go there too.
const THIRD_FIELD_PRICE = 300000;
const THIRD_CELL_PRICE = 100000;
const THIRD_SLOT_COUNT = 8;
const BITC_FIELD = 2;
const START_CASH = 490;
const SELL_BACK_RATE = 0.5;
const MIN_SELL_AMOUNT = 0.000001;
const SELL_TOLERANCE_DIGITS = { cryp: 3, blue: 4, bitc: 4 }; // balances are shown rounded on screen
const MAX_RECENT_OPS = 30;
// Mining: the client sends a heartbeat every 60 s while the game is open. Background mining is capped at
// MAX_CREDIT_MS (the owner's rule): if the player was away 20 s, 20 s are credited; 50 s, 50 s; 5 minutes or
// any longer time, 60 s. The credit never exceeds the real time that passed, so nothing is ever created from nothing.
const HEARTBEAT_INTERVAL_MS = 60000;
const MAX_CREDIT_MS = 60000;
const MIN_HEARTBEAT_GAP_MS = 15000; // faster heartbeats are ignored (protects the free write quota)

// Electricity (owner's rules, project doc ELECTRICITY_SYSTEM_DRAFT.md). Only Blue cards consume power: every card type has
// `kw` (CRYP cards 0). While a card mines, the meter counts kWh = kW x mining time, including the up-to-60 s background
// mining. Every clock hour (Kyiv time; Kyiv is a whole number of hours from UTC, so its hours start with the UTC hours)
// closes into a bill of kWh x ELECTRICITY_PRICE UAH. The player has PAY_WINDOW_MS to pay it; then the unpaid rest becomes
// debt. With auto-pay on, the bill is paid at once from the UAH balance; if that is short, the card gives all it has and
// the rest becomes debt at once.
// Bitc cards consume power in the same way. From DEBT_CAP of debt Blue and Bitc cards stop mining (and consuming) until
// the debt is paid below the cap.
// Prepayment (owner's rules 19-27): the player tops up an electricity balance (`prepaid`, UAH) from the UAH card; a top-up
// first pays the debt and the unpaid bills, the rest stays prepaid. A new bill is taken from `prepaid` first. If it does
// not cover the bill: with auto-pay the rest comes from the UAH card, as much as it holds, and what is still missing
// becomes debt; without auto-pay the rest becomes debt at once. With nothing prepaid and auto-pay off, the usual hour to pay applies.
// Prepaid money never goes back to the UAH card and is not part of the Podium capital.
// Bills are closed lazily, on the next heartbeat or action: no scheduler, no extra writes. Mining never happens offline
// (beyond the 60 s), so no kWh can be missed that way.
const ELECTRICITY_PRICE = 10; // UAH per kWh
const DEBT_CAP = 50000; // UAH
const HOUR_MS = 3600000;
const PAY_WINDOW_MS = HOUR_MS;
const MAX_BILLS = 24; // bill history kept in the player document
const MIN_PAYMENT = 0.01; // UAH
// Penalty while there is any debt: this share of every crypto sale on the exchange is withheld and leaves the game.
// (The 25% transfer fee of the same penalty is in lib/transfers.js.)
const DEBT_EXCHANGE_FEE_RATE = 0.2;

const GPU_TYPES = [
  { id: "starter", name: "GTX 1650", icon: "▰", price: 250, rate: 0.02, currency: "cryp", kw: 0 },
  { id: "rtx3060", name: "RTX 3050", icon: "▰", price: 600, rate: 0.06, currency: "cryp", kw: 0 },
  { id: "rtx4090", name: "RTX 3060", icon: "▰", price: 1200, rate: 0.15, currency: "cryp", kw: 0 },
  { id: "blue-rtx4060", name: "RTX 4060", icon: "▰", price: 2400, rate: 0.015, currency: "blue", kw: 10 },
  { id: "blue-rtx3070", name: "RTX 3070", icon: "▰", price: 10000, rate: 0.06, currency: "blue", kw: 36 },
  { id: "blue-rtx4070", name: "RTX 4070", icon: "▰", price: 15000, rate: 0.08, currency: "blue", kw: 44 },
  // Bitc: rate per second like the others (4, 5 and 6 Bitc per hour).
  { id: "bitc-1", name: "RTX 5080", icon: "▰", price: 40000, rate: 4 / 3600, currency: "bitc", kw: 60 },
  { id: "bitc-2", name: "RTX 4090", icon: "▰", price: 70000, rate: 5 / 3600, currency: "bitc", kw: 75 },
  { id: "bitc-3", name: "RTX 5090", icon: "▰", price: 110000, rate: 6 / 3600, currency: "bitc", kw: 90 }
];
const CURRENCY_IDS = ["cryp", "blue", "bitc"];

class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // maps to a Firebase HttpsError code in index.js
  }
}

const round = (value, digits) => {
  const factor = Math.pow(10, digits);
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
const roundCash = (value) => round(value, 2);
const roundCoin = (value) => round(value, 6);
const finiteNonNegative = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
};

function gpuType(id) {
  return GPU_TYPES.find((type) => type.id === id) || null;
}

function newState(now = 0) {
  return {
    playerName: "Гравець 1",
    cash: START_CASH,
    cryp: 0,
    blue: 0,
    slots: Array(SLOT_COUNT).fill(null),
    inventory: [],
    hasExtraField: false,
    extraSlots: Array(SLOT_COUNT).fill(null),
    extraUnlockedSlots: Array.from({ length: SLOT_COUNT }, (_, index) => index < INITIAL_EXTRA_UNLOCKED),
    bitc: 0,
    hasThirdField: false,
    thirdSlots: Array(THIRD_SLOT_COUNT).fill(null),
    thirdUnlockedSlots: Array(THIRD_SLOT_COUNT).fill(false),
    lastMiningAt: now,
    recentOps: [],
    electricity: newElectricity(now),
    cardSkins: cardSkins.normalize(null), // skins of the bank cards (lib/card-skins.js)
    hasLab: false, // owns a laboratory (labs/{uid}, lib/lab-engine.js)
    seenAt: now // server time when the player was last in the game; moved only by lib/lab-service.js, enter()
  };
}

const hourStart = (ms) => Math.floor(ms / HOUR_MS) * HOUR_MS;
const kwhOf = (kwMs) => roundCoin(kwMs / HOUR_MS); // the meter counts kW x ms

function newElectricity(now) {
  const at = Number(now) || 0;
  return { since: at, meterHour: hourStart(at), meterKwMs: 0, autoPay: false, bills: [], debt: 0, prepaid: 0 };
}

function normalizeBill(bill) {
  if (!bill || typeof bill !== "object") return null;
  const hour = Number(bill.hour);
  const amount = roundCash(finiteNonNegative(bill.amount));
  if (!Number.isFinite(hour) || hour <= 0 || amount <= 0) return null;
  const status = ["unpaid", "paid", "debt"].includes(bill.status) ? bill.status : "unpaid";
  return {
    id: String(bill.id || hour),
    hour,
    kwh: roundCoin(finiteNonNegative(bill.kwh)),
    amount,
    paid: roundCash(Math.min(amount, finiteNonNegative(bill.paid))),
    dueAt: Number.isFinite(Number(bill.dueAt)) ? Number(bill.dueAt) : hour + HOUR_MS + PAY_WINDOW_MS,
    status,
    // UAH taken from the card by auto-pay when the bill was issued (bills issued before this field have none).
    ...(Number.isFinite(Number(bill.card)) ? { card: roundCash(Math.min(amount, finiteNonNegative(bill.card))) } : {})
  };
}

// A player saved before the electricity system has no `electricity` yet: metering starts now (`since`), so nothing is
// billed for the time before the release, not even the background seconds after their last save.
function normalizeElectricity(source, fallbackNow) {
  const base = newElectricity(fallbackNow);
  if (!source || typeof source !== "object") return base;
  const meterHour = Number(source.meterHour);
  const since = Number(source.since);
  return {
    since: Number.isFinite(since) && since >= 0 ? since : 0,
    meterHour: Number.isFinite(meterHour) && meterHour > 0 ? hourStart(meterHour) : base.meterHour,
    meterKwMs: Math.round(finiteNonNegative(source.meterKwMs)),
    autoPay: source.autoPay === true,
    bills: Array.isArray(source.bills) ? source.bills.map(normalizeBill).filter(Boolean).slice(-MAX_BILLS) : [],
    debt: roundCash(finiteNonNegative(source.debt)),
    prepaid: roundCash(finiteNonNegative(source.prepaid))
  };
}

// Same shape rules as the client's normalizeSavedState. Existing cards keep their stored values
// (the migration report lists any that differ from the catalog); only unknown currencies are fixed.
function normalizeGpu(gpu) {
  if (!gpu || typeof gpu !== "object") return null;
  const known = gpuType(gpu.id);
  const stored = Number(gpu.cost);
  return {
    ...(gpu.inventoryId ? { inventoryId: String(gpu.inventoryId) } : {}),
    id: String(gpu.id),
    // The catalog name wins, so cards saved under an older name show the current one.
    name: String(known?.name || gpu.name || gpu.id),
    icon: String(gpu.icon || known?.icon || "▰"),
    rate: finiteNonNegative(gpu.rate ?? known?.rate),
    currency: known?.currency || (CURRENCY_IDS.includes(gpu.currency) ? gpu.currency : "cryp"),
    cost: Number.isFinite(stored) && stored > 0 ? stored : (known?.price ?? 0)
  };
}

function normalizeState(saved, now = 0) {
  const base = newState(now);
  const source = saved && typeof saved === "object" ? saved : {};
  const slotsOf = (list, count = SLOT_COUNT) => Array.from({ length: count }, (_, index) => normalizeGpu(Array.isArray(list) ? list[index] : null));
  const unlocks = Array.isArray(source.extraUnlockedSlots) && source.extraUnlockedSlots.length ? source.extraUnlockedSlots : null;
  return {
    playerName: String(source.playerName || base.playerName).trim().slice(0, 20) || base.playerName,
    cash: roundCash(finiteNonNegative(source.cash ?? base.cash)),
    cryp: roundCoin(finiteNonNegative(source.cryp)),
    blue: roundCoin(finiteNonNegative(source.blue)),
    slots: slotsOf(source.slots),
    inventory: Array.isArray(source.inventory) ? source.inventory.map(normalizeGpu).filter(Boolean) : [],
    hasExtraField: source.hasExtraField === true,
    extraSlots: slotsOf(source.extraSlots),
    extraUnlockedSlots: Array.from({ length: SLOT_COUNT }, (_, index) => unlocks ? unlocks[index] === true : index < INITIAL_EXTRA_UNLOCKED),
    bitc: roundCoin(finiteNonNegative(source.bitc)),
    hasThirdField: source.hasThirdField === true,
    thirdSlots: slotsOf(source.thirdSlots, THIRD_SLOT_COUNT),
    thirdUnlockedSlots: Array.from({ length: THIRD_SLOT_COUNT }, (_, index) => Array.isArray(source.thirdUnlockedSlots) && source.thirdUnlockedSlots[index] === true),
    lastMiningAt: Number.isFinite(Number(source.lastMiningAt)) ? Number(source.lastMiningAt) : now,
    recentOps: Array.isArray(source.recentOps) ? source.recentOps.map(String).slice(-MAX_RECENT_OPS) : [],
    electricity: normalizeElectricity(source.electricity, now),
    cardSkins: cardSkins.normalize(source.cardSkins),
    hasLab: source.hasLab === true,
    seenAt: finiteNonNegative(source.seenAt)
  };
}

function installedGpus(state) {
  return state.slots
    .concat(state.hasExtraField ? state.extraSlots : [])
    .concat(state.hasThirdField && Array.isArray(state.thirdSlots) ? state.thirdSlots : [])
    .filter(Boolean);
}

// Bitc opens when every cell of the extra field is open and the third field is bought.
function bitcUnlocked(state) {
  return state.hasExtraField === true && state.hasThirdField === true
    && Array.isArray(state.extraUnlockedSlots) && state.extraUnlockedSlots.every(Boolean);
}

// Nominal Bitc per hour of the Bitc cards on the field (the player's part of D in market/bitc).
function bitcRatePerHour(state) {
  return installedGpus(state).reduce((sum, gpu) => sum + (gpu.currency === "bitc" ? (gpuType(gpu.id)?.rate ?? gpu.rate ?? 0) : 0), 0) * 3600;
}

function totalRate(state, currency) {
  return installedGpus(state).reduce((sum, gpu) => sum + (gpu.currency === currency ? (gpu.rate || 0) : 0), 0);
}

// Power of the cards on the field, kW. Taken from the card catalog (stored cards carry no kw).
function totalPowerKw(state) {
  return installedGpus(state).reduce((sum, gpu) => sum + (gpuType(gpu.id)?.kw || 0), 0);
}

// Blue and Bitc cards stop (no mining, no consumption) while the electricity debt is at or above the cap.
function blueStopped(state) {
  return Boolean(state.electricity) && state.electricity.debt >= DEBT_CAP;
}

/*
 * Moves the electricity clock to `atMs`: every clock hour that ended closes into a bill (an hour with no kWh gives no
 * bill), auto-pay is applied, and bills past their due time turn into debt. Mutates `state` (cash and electricity).
 * `sink`: the treasury of the game (lib/treasury.js). Only money that really pays a bill leaves the game and is counted
 * there; what turns into debt is not paid yet and is counted when the player pays it.
 */
function advanceElectricity(state, atMs, sink = null) {
  const e = state.electricity;
  const target = hourStart(atMs);
  while (e.meterHour < target) {
    if (e.meterKwMs > 0) {
      const hour = e.meterHour;
      const amount = roundCash(e.meterKwMs * ELECTRICITY_PRICE / HOUR_MS);
      if (amount > 0) {
        const bill = { id: String(hour), hour, kwh: kwhOf(e.meterKwMs), amount, paid: 0, dueAt: hour + HOUR_MS + PAY_WINDOW_MS, status: "unpaid", card: 0 };
        const fromPrepaid = roundCash(Math.min(e.prepaid || 0, amount));
        if (fromPrepaid > 0) {
          e.prepaid = roundCash(e.prepaid - fromPrepaid);
          bill.paid = fromPrepaid;
          treasury.uah(sink, "light", fromPrepaid);
        }
        const rest = roundCash(amount - bill.paid);
        if (rest <= 0) {
          bill.status = "paid";
        } else if (e.autoPay) {
          // The card gives what it has (owner's rule): all of the rest if it can, otherwise everything on it.
          const fromCard = roundCash(Math.min(Math.max(0, state.cash), rest));
          state.cash = roundCash(state.cash - fromCard);
          treasury.uah(sink, "light", fromCard);
          bill.card = fromCard;
          bill.paid = roundCash(bill.paid + fromCard);
          const missing = roundCash(amount - bill.paid);
          if (missing <= 0) {
            bill.paid = amount;
            bill.status = "paid";
          } else {
            bill.status = "debt";
            e.debt = roundCash(e.debt + missing);
          }
        } else if (fromPrepaid > 0) {
          // The balance had money but not enough: without auto-pay the rest becomes debt at once (owner's rule 20).
          bill.status = "debt";
          e.debt = roundCash(e.debt + rest);
        }
        e.bills.push(bill);
      }
      e.meterKwMs = 0;
      e.meterHour += HOUR_MS;
    } else {
      e.meterHour = target; // nothing to bill: skip the empty hours at once
    }
  }
  e.bills.forEach((bill) => {
    if (bill.status === "unpaid" && bill.dueAt <= atMs) {
      bill.status = "debt";
      e.debt = roundCash(e.debt + bill.amount - bill.paid);
    }
  });
  if (e.bills.length > MAX_BILLS) e.bills = e.bills.slice(-MAX_BILLS);
}

// The penalties apply while there is any debt and vanish as soon as it is paid. Bills still within their hour are not debt.
function hasDebt(state) {
  return Boolean(state.electricity) && state.electricity.debt > 0;
}

// Everything the player owes for electricity: the debt plus the unpaid rest of the bills still within their hour.
function electricityOwed(state) {
  const e = state.electricity;
  const unpaid = e.bills.reduce((sum, bill) => sum + (bill.status === "unpaid" ? bill.amount - bill.paid : 0), 0);
  return roundCash(e.debt + unpaid);
}

/*
 * Credits mining for the time since the last credit, using SERVER time only. `sink`: the treasury (see advanceElectricity).
 * Every credit moves lastMiningAt forward, so the same seconds can never be paid twice,
 * whichever device or tab asks. Returns { state, credited: {cryp, blue}, gapMs }.
 * The credited time (at most MAX_CREDIT_MS, right after the last credit) is cut at clock hours, so the kWh of each
 * hour go to that hour's bill, and Blue is checked against the debt cap at the start of every piece.
 */
function settleMining(state, nowMs, sink = null) {
  const last = Number(state.lastMiningAt) || 0;
  const gapMs = nowMs - last;
  const result = { ...state, lastMiningAt: nowMs, electricity: JSON.parse(JSON.stringify(state.electricity || newElectricity(last || nowMs))) };
  const credited = { cryp: 0, blue: 0, bitc: 0 };
  if (last > 0 && gapMs > 0) {
    const creditEnd = last + Math.min(gapMs, MAX_CREDIT_MS);
    const crypRate = totalRate(state, "cryp");
    const blueRate = totalRate(state, "blue");
    const bitcRate = totalRate(state, "bitc");
    const powerKw = totalPowerKw(state);
    let crypMined = 0;
    let blueMined = 0;
    let bitcMined = 0;
    let cursor = last;
    while (cursor < creditEnd) {
      advanceElectricity(result, cursor, sink);
      const pieceEnd = Math.min(creditEnd, hourStart(cursor) + HOUR_MS);
      const seconds = (pieceEnd - cursor) / 1000;
      crypMined += crypRate * seconds;
      if (!blueStopped(result)) {
        blueMined += blueRate * seconds;
        bitcMined += bitcRate * seconds;
        // Kept as an exact integer (kW x ms), so minute-by-minute heartbeats add up to exact kWh.
        const meteredMs = Math.max(0, pieceEnd - Math.max(cursor, result.electricity.since));
        result.electricity.meterKwMs += Math.round(powerKw * meteredMs);
      }
      cursor = pieceEnd;
    }
    credited.cryp = roundCoin(crypMined);
    credited.blue = roundCoin(blueMined);
    result.cryp = roundCoin(state.cryp + credited.cryp);
    result.blue = roundCoin(state.blue + credited.blue);
    credited.bitc = roundCoin(bitcMined);
    result.bitc = roundCoin((state.bitc || 0) + credited.bitc);
  }
  if (nowMs > 0) advanceElectricity(result, nowMs, sink);
  return { state: result, credited, gapMs };
}

function fieldSlots(state, field) {
  if (field === BITC_FIELD) {
    if (!state.hasThirdField) throw new GameError("failed-precondition", "Третє поле ще не придбано.");
    return state.thirdSlots;
  }
  if (field === 1) {
    if (!state.hasExtraField) throw new GameError("failed-precondition", "Додаткове поле ще не придбано.");
    return state.extraSlots;
  }
  if (field === 0) return state.slots;
  throw new GameError("invalid-argument", "Невідоме поле ферми.");
}

function slotIndexOf(value, count = SLOT_COUNT) {
  const index = Number(value);
  if (!Number.isInteger(index) || index < 0 || index >= count) throw new GameError("invalid-argument", "Невірна клітинка.");
  return index;
}

function newInventoryId(nowMs, random) {
  return String(nowMs) + "-" + Math.floor(random() * 0xffffff).toString(36).padStart(4, "0");
}

function toInventoryItem(gpu, nowMs, random) {
  return {
    inventoryId: newInventoryId(nowMs, random),
    id: gpu.id, name: gpu.name, icon: gpu.icon || "▰", rate: gpu.rate || 0,
    currency: gpu.currency || "cryp", cost: Number(gpu.cost) || (gpuType(gpu.id)?.price ?? 0)
  };
}

function toSlotItem(gpu) {
  return {
    id: gpu.id, name: gpu.name, icon: gpu.icon, rate: gpu.rate, currency: gpu.currency || "cryp",
    cost: Number(gpu.cost) || (gpuType(gpu.id)?.price ?? 0)
  };
}

function resolveSellAmount(amount, balance, digits) {
  if (!Number.isFinite(amount) || amount <= 0) throw new GameError("invalid-argument", "Введи кількість для продажу.");
  const tolerance = 0.5 * Math.pow(10, -digits) + 1e-9;
  if (amount > balance + tolerance) throw new GameError("failed-precondition", "Недостатньо коштів для цієї операції.");
  const result = Math.min(amount, balance);
  if (result < MIN_SELL_AMOUNT) throw new GameError("invalid-argument", "Занадто мала кількість для продажу.");
  return result;
}

/*
 * Sale of Bitc (owner's rules): at most MAX_SELL per sale ("all" sells up to that), no fee except the 20 % electricity
 * debt penalty, the revenue is the integral along the shared curve (lib/bitc-market.js). `ctx.bitc.market` is the
 * shared market moved to now; it is replaced by the market after the sale (N += q, S -= q).
 */
function sellBitc(state, payload, ctx) {
  if (!ctx.bitc || !ctx.bitc.market) throw new GameError("unavailable", "Курс Bitc ще не завантажився.");
  const max = bitcMarket.MAX_SELL;
  const requested = payload.all === true ? Math.min(state.bitc, max) : Number(payload.amount);
  if (Number.isFinite(requested) && requested > max + 1e-9) {
    throw new GameError("invalid-argument", `За один продаж — не більше ${max} Bitc.`);
  }
  const amount = resolveSellAmount(requested, state.bitc, SELL_TOLERANCE_DIGITS.bitc);
  const sale = bitcMarket.sell(ctx.bitc.market, amount);
  const gross = roundCash(sale.gross);
  const fee = hasDebt(state) ? roundCash(gross * DEBT_EXCHANGE_FEE_RATE) : 0;
  if (fee > 0 && payload.debtFeeShown === false) {
    throw new GameError("aborted", "З'явився борг за електроенергію: біржа утримує 20%. Перевір суму й продай ще раз.");
  }
  state.bitc = roundCoin(Math.max(0, state.bitc - amount));
  state.cash = roundCash(state.cash + gross - fee);
  treasury.uah(ctx.sink, "debtFee", fee); // the penalty leaves the game: into the treasury
  ctx.bitc.market = sale.market;
  ctx.bitc.sale = { amount, gross, fee };
}

const ACTIONS = {
  buyGpu(state, payload, ctx) {
    const type = gpuType(payload.gpuId);
    if (!type) throw new GameError("invalid-argument", "Невідома відеокарта.");
    // Blue unlocks with the extra field. Blue cards a player already owns keep working.
    if (type.currency === "blue" && !state.hasExtraField) {
      throw new GameError("failed-precondition", "Відеокарти Blue відкриваються після купівлі другого поля.");
    }
    if (type.currency === "bitc" && !bitcUnlocked(state)) {
      throw new GameError("failed-precondition", "Відеокарти Bitc відкриваються після відкриття всіх клітинок другого поля й купівлі третього поля.");
    }
    if (state.cash < type.price) throw new GameError("failed-precondition", "Недостатньо гривень для цієї відеокарти.");
    state.cash = roundCash(state.cash - type.price);
    treasury.uah(ctx.sink, "shop", type.price);
    state.inventory.push({
      inventoryId: newInventoryId(ctx.nowMs, ctx.random), id: type.id, name: type.name, icon: type.icon,
      rate: type.rate, currency: type.currency, cost: type.price
    });
  },
  removeGpu(state, payload, ctx) {
    const slots = fieldSlots(state, Number(payload.field) || 0);
    const index = slotIndexOf(payload.index, slots.length);
    const gpu = slots[index];
    if (!gpu) throw new GameError("failed-precondition", "У цій клітинці немає відеокарти.");
    state.inventory.push(toInventoryItem(gpu, ctx.nowMs, ctx.random));
    slots[index] = null;
  },
  installGpu(state, payload) {
    const field = Number(payload.field) || 0;
    const slots = fieldSlots(state, field);
    const index = slotIndexOf(payload.index, slots.length);
    if (field === 1 && !state.extraUnlockedSlots[index]) throw new GameError("failed-precondition", "Ця клітинка ще заблокована.");
    if (field === BITC_FIELD && !state.thirdUnlockedSlots[index]) throw new GameError("failed-precondition", "Ця клітинка ще заблокована.");
    if (slots[index]) throw new GameError("failed-precondition", "Клітинка зайнята.");
    const inventoryIndex = state.inventory.findIndex((gpu) => gpu.inventoryId === payload.inventoryId);
    if (inventoryIndex < 0) throw new GameError("not-found", "Цієї відеокарти немає в інвентарі.");
    if (state.inventory[inventoryIndex].currency === "bitc" && field !== BITC_FIELD) {
      throw new GameError("failed-precondition", "Відеокарти Bitc ставляться лише на третє поле.");
    }
    slots[index] = toSlotItem(state.inventory.splice(inventoryIndex, 1)[0]);
  },
  sellGpu(state, payload) {
    const slots = fieldSlots(state, Number(payload.field) || 0);
    const index = slotIndexOf(payload.index, slots.length);
    const gpu = slots[index];
    if (!gpu) throw new GameError("failed-precondition", "У цій клітинці немає відеокарти.");
    const originalCost = Number(gpu.cost) || (gpuType(gpu.id)?.price ?? 0);
    state.cash = roundCash(state.cash + originalCost * SELL_BACK_RATE);
    slots[index] = null;
  },
  sellCurrency(state, payload, ctx) {
    const currency = CURRENCY_IDS.includes(payload.currency) ? payload.currency : null;
    if (!currency) throw new GameError("invalid-argument", "Невідома валюта.");
    if (currency === "bitc") return sellBitc(state, payload, ctx);
    const price = Number(ctx.rates && ctx.rates[currency]);
    if (!Number.isFinite(price) || price <= 0) throw new GameError("unavailable", "Спільний курс ще не завантажився.");
    // "all" sells the whole server-side balance, so the browser's animated counter can never cause a mismatch.
    const requested = payload.all === true ? state[currency] : Number(payload.amount);
    const amount = resolveSellAmount(requested, state[currency], SELL_TOLERANCE_DIGITS[currency]);
    state[currency] = roundCoin(Math.max(0, state[currency] - amount));
    const gross = roundCash(amount * price);
    const fee = hasDebt(state) ? roundCash(gross * DEBT_EXCHANGE_FEE_RATE) : 0;
    // The browser says it showed no fee (debtFeeShown: false) but the debt appeared meanwhile: nothing is sold.
    if (fee > 0 && payload.debtFeeShown === false) {
      throw new GameError("aborted", "З'явився борг за електроенергію: біржа утримує 20%. Перевір суму й продай ще раз.");
    }
    state.cash = roundCash(state.cash + gross - fee);
    treasury.uah(ctx.sink, "debtFee", fee);
  },
  buyExtraField(state, payload, ctx) {
    if (state.hasExtraField) throw new GameError("failed-precondition", "Додаткове поле вже придбано.");
    // The extra field brings Blue and electricity bills, which are paid from the free UAH card.
    if (ctx.hasUahCard !== true) throw new GameError("failed-precondition", "Спершу відкрий банківську ₴-картку (Банк, безкоштовно).");
    if (state.cash < FIELD_PRICE) throw new GameError("failed-precondition", "Недостатньо гривень для нового поля.");
    state.cash = roundCash(state.cash - FIELD_PRICE);
    treasury.uah(ctx.sink, "shop", FIELD_PRICE);
    state.hasExtraField = true;
  },
  buyThirdField(state, payload, ctx) {
    if (state.hasThirdField) throw new GameError("failed-precondition", "Третє поле вже придбано.");
    if (!state.hasExtraField || !state.extraUnlockedSlots.every(Boolean)) {
      throw new GameError("failed-precondition", "Спершу відкрий усі клітинки другого поля.");
    }
    if (state.cash < THIRD_FIELD_PRICE) throw new GameError("failed-precondition", "Недостатньо гривень для третього поля.");
    state.cash = roundCash(state.cash - THIRD_FIELD_PRICE);
    treasury.uah(ctx.sink, "shop", THIRD_FIELD_PRICE);
    state.hasThirdField = true;
  },
  buyThirdCell(state, payload, ctx) {
    const index = slotIndexOf(payload.index, THIRD_SLOT_COUNT);
    if (!state.hasThirdField || state.thirdUnlockedSlots[index]) throw new GameError("failed-precondition", "Цю клітинку не можна придбати.");
    if (state.cash < THIRD_CELL_PRICE) throw new GameError("failed-precondition", "Недостатньо гривень для клітинки.");
    state.cash = roundCash(state.cash - THIRD_CELL_PRICE);
    treasury.uah(ctx.sink, "shop", THIRD_CELL_PRICE);
    state.thirdUnlockedSlots[index] = true;
  },
  buyExtraCell(state, payload, ctx) {
    const index = slotIndexOf(payload.index);
    if (!state.hasExtraField || state.extraUnlockedSlots[index]) throw new GameError("failed-precondition", "Цю клітинку не можна придбати.");
    if (state.cash < FIELD_CELL_PRICE) throw new GameError("failed-precondition", "Недостатньо гривень для клітинки.");
    state.cash = roundCash(state.cash - FIELD_CELL_PRICE);
    treasury.uah(ctx.sink, "shop", FIELD_CELL_PRICE);
    state.extraUnlockedSlots[index] = true;
  },
  // Electricity: pays debt first, then the unpaid bills oldest first. Partial payments are allowed (owner's rule).
  // `all: true` pays everything owed, or as much as the UAH balance allows.
  payElectricity(state, payload, ctx) {
    const e = state.electricity;
    const owed = electricityOwed(state);
    if (owed <= 0) throw new GameError("failed-precondition", "Немає неоплачених рахунків за електроенергію.");
    if (payload.all === true && state.cash < MIN_PAYMENT) throw new GameError("failed-precondition", "Недостатньо гривень на картці.");
    const requested = payload.all === true ? Math.min(owed, state.cash) : Number(payload.amount);
    if (!Number.isFinite(requested) || requested < MIN_PAYMENT) throw new GameError("invalid-argument", "Мінімальна сума оплати: 0,01 ₴.");
    if (Math.abs(roundCash(requested) - requested) > 1e-9) throw new GameError("invalid-argument", "Не більше 2 знаків після коми.");
    if (requested > owed + 1e-9) throw new GameError("invalid-argument", `Сума більша за заборгованість: ${owed} ₴.`);
    if (requested > state.cash + 1e-9) throw new GameError("failed-precondition", "Недостатньо гривень на картці.");
    let left = roundCash(requested);
    state.cash = roundCash(state.cash - left);
    treasury.uah(ctx.sink, "light", left); // everything paid here goes to a bill or to the debt for one
    const toDebt = Math.min(left, e.debt);
    e.debt = roundCash(e.debt - toDebt);
    left = roundCash(left - toDebt);
    e.bills.forEach((bill) => {
      if (left <= 0 || bill.status !== "unpaid") return;
      const part = Math.min(left, roundCash(bill.amount - bill.paid));
      bill.paid = roundCash(bill.paid + part);
      left = roundCash(left - part);
      if (bill.paid >= bill.amount) bill.status = "paid";
    });
  },
  // Prepayment: tops up the electricity balance from the UAH card. The money first pays the debt and the unpaid bills
  // (like payElectricity), the rest stays on the balance for the next bills. No maximum; it never comes back to the card.
  topUpElectricity(state, payload, ctx) {
    const e = state.electricity;
    const requested = Number(payload.amount);
    if (!Number.isFinite(requested) || requested < MIN_PAYMENT) throw new GameError("invalid-argument", "Мінімальна сума поповнення: 0,01 ₴.");
    if (Math.abs(roundCash(requested) - requested) > 1e-9) throw new GameError("invalid-argument", "Не більше 2 знаків після коми.");
    if (requested > state.cash + 1e-9) throw new GameError("failed-precondition", "Недостатньо гривень на картці.");
    const amount = roundCash(requested);
    state.cash = roundCash(state.cash - amount);
    let left = amount;
    const toDebt = Math.min(left, e.debt);
    e.debt = roundCash(e.debt - toDebt);
    left = roundCash(left - toDebt);
    e.bills.forEach((bill) => {
      if (left <= 0 || bill.status !== "unpaid") return;
      const part = Math.min(left, roundCash(bill.amount - bill.paid));
      bill.paid = roundCash(bill.paid + part);
      left = roundCash(left - part);
      if (bill.paid >= bill.amount) bill.status = "paid";
    });
    // What went to the debt and the bills has left the game; what stays prepaid is counted when a bill takes it.
    treasury.uah(ctx.sink, "light", roundCash(amount - left));
    e.prepaid = roundCash((e.prepaid || 0) + left);
  },
  // Auto-pay applies to the bills issued from now on; bills already issued are paid with payElectricity.
  setAutoPay(state, payload) {
    if (typeof payload.on !== "boolean") throw new GameError("invalid-argument", "Невірне значення автосписання.");
    state.electricity.autoPay = payload.on;
  },
  // A skin of a bank card: bought once and put on the chosen card at once. Whether that card is open is not checked: a skin
  // changes only the look, and a card opened later simply gets it.
  buyCardSkin(state, payload, ctx) {
    const skin = cardSkins.skinById(payload.skin);
    if (!skin) throw new GameError("invalid-argument", "Невідомий скін.");
    if (!cardSkins.isCard(payload.currency)) throw new GameError("invalid-argument", "Невідома картка.");
    if (state.cardSkins.owned.includes(skin.id)) throw new GameError("failed-precondition", "Цей скін уже твій.");
    if (skin.retired) throw new GameError("failed-precondition", "Цей скін більше не продається.");
    if (state.cash < skin.price) throw new GameError("failed-precondition", "Недостатньо гривень для цього скіна.");
    state.cash = roundCash(state.cash - skin.price);
    treasury.uah(ctx.sink, "shop", skin.price);
    state.cardSkins = cardSkins.put({ owned: state.cardSkins.owned.concat(skin.id), on: state.cardSkins.on }, payload.currency, skin.id);
  },
  // Moves an owned skin to a card, or takes the skin off the card (`skin: null`). Free.
  setCardSkin(state, payload) {
    if (!cardSkins.isCard(payload.currency)) throw new GameError("invalid-argument", "Невідома картка.");
    if (payload.skin !== null && !state.cardSkins.owned.includes(payload.skin)) {
      throw new GameError("failed-precondition", "Спершу придбай цей скін.");
    }
    state.cardSkins = cardSkins.put(state.cardSkins, payload.currency, payload.skin);
  },
  setPlayerName(state, payload) {
    const name = String(payload.name ?? "").trim().slice(0, 20);
    state.playerName = name || "Гравець 1";
  }
};

/*
 * Applies one player action to a state. Mining is settled first (at the OLD rates), the action is applied
 * to a copy, and the operation id is remembered so a retried request cannot be applied twice.
 * `ctx.sink`: the treasury of the game (lib/treasury.js), filled with everything this action takes out of the game.
 * It is filled only on the way that really changes the save, so a duplicate request or a refused action counts nothing.
 * Returns { state, duplicate }. Throws GameError and leaves the input untouched on any failure.
 */
function applyAction(state, action, ctx) {
  const type = action && action.type;
  const handler = typeof type === "string" && Object.prototype.hasOwnProperty.call(ACTIONS, type) ? ACTIONS[type] : null;
  if (!handler) throw new GameError("invalid-argument", "Невідома дія.");
  const opId = String((action && action.opId) || "");
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(opId)) throw new GameError("invalid-argument", "Відсутній ідентифікатор операції.");
  if (state.recentOps.includes(opId)) return { state, duplicate: true };

  const settled = settleMining(state, ctx.nowMs, ctx.sink).state;
  const next = JSON.parse(JSON.stringify(settled));
  // Bitc: a sale moves N and S of the shared market (ctx.bitc.market, moved to now), and a change of the installed Bitc
  // cards changes D. S itself is counted once an hour (lib/bitc-store.js, recountHeld), never here.
  // Nothing is touched in ctx when the action fails; ctx.bitc.changed says whether market/bitc must be written.
  const bitc = ctx.bitc && ctx.bitc.market ? { market: { ...ctx.bitc.market } } : null;
  const rateBefore = bitcRatePerHour(next);
  handler(next, action.payload || {}, { ...ctx, bitc });
  // `ctx.hidden`: an account of labConfig/access.hidden (the owner's admin account) has no part in D.
  const rateChange = ctx.hidden ? 0 : bitcRatePerHour(next) - rateBefore;
  if (Math.abs(rateChange) > 1e-9 && !bitc) throw new GameError("unavailable", "Курс Bitc ще не завантажився. Спробуй ще раз.");
  if (bitc) {
    if (Math.abs(rateChange) > 1e-9) bitc.market.rate = Math.max(0, bitc.market.rate + rateChange);
    ctx.bitc.market = bitc.market;
    ctx.bitc.changed = Boolean(bitc.sale) || Math.abs(rateChange) > 1e-9;
    if (bitc.sale) ctx.bitc.sale = bitc.sale;
  }
  next.recentOps = state.recentOps.concat(opId).slice(-MAX_RECENT_OPS);
  return { state: next, duplicate: false };
}

// Heartbeat: credits mining; too-frequent calls are ignored so they cannot cost writes. `sink`: the treasury, filled
// when a bill of this hour was paid (nothing is paid when the heartbeat changes nothing).
// A player with no installed cards earns nothing, so no write is needed either, unless an electricity bill was issued,
// auto-paid or turned into debt (e.g. the last hour's bill after every card was taken off the field).
function applyHeartbeat(state, nowMs, sink = null) {
  const gapMs = nowMs - (Number(state.lastMiningAt) || 0);
  if (gapMs >= 0 && gapMs < MIN_HEARTBEAT_GAP_MS) return { state, changed: false, credited: { cryp: 0, blue: 0, bitc: 0 } };
  const settled = settleMining(state, nowMs, sink);
  const earns = CURRENCY_IDS.some((currency) => totalRate(state, currency) > 0);
  const billsOf = (s) => JSON.stringify([s.electricity && s.electricity.bills, s.electricity && s.electricity.debt, s.electricity && s.electricity.prepaid, s.cash]);
  if (!earns && billsOf(settled.state) === billsOf(state)) return { state, changed: false, credited: settled.credited };
  return { state: settled.state, changed: true, credited: settled.credited };
}

// Bitc counts at a fixed rate on the Podium: (600 + 1400) / 2 = 1000 UAH (owner's rule), not at the market rate.
function capitalOf(state, rates) {
  return roundCash(state.cash + state.cryp * rates.cryp + state.blue * rates.blue + finiteNonNegative(state.bitc) * bitcMarket.PODIUM_RATE);
}

// The shared Bitc market is read only by the actions that can change it: a Bitc sale (N and S) and a change of the cards
// on the third field, the only field Bitc cards go on (D).
const BITC_CARD_ACTIONS = ["installGpu", "removeGpu", "sellGpu"];
function needsBitcMarket(state, action) {
  const payload = (action && action.payload) || {};
  if (!action) return false;
  if (action.type === "sellCurrency") return payload.currency === "bitc";
  return BITC_CARD_ACTIONS.includes(action.type) && Number(payload.field) === BITC_FIELD && state.hasThirdField === true;
}

// The video cards of the farm count on the Podium at half of what the player paid for them (owner's rule of 27.12.2026): the cards
// on the fields and those in the storage alike, so moving a card to the storage hides nothing. `state` here is the raw document of
// the player, not a normalized one, so every list is checked before it is walked.
const GPU_PODIUM_SHARE = 0.5;
function gpuValueOf(state) {
  const lists = [
    state.slots,
    state.hasExtraField === true ? state.extraSlots : null,
    state.hasThirdField === true ? state.thirdSlots : null,
    state.inventory
  ];
  let sum = 0;
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const gpu of list) {
      if (!gpu || typeof gpu !== "object") continue;
      const stored = Number(gpu.cost);
      sum += Number.isFinite(stored) && stored > 0 ? stored : finiteNonNegative(gpuType(String(gpu.id))?.price);
    }
  }
  return roundCash(sum * GPU_PODIUM_SHARE);
}

// What the player has paid for the fields of the farm, counted once at the full price (owner's rule of 27.12.2026): the second
// field and every cell of it beyond the eight that come with it, the third field and every cell of it. Cells opened for free are
// not a purchase, so they add nothing.
function fieldValueOf(state) {
  const opened = (list, length) => (Array.isArray(list) ? list.slice(0, length).filter((cell) => cell === true).length : 0);
  if (state.hasExtraField !== true) return 0;
  let sum = FIELD_PRICE + Math.max(0, opened(state.extraUnlockedSlots, SLOT_COUNT) - INITIAL_EXTRA_UNLOCKED) * FIELD_CELL_PRICE;
  if (state.hasThirdField === true) sum += THIRD_FIELD_PRICE + opened(state.thirdUnlockedSlots, THIRD_SLOT_COUNT) * THIRD_CELL_PRICE;
  return roundCash(sum);
}

// Podium snapshot: top 10 by cash + CRYP x rate + Blue x rate + Bitc x 1000, plus half the price of the video cards, the price of
// the fields of the farm and what the laboratory adds. Ties: nickname, then id (stable).
// `deposits` (optional): uid -> { cash, cryp, blue }, the body of the player's CRYP BANK deposits not yet claimed (the body alone,
// never the interest), added to the capital of each currency (docs/BANK_DEPOSITS.md, section 5). The ₴ column stays the player's
// own cash balance.
// `extras` (optional): uid -> UAH that the laboratory of the player adds (podium.js, labValues: the Vault, everything bought in the
// laboratory at its price once, the money frozen in the Auction and the coins of other players at the price of their reserve).
function buildPodium(players, rates, limit = 10, deposits = {}, extras = {}) {
  const own = (source, uid) => (source && Object.prototype.hasOwnProperty.call(source, uid) ? source[uid] : null);
  const rows = players.map(({ uid, state }) => {
    const held = own(deposits, uid) || {};
    return {
      uid,
      nickname: String(state.playerName || "Гравець").trim().slice(0, 20) || "Гравець",
      cashBalance: roundCash(finiteNonNegative(state.cash)),
      totalCapital: roundCash(capitalOf({
        cash: finiteNonNegative(state.cash) + finiteNonNegative(held.cash),
        cryp: finiteNonNegative(state.cryp) + finiteNonNegative(held.cryp),
        blue: finiteNonNegative(state.blue) + finiteNonNegative(held.blue),
        bitc: finiteNonNegative(state.bitc)
      }, rates) + gpuValueOf(state) + fieldValueOf(state) + finiteNonNegative(own(extras, uid)))
    };
  });
  rows.sort((a, b) => b.totalCapital - a.totalCapital || a.nickname.localeCompare(b.nickname, "uk") || (a.uid < b.uid ? -1 : 1));
  // uid is dropped on purpose: the public ranking must not expose Firebase UIDs.
  return rows.slice(0, limit).map(({ nickname, cashBalance, totalCapital }, index) => ({ rank: index + 1, nickname, cashBalance, totalCapital }));
}

module.exports = {
  SLOT_COUNT, FIELD_PRICE, FIELD_CELL_PRICE, THIRD_FIELD_PRICE, THIRD_CELL_PRICE, THIRD_SLOT_COUNT, BITC_FIELD, START_CASH, HEARTBEAT_INTERVAL_MS, MAX_CREDIT_MS, MIN_HEARTBEAT_GAP_MS,
  ELECTRICITY_PRICE, DEBT_CAP, DEBT_EXCHANGE_FEE_RATE, HOUR_MS, PAY_WINDOW_MS, MAX_BILLS,
  ACTION_TYPES: Object.keys(ACTIONS),
  GPU_TYPES, CURRENCY_IDS, GameError, newState, bitcUnlocked, bitcRatePerHour, needsBitcMarket, installedGpus, normalizeState, normalizeGpu, totalRate, totalPowerKw, blueStopped, hasDebt, hourStart,
  advanceElectricity, kwhOf, electricityOwed, settleMining, applyAction, applyHeartbeat,
  buildPodium, capitalOf, gpuValueOf, fieldValueOf, GPU_PODIUM_SHARE, round, roundCash, roundCoin
};
