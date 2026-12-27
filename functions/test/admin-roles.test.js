"use strict";
/* scripts/admin-roles.js: the first administrators, written by the owner from the workflow, and what it refuses. */
const assert = require("node:assert/strict");
const { test } = require("node:test");
const engine = require("../lib/engine.js");
const admin = require("../lib/admin.js");
const { makeFirestore } = require("./support/firestore.js");
const { run, parseArgs } = require("../../scripts/admin-roles.js");

const PATH = admin.CONFIG_COLLECTION + "/" + admin.CONFIG_DOC;

function setup({ config = null, names = { u1: "Admin", u2: "Admin2", u3: "Ann" } } = {}) {
  const db = makeFirestore();
  if (config) db.put(PATH, config);
  for (const [uid, nick] of Object.entries(names)) {
    db.put(`players/${uid}`, { ...engine.newState(0), playerName: nick, serverManaged: true, schema: 2 });
    db.put(`playerNames/n_${nick.toLowerCase()}`, { uid });
  }
  const lines = [];
  return { db, lines, go: (options) => run({ db, log: (line) => lines.push(line), ...options }), config: () => db.read(PATH) };
}

test("the owner makes the first two administrators, by nickname", async () => {
  const { go, config } = setup();
  const first = await go({ nickname: "Admin", mode: "grant" });
  assert.equal(first.exitCode, 0);
  assert.deepEqual(first, { ...first, was: "player", now: "admin", admins: 1 });
  await go({ nickname: "Admin2", mode: "grant" });
  assert.deepEqual(config().admins.sort(), ["u1", "u2"]);
});

test("the output never carries a UID or the list itself: the CI log is public", async () => {
  const { go, lines } = setup();
  await go({ nickname: "Admin", mode: "grant" });
  await go({ mode: "list" });
  const printed = lines.join("\n");
  assert.ok(printed.includes("\"admins\""), printed);
  for (const uid of ["u1", "u2", "u3"]) assert.ok(!new RegExp(`"${uid}"`).test(printed), `${uid} must not be printed`);
});

test("granting lifts a ban, so an administrator is never locked out of their own console", async () => {
  const { go, config } = setup({ config: { admins: ["u2"], banned: ["u1"] } });
  await go({ nickname: "Admin", mode: "grant" });
  assert.deepEqual(config().admins.sort(), ["u1", "u2"]);
  assert.deepEqual(config().banned, []);
});

test("revoking works, but never on the last administrator", async () => {
  const { go, config } = setup({ config: { admins: ["u1", "u2"] } });
  await go({ nickname: "Admin2", mode: "revoke" });
  assert.deepEqual(config().admins, ["u1"]);
  await assert.rejects(go({ nickname: "Admin", mode: "revoke" }), /хоча б один адміністратор/);
  assert.deepEqual(config().admins, ["u1"], "nothing was written");
});

test("a nickname nobody has, or one two players have, stops before any write", async () => {
  const { db, go, config } = setup();
  const missing = await go({ nickname: "Nobody", mode: "grant" });
  assert.equal(missing.exitCode, 1);
  assert.match(missing.result, /no player with this nickname/);
  assert.equal(config(), undefined);
  db.put("players/u4", { ...engine.newState(0), playerName: "Admin", serverManaged: true, schema: 2 });
  const двоє = await go({ nickname: "Admin", mode: "grant" });
  assert.equal(двоє.exitCode, 1);
  assert.match(двоє.result, /more than one player/);
  assert.equal(config(), undefined);
});

test("the same grant twice changes nothing and is not an error", async () => {
  const { go, config } = setup({ config: { admins: ["u1"] } });
  const again = await go({ nickname: "Admin", mode: "grant" });
  assert.equal(again.exitCode, 0);
  assert.deepEqual(config().admins, ["u1"]);
});

test("--list says only how many there are and whether the market maker is on", async () => {
  const { go } = setup({ config: { admins: ["u1", "u2"], banned: ["u3"], bot: { on: true } } });
  const report = await go({ mode: "list" });
  assert.equal(report.admins, 2);
  assert.equal(report.banned, 1);
  assert.equal(report.bot, "on");
});

test("the arguments are exactly one mode, with a nickname where one is needed", () => {
  assert.deepEqual(parseArgs(["--nickname", "Admin", "--grant"]), { mode: "grant", nickname: "Admin" });
  assert.deepEqual(parseArgs(["--revoke", "--nickname", "Admin"]), { mode: "revoke", nickname: "Admin" });
  assert.deepEqual(parseArgs(["--list"]), { mode: "list", nickname: null });
  for (const args of [[], ["--grant"], ["--nickname", "Admin"], ["--list", "--nickname", "Admin"], ["--grant", "--revoke", "--nickname", "A"], ["--nickname"], ["--open"]]) {
    assert.equal(parseArgs(args), null, args.join(" "));
  }
});
