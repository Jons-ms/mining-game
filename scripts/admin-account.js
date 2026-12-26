#!/usr/bin/env node
"use strict";
/*
 * Makes one existing player the owner's admin (test) account. Run by the workflow steps `admin-dry-run` and `admin-apply`:
 *
 *   node scripts/admin-account.js --nickname NAME            # writes NOTHING, only says what would change
 *   node scripts/admin-account.js --nickname NAME --apply
 *
 * What the account gets (GIFT below):
 *   - UAH, CRYP and Blue in the bank and in the vault of the laboratory. Bitc is never touched;
 *   - every cell of the farm, the extra field and the third field;
 *   - all four cards of CRYP BANK, free of charge (the four cards of the vault are given out by the first labAction);
 *   - the laboratory, with its five machines and the multi-machine at the highest level;
 *   - parts and own cards in the storage, to try the auction. No Bitc cards;
 *   - labConfig/access.hidden: the account is neither on the Podium nor in S and D of the Bitc rate.
 *
 * Every number is "at least": a second run adds only what is missing, and nothing is ever taken away or deleted.
 * Everything is read, checked and written in one transaction, so a running game never sees half of it.
 *
 * Privacy: the repository and its CI logs are public. The output never contains the UID, card numbers or balances, and
 * the document labs/{uid} is never printed.
 */
const crypto = require("node:crypto");
const path = require("node:path");
const { createRequire } = require("node:module");
const engine = require("../functions/lib/engine.js");
const bank = require("../functions/lib/bank.js");
const lab = require("../functions/lib/lab-engine.js");
const rules = require("../functions/lib/lab-rules.js");
const bitcStore = require("../functions/lib/bitc-store.js");
const { nameKey } = require("../functions/lib/requests.js");

const GIFT = {
  balances: { cash: 100000000, cryp: 10000000, blue: 1000000 },
  vault: { uah: 100000000, cryp: 1000000, blue: 100000 },
  partPercents: [45, 78, 100], // one part of every kind with each success
  // Success of [mem, cool, power, board, firm], %.
  cards: [
    { chip: "cryp", percents: [100, 100, 100, 100, 100] },
    { chip: "blue", percents: [78, 85, 75, 82, 90] },
    { chip: "cryp", percents: [45, 50, 30, 40, 60] },
    { chip: "blue", percents: [60, 60, 55, 65, 50], worn: true }
  ]
};
const MAX_NUMBER_ATTEMPTS = 8;
const DEFAULT_NAME = engine.newState().playerName;

class AdminAbort extends Error {}
const abort = (message) => { throw new AdminAbort(message); };
const quarters = (percent) => percent * 4;
const randomInt = (min, max) => crypto.randomInt(min, max);
const newId = () => crypto.randomBytes(9).toString("base64url");

// The one player with this nickname. The registry (playerNames) and the players themselves must agree.
async function findPlayer(db, nickname) {
  const [holder, named] = await Promise.all([
    db.collection("playerNames").doc(nameKey(nickname)).get(),
    db.collection("players").where("playerName", "==", nickname).get()
  ]);
  const uids = new Set(named.docs.map((doc) => doc.id));
  if (holder.exists) uids.add(holder.data().uid);
  if (uids.size === 0) abort("no player with this nickname");
  if (uids.size > 1) abort("more than one player with this nickname");
  return [...uids][0];
}

// A card made by the rules of the game itself (lib/lab-engine.js, assemble), so its secret working time is right too.
function makeCard({ chip, percents, worn }, nowMs) {
  const bench = lab.newLab(nowMs, randomInt);
  const parts = {};
  rules.MACHINES.forEach((type, index) => { parts[type] = quarters(percents[index]); lab.addPart(bench, type, parts[type]); });
  bench.chips[chip] = 1;
  const done = lab.applyLabAction({ lab: bench, state: engine.newState(nowMs) }, { type: "assemble", payload: { chip, parts }, opId: "admin-account" }, { nowMs, randomInt, newId });
  const [card] = done.saved;
  return worn ? { ...card, workedMs: card.limitMs, worn: true } : card;
}

// What is below the wanted amount: { key: wanted }.
const below = (have, want) => Object.fromEntries(Object.entries(want).filter(([key, amount]) => !(have[key] >= amount)));

/*
 * Reads everything through `transaction`, then hands the writes to it when `apply` is set. Returns what changes, without
 * anything private. All reads come before the first write.
 */
async function setUp(transaction, { db, FieldValue, uid, nickname, secret, apply }) {
  const nowMs = Date.now(); // a transaction that runs again starts with a new clock
  const playerRef = db.collection("players").doc(uid);
  const labRef = db.collection("labs").doc(uid);
  const accessRef = db.collection("labConfig").doc("access");
  const accountRef = (currency) => db.collection("bankAccounts").doc(bank.accountId(uid, currency));
  const currencies = Object.keys(bank.CURRENCIES);

  const [player, storedLab, access, storage, ...accounts] = await Promise.all(
    [playerRef, labRef, accessRef, labRef.collection("cards"), ...currencies.map(accountRef)].map((target) => transaction.get(target))
  );
  if (!player.exists || player.data().serverManaged !== true) abort("the player has no server-managed save");
  const state = engine.normalizeState(player.data(), nowMs);
  if (nameKey(state.playerName) !== nameKey(nickname)) abort("the nickname belongs to a player who has another name now");

  const numbers = {};
  for (const currency of currencies.filter((_, index) => !accounts[index].exists)) {
    for (let attempt = 0; attempt < MAX_NUMBER_ATTEMPTS && !numbers[currency]; attempt += 1) {
      const number = bank.generateCardNumber(currency);
      if (!(await transaction.get(db.collection("cardNumbers").doc(number))).exists) numbers[currency] = number;
    }
    if (!numbers[currency]) abort("no free card number found");
  }

  // Hidden from now on: what the account has added to D so far leaves it (S is counted anew every hour).
  const config = access.exists ? access.data() : {};
  const listOf = (value) => (Array.isArray(value) ? value : []);
  const hide = !listOf(config.hidden).includes(uid);
  const letIn = config.open !== true && !listOf(config.testers).includes(uid);
  const value = storedLab.exists ? lab.normalizeLab(storedLab.data()) : lab.newLab(nowMs, randomInt);
  const rate = hide ? engine.bitcRatePerHour(state) + value.dRate : 0;
  const store = bitcStore.storeFor(db, FieldValue);
  const market = rate > 0 ? await store.read((target) => transaction.get(target), nowMs, secret) : null;

  const open = (list) => list.map(() => true);
  const isShut = (list) => list.some((cell) => !cell);
  const balances = below(state, GIFT.balances);
  const vault = below(value.vault, GIFT.vault);
  const fields = {
    ...(state.hasExtraField ? {} : { hasExtraField: true }),
    ...(isShut(state.extraUnlockedSlots) ? { extraUnlockedSlots: open(state.extraUnlockedSlots) } : {}),
    ...(state.hasThirdField ? {} : { hasThirdField: true }),
    ...(isShut(state.thirdUnlockedSlots) ? { thirdUnlockedSlots: open(state.thirdUnlockedSlots) } : {})
  };
  const slow = rules.MACHINES.filter((id) => value.machines[id].level < rules.MAX_LEVEL);
  const multi = !value.multi || value.multi.level < rules.MAX_LEVEL;
  const parts = {};
  for (const type of rules.MACHINES) {
    for (const q of GIFT.partPercents.map(quarters)) if (!value.parts[type][q]) parts[type] = { ...parts[type], [q]: 1 };
  }
  const cards = GIFT.cards.slice(0, Math.max(0, GIFT.cards.length - storage.docs.length)).map((card) => makeCard(card, nowMs));

  const changes = {
    balancesRaised: Object.keys(balances),
    vaultRaised: Object.keys(vault),
    fieldsOpened: Object.keys(fields),
    bankCardsOpened: Object.keys(numbers),
    laboratoryCreated: !storedLab.exists,
    machinesRaised: [...slow, ...(multi ? ["multi"] : [])],
    partsAdded: Object.values(parts).reduce((sum, list) => sum + Object.keys(list).length, 0),
    ownCardsAdded: cards.length,
    hiddenFromPodiumAndBitcRate: hide,
    laboratoryAccessGiven: letIn
  };
  if (!apply) return changes;

  const updatedAt = FieldValue.serverTimestamp();
  const merge = { merge: true };
  // A new laboratory starts to count its time now; otherwise seenAt belongs to lib/lab-service.js, enter().
  const lives = state.hasLab && storedLab.exists ? {} : { hasLab: true, seenAt: nowMs };
  transaction.set(playerRef, { ...balances, ...fields, ...lives, updatedAt }, merge);
  for (const [currency, cardNumber] of Object.entries(numbers)) {
    transaction.set(db.collection("cardNumbers").doc(cardNumber), { uid, currency, createdAt: updatedAt });
    transaction.set(accountRef(currency), { uid, currency, cardNumber, openedAt: updatedAt });
  }
  if (!storedLab.exists) transaction.set(labRef, { ...value, updatedAt });
  // Only these fields: a job that is running and the time that is not counted yet stay as they are. An empty map must not be
  // sent: Firestore would put it in the place of the stored one.
  const filled = (key, map) => (Object.keys(map).length ? { [key]: map } : {});
  transaction.set(labRef, {
    updatedAt, ...filled("vault", vault), ...filled("parts", parts),
    ...filled("machines", Object.fromEntries(slow.map((id) => [id, { level: rules.MAX_LEVEL }]))),
    ...(multi ? { multi: { level: rules.MAX_LEVEL, ...(value.multi ? {} : { job: null }) } } : {}),
    ...(hide ? { dRate: 0 } : {})
  }, merge);
  cards.forEach((card) => transaction.set(labRef.collection("cards").doc(card.id), card));
  if (hide || letIn) {
    transaction.set(accessRef, {
      ...(hide ? { hidden: listOf(config.hidden).concat(uid) } : {}), ...(letIn ? { testers: listOf(config.testers).concat(uid) } : {})
    }, merge);
  }
  if (market) {
    market.rate = Math.max(0, market.rate - rate);
    store.write(transaction, market);
  }
  return changes;
}

async function run({ db, FieldValue, nickname, apply = false, log = console.log }) {
  const name = String(nickname == null ? "" : nickname).trim();
  const report = { mode: apply ? "apply" : "dry-run", result: "ok", changes: null, exitCode: 0 };
  try {
    if (!name || name.length > 20 || name === DEFAULT_NAME) abort("a nickname of 1 to 20 characters is needed");
    const uid = await findPlayer(db, name);
    // Before the transaction: the key may have to be created in one of its own. A dry run writes nothing, not even that.
    const secret = apply ? await bitcStore.storeFor(db, FieldValue).key() : Buffer.alloc(32);
    report.changes = await db.runTransaction((transaction) => setUp(transaction, { db, FieldValue, uid, nickname: name, secret, apply }));
  } catch (error) {
    if (!(error instanceof AdminAbort)) throw error;
    report.result = `stopped, nothing was written: ${error.message}`;
    report.exitCode = 1;
  }
  log(JSON.stringify(report, null, 2));
  return report;
}

function parseArgs(args) {
  const options = { apply: false, nickname: null };
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--apply") options.apply = true;
    else if (args[index] === "--nickname" && index + 1 < args.length) options.nickname = args[index += 1];
    else return null;
  }
  return options.nickname ? options : null;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options) {
    console.error("Usage: node scripts/admin-account.js --nickname NAME [--apply]");
    process.exitCode = 2;
    return;
  }
  // Plain Firestore client, as in migrate-players.js: it works with Workload Identity Federation credentials.
  const requireFromFunctions = createRequire(path.join(__dirname, "..", "functions", "package.json"));
  const { Firestore, FieldValue } = requireFromFunctions("@google-cloud/firestore");
  const report = await run({ db: new Firestore(), FieldValue, ...options });
  process.exitCode = report.exitCode;
}

module.exports = { run, parseArgs, GIFT };

if (require.main === module) {
  main().catch((error) => {
    // Only the code: the message can carry document paths, and a path carries the UID.
    console.error(`The admin account was not set up${error && error.code ? ` (${error.code})` : ""}.`);
    process.exit(1);
  });
}
