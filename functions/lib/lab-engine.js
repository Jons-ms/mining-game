"use strict";
/*
 * Laboratory engine: the whole state of a laboratory, as pure functions (no Firebase). The rules are in docs/lab/RULES.md,
 * the numbers in lab-rules.js, the Firestore side in lab-service.js.
 *
 *  - settleLab() counts the time that passed, on the server clock only. Every settle moves settledAt forward, so the same
 *    seconds are never paid twice, whichever tab or device asks.
 *  - ACTIONS change the laboratory and, when money moves, the player's own state (cash and coins).
 *  - publicLab() is the only thing the browser ever gets. The document also holds secrets: the right places of the sliders
 *    and the moment a card breaks down. Never return or log `secret`, `ops`, `dRate`, `limitMs`, `workedMs`.
 */
const engine = require("./engine.js");
const rules = require("./lab-rules.js");
const designs = require("./lab-design.js");
const coins = require("./lab-coins.js");
const treasury = require("./treasury.js");
const { dayKey } = require("./transfers.js");

const { MACHINES, CRAFT, RAW, CHIP_IDS, PRICES, HOUR_MS, MINUTE_MS, Q_MAX, isOwnChip } = rules;
const { GameError, roundCash, roundCoin, hourStart } = engine;
const CURRENCIES = {
  uah: { balanceKey: "cash", digits: 2, label: "₴" },
  cryp: { balanceKey: "cryp", digits: 6, label: "CRYP" },
  blue: { balanceKey: "blue", digits: 6, label: "Blue" },
  bitc: { balanceKey: "bitc", digits: 6, label: "Bitc" }
};
const MAX_OPS = 30;
const MAX_NEWS = 20; // what happened on the auction without the player (lab-market.js)
const MAX_DAYS = 14; // the totals of a day stay this long for the history of the vault
const SETTLE_EVERY_MS = 10 * MINUTE_MS; // a heartbeat stores the laboratory at least this often while cards mine
const DAY_TOTALS = [...CHIP_IDS, "light", "fund"];
const READ_ACTIONS = ["state", "cards"]; // change nothing, so they need no operation id

const fail = (code, message) => { throw new GameError(code, message); };
const count = (value) => { const number = Math.floor(Number(value)); return Number.isFinite(number) && number > 0 ? number : 0; };
const amountOf = (value) => { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : 0; };
const clone = (value) => JSON.parse(JSON.stringify(value));
const mapOf = (keys, value) => Object.fromEntries(keys.map((key) => [key, value(key)]));
const own = (object, key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(object, key);

// ---- Shape ----

// `randomInt(min, max)`: a whole number from min to max - 1, like crypto.randomInt.
function newLab(nowMs, randomInt) {
  return normalizeLab({
    openedAt: nowMs, settledAt: nowMs,
    secret: mapOf(MACHINES, () => newSecret(randomInt))
  });
}
const newSecret = (randomInt) => Array.from({ length: rules.HIDDEN_SLIDERS }, () => randomInt(0, rules.SLIDER_MAX + 1));
// A laboratory from before the chip machine gets the right places of its sliders with the first work.
const ensureSecret = (lab, id, randomInt) => { if (!lab.secret[id]) lab.secret[id] = newSecret(randomInt); };

function normalizeMachine(source) {
  const machine = source && typeof source === "object" ? source : {};
  return { level: Math.min(rules.MAX_LEVEL, Math.max(1, count(machine.level))), job: machine.job && typeof machine.job === "object" ? machine.job : null };
}

function normalizeCard(card) {
  return {
    id: String(card.id),
    chip: CHIP_IDS.includes(card.chip) || isOwnChip(card.chip) ? card.chip : "cryp",
    ...(isOwnChip(card.chip) ? { chipQ: Math.min(Q_MAX, count(card.chipQ)) } : {}),
    parts: MACHINES.map((_, index) => Math.min(Q_MAX, count(card.parts && card.parts[index]))),
    limitMs: count(card.limitMs),
    workedMs: count(card.workedMs),
    worn: card.worn === true,
    madeAt: count(card.madeAt),
    ...(card.look && typeof card.look === "object" ? { look: card.look } : {}), // how the player has painted it (lab-design.js)
    ...(card.came && typeof card.came === "object" ? { came: card.came } : {}) // the templates that came with it from another player
  };
}

function normalizeServer(source, index) {
  if (!source || typeof source !== "object") return index === 0 ? { columns: 1, slots: Array(rules.SLOTS_PER_SERVER).fill(null) } : null;
  return {
    columns: count(source.columns) >= 2 ? 2 : 1,
    slots: Array.from({ length: rules.SLOTS_PER_SERVER }, (_, slot) => (Array.isArray(source.slots) && source.slots[slot] ? String(source.slots[slot]) : null))
  };
}

// { "2026-12-23": { cryp, blue, bitc: mined that Kyiv day, light: UAH the vault gave for the light, fund: UAH that came into the Fund } },
// without zeros.
function normalizeDays(source) {
  const days = Object.entries(source && typeof source === "object" ? source : {}).filter(([day]) => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort(([a], [b]) => (a < b ? -1 : 1));
  return Object.fromEntries(days.slice(-MAX_DAYS).map(([day, totals]) => [day,
    Object.fromEntries(DAY_TOTALS.map((key) => [key, roundCoin(amountOf(totals && totals[key]))]).filter(([, value]) => value > 0))]));
}

const validSliders = (sliders) => Array.isArray(sliders) && sliders.length === 1 + rules.HIDDEN_SLIDERS
  && sliders.every((value, index) => Number.isInteger(value) && value >= (index ? 0 : rules.TIME_MIN) && value <= rules.SLIDER_MAX);

// The last attempts of a machine, the newest first: [{ q, sliders: [time, a, b, c] }]. Only shown to the player, nothing is counted from them.
const normalizeTries = (source) => (Array.isArray(source) ? source : [])
  .filter((item) => item && Number.isInteger(item.q) && item.q >= 0 && item.q <= Q_MAX && validSliders(item.sliders))
  .slice(0, rules.TRIES_KEPT).map(({ q, sliders }) => ({ q, sliders: sliders.slice() }));

// The cards of the coins the player has bought: { m3: number } (lab-coins.js, withoutCard).
const normalizeCoinCards = (source) => Object.fromEntries(Object.entries(source && typeof source === "object" ? source : {}).filter(([id, number]) => coins.idOf(coins.currencyOf(id)) && /^\d{16}$/.test(number)));

// The four card numbers of the vault, or null until the server has given them out (lab-service.js).
const normalizeNumbers = (source) => (source && Object.keys(CURRENCIES).every((currency) => typeof source[currency] === "string")
  ? mapOf(Object.keys(CURRENCIES), (currency) => source[currency]) : null);

function normalizeLab(saved) {
  const lab = saved && typeof saved === "object" ? saved : {};
  const e = lab.electricity || {};
  const settledAt = count(lab.settledAt);
  const pile = (source) => Object.fromEntries(Object.entries(source || {})
    .filter(([q, amount]) => /^\d{1,3}$/.test(q) && Number(q) <= Q_MAX && count(amount) > 0).map(([q, amount]) => [q, count(amount)]));
  return {
    schema: 1,
    openedAt: count(lab.openedAt), settledAt,
    machines: mapOf(CRAFT, (id) => normalizeMachine(lab.machines && lab.machines[id])),
    multi: lab.multi ? normalizeMachine(lab.multi) : null,
    servers: Array.from({ length: rules.SERVER_COUNT }, (_, index) => normalizeServer(lab.servers && lab.servers[index], index)),
    raw: mapOf(RAW, (item) => count(lab.raw && lab.raw[item])),
    chips: mapOf(CHIP_IDS, (chip) => count(lab.chips && lab.chips[chip])),
    parts: mapOf(CRAFT, (type) => pile(lab.parts && lab.parts[type])), // `chip`: chips that belong to no coin yet
    bound: Object.fromEntries(Object.entries(lab.bound || {}).filter(([id]) => isOwnChip("own:" + id)).map(([id, chips]) => [id, pile(chips)])), // the chips of every own coin
    mined: Object.fromEntries(Object.entries(lab.mined || {}).filter(([id]) => isOwnChip("own:" + id)).map(([id, n]) => [id, roundCoin(amountOf(n))])), // own coins that have not been issued yet
    tries: mapOf(CRAFT, (id) => normalizeTries(lab.tries && lab.tries[id])),
    field: Object.fromEntries(Object.entries(lab.field || {}).map(([id, card]) => [id, normalizeCard({ ...card, id })])),
    vault: { uah: roundCash(amountOf(lab.vault && lab.vault.uah)), ...mapOf(CHIP_IDS, (chip) => roundCoin(amountOf(lab.vault && lab.vault[chip]))) },
    numbers: normalizeNumbers(lab.numbers), coinCards: normalizeCoinCards(lab.coinCards),
    days: normalizeDays(lab.days),
    fund: roundCash(amountOf(lab.fund)),
    // The coins that are on the market: their share of the Fund in %, and what has come for them and is not in their reserves yet (lab-coins.js, feed).
    feeds: Object.fromEntries(Object.entries(lab.feeds || {}).map(([id, feed]) => [id, { share: Math.min(100, count(feed && feed.share)), due: roundCash(amountOf(feed && feed.due)) }])), fedAt: count(lab.fedAt),
    electricity: {
      meterHour: count(e.meterHour) || hourStart(settledAt), meterKwMs: Math.round(amountOf(e.meterKwMs)), autoPay: e.autoPay === true,
      bills: Array.isArray(e.bills) ? e.bills : [], debt: roundCash(amountOf(e.debt)), prepaid: roundCash(amountOf(e.prepaid))
    },
    dRate: amountOf(lab.dRate),
    topUp: { day: String((lab.topUp && lab.topUp.day) || ""), uah: roundCash(amountOf(lab.topUp && lab.topUp.uah)) },
    sentBitc: { day: String((lab.sentBitc && lab.sentBitc.day) || ""), bitc: roundCoin(amountOf(lab.sentBitc && lab.sentBitc.bitc)) }, // Bitc sent out of the vault that Kyiv day
    bookOpened: lab.bookOpened === true,
    news: Array.isArray(lab.news) ? lab.news.slice(-MAX_NEWS) : [],
    coinNews: Array.isArray(lab.coinNews) ? lab.coinNews.slice(-coins.MAX_NEWS) : [], // the same of the market of coins
    secret: lab.secret || {},
    ops: Array.isArray(lab.ops) ? lab.ops.map(String).slice(-MAX_OPS) : []
  };
}

// ---- Time ----

function addToDay(lab, ms, key, amount) {
  if (!(amount > 0)) return;
  const day = dayKey(ms);
  const totals = lab.days[day] || (lab.days[day] = {});
  totals[key] = (totals[key] || 0) + amount;
}

const statsOf = (card) => rules.cardStats(card.chip, card.parts, card.chipQ);
const offlineMs = (card) => Math.round(statsOf(card).offlineMin * MINUTE_MS);

// Money comes into the Fund; the coins on the market get their shares of it at once.
function toFund(lab, sum) {
  const { parts, rest } = coins.divide(Object.fromEntries(Object.entries(lab.feeds).map(([id, { share }]) => [id, share])), sum);
  Object.entries(parts).forEach(([id, part]) => { lab.feeds[id].due = roundCash(lab.feeds[id].due + part); });
  lab.fund = roundCash(lab.fund + rest);
}
// 30 % of everything paid for the light goes to the Fund; the other 70 % leaves the game, into the treasury
// (lib/treasury.js). `sink` is the treasury of this transaction, or null when nobody counts.
function lightToFund(lab, paid, atMs, sink = null) {
  const sum = roundCash(paid * rules.FUND_RATE);
  addToDay(lab, atMs, "fund", sum);
  toFund(lab, sum);
  treasury.uah(sink, "labLight", roundCash(paid - sum));
}

// Pays what is owed: the debt first, then the bills from the oldest. Returns { parts: [{ hour, amount, debt }], left }.
function payOwed(lab, amount, nowMs, sink = null) {
  const e = lab.electricity;
  const parts = [];
  let left = amount;
  for (const status of ["debt", "unpaid"]) {
    e.bills.forEach((bill) => {
      if (left <= 0 || bill.status !== status) return;
      const part = roundCash(Math.min(left, bill.amount - bill.paid));
      bill.paid = roundCash(bill.paid + part);
      left = roundCash(left - part);
      if (status === "debt") e.debt = roundCash(Math.max(0, e.debt - part));
      if (bill.paid >= bill.amount) bill.status = "paid";
      parts.push({ hour: bill.hour, amount: part, debt: status === "debt" });
    });
  }
  lightToFund(lab, roundCash(amount - left), nowMs, sink);
  return { parts, left };
}

const lightOwed = (lab) => roundCash(lab.electricity.bills.reduce((sum, bill) => sum + (bill.status === "paid" ? 0 : bill.amount - bill.paid), 0));

/*
 * The clock reaches `atMs`: the finished hour closes into a bill, then the bills past their time become debt.
 * `dueAt`: until when a bill issued at this moment can be paid.
 */
function closeHour(lab, atMs, dueAt, sink = null) {
  const e = lab.electricity;
  const hour = hourStart(atMs);
  if (e.meterHour < hour) {
    const amount = roundCash(e.meterKwMs * rules.LIGHT_PRICE / HOUR_MS);
    if (amount > 0) {
      const bill = { id: String(e.meterHour), hour: e.meterHour, kwh: roundCoin(e.meterKwMs / HOUR_MS), amount, paid: 0, dueAt, status: "unpaid" };
      e.bills.push(bill);
      // The prepaid money goes first, then auto-pay takes what the vault has. As on the farm, what is still missing becomes
      // debt at once; only a bill that nothing has touched waits for its hour.
      const fromPrepaid = roundCash(Math.min(e.prepaid, amount));
      const fromVault = e.autoPay ? roundCash(Math.min(lab.vault.uah, amount - fromPrepaid)) : 0;
      e.prepaid = roundCash(e.prepaid - fromPrepaid);
      lab.vault.uah = roundCash(lab.vault.uah - fromVault);
      addToDay(lab, atMs, "light", fromVault);
      bill.paid = roundCash(fromPrepaid + fromVault);
      lightToFund(lab, bill.paid, atMs, sink);
      if (bill.paid >= amount) bill.status = "paid";
      else if (e.autoPay || fromPrepaid > 0) {
        bill.status = "debt";
        e.debt = roundCash(e.debt + amount - bill.paid);
      }
    }
    e.meterKwMs = 0;
    e.meterHour = hour;
  }
  e.bills.forEach((bill) => {
    if (bill.status !== "unpaid" || bill.dueAt > atMs) return;
    bill.status = "debt";
    e.debt = roundCash(e.debt + bill.amount - bill.paid);
  });
  // The history is 24 bills long, but nothing unpaid is ever dropped.
  for (let extra = e.bills.length - rules.MAX_BILLS; extra > 0; extra -= 1) {
    const oldest = e.bills.findIndex((bill) => bill.status === "paid");
    if (oldest < 0) break;
    e.bills.splice(oldest, 1);
  }
}

/*
 * Counts the time from lab.settledAt to nowMs and returns the new laboratory. `seenAt`: when the player was last in the
 * game. A silence of up to 90 s counts as being in the game; after a longer one the player was in the game until seenAt,
 * and from then on every card worked for its own time without the player.
 * Goes from event to event: an hour boundary, the due time of a bill, a breakdown, the end of a card's time, nowMs.
 */
function settleLab(source, { seenAt, nowMs, sink = null }) {
  const lab = clone(source);
  const e = lab.electricity;
  let at = lab.settledAt;
  if (!(nowMs > at)) return lab;
  const online = nowMs - seenAt <= rules.ONLINE_GAP_MS;
  const returnDue = hourStart(nowMs) + HOUR_MS; // for a bill issued while the player was away
  const cards = Object.values(lab.field).map((card) => {
    const stats = statsOf(card);
    return { card, stats, perMs: rules.speedPerMs(card.chip, stats.speed), until: online ? nowMs : Math.min(nowMs, seenAt + offlineMs(card)) };
  });
  const mined = mapOf(CHIP_IDS, () => 0);
  let fund = 0;
  while (at < nowMs) {
    const working = e.debt > 0 ? [] : cards.filter(({ card, until }) => !card.worn && at < until);
    let next = nowMs;
    if (working.length || e.meterKwMs > 0) next = Math.min(next, hourStart(at) + HOUR_MS);
    e.bills.forEach((bill) => { if (bill.status === "unpaid" && bill.dueAt > at) next = Math.min(next, bill.dueAt); });
    working.forEach(({ card, until }) => { next = Math.min(next, until, at + Math.max(1, card.limitMs - card.workedMs)); });
    const ms = next - at;
    let kw = 0;
    working.forEach(({ card, stats, perMs }) => {
      mined[card.chip] = (mined[card.chip] || 0) + perMs * ms;
      const worth = perMs * ms * rules.fundOf(card.chip);
      if (!isOwnChip(card.chip)) addToDay(lab, at, card.chip, perMs * ms); // never over midnight: the hours are counted one by one
      addToDay(lab, at, "fund", worth);
      fund += worth;
      kw += stats.kw;
      card.workedMs += ms;
      if (card.workedMs >= card.limitMs) card.worn = true;
    });
    e.meterKwMs += Math.round(kw * ms); // whole kW x ms, like the farm's meter
    at = next;
    closeHour(lab, at, online || at <= seenAt ? hourStart(at) + HOUR_MS : returnDue, sink);
  }
  Object.entries(mined).forEach(([chip, amount]) => {
    if (!isOwnChip(chip)) lab.vault[chip] = roundCoin(lab.vault[chip] + amount);
    else lab.mined[chip.slice(4)] = roundCoin((lab.mined[chip.slice(4)] || 0) + amount); // waits for the next batch of the coin
  });
  toFund(lab, roundCash(fund));
  lab.days = normalizeDays(lab.days);
  lab.settledAt = nowMs;
  return lab;
}

// Whether a heartbeat has something to store. In between it only marks that the player is here.
function settleDue(lab, { seenAt, nowMs }) {
  const passed = nowMs - lab.settledAt;
  if (nowMs - seenAt > rules.ONLINE_GAP_MS || passed >= SETTLE_EVERY_MS || hourStart(nowMs) > hourStart(lab.settledAt)) return true;
  if (lab.electricity.bills.some((bill) => bill.status === "unpaid" && bill.dueAt <= nowMs)) return true;
  return lab.electricity.debt <= 0 && Object.values(lab.field).some((card) => !card.worn && card.workedMs + passed >= card.limitMs);
}

// Bitc per hour of the cards that can work now: on a server, not worn, no debt. Whether the player is in does not matter.
function bitcRatePerHour(lab) {
  if (lab.electricity.debt > 0) return 0;
  return roundCoin(Object.values(lab.field).reduce((sum, card) => sum + (card.chip === "bitc" && !card.worn ? statsOf(card).speed : 0), 0));
}

// ---- Actions ----

// Everything the laboratory buys is paid from the player's own UAH card and leaves the game: `sink` is the treasury.
function spend(state, price, message = "Недостатньо гривень на балансі.", sink = null) {
  if (state.cash < price) fail("failed-precondition", message);
  state.cash = roundCash(state.cash - price);
  treasury.uah(sink, "labShop", price);
}

function takeRaw(lab, recipe) {
  if (RAW.some((item) => lab.raw[item] < recipe[item])) fail("failed-precondition", "Не вистачає сировини.");
  RAW.forEach((item) => { lab.raw[item] -= recipe[item]; });
}

const addRaw = (lab, grams) => RAW.forEach((item) => { lab.raw[item] += grams[item]; });

function addPart(lab, type, q) {
  lab.parts[type][q] = (lab.parts[type][q] || 0) + 1;
}

function takeFrom(pile, q, message = "Такої деталі немає на складі.") {
  const left = (pile && pile[q]) || 0;
  if (left < 1) fail("failed-precondition", message);
  if (left === 1) delete pile[q];
  else pile[q] = left - 1;
}
const takePart = (lab, type, q) => takeFrom(lab.parts[type], q);

const qualityOf = (value) => (Number.isInteger(value) && value >= 0 && value <= Q_MAX ? value : fail("invalid-argument", "Невірна деталь."));
const machineOf = (lab, id) => (own(lab.machines, id) ? lab.machines[id] : fail("invalid-argument", "Невідомий станок."));
// A machine or the multi-machine.
const anyMachineOf = (lab, id) => (id === "multi" ? lab.multi || fail("failed-precondition", "Мультистанок ще не куплено.") : machineOf(lab, id));

function start(machine, job, ms, nowMs) {
  machine.job = { ...job, startedAt: nowMs, endsAt: nowMs + ms };
}

const requireFree = (machine) => { if (machine.job) fail("failed-precondition", "Станок зайнятий."); };

function serverOf(lab, value) {
  if (!Number.isInteger(value) || value < 0 || value >= rules.SERVER_COUNT) fail("invalid-argument", "Невідомий сервер.");
  return lab.servers[value] || fail("failed-precondition", "Цей сервер ще не куплено.");
}

function slotOf(server, value) {
  if (!Number.isInteger(value) || value < 0 || value >= rules.SLOTS_PER_SERVER) fail("invalid-argument", "Невірний слот.");
  if (value >= server.columns * rules.SLOTS_PER_COLUMN) fail("failed-precondition", "Цей слот ще закритий.");
  return value;
}

// How long a card works before its next repair: a random moment between the two ends shown to the player.
function randomLimit(card, randomInt) {
  const { repairFrom, repairTo } = statsOf(card);
  return randomInt(Math.round(repairFrom * HOUR_MS), Math.round(repairTo * HOUR_MS) + 1);
}

// The card of the action, from the storage. A card in repair stays there too, but it is not free.
function storedCard(lab, ctx) {
  if (!ctx.card) fail("not-found", "Цієї карти немає на складі.");
  if (lab.multi && lab.multi.job && lab.multi.job.cardId === ctx.card.id) fail("failed-precondition", "Ця карта зараз у ремонті.");
  return normalizeCard(ctx.card);
}

function moneyAmount(value, digits, minimum) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < minimum) fail("invalid-argument", "Введи суму.");
  if (Math.abs(engine.round(amount, digits) - amount) > 1e-9) fail("invalid-argument", `Не більше ${digits} знаків після коми.`);
  return engine.round(amount, digits);
}

/*
 * Each action gets (lab, state, payload, ctx) and changes copies. ctx: { nowMs, randomInt, newId, card (the stored card of
 * the payload), design (a copy of the design floor, only for DESIGN_ACTIONS), save(card), drop(id) }. The returned value
 * is `result`.
 */
const ACTIONS = {
  buyRaw(lab, state, { item, kg }, ctx) {
    if (!own(PRICES.raw, item)) fail("invalid-argument", "Невідома сировина.");
    if (!Number.isInteger(kg) || kg < 1 || kg > rules.MAX_RAW_KG) fail("invalid-argument", `Сировину продають цілими кілограмами, від 1 до ${rules.MAX_RAW_KG}.`);
    spend(state, PRICES.raw[item] * kg, undefined, ctx.sink);
    lab.raw[item] += kg * 1000;
  },
  buyChip(lab, state, { chip }, ctx) {
    if (!own(PRICES.chips, chip)) fail("invalid-argument", "Невідомий чип.");
    spend(state, PRICES.chips[chip], undefined, ctx.sink);
    lab.chips[chip] += 1;
  },
  make(lab, state, { machine: id }, { nowMs, randomInt }) {
    const machine = machineOf(lab, id);
    requireFree(machine);
    ensureSecret(lab, id, randomInt);
    takeRaw(lab, rules.RECIPES[id]);
    start(machine, { kind: "make" }, rules.fullMs(machine.level), nowMs);
  },
  improve(lab, state, { machine: id, sliders }, { nowMs, randomInt }) {
    const machine = machineOf(lab, id);
    if (!validSliders(sliders)) fail("invalid-argument", "Невірні повзунки.");
    requireFree(machine);
    if (!lab.parts[id]["0"]) fail("failed-precondition", "Спершу виготов деталь: простої деталі немає на складі.");
    takePart(lab, id, 0);
    ensureSecret(lab, id, randomInt); // a simple chip may come from the auction
    start(machine, { kind: "improve", sliders: sliders.slice() }, rules.improveMs(machine.level, sliders[0]), nowMs);
  },
  take(lab, state, { machine: id }, ctx) {
    const machine = anyMachineOf(lab, id);
    const { job } = machine;
    if (!job) fail("failed-precondition", "У станку немає роботи.");
    if (job.endsAt > ctx.nowMs) fail("failed-precondition", "Робота ще не закінчилась.");
    machine.job = null;
    if (job.kind === "make" || job.kind === "improve") {
      const q = job.kind === "make" ? 0 : rules.successOf(job.sliders, lab.secret[id]);
      addPart(lab, id, q);
      if (job.kind === "improve") lab.tries[id] = normalizeTries([{ q, sliders: job.sliders }].concat(lab.tries[id]));
      return { kind: job.kind, machine: id, q, ...(job.sliders ? { sliders: job.sliders } : {}) };
    }
    if (job.kind === "melt") {
      const raw = rules.meltReturn(job.part, job.chip);
      addRaw(lab, raw);
      return { kind: "melt", machine: id, part: job.part, ...(job.part === "card" ? { chip: job.chip } : { q: job.q }), raw };
    }
    if (!ctx.card) return { kind: "repair", machine: id };
    const card = { ...normalizeCard(ctx.card), worn: false, workedMs: 0 };
    card.limitMs = randomLimit(card, ctx.randomInt);
    ctx.save(card);
    return { kind: "repair", machine: id, card: publicCard(card) };
  },
  upgrade(lab, state, { machine: id }, ctx) {
    const machine = anyMachineOf(lab, id);
    if (machine.level >= rules.MAX_LEVEL) fail("failed-precondition", "Це найвищий рівень.");
    spend(state, PRICES.levels[machine.level], undefined, ctx.sink);
    machine.level += 1;
  },
  buyMulti(lab, state, payload, ctx) {
    if (lab.multi) fail("failed-precondition", "Мультистанок уже куплено.");
    spend(state, PRICES.multi, undefined, ctx.sink);
    lab.multi = { level: 1, job: null };
  },
  assemble(lab, state, { chip, parts }, ctx) {
    // The chip of an own coin: "own:<coin>:<success>".
    const mine = typeof chip === "string" ? /^(own:([A-Za-z0-9_-]{1,40})):(\d{1,3})$/.exec(chip) : null;
    if (!(mine || own(lab.chips, chip)) || !parts || typeof parts !== "object") fail("invalid-argument", "Потрібні всі 6 деталей.");
    const qualities = MACHINES.map((type) => qualityOf(parts[type]));
    if (mine) takeFrom(own(lab.bound, mine[2]) ? lab.bound[mine[2]] : null, mine[3], "Такого чипа немає на складі.");
    else {
      if (lab.chips[chip] < 1) fail("failed-precondition", "Такого чипа немає на складі.");
      lab.chips[chip] -= 1;
    }
    MACHINES.forEach((type, index) => takePart(lab, type, qualities[index]));
    const card = { id: ctx.newId(), ...(mine ? { chip: mine[1], chipQ: Number(mine[3]) } : { chip }), parts: qualities, limitMs: 0, workedMs: 0, worn: false, madeAt: ctx.nowMs };
    card.limitMs = randomLimit(card, ctx.randomInt);
    ctx.save(card);
    return { card: publicCard(card) };
  },
  install(lab, state, { server: serverIndex, slot: slotIndex }, ctx) {
    const server = serverOf(lab, serverIndex);
    const slot = slotOf(server, slotIndex);
    if (server.slots[slot]) fail("failed-precondition", "Слот зайнятий.");
    const card = storedCard(lab, ctx);
    server.slots[slot] = card.id;
    lab.field[card.id] = card;
    ctx.drop(card.id);
  },
  remove(lab, state, { server: serverIndex, slot: slotIndex }, ctx) {
    const server = serverOf(lab, serverIndex);
    const slot = slotOf(server, slotIndex);
    const id = server.slots[slot];
    if (!id) fail("failed-precondition", "У цьому слоті немає карти.");
    server.slots[slot] = null;
    const card = lab.field[id];
    delete lab.field[id];
    if (card) ctx.save(card);
  },
  buyServer(lab, state, { server }, ctx) {
    if (!Number.isInteger(server) || server < 0 || server >= rules.SERVER_COUNT) fail("invalid-argument", "Невідомий сервер.");
    if (lab.servers[server]) fail("failed-precondition", "Цей сервер уже куплено.");
    spend(state, PRICES.servers[server], undefined, ctx.sink);
    lab.servers[server] = { columns: 1, slots: Array(rules.SLOTS_PER_SERVER).fill(null) };
  },
  buyColumn(lab, state, { server: serverIndex }, ctx) {
    const server = serverOf(lab, serverIndex);
    if (server.columns > 1) fail("failed-precondition", "Другий стовпчик уже куплено.");
    spend(state, PRICES.columns[serverIndex], undefined, ctx.sink);
    server.columns = 2;
  },
  repair(lab, state, payload, ctx) {
    const machine = anyMachineOf(lab, "multi");
    requireFree(machine);
    const card = storedCard(lab, ctx);
    if (!card.worn) fail("failed-precondition", "Ця карта ще працює, ремонт їй не потрібен.");
    takeRaw(lab, rules.REPAIR_COST);
    start(machine, { kind: "repair", cardId: card.id }, rules.repairMs(machine.level), ctx.nowMs);
  },
  // The multi-machine writes the coin into an improved chip, for good: from now on the chip mines only this coin and cannot be sold,
  // and the coin keeps its name and its look. At once and free.
  bind(lab, state, { q, coin: id }, { design }) {
    requireFree(anyMachineOf(lab, "multi"));
    const coin = design.coins.find((one) => one.id === id) || fail("not-found", "Такої монети немає.");
    if (!isOwnChip("own:" + id)) fail("invalid-argument", "Такої монети немає.");
    if (qualityOf(q) === 0) fail("failed-precondition", "Спершу покращ чип: на 0 % він не дасть жодної монети.");
    if (!String(coin.name).trim() || !String(coin.tick).trim()) fail("failed-precondition", "Спершу дай монеті назву й коротке ім’я.");
    takePart(lab, "chip", q);
    coin.issued = true;
    lab.bound[id] = lab.bound[id] || {};
    lab.bound[id][q] = (lab.bound[id][q] || 0) + 1;
    return { kind: "bind", coin: id, q };
  },
  // A part from the storage, or a whole card (`cardId`), worn or not. The card is gone with everything that is painted on it.
  melt(lab, state, { part, q, cardId }, ctx) {
    const machine = anyMachineOf(lab, "multi"), { nowMs } = ctx;
    if (cardId !== undefined) {
      requireFree(machine);
      const card = storedCard(lab, ctx);
      ctx.drop(card.id);
      start(machine, { kind: "melt", part: "card", chip: card.chip }, rules.repairMs(machine.level), nowMs);
      return;
    }
    if (!own(lab.parts, part)) fail("invalid-argument", "Цю деталь не можна переплавити.");
    qualityOf(q);
    requireFree(machine);
    takePart(lab, part, q);
    start(machine, { kind: "melt", part, q }, rules.meltMs(machine.level), nowMs);
  },
  pay(lab, state, payload, { nowMs, sink }) {
    const owed = lightOwed(lab);
    if (owed <= 0) fail("failed-precondition", "Немає неоплачених рахунків за світло.");
    const amount = payload.all === true ? roundCash(Math.min(owed, lab.vault.uah)) : moneyAmount(payload.amount, 2, rules.MIN_AMOUNT);
    if (amount > owed + 1e-9) fail("invalid-argument", "Сума більша, ніж треба сплатити.");
    if (amount < rules.MIN_AMOUNT || amount > lab.vault.uah + 1e-9) fail("failed-precondition", "У Сховищі недостатньо гривень. Перекажи їх зі звичайного Банку на картку Сховища.");
    lab.vault.uah = roundCash(lab.vault.uah - amount);
    addToDay(lab, nowMs, "light", amount);
    const { parts } = payOwed(lab, amount, nowMs, sink);
    return { amount, parts, owed: lightOwed(lab), prepaid: lab.electricity.prepaid };
  },
  // Money for the light ahead of the bills. It pays the debt and the bills first, the rest waits for the next ones; it never
  // goes back to the vault. The Fund gets its share when a bill is paid, not when the money comes in.
  prepay(lab, state, payload, { nowMs, sink }) {
    const amount = moneyAmount(payload.amount, 2, rules.MIN_AMOUNT);
    if (amount > lab.vault.uah + 1e-9) fail("failed-precondition", "У Сховищі недостатньо гривень. Перекажи їх зі звичайного Банку на картку Сховища.");
    lab.vault.uah = roundCash(lab.vault.uah - amount);
    addToDay(lab, nowMs, "light", amount);
    const { parts, left } = payOwed(lab, amount, nowMs, sink);
    lab.electricity.prepaid = roundCash(lab.electricity.prepaid + left);
    return { amount, parts, owed: lightOwed(lab), prepaid: lab.electricity.prepaid };
  },
  // Applies to the bills issued from now on; a bill that has already come is paid by hand.
  autoPay(lab, state, { on }) {
    if (typeof on !== "boolean") fail("invalid-argument", "Невірне значення автооплати.");
    lab.electricity.autoPay = on;
  },
  bookOpened(lab) {
    lab.bookOpened = true;
  },
  // The design floor. A template is paid for once; a look changes only the picture of a card, and only in the storage.
  designBuy(lab, state, payload, { design, sink }) {
    spend(state, designs.priceOf(design, payload), undefined, sink);
    design.own[`${payload.group}:${payload.id}`] = true;
  },
  designSave(lab, state, { design: sent }, { design }) {
    Object.assign(design, designs.saveDesign(design, sent));
  },
  designCard(lab, state, { look }, ctx) {
    if (Object.keys(lab.field).includes(ctx.cardId)) fail("failed-precondition", "Спершу забери карту із сервера на склад.");
    const card = storedCard(lab, ctx);
    const clean = designs.checkLook(ctx.design, look, card.came);
    if (clean) card.look = clean; else delete card.look;
    ctx.save(card);
    return { card: publicCard(card) };
  },
  // The attempts a browser kept on its own device before the server did: { mem: [[q, time, a, b, c], ...], ... }, the newest first.
  // They are older than everything the server has. What is already there (a list sent twice) is not added again.
  bringTries(lab, state, { tries }) {
    MACHINES.forEach((id) => {
      const known = new Set(lab.tries[id].map((item) => [item.q, ...item.sliders].join()));
      const brought = (tries && Array.isArray(tries[id]) ? tries[id] : []).filter((item) => Array.isArray(item) && !known.has(item.join()));
      lab.tries[id] = normalizeTries(lab.tries[id].concat(brought.map(([q, ...sliders]) => ({ q, sliders }))));
    });
  }
};

// Everything a wallet holds, in the digits a transfer may have: never more than there is.
function wholeOf(currency, value) {
  const factor = Math.pow(10, CURRENCIES[currency].digits);
  return Math.floor(value * factor + 1e-6) / factor;
}

// A transfer from the ordinary bank into the own vault: 5 % of the part above 100 000 UAH a day, taken from the amount (the same count as transfers.price).
function topUpPrice(amount, used) {
  const free = rules.TOP_UP_FREE;
  const excess = Math.max(0, used + amount - free) - Math.max(0, used - free);
  const fee = roundCash(excess * rules.TOP_UP_FEE_RATE);
  return { fee, receive: roundCash(amount - fee) };
}

const ACTION_TYPES = READ_ACTIONS.concat("buy", Object.keys(ACTIONS));
const isRead = (type) => READ_ACTIONS.includes(type);
// Actions that change the player's own balances (everything else stays inside the laboratory).
const MONEY_ACTIONS = ["buy", "buyRaw", "buyChip", "upgrade", "buyMulti", "buyServer", "buyColumn", "designBuy"];
const isMoney = (type) => MONEY_ACTIONS.includes(type);
// Actions that need the design floor; the entrance ("state" and "buy") shows it.
const DESIGN_ACTIONS = ["designBuy", "designSave", "designCard", "bind"];
const needsDesign = (type) => DESIGN_ACTIONS.includes(type) || type === "state" || type === "buy";

function checkAction(action) {
  const type = action && action.type;
  if (!ACTION_TYPES.includes(type)) fail("invalid-argument", "Невідома дія.");
  if (!isRead(type) && !/^[A-Za-z0-9_-]{8,64}$/.test(String(action.opId || ""))) fail("invalid-argument", "Відсутній ідентифікатор операції.");
  return type;
}

/*
 * One action of the player. `lab` (null before the purchase) and `state` (the player) are already settled to ctx.nowMs;
 * `design` (lab-design.js, normalizeDesign) is there when needsDesign() says so.
 * Returns { lab, state, design: the changed one or null, saved: [cards to store], dropped: [ids to delete], result, duplicate }
 * and leaves the input untouched; throws GameError when the action is not possible. A repeated opId changes nothing.
 */
function applyLabAction({ lab, state, design = null }, action, ctx) {
  const type = checkAction(action);
  const payload = action.payload && typeof action.payload === "object" ? action.payload : {};
  const saved = [];
  const dropped = [];
  const done = (next, player, extra = {}) => ({ lab: next, state: player, design: null, saved, dropped, result: null, duplicate: false, ...extra });
  if (type !== "buy" && !lab) fail("failed-precondition", "Лабораторію ще не куплено.");
  if (isRead(type)) return done(lab, state);
  if (lab && lab.ops.includes(action.opId)) return done(lab, state, { duplicate: true });

  const player = clone(state);
  if (type === "buy") {
    if (lab || state.hasLab) fail("failed-precondition", "Лабораторію вже куплено.");
    if (!state.hasThirdField) fail("failed-precondition", "Спершу купи поле Bitc у Магазині.");
    spend(player, PRICES.lab, "Недостатньо гривень для лабораторії.", ctx.sink);
    player.hasLab = true;
    return done({ ...newLab(ctx.nowMs, ctx.randomInt), ops: [action.opId] }, player);
  }
  const next = clone(lab);
  const drawn = DESIGN_ACTIONS.includes(type) ? clone(design) : null;
  const result = ACTIONS[type](next, player, payload, { ...ctx, design: drawn, cardId: payload.cardId, save: (card) => saved.push(card), drop: (id) => dropped.push(id) }) || null;
  next.ops = lab.ops.concat(action.opId).slice(-MAX_OPS);
  return done(next, player, { result, design: drawn && type !== "designCard" ? drawn : null });
}

// The stored card an action needs, if any ("take" needs the repaired one).
function neededCardId(lab, action) {
  const payload = action.payload || {};
  if (["install", "repair", "designCard", "melt"].includes(action.type)) return typeof payload.cardId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(payload.cardId) ? payload.cardId : null;
  if (action.type === "take" && payload.machine === "multi" && lab && lab.multi && lab.multi.job) return lab.multi.job.cardId || null;
  return null;
}

// ---- What the browser sees ----

// `repairFrom`-`repairTo` is the whole interval of the board, never the time left, so the breakdown cannot be computed.
function publicCard(card) {
  return { id: card.id, chip: card.chip, ...(card.chipQ ? { chipQ: card.chipQ } : {}), parts: card.parts.slice(), ...statsOf(card), worn: card.worn, madeAt: card.madeAt, ...(card.look ? { look: card.look } : {}), ...(card.came ? { came: card.came } : {}) };
}

function publicJob(job) {
  if (!job) return null;
  const { kind, startedAt, endsAt, sliders, cardId, part, q, chip } = job;
  return JSON.parse(JSON.stringify({ kind, startedAt, endsAt, sliders, cardId, part, q, chip })); // drops the undefined ones
}

// What the Fund gets a day, on the average of the last week.
const fundDayOf = (lab) => roundCash(coins.perDayOf(coins.flowOf(mapOf(Object.keys(lab.days), (day) => lab.days[day].fund || 0), lab.settledAt), lab.settledAt));

function publicLab(lab) {
  const machine = (source) => source && { level: source.level, job: publicJob(source.job) };
  const { meterHour, meterKwMs, autoPay, bills, debt, prepaid } = lab.electricity;
  return clone({
    openedAt: lab.openedAt, settledAt: lab.settledAt,
    machines: mapOf(CRAFT, (id) => machine(lab.machines[id])),
    multi: machine(lab.multi),
    servers: lab.servers.map((server) => server && { columns: server.columns, slots: server.slots }),
    raw: lab.raw, chips: lab.chips, parts: lab.parts, bound: lab.bound, mined: lab.mined,
    tries: mapOf(CRAFT, (id) => lab.tries[id].map(({ q, sliders }) => [q, ...sliders])),
    field: Object.fromEntries(Object.entries(lab.field).map(([id, card]) => [id, publicCard(card)])),
    vault: lab.vault, numbers: lab.numbers, coinCards: lab.coinCards, days: lab.days, fund: lab.fund, fundDay: fundDayOf(lab),
    electricity: { meterHour, meterKwMs, autoPay, bills, debt, prepaid },
    topUp: lab.topUp, sentBitc: lab.sentBitc, bookOpened: lab.bookOpened, news: lab.news, coinNews: lab.coinNews
  });
}

module.exports = {
  ACTION_TYPES, CURRENCIES, MAX_OPS, MAX_NEWS, SETTLE_EVERY_MS, addPart, takePart, storedCard, newLab, normalizeLab, normalizeCard, settleLab, settleDue, bitcRatePerHour, lightOwed,
  topUpPrice, wholeOf, checkAction, isRead, isMoney, needsDesign, applyLabAction, neededCardId, publicCard, publicLab
};
