"use strict";

/*
 * The rate screen (kurs/): an old phone on a stand shows the rates of all the currencies of the game and never sleeps.
 * It only reads, exactly what the game itself reads, and sends no heartbeat, so it does not count as a player in the game.
 *  - CRYP and Blue: market/rates, live (a step every 10 s while somebody plays, every 5 min otherwise, hourly at night).
 *  - Bitc: the chart points marketHistory/hb-<hour>, written by the server every 5 min. The game gets a fresher number
 *    with its heartbeats; this page must not send them.
 *  - The players' own coins: labAction "coinsLook", a look without writes, only for an account that has a laboratory.
 * Described in docs/KURS.md.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else api.start(root);
})(typeof window !== "undefined" ? window : globalThis, function () {
  const HOUR_MS = 3600000;
  const DAY_MS = 86400000;
  const COINS_EVERY_MS = 120000;
  const COINS_REFUSED_MS = 600000; // no laboratory: ask again rarely
  const RETRY_MS = 30000;
  const COINS_ON_PAGE = 4;
  const PAGE_MS = 8000;
  const TOOLS_MS = 6000;
  const CURRENCIES = [["cryp", "CRYP"], ["blue", "Blue"], ["bitc", "Bitc"]];

  // The same login as in game.js (nicknameToLogin); tests/kurs.test.js compares the two.
  const NICK_ALPHABET = "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя'abcdefghijklmnopqrstuvwxyz0123456789_-";
  function nicknameToLogin(name) {
    const lower = String(name).trim().replace(/[’ʼ`´]/g, "'").toLowerCase();
    if (/^[a-z0-9_-]+$/.test(lower)) return lower;
    const places = Array.from(lower).map((ch) => NICK_ALPHABET.indexOf(ch));
    return places.length && !places.includes(-1) ? "u." + places.map((n) => n.toString(36).padStart(2, "0")).join("") : null;
  }

  const money = (value) => {
    const [whole, cents] = Number(value).toFixed(2).split(".");
    return whole.replace(/\B(?=(\d{3})+$)/g, "\u00a0") + "," + cents + "\u00a0₴";
  };
  const percent = (value) => {
    const text = Math.abs(value).toFixed(1);
    return (text === "0.0" ? "" : value > 0 ? "+" : "−") + text.replace(".", ",") + "%";
  };

  // The last 24 hours of a Map(time -> price), with the live rate at the end.
  function lastDay(points, live, now) {
    const list = [...points].filter(([t]) => t >= now - DAY_MS && t <= now && !(live && t >= live.at))
      .map(([t, v]) => ({ t, v })).sort((a, b) => a.t - b.t);
    if (live) list.push({ t: Math.min(now, live.at), v: live.price });
    return list;
  }

  function change(series) {
    return series.length > 1 ? (series[series.length - 1].v / series[0].v - 1) * 100 : null;
  }

  // An SVG path in a 100 x 100 box; the full width is 24 hours.
  function linePath(series, now) {
    if (series.length < 2) return "";
    const values = series.map((point) => point.v), low = Math.min(...values), span = Math.max(...values) - low;
    const y = (value) => (span > 0 ? 96 - (value - low) / span * 92 : 50);
    const steps = series.map(({ t, v }) => ((t - now + DAY_MS) / DAY_MS * 100).toFixed(2) + " " + y(v).toFixed(2));
    return "M" + steps.join("L") + "L100 " + y(values[values.length - 1]).toFixed(2);
  }

  // The coins on sale now: the price is the reserve per coin, as on the market of the laboratory.
  function coinList(board) {
    return ((board && board.coins) || []).filter((coin) => coin.left > 0)
      .map((coin) => ({ name: String(coin.tick || coin.name), price: coin.reserve / coin.left }))
      .sort((a, b) => b.price - a.price);
  }

  function start(window) {
    const document = window.document, navigator = window.navigator;
    const $ = (id) => document.getElementById(id);
    const fire = window.crypFirebase;
    const make = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    /* ---- the rates ---- */
    const live = {}; // currency -> { price, at }
    const history = { cryp: new Map(), blue: new Map(), bitc: new Map() };
    const rows = {};
    let offline = false;
    CURRENCIES.forEach(([id, name]) => {
      const row = make("article", "rate " + id), title = make("div", "name");
      title.append(make("i", "sign"), make("span", "", name));
      const price = make("div", "price", "—"), delta = make("div", "change");
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      svg.setAttribute("class", "line");
      svg.setAttribute("viewBox", "0 0 100 100");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("aria-hidden", "true");
      svg.append(path);
      row.append(title, delta, price, svg);
      $("rates").append(row);
      rows[id] = { price, delta, path };
    });

    function render() {
      const now = Date.now();
      CURRENCIES.forEach(([id]) => {
        const { price, delta, path } = rows[id];
        if (live[id]) price.textContent = money(live[id].price);
        const series = lastDay(history[id], live[id], now), moved = change(series);
        delta.textContent = moved === null ? "" : percent(moved) + " за добу";
        delta.className = "change" + (moved >= 0.05 ? " up" : moved <= -0.05 ? " down" : "");
        path.setAttribute("d", linePath(series, now));
      });
      const time = (ms) => new Date(ms).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" });
      $("clock").textContent = time(now);
      const at = live.cryp && live.cryp.at;
      const lost = offline || navigator.onLine === false;
      $("status").textContent = lost ? "Немає зв'язку" + (at ? ", курс на " + time(at) : "") : at ? "Курс на " + time(at) : "Завантаження…";
      $("status").parentNode.classList.toggle("offline", lost);
    }

    function setLive(id, price, at) {
      if (!(price > 0) || (live[id] && at < live[id].at)) return;
      live[id] = { price, at };
    }

    /* ---- the subscriptions: one document of the rates and the current chart documents ---- */
    let closers = [];
    let key = "";
    let session = 0;

    function stop() {
      session += 1;
      closers.forEach((close) => close());
      closers = [];
      key = "";
    }

    function subscribe() {
      const now = Date.now(), hour = Math.floor(now / HOUR_MS), day = Math.floor(now / DAY_MS);
      if (key === hour + "/" + day) return;
      stop();
      key = hour + "/" + day;
      const mine = session;
      const lost = (error) => {
        if (mine !== session) return;
        console.warn("Курси:", error);
        offline = true;
        stop();
        const waiting = session;
        window.setTimeout(() => { if (waiting === session && fire.auth.currentUser) subscribe(); }, RETRY_MS);
        render();
      };
      const watch = (collection, id, use) => closers.push(fire.db.collection(collection).doc(id)
        .onSnapshot({ includeMetadataChanges: collection === "market" }, (snapshot) => {
          if (mine !== session) return;
          if (collection === "market") offline = snapshot.metadata.fromCache;
          if (snapshot.exists) use(snapshot.data());
          render();
        }, lost));
      const keep = (id, points) => points.forEach(({ t, v }) => history[id].set(t, v));
      const pair = (data) => ["cryp", "blue"].forEach((id) => keep(id, window.CrypMarketHistory.parseCombinedDocument("coarse", data, id)));
      const bitc = (kind) => (data) => {
        const points = window.CrypBitcChart.parseDocument(kind, data);
        if (kind === "coarse") keep("bitc", points);
        const last = points[points.length - 1];
        if (last) setLive("bitc", last.v, last.t);
      };
      watch("market", "rates", (data) => ["cryp", "blue"].forEach((id) => {
        if (data[id]) setLive(id, Number(data[id].price), Number(data[id].lastPriceAt) || Date.now());
      }));
      Object.values(history).forEach((points) => points.forEach((_, t) => { if (t < now - DAY_MS) points.delete(t); }));
      [day - 1, day].forEach((n) => { watch("marketHistory", "d2-" + n, pair); watch("marketHistory", "db-" + n, bitc("coarse")); });
      [hour - 1, hour].forEach((n) => watch("marketHistory", "hb-" + n, bitc("fine")));
    }

    /* ---- the players' own coins ---- */
    let coins = [];
    let coinsRev = null;
    let coinsNext = 0;
    let coinsPage = 0;

    function renderCoins() {
      const pages = Math.ceil(coins.length / COINS_ON_PAGE);
      coinsPage = pages ? coinsPage % pages : 0;
      $("coins").hidden = !pages;
      $("coins").replaceChildren(...coins.slice(coinsPage * COINS_ON_PAGE, (coinsPage + 1) * COINS_ON_PAGE).map((coin) => {
        const node = make("div", "coin");
        node.append(make("span", "", coin.name), make("b", "", money(coin.price)));
        return node;
      }));
    }

    async function lookAtCoins() {
      const now = Date.now(), user = fire.auth.currentUser;
      if (!user || document.hidden || now < coinsNext) return;
      coinsNext = now + COINS_EVERY_MS;
      try {
        const { data } = await fire.functions.httpsCallable("labAction")({ type: "coinsLook", payload: { rev: coinsRev } });
        if (fire.auth.currentUser !== user || !data.lab || !data.lab.coins) return;
        coinsRev = data.lab.coins.rev;
        coins = coinList(data.lab.coins);
        renderCoins();
      } catch (error) {
        if (/permission-denied|failed-precondition/.test(error.code)) coinsNext = now + COINS_REFUSED_MS;
      }
    }

    /* ---- the screen stays on ---- */
    let lock = null;
    let asking = false;
    async function stayAwake() {
      if (document.hidden || asking || (lock && !lock.released) || !fire.auth.currentUser) return;
      asking = true;
      try {
        lock = await navigator.wakeLock.request("screen");
        $("warning").hidden = true;
      } catch (error) {
        $("warning").textContent = navigator.wakeLock
          ? "Телефон не дає тримати екран увімкненим. Постав його на зарядку й вимкни енергозбереження."
          : "Цей браузер не вміє тримати екран увімкненим. Онови Chrome.";
        $("warning").hidden = false;
      }
      asking = false;
    }

    // Once a night the installed app opens itself anew, to pick up a new version. Not in a tab: there it would leave the full screen.
    const openedAt = Date.now();
    async function renew() {
      const now = Date.now();
      if (now - openedAt < 12 * HOUR_MS || new Date(now).getHours() !== 4) return;
      if (!window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches || document.fullscreenElement) return;
      try {
        if ((await window.fetch("./", { cache: "no-store" })).ok) window.location.reload();
      } catch (error) { /* no network: tomorrow */ }
    }

    /* ---- the buttons: a tap shows them for a few seconds ---- */
    let toolsTimer = 0;
    function showTools() {
      if ($("board").hidden) return;
      $("full").hidden = Boolean(document.fullscreenElement) || window.matchMedia("(display-mode: fullscreen)").matches;
      $("tools").hidden = false;
      window.clearTimeout(toolsTimer);
      toolsTimer = window.setTimeout(() => { $("tools").hidden = true; }, TOOLS_MS);
    }
    document.addEventListener("click", () => { showTools(); stayAwake(); });
    $("full").addEventListener("click", () => document.documentElement.requestFullscreen().then(showTools).catch(() => {}));
    let installer = null;
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      installer = event;
      $("install").hidden = false;
      showTools();
    });
    $("install").addEventListener("click", () => { if (installer) installer.prompt(); installer = null; $("install").hidden = true; });
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("../sw.js").catch(() => { /* works without it */ }); // the game's own worker and scope
    }

    /* ---- the account ---- */
    const say = (text) => { $("loginMessage").textContent = text; };
    if (!fire || !fire.ready) {
      $("login").hidden = false;
      $("enter").disabled = $("google").disabled = true;
      say("Немає зв'язку з грою. Спробую ще раз за пів хвилини.");
      window.setTimeout(() => window.location.reload(), RETRY_MS);
      return;
    }
    async function enter(work) {
      say("Входимо…");
      $("enter").disabled = $("google").disabled = true;
      try {
        await work();
        say("");
      } catch (error) {
        say(/network/.test(error.code) ? "Немає зв'язку. Перевір інтернет."
          : /too-many/.test(error.code) ? "Забагато спроб. Зачекай кілька хвилин."
          : /popup/.test(error.code) ? "Вікно Google закрилося. Спробуй ще раз."
          : /credential|password|user|email/.test(error.code) ? "Неправильний нікнейм або пароль."
          : "Не вдалося увійти (" + (error.code || "помилка") + ").");
      }
      $("enter").disabled = $("google").disabled = false;
    }
    $("login").addEventListener("submit", (event) => {
      event.preventDefault();
      const login = nicknameToLogin($("nick").value);
      if (!login) return say("Неправильний нікнейм або пароль.");
      enter(() => fire.auth.signInWithEmailAndPassword(login + "@players.cryp-togame.firebaseapp.com", $("password").value));
    });
    $("google").addEventListener("click", () => enter(() => fire.auth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider())));
    $("leave").addEventListener("click", () => { if (window.confirm("Вийти з акаунта на цьому телефоні?")) fire.auth.signOut(); });

    fire.auth.onAuthStateChanged((user) => {
      stop();
      $("login").hidden = Boolean(user);
      $("board").hidden = !user;
      $("password").value = "";
      coins = [];
      coinsRev = null;
      coinsNext = 0;
      renderCoins();
      if (!user) {
        $("tools").hidden = true;
        if (lock) lock.release();
        return;
      }
      subscribe();
      lookAtCoins();
      stayAwake();
      render();
      showTools();
    });

    document.addEventListener("visibilitychange", stayAwake);
    window.addEventListener("online", render);
    window.addEventListener("offline", render);
    window.setInterval(() => { coinsPage += 1; renderCoins(); }, PAGE_MS);
    window.setInterval(() => {
      if (!fire.auth.currentUser) return;
      if (key) subscribe();
      render();
      lookAtCoins();
      stayAwake();
      renew();
      // The picture moves by a few pixels every minute, so a screen that is always on does not burn in.
      const minute = Math.floor(Date.now() / 60000);
      $("board").style.transform = "translate(" + (minute % 7 - 3) * 2 + "px," + (Math.floor(minute / 7) % 5 - 2) * 2 + "px)";
    }, 10000);
  }

  return { start, nicknameToLogin, money, percent, lastDay, change, linePath, coinList };
});
