(function (root) {
  "use strict";
  /*
   * The market of the players' own coins: floor «Ринок монет» of the laboratory. lab.js makes one with create() when the server sends
   * `lab.coins`; without it the floor stays dark, as before.
   * It is the quiet floor (the owner's wish of 26.12.2026): one window over the city and four places, each with one meaning.
   *  - what the window shows goes by the clock in Kyiv, the same for everybody: morning, day, evening, night (TIMES);
   *  - world(): a coin of the market on the stand, the coins the player has bought over the table, a lamp for every coin the player creates;
   *  - panel(room): one menu with four tabs: the market, the exchange, my coins, create. One screen asks one thing, the rest is under «Докладніше».
   * `market` comes from the server (lab.coins; functions/lib/lab-coins.js, publicBoard): { rev, coins, offers }, with the Fund and the news of the
   * laboratory (lab.fund, lab.fundDay, lab.coinNews). A coin: { id, code (the first four digits of its cards in the vault), name, tick, nick, mine, design, batch, openedAt, start, issued, left,
   * reserve, last, perDay, hist: [[at, price]], hold: { n, cost }, and for the creator: share, rest, earned, closing: { sold, mine, out, rest } }.
   * An offer: { id, coin, nick, mine, n, price }. A coin of the player has the id it has in lab.design ("c3"), a coin of another player one of
   * its own. A drawn coin without a chip (lab.design) is here too, as a draft: its page shows the way to go.
   * The Bitc the players have sold on the exchange stand first in the list: lab.bitcMarket = { rate, ask, stock, most, sell } (functions/lib/bitc-market.js,
   * offerOf); without it (an older server) they are not shown. Their page is the view "bitc".
   * The exchange (on the sofa) has the rates of everything: CRYP, Blue and Bitc (host.rates(), host.history(): the last 24 hours) and the coins
   * of the players (the price of the reserve). The first three are sold here out of the vault: the view "x:cryp". An older server (no `sell`)
   * shows the rates and sells nothing.
   * All the money goes through the vault. What is only shown here is decided by the server.
   */
  const N = root.CrypLabNumbers;
  const { Painter, Sheet, METALS, skinHtml, lineCss } = root.CrypLabPaint;
  const FLOOR = 0, LEFT = 32, TOP = 33, DAY = 24 * N.HOUR_MS;
  const PEACH = "#FFC59A", SKY = "#9BD8FF", LILAC = "#C9A8FF", MINT = "#7BEFA6";
  const FEE = 0.03, REST_FEE = 0.15, CLOSE_DAYS = 30, SLOTS = 5; // SLOTS: coins of one player on the market at a time
  const BITC = "bitc", SLIP = 0.01; // SLIP: how much the rate may rise between the look and the purchase
  const MONEY = { cryp: ["CRYP", "#FF7ABC"], blue: ["Blue", "#37E6FF"], bitc: ["Bitc", "#FFAD3D"] }; // what the exchange buys
  const SALE_SLIP = 0.1, SALE_DEBT_FEE = 0.2, HISTORY_MS = 5 * 60000; // CRYP moves by 2.5-4.5 % every 10 s, so a sale allows more than a purchase
  // The places of the hall: [name, colour, what the camera looks at, from, to (native pixels), icon]
  const ROOMS = {
    rates: ["Ринок", PEACH, 640, 600, 736, "M12 3a9 9 0 100 18 9 9 0 000-18M12 8v8M9 10h4"],
    trade: ["Біржа", MINT, 546, 490, 602, "M3 17l6-6 4 4 8-9M15 6h6v6"],
    purse: ["Мої монети", SKY, 330, 262, 398, "M3 8h18v12H3zM8 8V4h8v4M3 13h18"],
    issue: ["Створити", LILAC, 100, 0, 202, "M12 5v14M5 12h14"]
  };
  const LAMPS = [20, 60, 100, 140, 180], PLACES = [330, 294, 366]; // the middles of the lamps; of the coins over the table
  const SPIN = 24; // steps of one turn of a coin
  // What is outside the window, from this hour in Kyiv on. The pictures: docs/lab/mockups/market/market.py
  const TIMES = [[6, "morning"], [11, "day"], [17, "evening"], [22, "night"]], FADE_MS = 8000;
  const kyivHour = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Kiev", hour: "2-digit", hourCycle: "h23" });
  const timeOf = (ms) => { const hour = Number(kyivHour.format(new Date(ms))); return (TIMES.filter(([from]) => hour >= from).pop() || TIMES[TIMES.length - 1])[1]; };
  const roomOf = (time) => `assets/lab/market-room${time === "evening" ? "" : "-" + time}.png?v=2`;
  const LOOK_MS = 60000, WATCH_MS = 120000, OLD_MS = 2 * DAY; // how often the market is asked for; older news are not told on a new device
  // The inside of a lamp, 38 x 98 screen pixels: it gets wider towards its foot.
  const GLASS = "polygon(8px 0, 30px 0, 30px 14px, 32px 14px, 32px 32px, 34px 32px, 34px 50px, 36px 50px, 36px 68px, 38px 68px, 38px 98px, 0 98px, 0 68px, 2px 68px, 2px 50px, 4px 50px, 4px 32px, 6px 32px, 6px 14px, 8px 14px)";

  const down = (value) => Math.floor(value * 100 + 1e-6) / 100;
  const priceOf = (coin) => (coin.left > 0 ? coin.reserve / coin.left : coin.last || 0);
  const returnOf = (coin, n) => { const gross = n >= coin.left ? coin.reserve : down(n * priceOf(coin)), fee = N.round(gross * FEE, 2); return { gross, fee, get: N.round(gross - fee, 2) }; };
  // What a coin gets for the reserve in 30 days from `share` % of the Fund: the same part of what is there now and of what comes every day.
  const behind = ({ fund, fundDay }, share) => (fund + fundDay * 30) * share / 100;
  // The shares that suit the price: with the smallest of them whoever buys at this price and gives the coin back in 30 days has lost nothing,
  // with the others the buyer has earned 20 % and 40 % (a deposit gives 35 %). `have`: what the reserve has without the Fund.
  // [{ gain: %, share: % or null when the free part of the Fund is not enough, real: % }]
  const GAINS = [0, 20, 40];
  function sharesFor(fund, { price, n, have = 0, free = 100 }) {
    const whole = behind(fund, 100);
    return GAINS.map((gain) => {
      const lacks = price * n * (1 + gain / 100) / (1 - FEE) - have;
      const share = lacks <= 0 ? 0 : whole > 0 ? Math.ceil(lacks / whole * 100 - 1e-9) : Infinity;
      // Whole percents give a little more than was asked for: `real` is what the buyer will truly have.
      return { gain, share: share <= free ? share : null, real: Math.round(((have + whole * share / 100) / n * (1 - FEE) / price - 1) * 100) }; });
  }
  // The dearest price at which the free part of the Fund still gives the buyer `gain` %.
  const priceFor = (fund, { n, have = 0, free = 100, gain = 40 }) => (have + behind(fund, free)) * (1 - FEE) / (1 + gain / 100) / n;
  const plain = (value) => String(value).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
  const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"></path></svg>`;

  const things = () => Object.fromEntries(Object.entries(ROOMS).map(([id, [name, colour, x, from, to]]) => ["m_" + id, [name, LEFT + x * 2, FLOOR, colour, [LEFT + from * 2, 176, (to - from) * 2, 204]]]));

  function create(host) {
    const { uah, num, row, text, warn, none, count } = host.kit;
    let market = null, s = null, show = null, hits = 0; // `show`: the batch that has just been issued or closed
    const faces = new Map(), painters = new Map(), read = new Set(host.readNews() || []);
    let known = Boolean(host.readNews());
    let outside = null, next = null, before = null; // the time of the day in the window; { time, ready }: the one that comes; { time, at }: the one that fades away
    const fresh = (room = "rates") => ({ room, view: null, step: null, how: "now", more: false, n: "", price: "", batch: null, share: null }); // `batch`: how many coins go out, null: all of them
    let past = {}, pastAt = 0; // the rates of the last 24 hours: { cryp: [[at, price]], ... }
    s = fresh();
    const now = () => host.now() + (market.skew || 0);

    function adopt(next, { fund, fundDay = 0, coinNews = [], bitcMarket = null }) {
      market = { ...next, fund, fundDay, news: coinNews, bitc: bitcMarket };
      if (!known) markRead(coinNews.filter((one) => one.at < host.now() - OLD_MS).map((one) => one.id));
      known = true;
      if (s.view && !soldNow() && !(s.view === BITC ? market.bitc : coinNow())) s = { ...s, view: null, step: null };
    }
    function markRead(ids) { ids.forEach((id) => read.add(id)); host.keepNews(market.news.map((one) => one.id).filter((id) => read.has(id))); }
    // When the market should be looked at again, in ms since the last look; null: there is no need.
    const every = () => (host.open() ? LOOK_MS : market.offers.some((one) => one.mine) ? WATCH_MS : null);
    // The coins the player has drawn but has no chip for yet.
    const drafts = () => (host.design().coins || []).filter((one) => !one.issued && !market.coins.some((coin) => coin.id === one.id) && (String(one.name).trim() || String(one.tick).trim()))
      .map(({ id, name, tick, ...look }) => ({ id, name: name || "Без назви", tick: tick || "?", design: look, nick: host.nick(), mine: true, draft: true, batch: 0, left: 0, mined: 0, hist: [], hold: { n: 0, cost: 0 } }));
    const byId = (id) => market.coins.find((coin) => coin.id === id) || drafts().find((coin) => coin.id === id);
    const coinNow = () => byId(s.view) || null;
    const soldNow = () => (s.view && s.view.startsWith("x:") ? s.view.slice(2) : null); // what the exchange has open
    const open = () => market.coins.filter((coin) => coin.left > 0);
    const mine = () => market.coins.filter((coin) => coin.mine);
    // Those on the market first, then those that may go there; the lamps show the first five.
    const own = () => { const place = (coin) => (coin.left ? 0 : ready(coin) ? 1 : coin.draft ? 3 : 2); return mine().concat(drafts()).sort((a, b) => place(a) - place(b)); };
    const isFull = () => mine().filter((coin) => coin.left > 0).length >= SLOTS;
    const minedOf = (coin) => (coin.draft ? 0 : host.mined(coin.id)), ready = (coin) => Math.floor(minedOf(coin) + 1e-9);
    const held = () => open().filter((coin) => !coin.mine && coin.hold.n > 0).sort((a, b) => worthOf(b) - worthOf(a));
    const worthOf = (coin) => (coin.mine ? N.round(coin.hold.n * priceOf(coin), 2) : returnOf(coin, coin.hold.n).get); // what they bring at once
    const offersOf = (id) => market.offers.filter((one) => one.coin === id).map((one) => ({ ...one, ask: one.price })).sort((a, b) => a.ask - b.ask);
    const cheapest = (coin) => offersOf(coin.id).find((one) => !one.mine) || null;
    function basket(coin, n) {
      let rest = n, sum = 0;
      for (const one of offersOf(coin.id)) { if (one.mine || rest <= 0) continue; const k = Math.min(rest, one.n); sum += N.round(k * one.ask, 2); rest -= k; }
      return { n: n - rest, sum: N.round(sum, 2) };
    }
    const onSale = (coin) => offersOf(coin.id).reduce((sum, one) => sum + (one.mine ? 0 : one.n), 0);
    const dayOf = (coin) => Math.floor((now() - coin.openedAt) / DAY) + 1;
    const closesIn = (coin) => coin.openedAt + CLOSE_DAYS * DAY - now();
    // What a player gets for one coin at once.
    const net = (value) => down(value * (1 - FEE));
    // How much the reserve has grown in the last `days`: [percent, the days it is counted for].
    function growth(coin, days = 7) {
      const from = now() - days * DAY, old = coin.hist.filter(([at]) => at <= from).pop() || coin.hist[0];
      if (!old || !coin.left || !(old[1] > 0)) return [0, 0];
      return [(priceOf(coin) / old[1] - 1) * 100, Math.max(1, Math.min(days, Math.round((now() - old[0]) / DAY)))];
    }
    const soon = (coin, days) => priceOf(coin) + coin.perDay * days / coin.left; // if the Fund goes on like in the last week

    // ---- Pictures ----
    const url = (sheet) => { const node = document.createElement("canvas"); sheet.show(node); return node.toDataURL(); };
    function cached(key, make) { if (!faces.has(key)) { if (faces.size > 160) faces.delete(faces.keys().next().value); faces.set(key, make()); } return faces.get(key); }
    // The colours and the drawing its creator has made come with the coin; a draft still takes them from the design of the player.
    const painterOf = (coin) => { const key = coin.id + (coin.draft ? "?" : ""); if (!painters.has(key)) painters.set(key, new Painter(() => ({ paints: {}, metals: {}, drawings: {}, ...(coin.draft ? host.design() : coin.design.made) }), () => coin.nick)); return painters.get(key); };
    const small = (sheet) => {
      const out = new Sheet(32, 32), { d } = sheet;
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const sum = [0, 0, 0, 0];
        for (const i of [0, 1, 64, 65]) { const k = ((y * 2) * 64 + x * 2 + i) * 4, a = d[k + 3]; sum[0] += d[k] * a; sum[1] += d[k + 1] * a; sum[2] += d[k + 2] * a; sum[3] += a; }
        if (sum[3]) out.put(x, y, [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]], sum[3] / 1020);
      }
      return out;
    };
    const keyOf = (coin) => coin.id + (coin.draft ? JSON.stringify(coin.design) : ""); // a draft is still being drawn
    const face = (coin) => cached("face" + keyOf(coin), () => url(painterOf(coin).coinSheet({ ...coin.design, fx: "none" }, 1, 0, false)));
    const half = (coin) => cached("half" + keyOf(coin), () => url(small(painterOf(coin).coinSheet({ ...coin.design, fx: "none" }, 1, 0, false))));
    // One turn of the coin, SPIN pictures side by side.
    const spin = (coin) => cached("spin" + keyOf(coin), () => {
      const node = document.createElement("canvas"), g = node.getContext("2d"), one = document.createElement("canvas");
      node.width = 64 * SPIN; node.height = 64;
      for (let i = 0; i < SPIN; i++) { painterOf(coin).coinSheet({ ...coin.design, fx: coin.design.fx === "shine" ? "none" : coin.design.fx }, i * 3.2 / SPIN, i * 2 * Math.PI / SPIN, false).show(one); g.drawImage(one, i * 64, 0); }
      return node.toDataURL();
    });
    const toneOf = (coin) => { const { edge, made } = coin.design, tone = METALS[edge], own = ((made || (coin.draft && host.design()) || {}).metals || {})[edge]; return own ? own[1] : tone && tone[2] ? tone[2][1] : "#FFD95E"; };
    const picture = (coin) => `<img class="coin" alt="" src="${face(coin)}">`;
    // The cards in the vault: a card for every coin the player has ever bought, as its creator has drawn it. Until the pictures of the cards
    // have come nothing is kept.
    const kept = (key, make) => { if (!faces.has(key)) { const value = make(); if (!value) return ""; faces.set(key, value); } return faces.get(key); };
    function cards(numbers) {
      return market.coins.filter((coin) => !coin.mine && numbers[coin.id]).map((coin) => {
        const { scene, sky, frame, ink } = coin.design, painter = painterOf(coin), sheet = kept("skin" + [scene, sky, frame], () => { const drawn = painter.skin(coin.design); return drawn && url(drawn); });
        return { id: coin.id, code: coin.code, name: plain(coin.name), tick: plain(coin.tick), nick: plain(coin.nick), colour: toneOf(coin), tone: "ink-" + ink, skin: skinHtml(coin.design, sheet), line: sheet ? kept("line" + [scene, sky], () => lineCss(painter, coin.design)) : "#FFFFFF", worth: worthOf(coin), cost: coin.hold.cost };
      });
    }

    // ---- Words ----
    const money = (value) => (value >= 10000 ? num(value) + " ₴" : uah(value));
    const about = (value) => (value >= 100 ? num(Math.round(value)) + " ₴" : uah(value)); // a forecast needs no kopecks
    const coins = (n) => count(n, "монета", "монети", "монет").replace(/^\d+/, num(n));
    const signed = (value) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${num(Math.abs(value), Math.abs(value) < 10 ? 1 : 0)} %`;
    const daysOf = (n) => count(n, "день", "дні", "днів");
    function sayNews({ kind, n, tick, sum, nicks }) {
      const what = `${num(n)} ${plain(tick)}`;
      return kind === "sold" ? ["Твої монети купили!", `${nicks.length > 1 ? "Продано" : plain(nicks[0]) + " бере"} ${what}. У Сховище прийшло ${uah(sum)}.`] : ["Партію закрито.", `За твої ${what} у Сховище прийшло ${uah(sum)}.`];
    }
    // What the player has not read yet, the newest first. The sales of one coin are told together, however many there were.
    function unread() {
      const told = [];
      market.news.filter((one) => !read.has(one.id)).reverse().forEach(({ id, kind, coin, tick, n, sum, nick }) => {
        const same = kind === "sold" && told.find((one) => one.kind === kind && one.coin === coin);
        if (!same) { told.push({ id, ids: [id], kind, coin, tick, n, sum, nicks: [nick] }); return; }
        same.ids.push(id); same.n += n; same.sum = N.round(same.sum + sum, 2);
        if (!same.nicks.includes(nick)) same.nicks.push(nick);
      });
      return told;
    }

    // ---- The hall ----
    const at = (x, y, w, h) => `left:${x * 2}px;top:${(y + TOP) * 2}px;width:${w * 2}px;height:${h * 2}px`;
    const best = () => open().slice().sort((a, b) => Boolean(cheapest(b)) - Boolean(cheapest(a)) || growth(b)[0] - growth(a)[0]); // those on sale first
    // The window. A new time of the day comes only when its picture is here, and the old one fades away over it.
    function windows() {
      const time = timeOf(host.now());
      if (!outside) outside = time;
      if (time !== outside && next && next.time === time && next.ready) { before = { time: outside, at: host.now() }; outside = time; next = null; }
      if (time !== outside && !(next && next.time === time)) {
        const image = new Image(), one = { time, ready: false };
        next = one;
        image.onload = () => { one.ready = true; }; // the picture is drawn by the next second
        image.onerror = () => setTimeout(() => { if (next === one) next = null; }, LOOK_MS);
        image.src = roomOf(time);
      }
      if (before && Math.abs(host.now() - before.at) > FADE_MS) before = null;
      const room = (id, tone = "") => `<div class="${tone}" data-key="${tone}${id}">${["", "lab-f1", "lab-f2", "lab-f3"].map((frame, n) => `<i class="hall ${frame}" style="background-image:url(${roomOf(id)});background-position-y:${-n * 232}px"></i>`).join("")}</div>`;
      return `<div class="views">${room(outside)}${before ? room(before.time, "gone") : ""}</div>`;
    }
    function world() {
      const star = coinNow() && coinNow().left ? coinNow() : best()[0];
      const stand = star ? `<i class="spin" data-key="spin-${star.id}" style="${at(644, -9, 64, 64)};--c:${toneOf(star)};background-image:url(${spin(star)})"></i><div class="plate one" style="${at(642, 62, 69, 10)}"><b>${plain(star.tick)}</b><span>${money((cheapest(star) || { ask: priceOf(star) }).ask)}</span></div>` : "";
      const table = held().slice(0, 3).map((coin, i) => `<img class="rest n${i}" alt="" data-key="rest-${coin.id}" style="${at(PLACES[i] - 16, 25, 32, 32)};--c:${toneOf(coin)}" src="${half(coin)}">`).join("");
      // A lamp fills up while the coin is mined; full and bright: the coin is on the market.
      const lamps = own().slice(0, SLOTS).map((coin, i) => {
        const full = coin.left ? 1 : ready(coin) ? 0.18 + 0.7 * Math.min(1, Math.sqrt(minedOf(coin) / 8000)) : 0;
        return (full ? `<div class="lamp ${coin.left ? "" : "low"}" style="${at(LAMPS[i] - 9, 4, 19, 49)};--c:${toneOf(coin)};clip-path:${GLASS}"><i style="height:${Math.round(49 * full) * 2}px"><u></u><u></u><u></u></i></div>` : "") + `<div class="plate name" style="${at(LAMPS[i] - 14, 61, 29, 8)}">${plain(coin.tick)}</div>`;
      }).join("");
      return `<div class="lab-hall fair">${windows()}${stand}${table}${lamps}${hits ? `<b class="pulse" data-key="pulse${hits}"></b>` : ""}</div>`;
    }

    // ---- The chart: one line, how the price has grown since the batch was issued ----
    function chart(coin, scale = (value) => value, H = 84) {
      const W = 326, from = coin.hist.length ? coin.hist[0][0] : now(), to = now(), price = scale(priceOf(coin));
      const steps = coin.hist.map(([t, value]) => [t, scale(value)]).concat([[to, price]]), high = Math.max(...steps.map((step) => step[1])) * 1.06, low = Math.min(...steps.map((step) => step[1])) * 0.8;
      const x = (t) => Math.round((t - from) / Math.max(1, to - from) * (W - 8)), y = (value) => Math.round(H - (value - low) / Math.max(1e-9, high - low) * (H - 6));
      const line = `M${x(from)} ${y(steps[0][1])}` + steps.slice(1).map(([t, value]) => `H${x(t)}V${y(value)}`).join("");
      return `<svg class="lab-chart" viewBox="0 0 ${W} ${H}" style="height:${H}px" preserveAspectRatio="none" role="img" aria-label="Ціна виросла з ${money(steps[0][1])} до ${money(price)}" shape-rendering="crispEdges"><path d="${line}V${H}H0Z" fill="${PEACH}" opacity=".16"/><path d="${line}" fill="none" stroke="${PEACH}" stroke-width="3"/><rect x="${W - 12}" y="${y(price) - 4}" width="8" height="8" fill="#FFFFFF"/></svg>`;
    }

    // ---- The menu ----
    const act = (name, arg = "") => `data-do="exchange" data-arg="${name}:${arg}"`;
    const go = (label, name, arg = "", { kind = "", off = false } = {}) => `<button type="button" class="lab-btn ${kind}" ${act(name, arg)}${off || host.busy() ? " disabled" : ""}>${label}</button>`;
    const choice = (label, list, chosen, name) => `<div class="lab-seg" role="group" aria-label="${label}">${list.map(([id, title]) => `<button type="button" ${act(name, id)} aria-pressed="${String(chosen) === String(id)}">${title}</button>`).join("")}</div>`;
    const tabs = () => `<div class="lab-tabs lab-halls four" role="group" aria-label="Розділи Ринку монет">${Object.entries(ROOMS).map(([id, [name, colour, , , , path]]) => `<button type="button" ${act("room", id)} aria-pressed="${s.room === id}" style="--c:${colour}">${icon(path)}<span>${name}</span></button>`).join("")}</div>`;
    const field = (label, name, picks = "", start = "") => `<label class="lab-amount one"><span>${label}</span><input type="text" inputmode="decimal" autocomplete="off" data-exchange="${name}" value="${plain(s[name] ?? start)}"></label>${picks}`;
    const picksOf = (list, name) => `<div class="lab-seg raise" role="group" aria-label="Швидкий вибір">${list.map(([value, title]) => `<button type="button" ${act("fill", name + "|" + value)} aria-pressed="${s[name] === value}"><b>${title}</b></button>`).join("")}</div>`;
    const typed = (value) => { const clean = value.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."); return /^\d{1,9}(\.\d{0,2})?$/.test(clean) ? Number(clean) : NaN; };
    const wholeOf = (value) => { const n = typed(value); return Number.isInteger(n) && n > 0 ? n : 0; };
    const debt = () => host.debt() > 0;
    const paper = () => { const [first, ...others] = unread(); if (!first) return ""; const [title, words] = sayNews(first); return `<div class="lab-news ${first.kind}" role="status"><div><b>${title}${others.length ? ` <small>ще ${others.length}</small>` : ""}</b><p>${words}</p></div><button type="button" ${act("noted", first.id)} aria-label="${others.length ? "Наступна новина" : "Закрити"}">${icon("M6 6l12 12M18 6L6 18")}</button></div>`; };
    const ask = (rowsHtml, words, yes, name, arg = "", kind = "") => ({ body: `<div class="lab-main">${rowsHtml}${text(words)}</div>`, foot: `<div class="lab-pair">${go("Назад", "stay", "", { kind: "sec" })}${go(yes, name, arg, { kind })}</div>` });
    const rise = (coin) => { const [value, over] = growth(coin); if (!(value >= 0.05)) return ""; return `<em class="up">${signed(value)} за ${daysOf(over)}</em>`; };
    const hint = (words) => `<p class="lab-hint">${words}</p>`;
    // What only the curious need.
    const more = (html) => `<button type="button" class="lab-details" ${act("more")} aria-expanded="${s.more}">${s.more ? "Сховати" : "Докладніше"}</button>${s.more ? html : ""}`;
    const two = (cells) => `<div class="lab-two">${cells.map(([label, value, tone = ""]) => `<div class="${tone}"><span>${label}</span><b>${value}</b></div>`).join("")}</div>`;
    const have = (coin) => (coin.hold.n ? `<div class="lab-have" style="--c:${toneOf(coin)}">${picture(coin)}<span>У тебе <b>${coins(coin.hold.n)}</b></span><strong>${uah(worthOf(coin))}</strong></div>` : "");

    const line = (coin, name, words, sum, under, tone = "up", what = "view") => `<button type="button" class="lab-lot lab-coin" ${act(what, coin.id)} style="--c:${toneOf(coin)}">${picture(coin)}<span><b>${name}</b><small>${words}</small></span><strong>${sum}<small class="${tone}">${under}</small></strong></button>`;
    const OWN = "власна монета", BOUGHT = "куплена монета"; // the same words in every list
    const coinRow = (coin) => { const from = coin.mine ? offersOf(coin.id)[0] : cheapest(coin); return line(coin, plain(coin.name), coin.mine ? OWN : "від " + plain(coin.nick), from ? money(from.ask) : "—", from ? rise(coin).replace(/<[^>]+>/g, "") : "не продають", from ? "up" : ""); };
    const holdRow = (coin) => { const worth = worthOf(coin), gain = coin.hold.cost ? (worth / coin.hold.cost - 1) * 100 : 0; return line(coin, plain(coin.name), BOUGHT, uah(worth), signed(gain), gain < 0 ? "lost" : "up"); };
    const offerRow = (one) => { const coin = byId(one.coin); return `<div class="lab-onsale" style="--c:${toneOf(coin)}">${picture(coin)}<span><b>${plain(coin.name)}</b><small>${coins(one.n)} по ${money(one.price)}</small></span><button type="button" ${act("take", one.id)}${host.busy() ? " disabled" : ""}>Зняти</button></div>`; };

    // ---- One coin of the market ----
    function coinView(coin) {
      const price = priceOf(coin), from = cheapest(coin), wait = closesIn(coin), view = { title: plain(coin.name), sub: coin.mine ? "Власна монета" : "Створив " + plain(coin.nick), back: true };
      if (s.step === "buy" || s.step === "buySure") return { ...view, ...buyForm(coin) };
      if (s.step === "sell" || s.step === "sellSure") return { ...view, ...sellForm(coin) };
      const offers = offersOf(coin.id).slice(0, 6), empty = !(coin.reserve > 0 || coin.perDay > 0);
      const details = row("Ціна резерву", money(price)) + row("Лежить у резерві", uah(coin.reserve)) + row("Монет у гравців", `${num(coin.left)} з ${num(coin.issued)}`) + row("Партія " + coin.batch, `день ${dayOf(coin)}`) + row("Творець може її закрити", wait > 0 ? "через " + daysOf(Math.ceil(wait / DAY)) : "будь-коли")
        + (offers.length ? `<h3>Хто продає</h3><div class="lab-asks">${offers.map((one) => `<div class="${one.mine ? "me" : ""}"><b>${money(one.ask)}</b><span>${coins(one.n)}</span><small>${one.mine ? "ти" : plain(one.nick)}</small></div>`).join("")}</div>` : "")
        + text("Резерв — це гроші, які творець віддає монеті зі свого Фонду. З нього платять, коли ти продаєш одразу; 3 % отримує творець. Коли партію закривають, резерв викуповує всі монети за повною ціною.");
      const body = `<div class="lab-main">${have(coin)}${two([["Купити", from ? money(from.ask) : "—"], ["Продати одразу", money(net(price)), "get"]])}${empty ? warn("Творець не дав цій монеті резерву. Продати її можна лише іншому гравцеві.", "slim") : `<div class="lab-grow"><div><span>Ціна продажу росте</span>${rise(coin)}</div>${chart(coin, net)}<p>Приблизно +${money(net(coin.perDay / coin.left))} щодня. Через 30 днів буде <b>≈ ${about(net(soon(coin, 30)))}</b></p></div>`}${more(details)}</div>`;
      if (coin.mine) return { ...view, body, foot: go("Керувати монетою", "manage", coin.id, { kind: "sec" }) };
      const buy = go("Купити", "step", "buy", { off: !from || debt() }), why = debt() ? text("Поки є борг за світло, купувати не можна.", "hot") : !from ? text("Зараз цю монету ніхто не продає.") : "";
      return { ...view, body, foot: why + (coin.hold.n ? `<div class="lab-pair even">${go("Продати", "step", "sell", { kind: "sec" })}${buy}</div>` : buy) };
    }

    // ---- Bitc from the exchange ----
    const bitcFace = `<i class="lab-bitc" aria-hidden="true"></i>`;
    const bitcs = (value) => num(value, 2) + " Bitc";
    const bitcRow = () => { const { ask, stock } = market.bitc; return `<button type="button" class="lab-lot lab-coin" ${act("view", BITC)} style="--c:#FFAD3D">${bitcFace}<span><b>Bitc</b><small>з Біржі</small></span><strong>${money(ask)}<small>${down(stock) > 0 ? "є " + bitcs(down(stock)) : "розкуплено"}</small></strong></button>`; };
    function bitcView() {
      const { rate, ask, stock, most } = market.bitc, there = Math.min(down(stock), most), n = typed(s.n) || 0, sum = N.round(n * ask, 2), good = n >= 0.01 && n <= there && sum <= host.money() && !debt(), view = { title: "Bitc", sub: `У Сховищі ${uah(host.money())}`, back: true };
      if (s.step === "bitcSure" && good) return { ...view, title: "Купити Bitc?", ...bitcAsk(sum, n) };
      const all = Math.max(0, Math.min(there, down(host.money() / ask))), picks = [1, 5, 10].filter((value) => value < all).map((value) => [num(value), num(value)]);
      const why = debt() ? "Поки є борг за світло, купувати не можна." : !there ? "Зараз усі Bitc розкуплено. Нові з’являться, коли хтось продасть їх на Біржі." : n > most ? `За один раз можна купити не більше ${num(most)} Bitc.` : n > there ? `На Ринку лише ${bitcs(there)}.` : n && sum > host.money() ? `У Сховищі бракує ${uah(N.round(sum - host.money(), 2))}.` : "";
      const body = `<div class="lab-main">${two([["Ціна", money(ask)], ["Bitc на Ринку", num(down(stock), 2)]])}${hint(`Це монети, які гравці продали на Біржі. Ціна — курс Біржі (${money(rate)}) плюс 3 %.`)}${there ? field("Скільки Bitc", "n", all >= 0.01 ? picksOf([...picks, [num(all, 2), "Макс."]], "n") : "") + row("Заплатиш", n ? uah(sum) : "—", "money") : ""}</div>`;
      return { ...view, body, foot: (why ? text(why, "hot") : "") + go(good ? `Купити за ${uah(sum)}` : "Купити", "step", "bitcSure", { off: !good }) };
    }
    const bitcAsk = (sum, n) => ask(row("Bitc", num(n, 2)) + row("Заплатиш", uah(sum), "money") + row("Залишиться у Сховищі", uah(N.round(host.money() - sum, 2))), "Монети одразу прийдуть на картку Bitc у Сховищі. Курс рухається щохвилини, тож сума може змінитися, але не більше ніж на 1 %.", "Купити", "buyBitc", n);

    // ---- The exchange: the rates of everything; CRYP, Blue and Bitc of the vault are sold here ----
    const rateOf = (id) => (id === "bitc" && market.bitc ? market.bitc.rate : (host.rates() || {})[id] || 0);
    const signOf = (id) => `<i class="lab-coinsign ${id}" aria-hidden="true"></i>`;
    const amountOf = (id, value) => `${num(down(value), 2)} ${MONEY[id][0]}`;
    // Asked for while the exchange is open, at most once in five minutes; a failure is tried again after one.
    function askPast() {
      if (!host.history || host.now() - pastAt < HISTORY_MS) return;
      pastAt = host.now();
      host.history().then((next) => { past = next; host.render(); }, () => { pastAt = host.now() - HISTORY_MS + LOOK_MS; });
    }
    const pastOf = (id) => (past[id] || []).filter(([at]) => at >= host.now() - DAY);
    const dayChange = (id) => { const [first] = pastOf(id), rate = rateOf(id); return first && rate ? (rate / first[1] - 1) * 100 : null; };
    const toneOfChange = (value) => (value < 0 ? "lost" : "up");
    const moneyRow = (id) => {
      const [name, colour] = MONEY[id], change = dayChange(id), rate = rateOf(id);
      return `<button type="button" class="lab-lot lab-coin" ${act("view", "x:" + id)} style="--c:${colour}">${signOf(id)}<span><b>${name}</b><small>є ${num(down(host.vault()[id] || 0), 2)}</small></span><strong>${rate ? uah(rate) : "—"}<small class="${toneOfChange(change)}">${change === null ? "" : signed(change)}</small></strong></button>`;
    };
    const rateRow = (coin) => {
      const words = coin.hold.n ? `у тебе ${num(coin.hold.n)}` : coin.mine ? OWN : "від " + plain(coin.nick);
      return coin.left ? line(coin, plain(coin.name), words, money(priceOf(coin)), rise(coin).replace(/<[^>]+>/g, "")) : line(coin, plain(coin.name), OWN, "—", "не випущена", "", "manage");
    };
    function rateChart(id, H = 84) {
      const steps = pastOf(id), rate = rateOf(id), W = 326, from = host.now() - DAY;
      if (steps.length < 2 || !rate) return "";
      const all = steps.concat([[host.now(), rate]]), values = all.map((step) => step[1]), high = Math.max(...values), low = Math.min(...values), colour = MONEY[id][1];
      const x = (t) => Math.round((t - from) / DAY * (W - 8)), y = (value) => Math.round(H - 6 - (value - low) / Math.max(1e-9, high - low) * (H - 12));
      const path = "M" + all.map(([t, value]) => `${x(t)} ${y(value)}`).join("L");
      return `<div class="lab-grow"><div><span>За добу</span><span>${uah(low)} – ${uah(high)}</span></div><svg class="lab-chart" viewBox="0 0 ${W} ${H}" style="height:${H}px" preserveAspectRatio="none" role="img" aria-label="Курс ${MONEY[id][0]} за добу: від ${uah(low)} до ${uah(high)}"><path d="${path}V${H}H${x(all[0][0])}Z" fill="${colour}" opacity=".16"/><path d="${path}" fill="none" stroke="${colour}" stroke-width="2"/><rect x="${W - 12}" y="${y(rate) - 4}" width="8" height="8" fill="#FFFFFF"/></svg></div>`;
    }
    // What is typed: `all` when it is everything the vault has, with the parts smaller than 0.01 that are not shown.
    function saleOf(id) {
      const have = host.vault()[id] || 0, top = id === "bitc" ? Math.min(have, market.bitc && market.bitc.sell || 0) : have, n = typed(s.n) || 0, all = n > 0 && n === down(top) && top === have;
      const gross = N.round((all ? have : n) * rateOf(id), 2), fee = debt() ? N.round(gross * SALE_DEBT_FEE, 2) : 0;
      return { have, top, n, all, fee, sum: N.round(gross - fee, 2), good: n >= 0.01 && n <= top && rateOf(id) > 0 };
    }
    function sellView(id) {
      const [name] = MONEY[id], { have, top, n, fee, sum, good } = saleOf(id), rate = rateOf(id), change = dayChange(id), can = Boolean(market.bitc && market.bitc.sell), view = { title: name, sub: `У Сховищі ${amountOf(id, have)}`, back: true };
      const debtRow = debt() ? row(`Борг за світло, −${num(SALE_DEBT_FEE * 100)} %`, fee ? uah(fee) : "—", "bad") : "";
      if (s.step === "exSure" && good) return { ...view, title: `Продати ${name}?`, ...ask(row(name, num(n, 2)) + debtRow + row("Отримаєш", "≈ " + uah(sum), "get"), `Гроші одразу прийдуть у Сховище. Курс рухається, тож сума може трохи змінитися.${id === "bitc" ? " Продані Bitc стануть на Ринок для інших гравців." : ""}`, "Продати", "sellMoney", id) };
      const why = n > have && n > down(have) ? `У Сховищі лише ${amountOf(id, have)}.` : n > top ? `За один раз можна продати не більше ${num(top)} Bitc.` : "";
      const picks = [["25 %", 0.25], ["50 %", 0.5]].map(([title, share]) => [num(down(top * share), 2), title]).concat([[num(down(top), 2), top < have ? "Макс." : "Усі"]]);
      const form = !can ? text("Продаж тут запрацює, щойно оновиться сервер. Зайди трохи пізніше.") : down(have) > 0 ? field("Скільки " + name, "n", picksOf(picks, "n")) + debtRow + row("Отримаєш", good ? "≈ " + uah(sum) : "—", "get") : text(`У Сховищі немає ${name}. Їх майнять карти лабораторії, або перекажи їх із Банку.`);
      return { ...view, body: `<div class="lab-main">${two([["Курс", rate ? uah(rate) : "—"], ["За добу", change === null ? "—" : signed(change), change === null ? "" : toneOfChange(change)]])}${rateChart(id)}${form}</div>`,
        foot: (why ? text(why, "hot") : "") + (can && down(have) > 0 ? go(good ? `Продати за ≈ ${uah(sum)}` : "Продати", "step", "exSure", { off: !good }) : "") };
    }

    function buyForm(coin) {
      const most = onSale(coin), n = Math.min(wholeOf(s.n), 1e9), found = basket(coin, n), good = n > 0 && found.n === n && found.sum <= host.money(), later = n ? n * net(soon(coin, 30)) : 0;
      if (s.step === "buySure" && good) return { title: "Купити?", ...ask(row(plain(coin.name), coins(n)) + row("Заплатиш", uah(found.sum), "money") + row("Залишиться у Сховищі", uah(N.round(host.money() - found.sum, 2))), "Монети одразу будуть твої.", "Купити", "buy", n) };
      // As many as the money is enough for.
      const afford = () => { let low = 0, high = most; while (low < high) { const mid = Math.ceil((low + high) / 2); if (basket(coin, mid).sum <= host.money()) low = mid; else high = mid - 1; } return low; };
      const all = afford(), picks = [1, 10, 100, 1000].filter((value) => value < all).slice(-3).map((value) => [num(value), num(value)]);
      const why = n > most ? `Зараз продають лише ${coins(most)}.` : n && found.sum > host.money() ? `У Сховищі бракує ${uah(N.round(found.sum - host.money(), 2))}.` : "";
      const body = `<div class="lab-main">${field("Скільки монет", "n", all ? picksOf([...picks, [num(all), "Макс."]], "n") : "")}${row("Заплатиш", good ? uah(found.sum) : "—", "money")}${good ? `<div class="lab-later"><span>Якщо продати одразу через 30 днів</span><b>≈ ${uah(Math.round(later))}</b><em>${signed((later / found.sum - 1) * 100)}</em></div>${text("Це прогноз за останній тиждень, а не обіцянка: творець може грати менше.")}` : ""}</div>`;
      return { title: "Купити: " + plain(coin.name), sub: `У Сховищі ${uah(host.money())}`, body, foot: (why ? text(why, "hot") : "") + go(good ? `Купити за ${uah(found.sum)}` : "Купити", "step", "buySure", { off: !good }) };
    }
    // One screen for both ways to sell what the player has bought: at once to the reserve, or to the players at one's own price.
    function sellForm(coin) {
      const rate = priceOf(coin), pays = net(rate) >= 0.01, now1 = pays && s.how === "now", most = coin.hold.n, n = wholeOf(s.n), enough = n > 0 && n <= most, back = enough ? returnOf(coin, n) : null, price = typed(s.price), good = enough && (now1 || price >= 0.01), sum = good && !now1 ? N.round(n * price, 2) : 0;
      if (s.step === "sellSure" && now1 && good) return { title: "Продати одразу?", ...ask(row(plain(coin.name), coins(n)) + row("Отримаєш", uah(back.get), "get"), "Гроші прийдуть у Сховище зараз. Монети зникнуть.", "Продати", "back", n) };
      const view = { title: "Продати: " + plain(coin.name), sub: `У тебе ${coins(most)}` }, amount = field("Скільки монет", "n", picksOf([["25 %", 0.25], ["50 %", 0.5], ["Усі", 1]].map(([title, share]) => [num(Math.max(1, Math.floor(most * share))), title]), "n"));
      const ways = pays ? choice("Як продати", [["now", "Одразу"], ["ask", "Гравцям"]], s.how, "how") : "";
      const why = n > most ? text(`У тебе лише ${coins(most)}.`, "hot") : "";
      if (now1) return { ...view, body: `<div class="lab-main">${ways}${hint(`Гроші прийдуть зараз: ${money(net(rate))} за монету.`)}${amount}${row("Отримаєш", back ? uah(back.get) : "—", "get")}</div>`, foot: why + go(back ? `Продати за ${uah(back.get)}` : "Продати", "step", "sellSure", { off: !good }) };
      const cheap = price > 0 && price < net(rate) ? warn(`Дешевше, ніж дають одразу: ${money(net(rate))}.`, "slim") : "", from = Math.max(rate, coin.hold.cost / most);
      return { ...view, body: `<div class="lab-main">${ways}${hint("Став будь-яку ціну. Комісії немає.")}${amount}${field("Твоя ціна за монету, ₴", "price", picksOf([1.1, 1.25, 1.5].map((k) => tidy(from * k)).map((value) => [num(value, 2), money(value)]), "price"))}${row("Отримаєш, коли куплять", sum ? uah(sum) : "—", "get")}</div>`, foot: why + cheap + go("Виставити на продаж", "offer", "", { off: !good }) };
    }

    // ---- The coins of the player's own ----
    // A price that is easy to read: 1 483 becomes 1 480, 7.63 becomes 7.6.
    const tidy = (value) => (value < 10 ? Math.max(0.01, N.round(value, value < 1 ? 2 : 1)) : value < 1000 ? Math.floor(value) : Math.floor(value / 10) * 10);
    const shareLeft = (coin) => 100 - mine().reduce((sum, one) => sum + (one !== coin && one.left ? one.share : 0), 0);
    const slide = (label, value, min, max) => `<label class="lab-slide" style="--c:${LILAC}"><span>${label}</span><b>${value} %</b><input type="range" min="0" max="100" step="1" value="${value}" data-exchange="share" data-min="${min}" data-max="${max}"></label>`;
    const speedOf = (coin) => host.placed().filter(({ card }) => card.chip === "own:" + coin.id && !card.worn).reduce((sum, { card }) => sum + card.speed, 0);
    // What a buyer has in 30 days at this price, in one line. `value`: the reserve of one coin then.
    function promiseOf(price, value) {
      const get = down(value * (1 - FEE)), gain = Math.round((get / price - 1) * 100);
      if (!(value > 0)) return warn("Без резерву покупець зможе продати монету лише іншому гравцеві. Купуватимуть неохоче.", "slim");
      return gain < 0 ? warn(`Через 30 днів резерв дасть за монету лише ≈ ${about(get)}: покупець втратить ${-gain} %.`, "slim") : `<div class="lab-later"><span>Через 30 днів резерв дасть за монету</span><b>≈ ${about(get)}</b><em>${gain ? signed(gain) : "своє"}</em></div>`;
    }
    /*
     * The creator says how many of the mined coins go out (all of them until something else is typed) and names the price; the Fund answers
     * with the shares that suit it (sharesFor), and the best one it can afford is taken until the player moves the slider.
     */
    const fundNow = () => ({ fund: market.fund, fundDay: market.fundDay });
    function issueNow(coin) {
      const all = ready(coin), n = s.batch === null ? all : wholeOf(s.batch), free = shareLeft(coin), price = typed(s.price), named = n > 0 && n <= all && price >= 0.01, about = { n: Math.min(n, all) || all, have: coin.rest, free };
      const offers = named ? sharesFor(fundNow(), { ...about, price }) : [], best = offers.filter((one) => one.share !== null).pop();
      return { all, n, free, price, named, offers, share: Math.min(free, s.share ?? (best ? best.share : free)), top: priceFor(fundNow(), about) };
    }
    function issueForm(coin) {
      if (s.step === "restFund" || s.step === "restVault") return { back: true, ...restAsk(coin) };
      const { all, n, free, price, named, offers, share, top } = issueNow(coin), rest = all - n, speed = speedOf(coin), view = { title: plain(coin.name), sub: `${coins(all)}${speed ? `, ще ${num(speed, 1)} за годину` : ""}`, back: true };
      if (s.step === "issueSure" && named) return { ...view, title: "Випустити монети?", ...ask(row("Монет", num(n)) + (rest ? row("Залишиться на наступну партію", num(rest)) : "") + row("Ціна однієї", money(price), "money") + row("Якщо куплять усі", uah(N.round(n * price, 2)), "get") + row("Фонд віддає зараз", `${uah(down(market.fund * share / 100))} (${share} %)`), `Монети одразу стануть на Ринок за твоєю ціною. Ціну зміниш коли завгодно, а відсоток Фонду можна буде лише збільшити.`, "Випустити", "issue") };
      const picks = (top >= 0.04 ? [top / 4, top / 2, top] : [10, 100, 1000]).map(tidy);
      const tip = free ? `З твоїм Фондом вигідна ціна — до <b>≈ ${money(tidy(top))}</b>. Але поставити можна будь-яку.` : "Увесь Фонд уже віддано іншим монетам, тож резерву в цієї не буде.";
      const offered = offers.map((one) => `<button type="button" ${act("fill", "share|" + one.share)} aria-pressed="${one.share === share}"${one.share === null ? " disabled" : ""}><b>${one.share === null ? "—" : one.share + " %"}</b><small>${one.share === null ? "не вистачить" : one.real > 0 ? "покупець +" + one.real + " %" : "поверне своє"}</small></button>`).join("");
      return { ...view, body: `<div class="lab-main">${fundRow()}${restBox(coin)}<div class="lab-amounts">${field(`Скільки з ${num(all)}`, "batch", "", num(all))}${field("Ціна однієї, ₴", "price")}</div>${picksOf(picks.map((value) => [num(value, 2), money(value)]), "price")}${named ? "" : hint(tip)}`
        + (named && free ? `<div class="lab-offer"><h3>Фонд пропонує віддати в резерв</h3><div class="lab-seg share" role="group" aria-label="Відсоток Фонду">${offered}</div>${slide("Або свій відсоток", share, 0, free)}</div>` : "")
        + `${named ? (free ? "" : hint(tip)) + promiseOf(price, (coin.rest + behind(fundNow(), share)) / n) : ""}`
        + `${more(text(`Резерв — це гроші за монетою: з них покупцеві платять, якщо він захоче здати її. ${share} % — це частина того, що вже є у Фонді (${uah(market.fund)}), і така сама частина всього, що приходитиме (≈ ${uah(Math.round(market.fundDay))} на день).`))}</div>`,
        foot: (isFull() ? hint(`На Ринку вже ${SLOTS} твоїх монет. Закрий партію однієї з них, і вийде ця.`) : "") + (rest < 0 ? text(`Намайнено лише ${coins(all)}.`, "hot") : "") + go(named ? `Випустити ${num(n)} по ${money(price)}` : !n ? "Впиши кількість" : price >= 0.01 ? "Випустити" : "Впиши ціну", "step", "issueSure", { off: !named || isFull() }) };
    }
    // What is left in the reserve between two batches: for the next one, or taken now.
    function restBox(coin) {
      if (!(coin.rest > 0) || coin.left) return "";
      return `<div class="lab-offer"><h3>Залишок резерву ${uah(coin.rest)}</h3>${hint("Він піде в резерв наступної партії. Або забери його зараз.")}<div class="lab-pair even">${go("У Фонд", "step", "restFund", { kind: "sec" })}${go(`У Сховище, −${num(REST_FEE * 100)} %`, "step", "restVault", { kind: "sec" })}</div></div>`;
    }
    function restAsk(coin) {
      const vault = s.step === "restVault", get = vault ? N.round(coin.rest - N.round(coin.rest * REST_FEE, 2), 2) : coin.rest;
      return { title: vault ? "Вивести у Сховище?" : "Повернути у Фонд?", ...ask(row("Залишок резерву", uah(coin.rest)) + (vault ? row(`Комісія ${num(REST_FEE * 100)} %`, uah(N.round(coin.rest - get, 2))) : "") + row(vault ? "Прийде у Сховище" : "Прийде у Фонд", uah(get), "get"),
        vault ? "Комісія зникає з гри. Наступна партія почнеться без цих грошей." : "З Фонду ці гроші знову підуть лише в резерв твоїх монет. Наступна партія почнеться без них.", vault ? "Вивести" : "Повернути", "rest", vault ? "vault" : "fund") };
    }
    function priceForm(coin) {
      const now1 = offersOf(coin.id).find((one) => one.mine), price = typed(s.price), named = price >= 0.01, left = coin.hold.n + (now1 ? now1.n : 0), base = now1 ? now1.price : coin.start;
      return { title: "Ціна: " + plain(coin.name), sub: `Не продано ${coins(left)}`, body: `<div class="lab-main">${row("Зараз", now1 ? money(now1.price) : "знято з продажу", "money")}${field("Нова ціна за монету, ₴", "price", picksOf([0.8, 1.1, 1.3].map((k) => tidy(base * k)).map((value) => [num(value, 2), money(value)]), "price"))}${named ? promiseOf(price, soon(coin, 30)) : ""}</div>`,
        foot: go(named ? `Продавати по ${money(price)}` : "Впиши ціну", "reprice", "", { off: !named }) + (now1 ? go("Зняти з продажу", "take", now1.id, { kind: "sec" }) : "") };
    }
    function manage(coin) {
      const wait = closesIn(coin), { sold, mine: rest, out } = coin.closing, gone = sold + (coin.issued - coin.left), left = coin.issued - gone, now1 = offersOf(coin.id).find((one) => one.mine), view = { title: plain(coin.name), sub: `Партія ${coin.batch}, день ${dayOf(coin)}`, back: true };
      if (s.step === "price") return { ...view, ...priceForm(coin) };
      if (s.step === "closeSure") return { ...view, title: "Закрити партію?", ...ask(row("Гравці отримають", uah(out)) + row("Твої непродані зникнуть", coins(rest)) + row("Залишок резерву", uah(coin.closing.rest), "money"), "Гравці отримають усе, що є в резерві за їхні монети. Залишок піде в нову партію, або його можна буде повернути у Фонд чи вивести у Сховище (−15 %).", "Закрити", "close", coin.id) };
      const most = shareLeft(coin), share = Math.max(coin.share, s.share ?? coin.share);
      const details = row("Зароблено", uah(coin.earned), "money") + row("Намайнено на наступну партію", coins(ready(coin))) + row("Лежить у резерві", uah(coin.reserve)) + (most > coin.share ? slide("Фонд віддає в резерв", share, coin.share, most) : row("Фонд віддає в резерв", coin.share + " %")) + (share > coin.share ? go(`Збільшити до ${share} %`, "promise", share, { kind: "sec" }) : "") + text("Відсоток Фонду можна лише збільшувати: на це розраховують ті, хто вже купив.");
      const body = `<div class="lab-main">${two([["Твоя ціна", now1 ? money(now1.price) : left ? "не продаєш" : "усе продано"], ["Резерв дає", money(net(priceOf(coin)))]])}<div class="lab-sold"><div><span>Продано</span><b>${num(gone)} з ${num(coin.issued)}</b></div><i><u style="width:${(gone / coin.issued * 100).toFixed(1)}%"></u></i></div>${coin.reserve > 0 ? `<div class="lab-grow"><div><span>Резерв за монету росте</span>${rise(coin)}</div>${chart(coin)}</div>` : ""}${more(details)}</div>`;
      return { ...view, body, foot: (wait > 0 ? hint(`Закрити партію можна через ${daysOf(Math.ceil(wait / DAY))}.`) : "") + `<div class="lab-pair even">${go("Закрити партію", "step", "closeSure", { off: wait > 0, kind: "sec" })}${go(now1 ? "Змінити ціну" : "Продавати", "step", "price", { off: !left })}</div>` };
    }
    // ---- The way of a coin: from the drawing to the market. One step is next, its button leads to the place where it is done. ----
    function wayOf(coin) {
      const lab = host.lab(), chip = "own:" + coin.id, chips = lab.parts.chip || {}, { job } = lab.machines.chip, bound = Object.entries((lab.bound || {})[coin.id] || {}).filter(([, n]) => n > 0).map(([q]) => Number(q)).sort((a, b) => b - a);
      const cards = host.cards().filter((card) => card.chip === chip), placed = host.placed().some(({ card }) => card.chip === chip), tied = bound.length > 0 || cards.length > 0, strong = tied || Object.keys(chips).some((q) => q !== "0" && chips[q] > 0);
      const free = cards.find((card) => !card.worn), works = job && !tied ? (job.endsAt > host.now() ? "Станок уже працює." : "Станок закінчив, забери чип.") : "";
      return [
        ["Намалювати монету", true],
        ["Зробити чип", strong || chips[0] > 0 || Boolean(job && job.kind === "improve"), works || "Його робить станок «Чип» із сировини.", "До станка «Чип»", () => host.goto("chip", { tab: "make" })],
        ["Покращити чип", strong, works || "1 % вдалості — 1 монета за годину.", "До станка «Чип»", () => host.goto("chip", { tab: "up" })],
        ["Прив’язати чип до монети", tied, "Це робить мультистанок, одразу й безкоштовно.", "До мультистанка", () => host.goto("multi", { tab: "bind", bindTo: coin.id })],
        ["Зібрати карту", cards.length > 0, "Чип і 5 деталей стають картою.", "До столу збирання", () => host.goto("table", { table: { chip: `${chip}:${bound[0]}` } })],
        ["Поставити карту на сервер", placed, "І вона почне майнити твою монету.", "До сервера", () => (free ? host.toServer(free.id) : host.goto("s1"))],
        ["Випустити за своєю ціною", false, placed ? `Карта вже майнить: ${num(speedOf(coin), 1)} за годину. Перша монета буде за хвилину.` : "", "", null]
      ];
    }
    function way(coin) {
      if (s.step === "restFund" || s.step === "restVault") return { back: true, ...restAsk(coin) };
      const steps = wayOf(coin), next = steps.findIndex((step) => !step[1]), [, , , label, run] = steps[next];
      return { title: plain(coin.name), sub: `Крок ${next + 1} з ${steps.length}`, back: true, foot: run ? go(label, "way") : "",
        body: `<div class="lab-main"><div class="lab-hero"><img class="coin" alt="" src="${face(coin)}"></div>${restBox(coin)}<ol class="lab-plan">${steps.map(([name, done, words], i) => `<li class="${done ? "done" : i === next ? "next" : ""}"><b>${done ? "✓" : i + 1}</b><span>${name}${i === next && words ? `<small>${words}</small>` : ""}</span></li>`).join("")}</ol></div>` };
    }
    const priceNow = (coin) => { const own = offersOf(coin.id).find((one) => one.mine); return own ? [money(own.price), "твоя ціна"] : [coin.hold.n ? "Не продаєш" : "Усе продано", ""]; };
    const issueRow = (coin) => {
      const steps = wayOf(coin), [sum, under] = coin.left ? priceNow(coin) : ready(coin) ? [`<span class="up">Випустити</span>`, ""] : [`Крок ${steps.findIndex((step) => !step[1]) + 1} з ${steps.length}`, ""];
      return line(coin, plain(coin.name), OWN, sum, under, "", "manage");
    };
    const fundRow = () => row("Усього у Фонді", uah(Math.round(market.fund)), "money");

    const HOME = {
      trade: () => {
        const list = open().sort((a, b) => priceOf(b) - priceOf(a)).concat(mine().filter((coin) => !coin.left));
        return { body: hint("Курс і зміна за добу. Натисни, щоб продати монети зі Сховища.") + `<div class="lab-lots" data-key="trade">${Object.keys(MONEY).map(moneyRow).join("")}</div>`
          + (list.length ? `<h3>Монети гравців</h3>${hint("Курс — скільки резерву припадає на одну монету.")}<div class="lab-lots" data-key="trade-coins">${list.map(rateRow).join("")}</div>` : "") };
      },
      rates: () => ({ body: hint("Монети інших гравців. Поки монету майнять, вона дорожчає: купи зараз, продай пізніше.") + (open().length || market.bitc ? `<div class="lab-lots" data-key="rates">${market.bitc ? bitcRow() : ""}${best().map(coinRow).join("")}</div>` : "") + (open().length ? "" : none("Монет гравців ще немає. Створи першу.")) }),
      purse: () => {
        const list = held(), offers = market.offers.filter((one) => one.mine && !byId(one.coin).mine), total = N.round(list.reduce((sum, coin) => sum + worthOf(coin), 0), 2), gain = Math.round(total - list.reduce((sum, coin) => sum + coin.hold.cost, 0));
        if (!list.length && !offers.length) return { body: none("Тут будуть монети, які ти купиш."), foot: go("На Ринок", "room", "rates", { kind: "sec" }) };
        return { body: (list.length ? `<div class="lab-total"><span>Якщо продати все одразу</span><b>${uah(Math.round(total))}</b><em class="${gain < 0 ? "lost" : "up"}">${gain < 0 ? "−" : "+"}${uah(Math.abs(gain))}</em></div><div class="lab-lots" data-key="purse">${list.map(holdRow).join("")}</div>` : "") + (offers.length ? `<h3>Чекають на покупця</h3><div class="lab-lots" data-key="offers">${offers.map(offerRow).join("")}</div>` : "") };
      },
      issue: () => {
        const list = own();
        return { body: `<div class="lab-total"><span>Усього у Фонді</span><b>${uah(Math.round(market.fund))}</b><em class="up">+${uah(Math.round(market.fundDay))} за день</em></div>` + (list.length ? `<div class="lab-lots" data-key="issue">${list.map(issueRow).join("")}</div>` : "")  + more(text(`У Фонд іде 30 % грошей за світло лабораторії, 20 % вартості того, що вона намайнила, і весь заробіток карт із твоїми чипами. Забрати ці гроші не можна: вони йдуть лише в резерв твоїх монет.`)), foot: go("Нова монета", "goto", "d_press") };
      }
    };

    function panel() {
      const coin = coinNow(), bitc = s.view === BITC && market.bitc, sold = soldNow();
      if (s.room === "trade") askPast();
      const view = sold ? sellView(sold) : bitc ? bitcView() : !coin ? { title: "Ринок монет", sub: `У Сховищі ${uah(host.money())}`, top: tabs(), ...HOME[s.room]() } : s.room !== "issue" ? coinView(coin) : coin.left ? manage(coin) : ready(coin) ? issueForm(coin) : way(coin);
      return { ...view, key: `m-${s.room}-${s.view || ""}-${s.step || ""}-`, body: (coin || bitc || sold ? "" : paper()) + view.body };
    }

    // The batch is out: the coin in front of the moon.
    function bigScreen() {
      if (!show) return "";
      const coin = byId(show.id), { title, words, rows } = show;
      return `<div class="lab-made lab-launch" role="dialog" aria-label="${title}" style="--c:${toneOf(coin)}"><div class="lab-made-top"><i class="moon"></i><div class="txt"><h2>${title}</h2><p>${plain(coin.name)}</p></div><i class="spin" style="background-image:url(${spin(coin)})"></i></div>`
        + `<div class="lab-made-low txt"><div class="lab-rating">${words[0]}<b>${words[1]}</b></div>${rows}${show.table ? go("Зібрати карту", "showTable") : ""}${go("Готово", "showEnd", "", { kind: show.table ? "sec" : "" })}</div></div>`;
    }

    // ---- What the player does ----
    const set = (change) => { s = { ...s, ...change }; host.render(); };
    async function send(type, payload, change) { const data = await host.send(type, payload); if (data) set(change); return data; }
    const clear = { step: null, how: "now", more: false, n: "", price: "", batch: null, share: null };
    const ACTS = {
      room: (room) => host.goto("m_" + room),
      how: (how) => set({ how }),
      more: () => set({ more: !s.more }),
      view: (view) => set({ ...clear, view }),
      manage: (id) => { if (s.room !== "issue") host.goto("m_issue"); set({ ...clear, view: id }); },
      goto: (id) => host.goto(id),
      stay: () => set({ step: s.step.replace("Sure", "") === "issue" || ["closeSure", "price", "restFund", "restVault", "bitcSure", "exSure"].includes(s.step) ? null : s.step.replace("Sure", "") }),
      step: (step) => set({ step, more: false, ...(step.endsWith("Sure") ? {} : { how: "now", n: "", price: "" }) }),
      fill: (arg) => { const [name, value] = arg.split("|"); set(name === "share" ? { share: Number(value) } : { [name]: value, ...(name === "price" ? { share: null } : {}) }); },
      buy: async (n) => { const coin = coinNow(); if (await host.send("buy", { id: coin.id, n: Number(n), most: basket(coin, Number(n)).sum })) { hits += 1; set(clear); } else set({ step: "buy" }); },
      buyBitc: async (n) => {
        const { ask: price } = market.bitc, data = await host.send("buyBitc", { n: Number(n), most: N.round(Number(n) * price * (1 + SLIP), 2) });
        if (data) { hits += 1; host.toast(`${bitcs(Number(n))} куплено за ${uah(data.result ? data.result.sum : Number(n) * price)}. Вони на картці Bitc у Сховищі.`); set(clear); } else set({ step: null });
      },
      sellMoney: async (id) => {
        const { n, all, sum } = saleOf(id), data = await host.send("sellMoney", { currency: id, ...(all ? { all: true } : { n }), least: down(sum * (1 - SALE_SLIP)) });
        if (data) { host.toast(`Продано ${amountOf(id, data.result ? data.result.n : n)}. У Сховище прийшло ${uah(data.result ? data.result.sum : sum)}.`); set(clear); } else set({ step: null });
      },
      offer: () => send("offer", { id: s.view, n: wholeOf(s.n), price: typed(s.price) }, clear),
      back: (n) => send("giveBack", { id: s.view, n: Number(n) }, clear),
      take: (offer) => send("take", { offer }, {}),
      promise: (share) => send("promise", { id: s.view, share: Number(share) }, { share: null }),
      reprice: () => send("reprice", { id: s.view, price: typed(s.price) }, clear),
      issue: async () => {
        const coin = coinNow(), { n, share, price } = issueNow(coin);
        if (!(await host.send("issue", { id: coin.id, n, price, share }))) return set({ step: null });
        const out = byId(coin.id);
        show = { id: coin.id, title: "ВИПУЩЕНО", words: ["Вже на Ринку", num(out.issued)], rows: row("Ціна однієї", money(out.start), "get") };
        return set(clear);
      },
      close: async (id) => {
        const { closing } = coinNow();
        if (!(await host.send("close", { id }))) return set({ step: null });
        const out = byId(id);
        show = { id, title: "ЗАКРИТО", words: ["Гравці отримали", uah(Math.round(closing.out))], rows: row("Уже намайнено на нову партію", coins(ready(out)), "get") };
        return set(clear);
      },
      rest: (to) => send("takeRest", { id: s.view, to }, { step: null }),
      showEnd: () => { show = null; host.render(); },
      showTable: () => { const { id, table } = show; show = null; host.goto("table", { table: { chip: `own:${id}:${table}` } }); },
      way: () => { const run = wayOf(coinNow()).find((step) => !step[1])[4]; if (run) run(); },
      noted: (id) => { const one = unread().find((item) => item.id === id); if (one) markRead(one.ids); host.render(); }
    };

    return {
      adopt, every, rev: () => market.rev, world, panel, bigScreen, cards, coinFace: (id) => face(byId(id)),
      // The way of this coin (from the studio); the chip that has just been bound (from the multi-machine).
      show: (id) => { s = { ...fresh("issue"), view: id }; },
      bound: (id, q) => { show = { id, title: "ПРИВ’ЯЗАНО", words: ["Монет за годину", "до " + num(q / 4, 1)], rows: "", table: q }; }, isShown: () => Boolean(show), closeShown: () => ACTS.showEnd(),
      act: (arg) => { const cut = arg.indexOf(":"), run = ACTS[arg.slice(0, cut)]; if (run) run(arg.slice(cut + 1)); },
      input(node) {
        const name = node.dataset.exchange;
        if (name === "share") { const value = Math.max(Number(node.dataset.min), Math.min(Number(node.dataset.max), Number(node.value))); node.value = value; return set({ share: value }); }
        // The spaces between thousands are put in while the caret is at the end.
        const clean = node.value.replace(/[^\d.,]/g, "").replace(".", ","), [big, ...tail] = clean.split(","), value = (big ? num(Number(big.slice(0, 9))) : tail.length ? "0" : "") + ((s.view === BITC || soldNow() || !["n", "batch"].includes(name)) && tail.length ? "," + tail.join("").slice(0, 2) : "");
        if (node.selectionStart === node.value.length) node.value = value;
        return set({ [name]: value, ...(["price", "batch"].includes(name) ? { share: null } : {}) }); // another price or batch: the Fund suggests anew
      },
      enter: (room) => { s = fresh(room); },
      leave: () => { s = fresh(s.room); },
      strip: () => { const [first] = unread(); return first ? [sayNews(first)[0], "m_purse"] : null; },
      back: () => (s.step && s.step.endsWith("Sure") ? ACTS.stay() : set(s.step ? clear : { ...clear, view: null })),
      // A sign says something only when there is something to do.
      stateFor: (id) => (id === "m_issue" && mine().some((coin) => !coin.left && ready(coin)) ? ["можна випускати", ""] : null),
      fonts: () => { painters.clear(); faces.clear(); }
    };
  }

  root.CrypLabExchange = { create, things, ROOMS, priceOf, returnOf, sharesFor, priceFor, timeOf, roomOf };
})(typeof self !== "undefined" ? self : this);
