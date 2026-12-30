"use strict";
/*
 * The Firestore side of the administration (pure rules: lib/admin.js). One service per Firestore instance, like
 * lib/lab-service.js, so the cached configuration is shared by every handler of one container.
 *
 *  - adminConfig/main is read at most once every 30 s per container (`config`). Every callable asks it whether the
 *    player is banned, so this cache is what keeps the free-quota design: no extra read per request.
 *  - Everything an admin does goes through `act`, and every change is written together with a line in adminLog, so the
 *    other admin can see who deleted, banned or gifted what. The log is the only place with a nickname and a UID; the
 *    browser gets it only through this service, and only for an admin.
 *  - The market making is NOT a separate economy: `tick` runs ordinary player actions (labAction, "market" / "coins") as
 *    the admin's own laboratory, so every rule, fee and limit of the game holds for the bot too.
 */
const crypto = require("node:crypto");
const engine = require("./engine.js");
const admin = require("./admin.js");
const lab = require("./lab-engine.js");
const rules = require("./lab-rules.js");
const market = require("./market.js");
const transferRules = require("./transfers.js");
const treasury = require("./treasury.js");
const treasuryStore = require("./treasury-store.js");
const coinBotService = require("./coin-bot-service.js");
const { errorCode } = require("./errors.js");

const { GameError } = engine;
const fail = (code, message) => { throw new GameError(code, message); };
const services = new WeakMap();
const LOG = "log"; // adminConfig/log: the last MAX_LOG lines in one document, newest first
const MAX_LOG = 50;
const newId = () => crypto.randomBytes(9).toString("base64url");
const randomInt = (min, max) => crypto.randomInt(min, max);

function createService(db, FieldValue, { labs, removeAccount, labAction, makeCustomToken }) {
  const configRef = () => db.collection(admin.CONFIG_COLLECTION).doc(admin.CONFIG_DOC);
  const banRef = (uid) => db.collection(admin.BANS).doc(uid);
  const playerRef = (uid) => db.collection("players").doc(uid);
  let cache = null;

  // The whole configuration: { admins, banned, bot }. Cached, like the access to the laboratory.
  async function config(nowMs = Date.now()) {
    if (cache && nowMs >= cache.at && nowMs - cache.at < admin.CONFIG_CACHE_MS) return cache.value;
    const snapshot = await configRef().get();
    cache = { at: nowMs, value: admin.normalizeConfig(snapshot.exists ? snapshot.data() : null) };
    return cache.value;
  }
  const forget = () => { cache = null; };

  // Whether this player may not play. Never fails the caller's request: when the configuration cannot be read the game
  // goes on (a ban is not worth locking everybody out of the game for).
  async function banned(uid) {
    try {
      return admin.isBanned(await config(), uid);
    } catch (error) {
      console.warn("admin config not read:", errorCode(error) || error);
      return false;
    }
  }
  async function checkPlayer(uid) {
    if (await banned(uid)) fail("permission-denied", "Цей акаунт заблоковано адміністратором гри.");
  }
  async function checkAdmin(uid) {
    if (!admin.isAdmin(await config(), uid)) fail("permission-denied", "Ця дія лише для адміністраторів гри.");
  }

  const write = (patch) => { forget(); return configRef().set(patch, { merge: true }); };
  // One document away. Through a batch, so it works the same whether a document is there or not.
  const drop = (ref) => { const batch = db.batch(); batch.delete(ref); return batch.commit(); };

  /*
   * The log of what the administrators did: one document (adminConfig/log) with the last MAX_LOG lines, newest first.
   * One document, not a collection, on purpose: one read shows the whole log, it never grows without end, and it needs
   * no index. `by` is the UID of the administrator, so the other one can see who did it.
   * Best effort: a failure here never fails the action itself.
   */
  const logRef = () => db.collection(admin.CONFIG_COLLECTION).doc(LOG);
  async function note(by, what) {
    try {
      await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(logRef());
        const lines = Array.isArray(snapshot.exists && snapshot.data().lines) ? snapshot.data().lines : [];
        transaction.set(logRef(), { lines: [{ at: Date.now(), by, ...what }, ...lines].slice(0, MAX_LOG) }, { merge: true });
      });
    } catch (error) {
      console.warn("admin log not written:", errorCode(error) || error);
    }
  }
  async function logLines() {
    const snapshot = await logRef().get();
    const lines = snapshot.exists && Array.isArray(snapshot.data().lines) ? snapshot.data().lines : [];
    return lines.slice(0, MAX_LOG);
  }

  // ---- What the console reads ----

  const nickOf = (snapshot) => String((snapshot.exists && snapshot.data().playerName) || "").slice(0, 20);

  // The shared rates, the way index.js reads them: market/rates, and while that document does not exist yet the old
  // per-currency ones. Only for showing capital in the console, so a failure here is a zero, never an error.
  async function rates() {
    try {
      const combined = await db.collection("market").doc(market.COMBINED_RATES_DOC_ID).get();
      const stored = combined.exists ? market.storedFromCombined(combined.data()) : {};
      if (!combined.exists) {
        const old = await Promise.all(market.CURRENCIES.map((currency) => db.collection("market").doc(market.RATES[currency].docId).get()));
        market.CURRENCIES.forEach((currency, index) => { if (old[index].exists) stored[currency] = old[index].data(); });
      }
      return { cryp: Number(stored.cryp && stored.cryp.price) || 0, blue: Number(stored.blue && stored.blue.price) || 0 };
    } catch (error) {
      console.warn("rates not read:", errorCode(error) || error);
      return { cryp: 0, blue: 0 };
    }
  }

  // Every player of the game, with their money. The game has few players, so this is one query; `limit` keeps it so even
  // if that changes.
  async function players(limit = 500) {
    const [snapshot, conf, prices] = await Promise.all([db.collection("players").get(), config(), rates()]);
    const list = snapshot.docs.map((doc) => admin.publicPlayer(doc.id, doc.data(), { rates: prices, config: conf }));
    list.sort((a, b) => b.capital - a.capital);
    return list.slice(0, limit); // the game has few players; the cap only keeps one answer small if that ever changes
  }

  // One player with what is around them: the laboratory, the bank cards, the ban.
  async function player(uid) {
    const [snapshot, conf, prices, stored, ban] = await Promise.all([
      playerRef(uid).get(), config(), rates(), labs().labRef(uid).get(), banRef(uid).get()
    ]);
    if (!snapshot.exists) fail("not-found", "Такого гравця немає.");
    const value = stored.exists ? lab.normalizeLab(stored.data()) : null;
    return {
      ...admin.publicPlayer(uid, snapshot.data(), { rates: prices, config: conf }),
      lab: value ? { vault: value.vault, fund: value.fund, debt: value.electricity.debt, cards: (await labs().cardsRef(uid).get()).size } : null,
      ban: ban.exists ? { ...ban.data(), at: ban.data().at && ban.data().at.toMillis ? ban.data().at.toMillis() : 0 } : null
    };
  }

  // The health of the shared systems: the rates, the two boards, how many players are around, the bot.
  async function overview(uid) {
    const [conf, prices, board, coins, presence, list] = await Promise.all([
      config(), rates(), labs().boardRef().get(), labs().coinsRef().get(),
      db.collection("market").doc("presence").get(), players()
    ]);
    const auction = labs().boardOf(board);
    const { lots, orders } = auction;
    const minted = labs().coinsOf(coins);
    const open = Object.entries(minted.coins || {}).filter(([, coin]) => coin.left > 0);
    const mineOf = (who) => lots.filter((lot) => lot.uid === who).length;
    return {
      now: Date.now(),
      rates: prices,
      players: list.length,
      banned: conf.banned.length,
      admins: conf.admins,
      bot: conf.bot,
      online: Number((presence.exists && presence.data().at) || 0),
      auction: {
        lots: lots.filter((lot) => lot.mode === "lot").length,
        bids: lots.filter((lot) => lot.mode === "bid").length,
        orders: orders.length,
        mine: mineOf(uid),
        ofBot: conf.admins.reduce((sum, one) => sum + mineOf(one), 0)
      },
      coins: {
        all: Object.keys(minted.coins || {}).length,
        open: open.length,
        offers: (minted.offers || []).length,
        reserve: engine.roundCash(open.reduce((sum, [, coin]) => sum + (Number(coin.reserve) || 0), 0))
      }
    };
  }

  /*
   * The treasury of the game (treasury/main, lib/treasury.js): everything that ever left the game — the light, the fees,
   * the penalties and what the shops took. It is shown to administrators only, and it does nothing: no money comes back
   * out of it, nothing in the game reads it. One read of one document, plus the players of `capital`, so that the console
   * can say what part of all the money of the game has already left it.
   */
  async function treasuryView() {
    const [stored, list] = await Promise.all([treasuryStore.storeFor(db, FieldValue).read(), players()]);
    const capital = engine.roundCash(list.reduce((sum, one) => sum + (Number(one.capital) || 0), 0));
    return treasury.publicTreasury(stored, { capital });
  }

  // ---- What the console changes ----

  /*
   * Money for a player, or money taken back: a compensation, a start for somebody new, or hryvnias "for trading".
   * `where` "bank" is the ordinary bank — the balance of the farm, counted into the save like any other change, so
   * mining and the electricity are settled first. `where` "vault" is the bank of the laboratory: there only the wallet
   * itself is changed and the laboratory is NOT settled, exactly as money that comes in by transfer
   * (lib/transfer-service.js, finish) — settling the laboratory of a player who is away would shorten the time they
   * have to pay their bills.
   * A balance never goes below zero: taking away more than there is changes nothing.
   */
  async function give(by, { uid, currency, where, amount }) {
    const key = transferRules.RULES[currency].balanceKey;
    const done = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(playerRef(uid));
      if (!snapshot.exists || snapshot.data().serverManaged !== true) fail("not-found", "Такого гравця немає.");
      const nowMs = Date.now();
      const nick = String(snapshot.data().playerName || "").slice(0, 20);
      if (where === "vault") {
        const stored = await transaction.get(labs().labRef(uid));
        if (!stored.exists) fail("failed-precondition", "У цього гравця ще немає лабораторії, тож і Сховища теж.");
        const vault = lab.normalizeLab(stored.data()).vault;
        const next = transferRules.addBalance(currency, vault[currency], amount);
        if (next < 0) fail("failed-precondition", "У Сховищі стільки немає: баланс не може стати відʼємним.");
        transaction.set(labs().labRef(uid), { vault: { [currency]: next }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        return { nick, left: next };
      }
      // The treasury of this attempt (lib/treasury.js): giving money to the farm settles it first, so an hourly bill for
      // the light can be paid right here, and that money leaves the game.
      const sink = treasury.newSink();
      const state = engine.settleMining(engine.normalizeState(snapshot.data(), nowMs), nowMs, sink).state;
      const next = transferRules.addBalance(currency, state[key], amount);
      if (next < 0) fail("failed-precondition", "У гравця стільки немає: баланс не може стати відʼємним.");
      treasuryStore.storeFor(db, FieldValue).add(transaction, sink, nowMs);
      transaction.set(playerRef(uid), { ...state, [key]: next, serverManaged: true, schema: 2, updatedAt: FieldValue.serverTimestamp() });
      return { nick, left: next };
    });
    await note(by, { what: "give", uid, nick: done.nick, currency, where, amount });
    return { given: amount, currency, where, nick: done.nick, left: done.left };
  }

  async function ban(by, { uid, reason }, on) {
    const conf = await config();
    const snapshot = await playerRef(uid).get();
    if (!snapshot.exists && on) fail("not-found", "Такого гравця немає.");
    const banned = admin.withBan(conf, { uid, on });
    await write({ banned });
    if (on) await banRef(uid).set({ at: FieldValue.serverTimestamp(), by, nick: nickOf(snapshot), reason });
    else await drop(banRef(uid));
    await note(by, { what: on ? "ban" : "unban", uid, nick: nickOf(snapshot), ...(on && reason ? { reason } : {}) });
    return { banned: on, nick: nickOf(snapshot) };
  }

  async function role(by, { uid }, on) {
    const conf = await config();
    const snapshot = await playerRef(uid).get();
    if (!snapshot.exists && on) fail("not-found", "Такого гравця немає.");
    const admins = admin.withAdmin(conf, { uid, on, by });
    await write({ admins, ...(on ? { banned: conf.banned.filter((one) => one !== uid) } : {}) });
    if (on) await drop(banRef(uid));
    await note(by, { what: on ? "grant" : "revoke", uid, nick: nickOf(snapshot) });
    return { admin: on, nick: nickOf(snapshot), admins };
  }

  /*
   * A one-off ticket to sign in AS a player, to see the game exactly as they do. It is not their password (Firebase
   * keeps only a one-way hash of that; nobody can read it): it is a Firebase custom token that the browser trades for a
   * session. The console opens it in its own tab, where the session lives only in memory — closing the tab ends it, and
   * the admin's own account in other tabs is untouched. The token carries a claim `imp` with the admin's UID, so a later
   * look at the logs shows who went in. An admin is never impersonated this way (that would be a silent takeover of the
   * console); for the admin's own account there is nothing to check.
   */
  async function impersonate(by, { uid }) {
    if (uid === by) fail("failed-precondition", "Це твій власний акаунт.");
    const conf = await config();
    if (admin.isAdmin(conf, uid)) fail("failed-precondition", "В акаунт іншого адміністратора так не заходять.");
    const snapshot = await playerRef(uid).get();
    if (!snapshot.exists) fail("not-found", "Такого гравця немає.");
    let token;
    try {
      token = await makeCustomToken(uid, { imp: by });
    } catch (error) {
      // createCustomToken needs the functions' service account to be able to sign (role "Service Account Token Creator").
      console.error("custom token not made:", errorCode(error) || error);
      fail("failed-precondition", "Сервер не зміг видати тимчасовий вхід. Перевір право підпису токенів у service account (docs/ADMIN.md).");
    }
    await note(by, { what: "impersonate", uid, nick: nickOf(snapshot) });
    return { token, nick: nickOf(snapshot) };
  }

  // The same deletion a player can do to themselves (index.js, deleteAccount), done by an admin. An admin is never
  // deleted this way: that is what revoke is for.
  async function remove(by, { uid }) {
    const conf = await config();
    if (admin.isAdmin(conf, uid)) fail("failed-precondition", "Адміністратора не видаляють. Спершу прибери його з адміністраторів.");
    const snapshot = await playerRef(uid).get();
    const nick = nickOf(snapshot);
    await removeAccount(uid);
    if (conf.banned.includes(uid)) await write({ banned: conf.banned.filter((one) => one !== uid) });
    await drop(banRef(uid));
    await note(by, { what: "remove", uid, nick });
    return { removed: true, nick };
  }

  async function bot(by, { set }) {
    if (set === undefined) return { bot: (await config()).bot };
    await write({ bot: set });
    await note(by, { what: "bot", bot: set });
    return { bot: (await config(Date.now() + admin.CONFIG_CACHE_MS)).bot };
  }

  // ---- The storage of the admin's own laboratory ----

  // A card made by the rules of the game itself (lib/lab-engine.js, assemble), so its hidden working time is right too.
  function mintCard({ chip, percents }, nowMs) {
    const bench = lab.newLab(nowMs, randomInt);
    const parts = {};
    rules.MACHINES.forEach((type, index) => { parts[type] = percents[index] * 4; lab.addPart(bench, type, parts[type]); });
    bench.chips[chip] = 1;
    const done = lab.applyLabAction({ lab: bench, state: engine.newState(nowMs) }, { type: "assemble", payload: { chip, parts }, opId: "admin-" + newId() }, { nowMs, randomInt, newId });
    return done.saved[0];
  }

  /*
   * Fills the storage and the vault of the admin's own laboratory up to admin.STOCK, so the bot always has something to
   * sell. Nothing is taken from anybody: these parts, cards and hryvnias are made here, and the owner knows it (the
   * admin account is out of the Podium and out of the Bitc rate, scripts/admin-account.js).
   */
  async function restock(by) {
    const labRef = labs().labRef(by);
    const [stored, cards] = await Promise.all([labRef.get(), labs().cardsRef(by).get()]);
    if (!stored.exists) fail("failed-precondition", "В адміністратора ще немає лабораторії.");
    const value = lab.normalizeLab(stored.data());
    const plan = admin.stockPlan(value, cards.docs.map((doc) => ({ ...doc.data(), id: doc.id })));
    const nowMs = Date.now();
    const fresh = plan.cards.map((card) => mintCard(card, nowMs));
    const parts = {};
    Object.entries(plan.parts).forEach(([type, byQ]) => {
      Object.entries(byQ).forEach(([q, want]) => { parts[type] = { ...parts[type], [q]: Math.max(want, Number(value.parts[type][q]) || 0) }; });
    });
    const batch = db.batch();
    batch.set(labRef, {
      ...(plan.uah > 0 ? { vault: { ...value.vault, uah: engine.roundCash(value.vault.uah + plan.uah) } } : {}),
      ...(Object.keys(parts).length ? { parts } : {}),
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
    fresh.forEach((card) => batch.set(labs().cardsRef(by).doc(card.id), card));
    await batch.commit();
    await note(by, { what: "restock", uah: plan.uah, cards: fresh.length, parts: Object.keys(parts).length });
    return { uah: plan.uah, cards: fresh.length, parts: Object.keys(parts).length };
  }

  // ---- The market maker ----

  /*
   * One tick: what the boards lack is put there by the admin account, through the player path. `as` is the admin whose
   * laboratory trades; the scheduled job takes the first admin of the configuration.
   * Returns { on, ran: [what was done], failed: [why not] }: a step that the game refuses (no money, no room, the thing
   * is gone) stops that step only, never the tick.
   */
  async function tick(as) {
    const conf = await config();
    if (!conf.bot.on) return { on: false, ran: [], failed: [] };
    if (!admin.isAdmin(conf, as)) fail("permission-denied", "Ботом торгує лише адміністратор.");
    const [stored, cards, board, coins, everybody] = await Promise.all([
      labs().labRef(as).get(), labs().cardsRef(as).get(), labs().boardRef().get(), labs().coinsRef().get(),
      db.collection("players").get()
    ]);
    if (!stored.exists) return { on: true, ran: [], failed: ["В адміністратора ще немає лабораторії."] };
    const plan = admin.botPlan({
      board: labs().boardOf(board),
      coins: labs().coinsOf(coins),
      lab: lab.normalizeLab(stored.data()),
      cards: cards.docs.map((doc) => ({ ...doc.data(), id: doc.id })),
      uid: as,
      bot: conf.bot,
      nowMs: Date.now(),
      // No trader of the bot borrows the nickname of a real player.
      taken: new Set(everybody.docs.map((doc) => String(doc.data().playerName || "").toLowerCase()))
    });
    const ran = [], failed = [];
    for (const step of plan) {
      try {
        await labAction(as, { type: step.type, payload: step.payload, opId: "bot-" + newId() }, step.as);
        ran.push({ ...step.payload, as: step.as });
      } catch (error) {
        failed.push(`${step.payload.do}: ${(error && error.message) || errorCode(error) || "?"}`);
      }
    }
    if (ran.length || failed.length) await note(as, { what: "tick", ran: ran.length, failed: failed.length });
    return { on: true, ran, failed };
  }

  // The coins the market maker issues itself (lib/coin-bot.js), with settings and a switch of their own.
  const coinBot = coinBotService.createService(db, FieldValue, { labs, labAction, config, write, note, restock });

  // One request of the console.
  async function act(uid, data) {
    await checkAdmin(uid);
    const request = admin.checkRequest(data && data.payload);
    if (coinBot.handles(request.do)) return coinBot.act(uid, request);
    switch (request.do) {
      case "overview": return { overview: await overview(uid), log: await logLines() };
      case "players": return { players: await players() };
      case "player": return { player: await player(request.uid) };
      case "ban": return { result: await ban(uid, request, true), players: await players() };
      case "unban": return { result: await ban(uid, request, false), players: await players() };
      case "grant": return { result: await role(uid, request, true), players: await players() };
      case "revoke": return { result: await role(uid, request, false), players: await players() };
      case "impersonate": return { result: await impersonate(uid, request) };
      case "remove": return { result: await remove(uid, request), players: await players() };
      case "give": return { result: await give(uid, request), players: await players() };
      case "treasury": return { treasury: await treasuryView() };
      case "bot": return { result: await bot(uid, request), overview: await overview(uid) };
      case "restock": return { result: await restock(uid) };
      case "tick": return { result: await tick(uid), overview: await overview(uid) };
      default: return fail("invalid-argument", "Невідома дія.");
    }
  }

  return { config, forget, banned, checkPlayer, checkAdmin, act, tick, coinTick: coinBot.tick, players, overview, treasuryView };
}

function serviceFor(db, FieldValue, wires) {
  if (!services.has(db)) services.set(db, createService(db, FieldValue, wires));
  return services.get(db);
}

module.exports = { createService, serviceFor, LOG, MAX_LOG };
