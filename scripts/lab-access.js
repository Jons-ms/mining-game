#!/usr/bin/env node
"use strict";
/*
 * Opens the laboratory for all players or closes it again. Run by the workflow steps `lab-open` and `lab-close`:
 *
 *   node scripts/lab-access.js --open
 *   node scripts/lab-access.js --close      # only labConfig/access.testers see it, as before the opening
 *
 * Writes one field, labConfig/access.open. The lists `testers` and `hidden` in the same document and everything of the
 * players stay as they are, so closing takes nothing away from those who have bought a laboratory.
 *
 * The repository and its CI logs are public: the output says only open or closed, never the UIDs of the document.
 */
const path = require("node:path");
const { createRequire } = require("node:module");

const word = (open) => (open ? "open" : "closed");

async function run({ db, open, log = console.log }) {
  const ref = db.collection("labConfig").doc("access");
  const before = await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const was = snapshot.exists && snapshot.data().open === true;
    if (was !== open) transaction.set(ref, { open }, { merge: true });
    return was;
  });
  const now = await ref.get(); // what is really stored after the write
  const report = { before: word(before), now: word(now.exists && now.data().open === true) };
  log(JSON.stringify(report));
  return report;
}

// true: open, false: close, null: not understood. Exactly one of the two words.
function parseArgs(args) {
  if (args.length !== 1 || !["--open", "--close"].includes(args[0])) return null;
  return args[0] === "--open";
}

async function main() {
  const open = parseArgs(process.argv.slice(2));
  if (open === null) {
    console.error("Usage: node scripts/lab-access.js --open | --close");
    process.exitCode = 2;
    return;
  }
  // Plain Firestore client, as in migrate-players.js: it works with Workload Identity Federation credentials.
  const requireFromFunctions = createRequire(path.join(__dirname, "..", "functions", "package.json"));
  const { Firestore } = requireFromFunctions("@google-cloud/firestore");
  const report = await run({ db: new Firestore(), open });
  if (report.now !== word(open)) process.exitCode = 1;
}

module.exports = { run, parseArgs };

if (require.main === module) {
  main().catch((error) => {
    // Only the code: a message can carry what is in the document.
    console.error(`The access to the laboratory was not changed${error && error.code ? ` (${error.code})` : ""}.`);
    process.exit(1);
  });
}
