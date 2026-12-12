/*
 * Electricity end to end on the Firebase emulator (auth + firestore + functions): the real initPlayer, heartbeat,
 * gameAction (payElectricity, topUpElectricity, setAutoPay, sellCurrency, buyExtraField) and bankTransfer callables, real transactions.
 * Not part of `npm test` (it needs the emulator running and Java).
 *   1) firebase emulators:start --config firebase.emu.json --project demo-cryp --only auth,firestore,functions
 *   2) cd functions && FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node ../scripts/emulator-electricity.js
 * The emulator runs on the real clock, so hours are simulated by moving the stored meter, bills and lastMiningAt into the
 * past before a heartbeat. Can be run again on the same emulator (new players each time). Exit code 0 = every check passed.
 */
const path = require("path");
const repo = path.join(__dirname, "..");
const admin = require(require.resolve("firebase-admin", { paths: [path.join(repo, "functions")] }));
const PROJECT = process.env.EMULATOR_PROJECT || "demo-cryp";
admin.initializeApp({ projectId: PROJECT });
const db = admin.firestore();
const BASE = `http://127.0.0.1:5001/${PROJECT}/europe-west1/`;
const H = 3600000;
const hourStart = (ms) => Math.floor(ms / H) * H;
let failures = 0;
const check = (ok, label, extra) => { console.log((ok ? "PASS " : "FAIL ") + label + (extra !== undefined ? "  " + JSON.stringify(extra) : "")); if (!ok) failures += 1; };

async function signUp(name) {
  const res = await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: name + Date.now() + Math.random().toString(36).slice(2, 6) + "@test.dev", password: "secret123", returnSecureToken: true })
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
const op = () => "op" + Math.random().toString(36).slice(2, 14);
const action = (user, type, payload, opId = op()) => tryCall(user, "gameAction", { type, payload, opId });
const doc = (uid) => db.collection("players").doc(uid);
const read = async (uid) => (await doc(uid).get()).data();
const blueCard = { id: "blue-rtx4070", name: "RTX 4070", icon: "▰", rate: 0.08, currency: "blue", cost: 15000 };

// A player with the UAH card, the extra field and one RTX 4070 (44 kW) on it.
async function bluePlayer(name, cash = 100000) {
  const user = await signUp(name);
  await call(user, "initPlayer", { client: 2, name });
  await call(user, "openBankAccount", { currency: "uah" });
  const extraSlots = Array(12).fill(null);
  extraSlots[0] = blueCard;
  await doc(user.uid).set({ cash, cryp: 1000, hasExtraField: true, extraSlots }, { merge: true });
  return user;
}

// Pretends an earlier hour was mined: `kwMs` on the meter of the clock hour `hoursAgo` back, the last credit `agoMs` ago.
async function lastHourMetered(uid, kwMs, hoursAgo = 1, agoMs = 20000) {
  await doc(uid).update({
    lastMiningAt: Date.now() - agoMs,
    "electricity.meterHour": hourStart(Date.now()) - hoursAgo * H,
    "electricity.meterKwMs": kwMs,
    "electricity.since": hourStart(Date.now()) - (hoursAgo + 1) * H
  });
}

(async () => {
  await db.collection("market").doc("rates").set({ cryp: { price: 2 }, blue: { price: 10 } });

  // 1. Hourly bill: 44 kW for half an hour = 22 kWh = 220 UAH, due one hour after the bill hour ends.
  const A = await bluePlayer("ElA");
  await lastHourMetered(A.uid, 44 * 1800000);
  let beat = await call(A, "heartbeat", { client: 2 });
  let e = beat.state.electricity;
  check(e.bills.length === 1 && e.bills[0].amount === 220 && e.bills[0].kwh === 22 && e.bills[0].status === "unpaid", "bill issued for the last hour", e.bills);
  check(e.bills[0].dueAt === hourStart(Date.now()) + H, "bill due at the end of the current hour", e.bills[0]);
  check(e.meterKwMs > 0 && e.meterHour === hourStart(Date.now()), "meter runs on in the current hour", { meterKwMs: e.meterKwMs });
  check((await read(A.uid)).electricity.bills.length === 1, "bill saved in Firestore");

  // 2. Partial payment, a repeated request (same opId), then pay all.
  const cash0 = (await read(A.uid)).cash;
  const payOp = op();
  let r = await action(A, "payElectricity", { amount: 100.5 }, payOp);
  check(r.ok && r.r.state.electricity.bills[0].paid === 100.5 && r.r.state.electricity.bills[0].status === "unpaid", "partial payment 100.50", r.ok ? r.r.state.electricity.bills[0] : r);
  r = await action(A, "payElectricity", { amount: 100.5 }, payOp);
  check(r.ok && (await read(A.uid)).cash === Math.round((cash0 - 100.5) * 100) / 100, "repeated request charged once");
  r = await action(A, "payElectricity", { amount: 1000 });
  check(!r.ok && r.code === "INVALID_ARGUMENT", "cannot pay more than owed", r);
  r = await action(A, "payElectricity", { amount: 1.234 });
  check(!r.ok && r.code === "INVALID_ARGUMENT", "at most 2 decimals", r);
  r = await action(A, "payElectricity", { all: true });
  check(r.ok && r.r.state.electricity.bills[0].status === "paid" && r.r.state.electricity.bills[0].paid === 220, "pay all closes the bill");
  check((await read(A.uid)).cash === Math.round((cash0 - 220) * 100) / 100, "220 UAH taken in total");
  r = await action(A, "payElectricity", { all: true });
  check(!r.ok && r.code === "FAILED_PRECONDITION", "nothing left to pay", r);

  // 3. Overdue: a bill past its due time turns into debt on the next heartbeat.
  const B = await bluePlayer("ElB", 1000);
  await lastHourMetered(B.uid, 44 * H); // a full hour: 440 UAH
  await call(B, "heartbeat", { client: 2 });
  let stored = await read(B.uid);
  stored.electricity.bills[0].dueAt = Date.now() - 1000;
  await doc(B.uid).update({ "electricity.bills": stored.electricity.bills, lastMiningAt: Date.now() - 20000 });
  beat = await call(B, "heartbeat", { client: 2 });
  e = beat.state.electricity;
  check(e.bills[0].status === "debt" && e.debt === 440, "overdue bill became debt", { status: e.bills[0].status, debt: e.debt });
  check(beat.state.cash === 1000, "debt takes no money by itself");

  // 4. Sale with debt: 20% withheld; a browser that showed no fee is refused.
  r = await action(B, "sellCurrency", { currency: "cryp", amount: 100, debtFeeShown: false });
  check(!r.ok && r.code === "ABORTED", "sale refused when the fee was not shown", r);
  check((await read(B.uid)).cryp >= 1000, "nothing sold on refusal");
  const cashB = (await read(B.uid)).cash;
  r = await action(B, "sellCurrency", { currency: "cryp", amount: 100, debtFeeShown: true });
  check(r.ok && r.r.state.cash === Math.round((cashB + 160) * 100) / 100, "100 CRYP x 2 UAH = 200, 160 credited", r.ok ? r.r.state.cash : r);

  // 5. Transfer with debt: 25% fee on any amount (UAH and CRYP), the usual 0% under the daily limit without debt.
  const C = await bluePlayer("ElC");
  const cardC = (await call(C, "openBankAccount", { currency: "uah" })).cardNumber;
  await doc(B.uid).set({ cryp: 20000 }, { merge: true });
  await doc(C.uid).set({ cryp: 20000 }, { merge: true });
  await call(B, "openBankAccount", { currency: "cryp" });
  const crypC = (await call(C, "openBankAccount", { currency: "cryp" })).cardNumber;
  let q = await call(B, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardC, amount: 100 });
  check(q.fee === 25 && q.receive === 75 && q.debtFee === true, "UAH transfer quote with debt: 25%", q);
  q = await call(B, "bankTransfer", { action: "quote", currency: "cryp", cardNumber: crypC, amount: 10 });
  check(q.fee === 2.5 && q.debtFee === true, "CRYP transfer quote with debt: 25%", q);
  q = await call(A, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardC, amount: 100 });
  check(q.fee === 0 && !q.debtFee, "no debt: usual fee (0 under the daily limit)", q);
  const created = await tryCall(B, "bankTransfer", { action: "create", currency: "uah", cardNumber: cardC, amount: 100, fee: 25, opId: op() });
  check(created.ok && created.r.status === "pending" && created.r.receive === 75, "transfer with debt created at 25%", created);
  if (created.ok) await call(B, "bankTransfer", { action: "cancel", id: created.r.id });
  // Paying the debt removes the penalties at once.
  await doc(B.uid).set({ cash: 5000 }, { merge: true });
  r = await action(B, "payElectricity", { all: true });
  check(r.ok && r.r.state.electricity.debt === 0, "debt paid");
  q = await call(B, "bankTransfer", { action: "quote", currency: "uah", cardNumber: cardC, amount: 100 });
  check(q.fee === 0 && !q.debtFee, "after paying: usual fee again", q);

  // 6. Auto-pay: paid at once when the card covers it; when it does not, the card gives all it has and the rest is debt.
  const D = await bluePlayer("ElD", 1000);
  r = await action(D, "setAutoPay", { on: true });
  check(r.ok && r.r.state.electricity.autoPay === true, "auto-pay on");
  await lastHourMetered(D.uid, 44 * 1800000);
  beat = await call(D, "heartbeat", { client: 2 });
  check(beat.state.electricity.bills[0].status === "paid" && beat.state.cash === 780, "auto-pay paid 220", { cash: beat.state.cash, bill: beat.state.electricity.bills[0] });
  await doc(D.uid).set({ cash: 100 }, { merge: true });
  await lastHourMetered(D.uid, 44 * 1800000, 2); // another hour, so the bill has its own id
  beat = await call(D, "heartbeat", { client: 2 });
  e = beat.state.electricity;
  check(e.bills[1].status === "debt" && e.bills[1].card === 100 && e.debt === 120 && beat.state.cash === 0, "auto-pay short: card gives its 100, 120 debt at once", { debt: e.debt, cash: beat.state.cash, bill: e.bills[1] });

  // 7. Debt cap: from 50 000 UAH Blue neither mines nor consumes; paying below the cap resumes it.
  const F = await bluePlayer("ElF", 60000);
  await doc(F.uid).update({ "electricity.debt": 50000, lastMiningAt: Date.now() - 30000, blue: 0 });
  beat = await call(F, "heartbeat", { client: 2 });
  check(beat.state.blue === 0 && beat.state.electricity.meterKwMs === 0, "at the cap: no Blue, no kWh", { blue: beat.state.blue, meter: beat.state.electricity.meterKwMs });
  r = await action(F, "payElectricity", { amount: 0.01 });
  check(r.ok && r.r.state.electricity.debt === 49999.99, "paid 0.01 below the cap");
  await doc(F.uid).update({ lastMiningAt: Date.now() - 30000 });
  beat = await call(F, "heartbeat", { client: 2 });
  check(beat.state.blue > 0 && beat.state.electricity.meterKwMs > 0, "below the cap: Blue mines and consumes again", { blue: beat.state.blue });

  // 8. An old save without a UAH card: the mandatory window, no bills for the past, no extra field without the card.
  const G = await signUp("ElG");
  await doc(G.uid).set({
    serverManaged: true, schema: 2, playerName: "Old", cash: 50000, cryp: 0, blue: 0, hasExtraField: false,
    slots: Array(12).fill(null), extraSlots: Array(12).fill(null), inventory: [], lastMiningAt: Date.now() - 5 * H, recentOps: []
  });
  let init = await call(G, "initPlayer", { client: 2 });
  check(init.needsUahCard === true, "old player without the UAH card: mandatory window");
  check(init.state.electricity && init.state.electricity.bills.length === 0 && init.state.electricity.debt === 0 && init.state.electricity.autoPay === false,
    "no bills, no debt, auto-pay off", init.state.electricity);
  r = await action(G, "buyExtraField", {});
  check(!r.ok && r.code === "FAILED_PRECONDITION" && /₴-картку/.test(r.message), "extra field refused without the UAH card", r);
  await call(G, "openBankAccount", { currency: "uah" });
  init = await call(G, "initPlayer", { client: 2 });
  check(!init.needsUahCard, "after opening the card: no window");
  r = await action(G, "buyExtraField", {});
  check(r.ok && r.r.state.hasExtraField === true, "extra field bought with the card");
  // A brand-new player gets no window on the first login.
  const N = await signUp("ElN");
  init = await call(N, "initPlayer", { client: 2 });
  check(!init.needsUahCard, "new player: no window on the first login");

  // 9. Review fix: every card taken off the field, the last hour's bill still comes on time (heartbeat writes it).
  const K = await bluePlayer("ElK");
  r = await action(K, "removeGpu", { field: 1, index: 0 });
  check(r.ok, "card taken off the field");
  await lastHourMetered(K.uid, 44 * 600000);
  beat = await call(K, "heartbeat", { client: 2 });
  check(beat.state.electricity.bills.length === 1 && beat.state.electricity.bills[0].status === "unpaid", "bill issued with no cards installed");
  check((await read(K.uid)).electricity.bills.length === 1, "and saved");

  // 10. Prepayment (topUpElectricity): a top-up pays the debt and the bill first, the rest stays prepaid; a new bill is
  // taken from the balance; a short balance without auto-pay leaves debt at once, with auto-pay the UAH card pays the rest.
  const P = await bluePlayer("ElP", 2000);
  await lastHourMetered(P.uid, 44 * H); // 440 UAH bill
  await call(P, "heartbeat", { client: 2 });
  await doc(P.uid).update({ "electricity.debt": 300, lastMiningAt: Date.now() - 20000 });
  const topOp = op();
  r = await action(P, "topUpElectricity", { amount: 1000.55 }, topOp);
  e = r.ok ? r.r.state.electricity : {};
  check(r.ok && e.debt === 0 && e.bills[0].status === "paid" && e.prepaid === 260.55 && r.r.state.cash === 999.45,
    "top-up 1000.55: debt 300 + bill 440 paid, 260.55 prepaid", r.ok ? { debt: e.debt, prepaid: e.prepaid, cash: r.r.state.cash } : r);
  r = await action(P, "topUpElectricity", { amount: 1000.55 }, topOp);
  stored = await read(P.uid);
  check(r.ok && stored.cash === 999.45 && stored.electricity.prepaid === 260.55, "repeated top-up (same opId) charged once", { cash: stored.cash, prepaid: stored.electricity.prepaid });
  r = await action(P, "topUpElectricity", { amount: 0.001 });
  check(!r.ok && r.code === "INVALID_ARGUMENT", "top-up below 0.01 refused", r);
  r = await action(P, "topUpElectricity", { amount: 999.46 });
  check(!r.ok && r.code === "FAILED_PRECONDITION", "top-up above the card balance refused", r);
  // Bill from the balance: 22 kWh = 220 UAH, prepaid 260.55 covers it.
  await lastHourMetered(P.uid, 44 * 1800000, 2);
  beat = await call(P, "heartbeat", { client: 2 });
  e = beat.state.electricity;
  check(e.bills.at(-1).status === "paid" && e.prepaid === 40.55 && beat.state.cash === 999.45 && e.debt === 0,
    "bill 220 taken from the balance, card untouched", { prepaid: e.prepaid, cash: beat.state.cash, bill: e.bills.at(-1) });
  // Short balance, auto-pay off: 40.55 used, 179.45 debt at once.
  await lastHourMetered(P.uid, 44 * 1800000, 3);
  beat = await call(P, "heartbeat", { client: 2 });
  e = beat.state.electricity;
  check(e.bills.at(-1).status === "debt" && e.prepaid === 0 && e.debt === 179.45 && beat.state.cash === 999.45,
    "short balance without auto-pay: rest is debt at once", { prepaid: e.prepaid, debt: e.debt, cash: beat.state.cash });
  // Short balance, auto-pay on: 100 from the balance, 120 from the UAH card.
  const Q = await bluePlayer("ElQ", 1000);
  await action(Q, "setAutoPay", { on: true });
  r = await action(Q, "topUpElectricity", { amount: 100 });
  check(r.ok && r.r.state.electricity.prepaid === 100 && r.r.state.cash === 900, "top-up 100 with nothing owed: all prepaid");
  await lastHourMetered(Q.uid, 44 * 1800000);
  beat = await call(Q, "heartbeat", { client: 2 });
  e = beat.state.electricity;
  check(e.bills.at(-1).status === "paid" && e.prepaid === 0 && beat.state.cash === 780 && e.debt === 0,
    "short balance with auto-pay: rest from the UAH card", { prepaid: e.prepaid, cash: beat.state.cash });
  // Short balance, auto-pay on, card short too: rest is debt.
  await doc(Q.uid).update({ cash: 50, "electricity.prepaid": 100 });
  await lastHourMetered(Q.uid, 44 * 1800000, 2);
  beat = await call(Q, "heartbeat", { client: 2 });
  e = beat.state.electricity;
  check(e.bills.at(-1).status === "debt" && e.bills.at(-1).card === 50 && e.debt === 70 && beat.state.cash === 0 && e.prepaid === 0,
    "auto-pay, card short too: card gives its 50, 70 debt", { debt: e.debt, cash: beat.state.cash });
  // An old save without the prepaid field: normalized to 0, top-up works.
  const R = await bluePlayer("ElR", 500);
  await doc(R.uid).update({ "electricity.prepaid": admin.firestore.FieldValue.delete() });
  r = await action(R, "topUpElectricity", { amount: 0.01 });
  check(r.ok && r.r.state.electricity.prepaid === 0.01, "save without prepaid: top-up 0.01 works", r.ok ? r.r.state.electricity.prepaid : r);
  // The browser cannot write the balance itself (Firestore Rules): a direct write with the player's token is refused.
  const direct = await fetch(`http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents/players/${R.uid}?updateMask.fieldPaths=cash`, {
    method: "PATCH", headers: { "content-type": "application/json", authorization: "Bearer " + R.token },
    body: JSON.stringify({ fields: { cash: { doubleValue: 999999 } } })
  });
  check(direct.status === 403, "client write to players/{uid} refused by the rules", direct.status);

  console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
})().catch((error) => { console.error(error); process.exit(1); });
