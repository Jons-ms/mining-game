/*
 * CRYP BANK transfers end to end on the Firebase emulator (auth + firestore + functions): the real bankTransfer callable,
 * real Firestore transactions. Not part of `npm test` (it needs the emulator running and Java).
 *   1) firebase emulators:start --config firebase.emu.json --project demo-cryp --only auth,firestore,functions
 *   2) cd functions && FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node ../scripts/emulator-transfers.js
 * marketClock is not run by the emulator (no Pub/Sub), so the minute sweep is called directly (settleDue).
 * Takes about 30 s (it waits out the 10 s window twice). Exit code 0 = every check passed.
 */
const path = require("path");
const repo = path.join(__dirname, "..");
const admin = require(require.resolve("firebase-admin", { paths: [path.join(repo, "functions")] }));
const { FieldValue } = require(require.resolve("firebase-admin/firestore", { paths: [path.join(repo, "functions")] }));
const PROJECT = process.env.EMULATOR_PROJECT || "demo-cryp"; // the --project given to the emulator
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const service = require(repo + "/functions/lib/transfer-service.js").createService(db, FieldValue);
const BASE = `http://127.0.0.1:5001/${PROJECT}/europe-west1/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (ok, label, extra) => { console.log((ok ? "PASS " : "FAIL ") + label + (extra !== undefined ? "  " + JSON.stringify(extra) : "")); if (!ok) failures += 1; };

async function signUp(name) {
  const res = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: name + Date.now() + "@test.dev", password: "secret123", returnSecureToken: true })
  });
  const json = await res.json();
  return { uid: json.localId, token: json.idToken };
}
async function call(user, fn, data) {
  const res = await fetch(BASE + fn, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + user.token }, body: JSON.stringify({ data }) });
  const json = await res.json();
  if (json.error) { const e = new Error(json.error.message); e.code = json.error.status; throw e; }
  return json.result;
}
const tryCall = (...args) => call(...args).then((r) => ({ ok: true, r }), (e) => ({ ok: false, code: e.code, message: e.message }));
const bal = async (uid) => (await db.collection("players").doc(uid).get()).data();
const op = () => "op" + Math.random().toString(36).slice(2, 14);
const resetLimits = (uid) => db.collection("transferLimits").doc(uid).delete();

(async () => {
  const A = await signUp("a"); const B = await signUp("b");
  // Nicknames are unique and the emulator keeps earlier runs' players, so the server may add a suffix ("Bob_123"):
  // the checks compare with the names the server actually gave.
  const nameA = (await call(A, "initPlayer", { client: 2, name: "Alice" })).state.playerName;
  const nameB = (await call(B, "initPlayer", { client: 2, name: "Bob" })).state.playerName;
  const cardA = {}; const cardB = {};
  for (const c of ["uah", "cryp", "blue"]) {
    cardA[c] = (await call(A, "openBankAccount", { currency: c })).cardNumber;
    cardB[c] = (await call(B, "openBankAccount", { currency: c })).cardNumber;
  }
  const seed = { cash: 200000, cryp: 20000, blue: 3000 };
  await db.collection("players").doc(A.uid).set(seed, { merge: true });
  await db.collection("players").doc(B.uid).set({ cash: 0, cryp: 0, blue: 0 }, { merge: true });
  const total = async (key) => { const a = await bal(A.uid); const b = await bal(B.uid); return a[key] + b[key]; };

  // 1. quote shows nickname and fee
  let q = await call(A, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardB.uah, amount: 100 });
  check(q.nickname === nameB && q.fee === 0, "quote: nickname and zero fee", q);

  // 2. create -> debited at once, complete -> recipient credited, history on both sides
  let c = await call(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 100, fee: 0, opId: op() });
  check(c.status === "pending" && (await bal(A.uid)).cash === 199900, "create: money leaves the sender at once", (await bal(A.uid)).cash);
  check((await bal(B.uid)).cash === 0, "create: recipient not paid during the 10 s");
  let f = await call(A, "bankTransfer", { action: "complete", id: c.id });
  check(f.status === "done" && (await bal(B.uid)).cash === 100, "complete: recipient paid", (await bal(B.uid)).cash);
  const hA = await call(A, "bankTransfer", { action: "history" }); const hB = await call(B, "bankTransfer", { action: "history" });
  check(hA.items[0] && hA.items[0].outgoing && hA.items[0].nickname === nameB, "history: sender sees it", hA.items[0]);
  check(hB.items[0] && !hB.items[0].outgoing && hB.items[0].nickname === nameA, "history: recipient sees it", hB.items[0]);

  // 3. the same create sent 5 times at once (double tap / retry) -> one debit
  let before = (await bal(A.uid)).cash; const same = op();
  const dup = await Promise.all(Array.from({ length: 5 }, () => tryCall(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 10, fee: 0, opId: same })));
  check((await bal(A.uid)).cash === before - 10, "5 identical creates at once: one debit", { after: (await bal(A.uid)).cash, results: dup.map((d) => d.ok ? d.r.status : d.code) });
  await call(A, "bankTransfer", { action: "complete", id: A.uid + "_" + same });

  // 4. different creates at once (two tabs) -> only one transfer
  before = (await bal(A.uid)).cash;
  const two = await Promise.all(Array.from({ length: 4 }, () => tryCall(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 7, fee: 0, opId: op() })));
  const created = two.filter((x) => x.ok);
  check(created.length === 1 && (await bal(A.uid)).cash === before - 7, "4 different creates at once: one passes", { after: (await bal(A.uid)).cash, results: two.map((d) => d.ok ? "ok" : d.message) });
  if (created[0]) await call(A, "bankTransfer", { action: "complete", id: created[0].r.id });

  // 5. cancel -> refund, daily total restored
  before = (await bal(A.uid)).cash; const usedBefore = (await db.collection("transferLimits").doc(A.uid).get()).data().uah;
  c = await call(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 50, fee: 0, opId: op() });
  f = await call(A, "bankTransfer", { action: "cancel", id: c.id });
  check(f.status === "cancelled" && (await bal(A.uid)).cash === before && (await db.collection("transferLimits").doc(A.uid).get()).data().uah === usedBefore, "cancel: refund and limit restored");

  // 6. cancel and complete racing -> exactly one outcome, money conserved
  for (let round = 0; round < 5; round += 1) {
    const t0 = await total("cash"); before = (await bal(A.uid)).cash;
    c = await call(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 5, fee: 0, opId: op() });
    const race = await Promise.all([tryCall(A, "bankTransfer", { action: "cancel", id: c.id }), tryCall(A, "bankTransfer", { action: "complete", id: c.id })]);
    const st = (await db.collection("transfers").doc(c.id).get()).data().status;
    const t1 = await total("cash");
    const a = (await bal(A.uid)).cash;
    const consistent = (st === "cancelled" && a === before) || (st === "done" && a === before - 5);
    check(t0 === t1 && consistent, "cancel vs complete race #" + (round + 1) + " -> " + st, race.map((x) => x.ok ? x.r.status : x.code));
  }

  // 7. cancel pressed in the last second (inside the 2 s grace) is accepted; after the grace it is refused
  c = await call(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 3, fee: 0, opId: op() });
  await sleep(10500);
  f = await tryCall(A, "bankTransfer", { action: "cancel", id: c.id });
  check(f.ok && f.r.status === "cancelled", "cancel at 10.5 s (last-second tap + network) accepted", f);
  c = await call(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 3, fee: 0, opId: op() });
  await sleep(12500);
  f = await tryCall(A, "bankTransfer", { action: "cancel", id: c.id });
  check(!f.ok, "cancel at 12.5 s refused", f);

  // 8. abandoned transfer (game closed): the minute sweep finishes it
  before = (await bal(B.uid)).cash;
  const settled = await service.settleDue();
  check(settled >= 1 && (await bal(B.uid)).cash === before + 3, "settleDue completes the abandoned transfer", settled);
  check((await service.settleDue()) === 0, "second sweep does nothing");

  // 9. UAH fee: 5% of the whole amount when one transfer is above 50 000; the sender chooses how to pay it
  await resetLimits(A.uid);
  q = await call(A, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardB.uah, amount: 50000 });
  check(q.fee === 0 && !q.options, "UAH 50 000: no fee, no choice", q);
  q = await call(A, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardB.uah, amount: 60000 });
  check(q.fee === 3000 && q.options.length === 2 && q.options[0].mode === "top" && q.options[0].debit === 63000 && q.options[0].receive === 60000
    && q.options[1].mode === "deduct" && q.options[1].debit === 60000 && q.options[1].receive === 57000, "UAH 60 000: both modes with exact sums", q);
  const noMode = await tryCall(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 60000, fee: 3000, opId: op() });
  check(!noMode.ok && noMode.code === "INVALID_ARGUMENT", "create without a fee mode refused", noMode.code);
  const wrongFee = await tryCall(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 60000, fee: 0, feeMode: "top", opId: op() });
  check(!wrongFee.ok && wrongFee.code === "ABORTED", "create with a stale fee refused", wrongFee.code);
  let t0 = await total("cash");
  let a0 = (await bal(A.uid)).cash;
  c = await call(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 60000, fee: 3000, feeMode: "top", opId: op() });
  await call(A, "bankTransfer", { action: "complete", id: c.id });
  check(a0 - (await bal(A.uid)).cash === 63000 && (await total("cash")) === t0 - 3000, "mode A: sender pays 63 000, 3 000 leaves the game");
  t0 = await total("cash");
  a0 = (await bal(A.uid)).cash;
  c = await call(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 60000, fee: 3000, feeMode: "deduct", opId: op() });
  await call(A, "bankTransfer", { action: "complete", id: c.id });
  check(a0 - (await bal(A.uid)).cash === 60000 && (await total("cash")) === t0 - 3000, "mode B: sender pays 60 000, recipient gets 57 000");

  // 10. CRYP hard limit 10 000, Blue 1000
  let r = await tryCall(A, "bankTransfer", { action: "quote", currency: "cryp", cardNumber: cardB.cryp, amount: 10000.000001 });
  check(!r.ok, "CRYP over 10 000 refused", r.message);
  c = await call(A, "bankTransfer", { action: "create", currency: "cryp", cardNumber: cardB.cryp, amount: 9999.5, fee: 0, opId: op() });
  await call(A, "bankTransfer", { action: "complete", id: c.id });
  r = await tryCall(A, "bankTransfer", { action: "quote", currency: "cryp", cardNumber: cardB.cryp, amount: 1 });
  check(!r.ok && /0.5/.test(r.message), "CRYP: only 0.5 left today", r.message);
  r = await tryCall(A, "bankTransfer", { action: "quote", currency: "blue", cardNumber: cardB.blue, amount: 1000.5 });
  check(!r.ok, "Blue over 1000 refused", r.message);

  // 11. validation
  r = await tryCall(A, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardB.cryp, amount: 5 });
  check(!r.ok && /валюті/.test(r.message), "card in another currency refused", r.message);
  r = await tryCall(A, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardA.uah, amount: 5 });
  check(!r.ok, "own card refused", r.message);
  r = await tryCall(A, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardB.uah, amount: 0.009 });
  check(!r.ok, "below 0,01 refused", r.message);
  r = await tryCall(A, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardB.uah, amount: 1000000 });
  check(!r.ok && /Недостатньо/.test(r.message), "more than balance refused", r.message);
  r = await tryCall(B, "bankTransfer", { action: "cancel", id: c.id });
  check(!r.ok, "another player cannot touch my transfer", r.code);

  // 12. spending in the game while a transfer is being created: no money from nowhere
  await resetLimits(A.uid);
  await db.collection("players").doc(A.uid).set({ cash: 1000 }, { merge: true });
  const mixed = await Promise.all([
    tryCall(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 1000, fee: 0, opId: op() }),
    tryCall(A, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardB.uah, amount: 1000, fee: 0, opId: op() })
  ]);
  const a = (await bal(A.uid)).cash;
  check(a >= 0 && mixed.filter((x) => x.ok).length === 1, "balance 1000, two transfers of 1000 at once: one passes, never negative", { a, mixed: mixed.map((x) => x.ok ? "ok" : x.message) });
  for (const m of mixed) if (m.ok) await call(A, "bankTransfer", { action: "complete", id: m.r.id });

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
