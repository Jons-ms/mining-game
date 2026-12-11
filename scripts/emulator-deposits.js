/*
 * CRYP BANK deposits end to end on the Firebase emulator (auth + firestore + functions): the real bankDeposit callable,
 * real Firestore transactions and the real firestore.rules. Not part of `npm test` (it needs the emulator running and Java).
 *   1) firebase emulators:start --config firebase.emu.json --project demo-cryp --only auth,firestore,functions
 *   2) cd functions && FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node ../scripts/emulator-deposits.js
 * The emulator runs on the real clock, so maturity is simulated by moving maturesAt into the past. The hourly Podium
 * job is not run by the emulator (no Pub/Sub): buildPodiumSnapshot is called directly. Can be run again on the same
 * emulator (new players each time). Exit code 0 = every check passed.
 */
const path = require("path");
const repo = path.join(__dirname, "..");
const admin = require(require.resolve("firebase-admin", { paths: [path.join(repo, "functions")] }));
const { FieldValue } = require(require.resolve("firebase-admin/firestore", { paths: [path.join(repo, "functions")] }));
const PROJECT = process.env.EMULATOR_PROJECT || "demo-cryp"; // the --project given to the emulator
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const BASE = `http://127.0.0.1:5001/${PROJECT}/europe-west1/`;
let failures = 0;
const check = (ok, label, extra) => { console.log((ok ? "PASS " : "FAIL ") + label + (extra !== undefined ? "  " + JSON.stringify(extra) : "")); if (!ok) failures += 1; };
async function signUp(name) {
  const r = await (await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: name + Date.now() + "@test.dev", password: "secret123", returnSecureToken: true }) })).json();
  return { uid: r.localId, token: r.idToken };
}
async function call(user, fn, data) {
  const res = await fetch(BASE + fn, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + user.token }, body: JSON.stringify({ data }) });
  const json = await res.json();
  if (json.error) { const e = new Error(json.error.message); e.code = json.error.status; throw e; }
  return json.result;
}
const tryCall = (...a) => call(...a).then((r) => ({ ok: true, r }), (e) => ({ ok: false, code: e.code, message: e.message }));
const player = async (uid) => (await db.collection("players").doc(uid).get()).data();
const op = () => "op" + Math.random().toString(36).slice(2, 14);
const dep = (u, action, d = {}) => call(u, "bankDeposit", { action, ...d });

(async () => {
  const A = await signUp("a"), B = await signUp("b");
  // Nicknames are unique and earlier runs' players stay in the emulator: use the name the server gave.
  const nameA = (await call(A, "initPlayer", { client: 2, name: "Alice" })).state.playerName;
  await call(B, "initPlayer", { client: 2, name: "Bob" });
  // A large cash balance puts A at the top of the Podium, whatever players earlier runs left.
  const CASH = 1e9;
  await db.collection("players").doc(A.uid).set({ cash: CASH, cryp: 100, blue: 50 }, { merge: true });

  let r = await tryCall(A, "bankDeposit", { action: "open", currency: "uah", term: "d1", amount: 100, opId: op() });
  check(!r.ok && r.code === "FAILED_PRECONDITION", "open without a bank account is refused", r.message);
  await db.collection("players").doc(A.uid).set({ cryp: 10100, blue: 1050, hasExtraField: true }, { merge: true }); // the CRYP and Blue cards are bought
  for (const c of ["uah", "cryp", "blue"]) await call(A, "openBankAccount", { currency: c });

  const id1 = op();
  const o1 = await dep(A, "open", { currency: "uah", term: "w1", amount: 1000, opId: id1 });
  check(o1.state.cash === CASH - 1000 && o1.activeCount === 1, "open takes the money, one active deposit", [o1.state.cash, o1.activeCount]);
  check(o1.items[0].rate === 0.065 && o1.items[0].payout === 1065 && !o1.items[0].matured, "rate fixed, payout 1065, active", o1.items[0]);
  const o1b = await dep(A, "open", { currency: "uah", term: "w1", amount: 1000, opId: id1 });
  check(o1b.duplicate === true && (await player(A.uid)).cash === CASH - 1000, "repeated opId opens nothing and takes nothing twice");
  const stored = (await db.collection("bankDeposits").doc(A.uid).get()).data();
  check(stored.items.length === 1 && !("deposits" in (await player(A.uid))), "stored in bankDeposits/{uid}, not in the player doc");

  r = await tryCall(A, "bankDeposit", { action: "open", currency: "cryp", term: "d1", amount: 100.01, opId: op() });
  check(!r.ok && r.code === "FAILED_PRECONDITION", "amount above balance refused", r.message);
  r = await tryCall(A, "bankDeposit", { action: "open", currency: "cryp", term: "d9", amount: 1, opId: op() });
  check(!r.ok && r.code === "INVALID_ARGUMENT", "unknown term refused");
  r = await tryCall(A, "bankDeposit", { action: "claim", id: id1 });
  check(!r.ok && r.code === "FAILED_PRECONDITION", "claim before maturity refused");

  const w = await dep(A, "withdraw", { id: id1 });
  check(w.paid === 1000 && w.state.cash === CASH && w.activeCount === 0, "early withdrawal returns the body, interest lost", [w.paid, w.state.cash]);
  const w2 = await dep(A, "withdraw", { id: id1 });
  check(w2.duplicate === true && (await player(A.uid)).cash === CASH, "repeated withdrawal pays nothing");
  r = await tryCall(B, "bankDeposit", { action: "withdraw", id: id1 });
  check(!r.ok && r.code === "NOT_FOUND", "another player cannot touch it");

  // concurrency: the same opId and different opIds at once
  const same = op();
  const par = await Promise.all([1, 2, 3, 4].map(() => tryCall(A, "bankDeposit", { action: "open", currency: "blue", term: "d1", amount: 10, opId: same })));
  check(par.every((x) => x.ok) && (await player(A.uid)).blue === 40, "4 parallel requests with one opId take 10 Blue once", (await player(A.uid)).blue);
  const par2 = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(() => tryCall(A, "bankDeposit", { action: "open", currency: "cryp", term: "d1", amount: 1, opId: op() })));
  const okCount = par2.filter((x) => x.ok).length;
  const list = await dep(A, "list");
  check(list.activeCount <= 8 && okCount === 7 && list.activeCount === 8, "10 parallel opens: never more than 8 deposits in total", [okCount, list.activeCount]);
  check((await player(A.uid)).cryp === 100 - 7, "money taken exactly for the opened ones", (await player(A.uid)).cryp);

  // maturity: move maturesAt into the past (emulator clock is real)
  const ref = db.collection("bankDeposits").doc(A.uid);
  const snap = (await ref.get()).data();
  snap.items = snap.items.map((it, i) => (i === 0 ? { ...it, maturesAt: Date.now() - 1000 } : it));
  await ref.set(snap);
  const first = snap.items[0];
  const l2 = await dep(A, "list");
  check(l2.maturedCount === 1 && l2.items.find((x) => x.id === first.id).matured, "matured by the server clock, no job needed");
  r = await tryCall(A, "bankDeposit", { action: "withdraw", id: first.id });
  check(!r.ok && r.code === "FAILED_PRECONDITION", "early withdrawal after maturity refused");
  const before = await player(A.uid);
  const cl = await Promise.all([dep(A, "claim", { id: first.id }), dep(A, "claim", { id: first.id }), dep(A, "claim", { id: first.id })].map((p) => p.then((x) => x, (e) => ({ err: e.message }))));
  const after = await player(A.uid);
  const key = first.currency === "uah" ? "cash" : first.currency;
  check(Math.abs(after[key] - before[key] - first.payout) < 1e-9, "3 parallel claims credit body + interest exactly once", [before[key], after[key], first.payout]);

  // Podium
  await db.collection("market").doc("rates").set({ cryp: { price: 2 }, blue: { price: 10 } });
  const { buildPodiumSnapshot } = require(repo + "/functions/lib/podium.js");
  await buildPodiumSnapshot(db, FieldValue);
  const podium = (await db.collection("podium").doc("current").get()).data();
  const alice = podium.entries.find((e) => e.nickname === nameA);
  const pA = await player(A.uid);
  const live = (await ref.get()).data().items;
  const body = { cash: 0, cryp: 0, blue: 0 };
  for (const it of live) body[it.currency === "uah" ? "cash" : it.currency] += it.amount;
  const expected = Math.round((pA.cash + body.cash + (pA.cryp + body.cryp) * 2 + (pA.blue + body.blue) * 10) * 100) / 100;
  check(alice && Math.abs(alice.totalCapital - expected) < 0.01 && alice.cashBalance === pA.cash, "Podium capital = balances + deposit bodies", [alice, expected]);

  // Rules: the browser cannot read or write deposits
  const rest = (method, p, body) => fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/${p}`, { method, headers: { authorization: "Bearer " + A.token, "content-type": "application/json" }, body: body && JSON.stringify(body) });
  check((await rest("GET", "bankDeposits/" + A.uid)).status === 403, "rules: browser read of bankDeposits denied");
  check((await rest("PATCH", "bankDeposits/" + A.uid, { fields: { items: { arrayValue: {} } } })).status === 403, "rules: browser write denied");
  check((await rest("POST", "bankDeposits", { fields: {} })).status === 403, "rules: browser create denied");
  check((await rest("GET", "players/" + A.uid)).status === 200, "rules: own player still readable");
  check((await call(A, "bankDeposit", { action: "list" })).history.length >= 2, "history kept (withdrawn + claimed)");
  console.log(failures ? "\nFAILED: " + failures : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
