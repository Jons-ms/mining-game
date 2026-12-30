"use strict";
/*
 * The Firestore side of the coins of the market maker (pure rules: lib/coin-bot.js). Made by lib/admin-service.js, which has already
 * checked that the caller is an administrator.
 *
 *  - One account trades, whoever of the administrators presses the button (`trader`): otherwise two consoles would keep two sets of coins.
 *  - Every change is one transaction over two documents, the coins (labCoins/main) and the laboratory of the trader, whose vault
 *    pays. Of the laboratory only the hryvnias change and it is not settled, as when an admin gives money (admin-service.js, give).
 *  - Closing a batch in time goes the ordinary way, labAction. Before its time, and with a deletion, it is done here, and the holders
 *    are paid in the same transaction.
 */
const crypto = require("node:crypto");
const engine = require("./engine.js");
const admin = require("./admin.js");
const lab = require("./lab-engine.js");
const coins = require("./lab-coins.js");
const coinBot = require("./coin-bot.js");
const treasury = require("./treasury.js");
const treasuryStore = require("./treasury-store.js");
const { dayKey } = require("./transfers.js");
const { errorCode } = require("./errors.js");

const fail = (code, message) => { throw new engine.GameError(code, message); };
const randomInt = (min, max) => crypto.randomInt(min, max);

function createService(db, FieldValue, { labs, labAction, config, write, note, restock }) {
  const has = (key) => Object.prototype.hasOwnProperty.call(coinBot.REQUESTS, key);
  const boardNow = async () => labs().coinsOf(await labs().coinsRef().get());

  // The account whose laboratory pays and sells: the one that has coins of the bot already, or the first with a laboratory.
  async function trader(board) {
    const { admins } = await config();
    const known = admins.find((uid) => coinBot.mineOf(board, uid).length > 0);
    if (known) return known;
    for (const uid of admins) if ((await labs().labRef(uid).get()).exists) return uid;
    return null;
  }
  const needTrader = async (board) => (await trader(board)) || fail("failed-precondition", "У жодного адміністратора ще немає лабораторії, а бот торгує з неї.");

  // The names of the players, so that no trader of the bot borrows one.
  async function signer() {
    const players = await db.collection("players").get();
    const taken = new Set(players.docs.map((doc) => String(doc.data().playerName || "").toLowerCase()));
    return (key) => admin.traderFor(key, taken);
  }

  // `change(board, { purse, at, sink })` in one transaction, with what it brings to other players (coins.giftsOf). Nothing is written when it says there is nothing to write.
  async function change(uid, work, isIdle = () => false) {
    return db.runTransaction(async (transaction) => {
      const [stored, drawn] = await Promise.all([labs().labRef(uid), labs().coinsRef()].map((ref) => transaction.get(ref)));
      if (!stored.exists) fail("failed-precondition", "В адміністратора ще немає лабораторії.");
      const board = labs().coinsOf(drawn), before = lab.normalizeLab(stored.data()).vault.uah, purse = { uah: before };
      const at = Date.now(), sink = treasury.newSink(); // inside the transaction: Firestore may run it again
      const result = work(board, { purse, at, sink });
      if (isIdle(result)) return result;
      const shares = await labs().readShares(transaction, coins.giftsOf(board, uid));
      labs().storeCoins(transaction, board);
      labs().writeShares(transaction, shares);
      treasuryStore.storeFor(db, FieldValue).add(transaction, sink, at);
      if (purse.uah !== before) transaction.set(labs().labRef(uid), { vault: { uah: purse.uah }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return result;
    });
  }

  async function view() {
    const [board, conf] = await Promise.all([boardNow(), config()]), uid = await trader(board), settings = conf.coinBot;
    const [player, stored] = uid ? await Promise.all([db.collection("players").doc(uid).get(), labs().labRef(uid).get()]) : [];
    return {
      now: Date.now(), settings, limits: coinBot.LIMITS,
      account: uid && stored.exists ? { nick: String((player.exists && player.data().playerName) || "").slice(0, 20), uah: lab.normalizeLab(stored.data()).vault.uah } : null,
      coins: uid ? coinBot.publicCoins(board, uid) : [],
      next: uid ? coinBot.nextLaunch(board, uid, settings) : null,
      // The rest of the market, so the admin sees whether there is anything else to buy.
      others: Object.values(board.coins).filter((coin) => coin.left > 0 && !coin.bot).length
    };
  }

  const closeOne = (uid, coin) => labAction(uid, { type: "coins", payload: { do: "close", id: coin.drawn }, opId: "bot-" + crypto.randomBytes(9).toString("base64url") }, coin.as);

  // One step: what is over is closed, the reserves grow, a new coin comes out when it is time. By the schedule and by the button.
  async function tick() {
    const { coinBot: settings } = await config();
    if (!settings.on) return { on: false, ran: [], failed: [] };
    const board = await boardNow(), uid = await needTrader(board), ran = [], failed = [];
    for (const coin of coinBot.toClose(board, uid, Date.now())) {
      try {
        await closeOne(uid, coin);
        ran.push({ what: "close", tick: coin.tick });
      } catch (error) {
        failed.push(`${coin.tick}: ${(error && error.message) || errorCode(error) || "?"}`);
      }
    }
    // The names are read only when a coin may come out: the players are a whole collection.
    const next = coinBot.nextLaunch(await boardNow(), uid, settings);
    const traderFor = !next.why && next.at <= Date.now() ? await signer() : (key) => admin.traderFor(key);
    const done = await change(uid, (fresh, context) => coinBot.step(fresh, uid, settings, { ...context, randomInt, dayKey, traderFor }), (result) => !result.ran.length);
    ran.push(...done.ran);
    failed.push(...done.failed);
    // The growth alone is every three hours: it would push everything else out of the log.
    if (failed.length || ran.some((one) => one.what !== "grow" && one.what !== "price")) await note(uid, { what: "coinTick", done: ran.map((one) => `${one.what} ${one.tick}`).join(", "), ...(failed.length ? { failed: failed.join("; ") } : {}) });
    return { on: true, ran, failed };
  }

  const ACTS = {
    async coinBot(by, { set }) {
      if (set === undefined) return null;
      await write({ coinBot: set });
      await note(by, { what: "coinBot", ...set });
      return { saved: true };
    },
    coinIdea: async () => ({ idea: coinBot.idea(await boardNow(), randomInt) }),
    coinTick: () => tick(),
    async coinRefill() { return restock(await needTrader(await boardNow())); },
    async coinCreate(by, request) {
      const uid = await needTrader(await boardNow()), { do: _, ...coin } = request, traderFor = await signer();
      const made = await change(uid, (board, context) => coinBot.launch(board, uid, coin, { ...context, as: traderFor(coin.tick) }));
      await note(by, { what: "coinCreate", tick: made.tick, n: made.issued });
      return { tick: made.tick };
    },
    async coinAgain(by, request) {
      const { do: _, ...batch } = request, uid = await needTrader(await boardNow());
      const made = await change(uid, (board, context) => coinBot.launch(board, uid, batch, context));
      await note(by, { what: "coinAgain", tick: made.tick, n: made.issued });
      return { tick: made.tick };
    },
    async coinPrice(by, { id, price }) {
      const made = await change(await needTrader(await boardNow()), (board) => coinBot.price(board, id, price));
      await note(by, { what: "coinPrice", tick: made.tick, price });
      return { tick: made.tick };
    },
    async coinBoost(by, { id, sum }) {
      const made = await change(await needTrader(await boardNow()), (board, context) => coinBot.boost(board, id, sum, context));
      await note(by, { what: "coinBoost", tick: made.tick, sum });
      return { tick: made.tick };
    },
    async coinClose(by, { id }) {
      const board = await boardNow(), uid = await needTrader(board), coin = coinBot.mineOf(board, uid).find((one) => one.id === id) || fail("not-found", "Такої монети бота немає.");
      await closeOne(uid, coin);
      await note(by, { what: "coinClose", tick: coin.tick });
      return { tick: coin.tick };
    },
    async coinForceClose(by, { id }) {
      const made = await change(await needTrader(await boardNow()), (board, context) => coinBot.forceClose(board, id, context));
      await note(by, { what: "coinForceClose", tick: made.tick });
      return { tick: made.tick };
    },
    async coinDelete(by, { id }) {
      const made = await change(await needTrader(await boardNow()), (board, context) => coinBot.remove(board, id, context));
      await note(by, { what: "coinDelete", tick: made.tick });
      return { tick: made.tick };
    }
  };

  // One request of the console: { result, coinBot: what the console shows now }. An idea changes nothing, so it brings nothing else.
  async function act(by, request) {
    const result = await ACTS[request.do](by, request);
    return request.do === "coinIdea" ? { result } : { result, coinBot: await view() };
  }

  return { handles: has, act, tick, view };
}

module.exports = { createService };
