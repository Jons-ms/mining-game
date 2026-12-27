"use strict";
/* scripts/lab-access.js: the laboratory is opened for all players and closed again, and the server follows. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const labService = require("../lib/lab-service.js");
const { makeFirestore } = require("./support/firestore.js");
const { run, parseArgs } = require("../../scripts/lab-access.js");

function setup(config) {
  const db = makeFirestore();
  if (config) db.put("labConfig/access", config);
  const lines = [];
  return { db, lines, go: (open) => run({ db, open, log: (line) => lines.push(line) }) };
}
// A new service every time: the real one keeps the document for a minute.
const sees = (db, uid) => labService.createService(db, {}).isOpenFor(uid);

test("opening lets every player in and keeps both lists", async () => {
  const { db, go } = setup({ open: false, testers: ["t1"], hidden: ["h1"] });
  assert.deepEqual([await sees(db, "t1"), await sees(db, "anyone")], [true, false]);
  assert.deepEqual(await go(true), { before: "closed", now: "open" });
  assert.deepEqual(db.read("labConfig/access"), { open: true, testers: ["t1"], hidden: ["h1"] });
  assert.deepEqual([await sees(db, "t1"), await sees(db, "anyone")], [true, true]);
});

test("closing leaves it to the testers again", async () => {
  const { db, go } = setup({ open: true, testers: ["t1"], hidden: ["h1"] });
  assert.deepEqual(await go(false), { before: "open", now: "closed" });
  assert.deepEqual(db.read("labConfig/access"), { open: false, testers: ["t1"], hidden: ["h1"] });
  assert.deepEqual([await sees(db, "t1"), await sees(db, "anyone")], [true, false]);
});

test("a second run writes nothing; a missing document or field counts as closed", async () => {
  const { db, go } = setup({ open: true });
  assert.deepEqual(await go(true), { before: "open", now: "open" });
  assert.equal(db.writeCount.value, 0);
  const empty = setup();
  assert.deepEqual(await empty.go(false), { before: "closed", now: "closed" });
  assert.equal(empty.db.writeCount.value, 0);
  assert.deepEqual(await empty.go(true), { before: "closed", now: "open" });
  const lists = setup({ testers: ["t1"] });
  assert.deepEqual(await lists.go(true), { before: "closed", now: "open" });
});

test("the output has no UID", async () => {
  const { lines, go } = setup({ open: false, testers: ["secret-uid-1"], hidden: ["secret-uid-2"] });
  await go(true);
  assert.deepEqual(lines, ['{"before":"closed","now":"open"}']);
});

test("exactly one of --open and --close is accepted", () => {
  assert.deepEqual([parseArgs(["--open"]), parseArgs(["--close"])], [true, false]);
  for (const args of [[], ["open"], ["--open", "--close"], ["--toString"], ["toString"]]) assert.equal(parseArgs(args), null);
});
