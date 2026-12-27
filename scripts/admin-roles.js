#!/usr/bin/env node
"use strict";
/*
 * Makes an existing player an administrator of the game, or takes that away. Run by the workflow steps `admin-grant`,
 * `admin-revoke` and `admin-list`:
 *
 *   node scripts/admin-roles.js --nickname NAME --grant
 *   node scripts/admin-roles.js --nickname NAME --revoke
 *   node scripts/admin-roles.js --list                      # only how many there are, never who
 *
 * It writes one field, adminConfig/main.admins (lib/admin.js). Nothing of the player changes: an administrator is an
 * ordinary account with the console (adminAction) and the admin floor of the laboratory. From the console the admins can
 * grant and revoke each other, so this script is only needed for the FIRST one — and to get back in if the console is
 * ever locked out.
 *
 * What it refuses: a nickname that no single player has, more administrators than lib/admin.js allows, and taking the
 * last administrator away (the console would then be closed for everybody; the owner can still run --grant here).
 * Granting also lifts a ban of that account, because a banned admin could not use the console.
 *
 * The repository and its CI logs are public: the output says only the nickname that was asked for and how many
 * administrators there are now, never a UID and never the list.
 */
const path = require("node:path");
const { createRequire } = require("node:module");
const admin = require("../functions/lib/admin.js");
const { nameKey } = require("../functions/lib/requests.js");

class Abort extends Error {}
const abort = (message) => { throw new Abort(message); };

// The one player with this nickname. The registry (playerNames) and the players themselves must agree, as in
// scripts/admin-account.js.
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

async function run({ db, nickname, mode, log = console.log }) {
  const report = { mode, nickname: nickname || null, result: "ok", admins: null, was: null, now: null, exitCode: 0 };
  try {
    const ref = db.collection(admin.CONFIG_COLLECTION).doc(admin.CONFIG_DOC);
    if (mode === "list") {
      const stored = await ref.get();
      const config = admin.normalizeConfig(stored.exists ? stored.data() : null);
      report.admins = config.admins.length;
      report.banned = config.banned.length;
      report.bot = config.bot.on ? "on" : "off";
      log(JSON.stringify(report, null, 2));
      return report;
    }
    const name = String(nickname == null ? "" : nickname).trim();
    if (!name || name.length > 20) abort("a nickname of 1 to 20 characters is needed");
    const uid = await findPlayer(db, name);
    const on = mode === "grant";
    const after = await db.runTransaction(async (transaction) => {
      const stored = await transaction.get(ref);
      const config = admin.normalizeConfig(stored.exists ? stored.data() : null);
      const was = config.admins.includes(uid);
      if (was === on) return { was, admins: config.admins };
      // `by` is this script, not an admin account, so withAdmin's rule "an admin never drops themselves" cannot bite here.
      const admins = admin.withAdmin(config, { uid, on, by: null });
      transaction.set(ref, { admins, ...(on ? { banned: config.banned.filter((one) => one !== uid) } : {}) }, { merge: true });
      return { was, admins };
    });
    report.was = after.was ? "admin" : "player";
    report.now = after.admins.includes(uid) ? "admin" : "player";
    report.admins = after.admins.length;
  } catch (error) {
    if (!(error instanceof Abort)) throw error;
    report.result = `stopped, nothing was written: ${error.message}`;
    report.exitCode = 1;
  }
  log(JSON.stringify(report, null, 2));
  return report;
}

// Exactly one of --grant, --revoke, --list; --nickname with the first two.
function parseArgs(args) {
  const options = { mode: null, nickname: null };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--grant" || arg === "--revoke" || arg === "--list") {
      if (options.mode) return null;
      options.mode = arg.slice(2);
    } else if (arg === "--nickname" && index + 1 < args.length) options.nickname = args[index += 1];
    else return null;
  }
  if (!options.mode) return null;
  if (options.mode === "list") return options.nickname ? null : options;
  return options.nickname ? options : null;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options) {
    console.error("Usage: node scripts/admin-roles.js (--nickname NAME --grant | --nickname NAME --revoke | --list)");
    process.exitCode = 2;
    return;
  }
  // Plain Firestore client, as in migrate-players.js: it works with Workload Identity Federation credentials.
  const requireFromFunctions = createRequire(path.join(__dirname, "..", "functions", "package.json"));
  const { Firestore } = requireFromFunctions("@google-cloud/firestore");
  const report = await run({ db: new Firestore(), ...options });
  process.exitCode = report.exitCode;
}

module.exports = { run, parseArgs };

if (require.main === module) {
  main().catch((error) => {
    // Only the code: a message can carry document paths, and a path carries the UID.
    console.error(`The administrators were not changed${error && error.code ? ` (${error.code})` : ""}.`);
    process.exit(1);
  });
}
