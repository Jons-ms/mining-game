(function (root) {
  "use strict";
  /*
   * The auction: floor «Аукціон» of the laboratory. lab.js makes one with create() when the server sends `lab.market`; without
   * it the floor stays dark, as before.
   *  - world(): the lit hall; the big screen, the three cases and their price plates show what is really for sale;
   *  - panel(room): one menu with four tabs, every tab moves the camera to its place in the hall.
   * `market` comes from the server (functions/lib/lab-market.js, publicBoard): { rev, lots, orders }. A lot: { id, mode: "bid" | "lot",
   * seller, mine, item, startedAt, price } or { ..., start, endsAt, n: bids so far, was: whether the player has bid, bids: the last ones
   * [{ nick, amount, at, mine }] }. An order: { id, nick, mine, want, price }. An item is a card or a part.
   * `news` is what has happened without the player: { id, at, kind, item, ... }. What was read is remembered on this device.
   * All the money goes through the vault. What is only shown here is decided by the server.
   */
  const N = root.CrypLabNumbers;
  const { Painter, LOOK, Sheet } = root.CrypLabPaint;
  const FLOOR = 1, LEFT = 32;
  const GOLD = "#FBBF24", CYAN = "#3FE0FF", PINK = "#FF4FA8", GREEN = "#4ADE80";
  // The rooms of the hall: [name, colour, what the camera looks at, from, to (native pixels), icon]
  const ROOMS = {
    bid: ["Торги", GOLD, 622, 432, 736, "M5 21h9M12 5l6 6M14 3l6 6-3 3-6-6zM12 9l-8 8 2 2 8-8"],
    lot: ["Лоти", CYAN, 337, 250, 424, "M5 4h14v11H5zM3 20h18M8 15v5M16 15v5"],
    order: ["Замовлення", PINK, 179, 116, 242, "M5 4h14v16H5zM8 9h8M8 13h8M8 17h4"],
    mine: ["Моє", GREEN, 54, 0, 108, "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9"]
  };
  // How often the auction is looked at again (lab.js): while its menu is open; while the player has something in it; after the hammer.
  const LOOK_MS = 10000, WATCH_MS = 60000, SOON_MS = 3000;
  const OLD_MS = 2 * 24 * N.HOUR_MS; // on a new device older news are not told again
  const { step: STEP, feeFree: FREE, feeLow: LOW, feeHigh: HIGH, lateMs: LATE_MS, hours: HOURS } = N.AUCTION;
  const CASES = [281, 337, 393];
  const COINS = { cryp: ["CRYP", PINK, "pink"], blue: ["Blue", CYAN, "cyan"], bitc: ["Bitc", "#FFAD3D", "gold"] };
  const PARTS = { mem: ["Пам’ять", PINK, "пам’ять"], cool: ["Охолодження", CYAN, "охолодження"], power: ["Живлення", GOLD, "живлення"], board: ["Плата", GREEN, "плату"], firm: ["Прошивка", "#A48BFF", "прошивку"], chip: ["Чип монети", "#A99CF0", "чип"] };

  // 5 % up to 50 000, 10 % only from what is above it. Paid by the seller.
  const feeOf = (price) => N.round(Math.min(price, FREE) * LOW + Math.max(0, price - FREE) * HIGH, 2);
  const lastOf = (lot) => (lot.bids && lot.bids[lot.bids.length - 1]) || null; // a lot with a fixed price has no bids
  // The least the next bid may be, in whole hryvnias.
  const leastOf = (lot) => { const last = lastOf(lot); return last ? Math.ceil(last.amount * (1 + STEP) - 1e-6) : lot.start; };
  const plain = (value) => String(value).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
  const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"></path></svg>`;
  const isCard = (item) => item.type === "card";
  // Does the thing suit the order: the chip and every part of the card, or the kind and the success of the part.
  const suits = (want, item) => want.type === item.type && (isCard(item) ? item.card.chip === want.chip && !item.card.worn && item.card.parts.every((q) => q >= want.min * 4) : item.part === want.part && item.q >= want.min * 4);

  const things = () => Object.fromEntries(Object.entries(ROOMS).map(([id, [name, colour, x, from, to]]) => ["a_" + id, [name, LEFT + x * 2, FLOOR, colour, [LEFT + from * 2, 408, (to - from) * 2, 204]]]));

  function create(host) {
    const { uah, num, row, text, warn, none, sprite, digits, timeLeft, count, effectOf, statCells, speedCells } = host.kit;
    let market = null, s = null, news = [], got = null, hits = 0; // `got`: what the player has just bought
    let come = null; // the news that are here already: what they brought is in the storage
    let told = null; // the one that stands in the menu
    const faces = new Map();
    const painter = new Painter(() => ({ paints: {}, metals: {}, drawings: {}, ...host.design() }), host.nick);
    const fresh = (room = "bid") => ({ room, view: null, step: null, filter: "all", sum: "", raise: 0, own: false, item: null, mode: "bid", hours: 24, want: { type: "card", chip: "bitc", part: "mem", min: 80 }, give: null });
    s = fresh();
    const read = new Set(host.readNews() || []), known = Boolean(host.readNews());
    function markRead(ids) {
      ids.forEach((id) => read.add(id));
      const kept = news.map((one) => one.id).filter((id) => read.has(id));
      host.keepNews(kept);
    }
    // What the player has not read yet, the newest first. A won thing has a window of its own.
    const unread = () => news.filter((one) => !read.has(one.id)).reverse();
    const wonNow = () => got || unread().reverse().find((one) => one.kind === "won") || null;
    const papers = () => unread().filter((one) => one.kind !== "won");

    // Returns whether something has come to the storage by itself, so that its cards are read again. An answer without the market
    // (another action, a heartbeat) brings only the news.
    function adopt(next, list = news) {
      if (next) market = next;
      news = list;
      if (!come && !known) markRead(news.filter((one) => one.at < host.now() - OLD_MS).map((one) => one.id));
      const brought = Boolean(come) && news.some((one) => !come.has(one.id) && ["won", "brought", "unsold"].includes(one.kind));
      come = new Set(news.map((one) => one.id));
      if (s.view && !lotNow() && !orderNow()) s = { ...s, view: null, step: null };
      return brought;
    }
    // When the auction should be looked at again, in ms since the last look; null: there is no need.
    function every() {
      const now = host.now(), biddings = market.lots.filter((lot) => lot.mode === "bid"), near = Boolean(host.open());
      if (biddings.some((lot) => lot.endsAt + 1000 < now && (near || lot.mine || lot.was))) return SOON_MS;
      if (near) return LOOK_MS;
      return market.lots.some((lot) => lot.mine || lot.was) || market.orders.some((order) => order.mine) ? WATCH_MS : null;
    }

    // ---- Pictures ----
    const url = (sheet) => { const node = document.createElement("canvas"); sheet.show(node); return node.toDataURL(); };
    function cached(key, make) {
      if (!faces.has(key)) { if (faces.size > 200) faces.delete(faces.keys().next().value); faces.set(key, make()); }
      return faces.get(key);
    }
    const lookOf = ({ chip, look, came }) => (look ? { ...LOOK, ...look, ...(came ? { came } : {}) } : { ...LOOK, c1: COINS[chip][2], c2: COINS[chip][2] });
    // The card as in the lists of the laboratory, 101 x 54 pixels.
    const keyFor = (card) => JSON.stringify([lookOf(card), card.look && (host.design().paints || {})[card.look.paint]]);
    const cardFace = (card) => cached("card" + keyFor(card), () => {
      const big = painter.card(lookOf(card), "front", 0), small = new Sheet(101, 54);
      for (let y = 0; y < 54; y++) for (let x = 0; x < 101; x++) { const i = ((y + 5) * 117 + x + 8) * 4; if (big.d[i + 3]) small.put(x, y, big.d.slice(i, i + 3), big.d[i + 3] / 255); }
      return url(small);
    });
    const miniFace = (card) => cached("mini" + keyFor(card), () => url(painter.mini(lookOf(card), 0)));
    const picture = (item, k = 1) => `<i class="lab-thing ${isCard(item) && item.card.worn ? "worn" : ""}" aria-hidden="true" style="--k:${k}">${isCard(item) ? `<i style="width:${101 * k}px;height:${54 * k}px;background:url(${cardFace(item.card)}) 0 0/100% 100%"></i>` : sprite("p_" + item.part, k)}</i>`;

    // ---- Words ----
    const percent = (q) => num(q / 4, 2) + " %";
    // A thing from the news: [the card has only its id, its currency and its rating].
    const asItem = (one) => (one.type === "card" ? { type: "card", card: one } : one);
    const nameOf = (item) => (isCard(item) ? "Карта " + COINS[item.card.chip][0] : PARTS[item.part][0]);
    const markOf = (item) => (isCard(item) ? num(item.card.rating, 1) + " %" : percent(item.q));
    const toneOf = (item) => (isCard(item) ? COINS[item.card.chip][1] : PARTS[item.part][1]);
    const wantOf = (want) => (want.type === "card" ? ["Карта " + COINS[want.chip][0], want.min ? `кожна деталь від ${want.min} %` : "будь-які деталі"] : [PARTS[want.part][0], want.min ? `від ${want.min} %` : "будь-яка"]);
    function left(ms) {
      if (ms <= 0) return "завершено";
      const minutes = Math.ceil(ms / N.MINUTE_MS);
      return minutes >= 60 ? `${Math.floor(minutes / 60)} год ${minutes % 60 ? (minutes % 60) + " хв" : ""}`.trim() : timeLeft(ms);
    }
    function sayNews(one) {
      const item = asItem(one.item), thing = `${nameOf(item)}, ${markOf(item)}`;
      return {
        outbid: () => ["Твою ставку перебили.", `${thing}: ${plain(one.nick)} дає ${uah(one.amount)}. Твої ${uah(one.back)} вже у Сховищі.`],
        sold: () => ["Продано!", `${thing}: покупець ${plain(one.nick)}, ціна ${uah(one.price)}. У Сховище прийшло ${uah(N.round(one.price - feeOf(one.price), 2))}.`],
        unsold: () => ["Ставок не було.", `${thing} знову на складі.`],
        brought: () => ["Замовлення виконано.", `${thing}. Продавець: ${plain(one.nick)}. Річ уже на складі.`],
        removed: () => ["Торги скасовано.", `Продавець видалив свій акаунт. Твої ${uah(one.back)} вже у Сховищі.`]
      }[one.kind]();
    }

    // ---- What is where ----
    const live = () => market.lots.filter((lot) => lot.mode === "bid").sort((a, b) => a.endsAt - b.endsAt);
    const fixed = () => market.lots.filter((lot) => lot.mode === "lot").sort((a, b) => b.startedAt - a.startedAt);
    const lotNow = () => market.lots.find((lot) => lot.id === s.view) || null;
    const orderNow = () => market.orders.find((order) => order.id === s.view) || null;
    // The chips of own coins are sold only before they are bound to a coin.
    const crafted = () => (host.coins && host.coins() ? N.CRAFT : N.MACHINES);
    const stored = () => host.cards().filter((card) => !card.chipQ).map((card) => ({ type: "card", card }))
      .concat(crafted().flatMap((part) => Object.entries(host.parts()[part]).filter(([, n]) => n > 0).map(([q, n]) => ({ type: "part", part, q: Number(q), n })).sort((a, b) => b.q - a.q)));
    const keyOf = (item) => (isCard(item) ? "card:" + item.card.id : `part:${item.part}:${item.q}`);
    const inside = () => N.round(market.lots.reduce((sum, lot) => { const last = lastOf(lot); return sum + (last && last.mine ? last.amount : 0); }, 0) + market.orders.reduce((sum, order) => sum + (order.mine ? order.price : 0), 0), 2);
    const shown = (item) => s.filter === "all" || (s.filter === "card") === isCard(item);

    // ---- The hall ----
    const at = (x, y, w, h) => `left:${x * 2}px;top:${(y + 33) * 2}px;width:${w * 2}px;height:${h * 2}px`;
    function world() {
      const chosen = s.item && s.step === "form" ? { item: s.item, mine: true } : lotNow();
      const star = (chosen && s.room === "bid" && chosen) || live()[0], last = star && star.bids && lastOf(star);
      const show = star ? `<div class="screen" data-key="${star.id || keyOf(star.item)}" style="${at(538, 0, 104, 56)};--c:${toneOf(star.item)}">${picture(star.item, 2)}</div><div class="plate big" style="${at(538, 59, 104, 12)}"><b>${uah(last ? last.amount : star.start)}</b><span>${left(star.endsAt - host.now())}</span></div>` : `<div class="screen" style="${at(538, 0, 104, 56)}"><span>Торгів немає</span></div>`;
      const row3 = fixed().slice(0, 3), middle = chosen && s.room === "lot" ? chosen : null;
      const inCases = middle ? [row3.find((lot) => lot !== middle), middle, row3.filter((lot) => lot !== middle)[1]] : row3;
      const cases = CASES.map((x, i) => {
        const lot = inCases[i];
        if (!lot) return "";
        const thing = isCard(lot.item) ? `<i class="mini ${lot.item.card.worn ? "worn" : ""}" style="left:${x * 2 - 62}px;top:73px;background-image:url(${miniFace(lot.item.card)})"></i>` : `<div class="screen" style="${at(x - 24, 8, 48, 34)}">${picture(lot.item, 2)}</div>`;
        return thing + `<div class="plate" style="${at(x - 19, 55, 38, 10)}"><b>${uah(lot.price)}</b></div>`;
      }).join("");
      const layer = (tone, n) => `<i class="hall ${tone}" style="background-position-y:${-n * 232}px"></i>`;
      // The beams sweep over the arena, the things float: only here, the picture itself has four frames.
      return `<div class="lab-hall">${layer("", 0)}${layer("lab-f1", 1)}${layer("lab-f2", 2)}${layer("lab-f3", 3)}<div class="beams"><i></i><i></i><i></i></div>${show}${cases}${hits ? `<b class="hit" data-key="hit${hits}"></b>` : ""}</div>`;
    }

    // ---- The menu ----
    const act = (name, arg = "") => `data-do="auction" data-arg="${name}:${arg}"`;
    const go = (label, name, arg = "", { kind = "", off = false } = {}) => `<button type="button" class="lab-btn ${kind}" ${act(name, arg)}${off || host.busy() ? " disabled" : ""}>${label}</button>`;
    const choice = (label, list, now, name) => `<div class="lab-seg" role="group" aria-label="${label}">${list.map(([id, title]) => `<button type="button" ${act(name, id)} aria-pressed="${String(now) === String(id)}">${title}</button>`).join("")}</div>`;
    const tabs = () => `<div class="lab-tabs lab-halls" role="group" aria-label="Розділи Аукціону">${Object.entries(ROOMS).map(([id, [name, colour, , , , path]]) => `<button type="button" ${act("room", id)} aria-pressed="${s.room === id}" style="--c:${colour}">${icon(path)}<span>${name}</span></button>`).join("")}</div>`;
    const filters = () => choice("Показати", [["all", "Усе"], ["card", "Карти"], ["part", "Деталі"]], s.filter, "filter");
    const purse = () => { const held = inside(); return `Сховище: ${uah(host.money())}${held ? `, в Аукціоні ${uah(held)}` : ""}`; };
    // On the first screen the newest of the news, one after another; beside a lot only what is about it.
    function paper() {
      const list = papers().filter((one) => !(s.view || s.step) || (one.lot && one.lot === s.view));
      told = list[0] || null;
      if (!told) return "";
      const [title, words] = sayNews(told);
      return `<div class="lab-news ${told.kind}" role="status"><div><b>${title}${list.length > 1 ? ` <small>ще ${list.length - 1}</small>` : ""}</b><p>${words}</p></div><button type="button" ${act("noted", told.id)} aria-label="${list.length > 1 ? "Наступна новина" : "Закрити"}">${icon("M6 6l12 12M18 6L6 18")}</button></div>`;
    }
    const field = (label, value) => `<label class="lab-amount one"><span>${label}</span><input type="text" inputmode="numeric" autocomplete="off" data-auction="sum" value="${value.replace(/[^\d\s]/g, "")}"></label>`;
    const sumOf = (value) => { const clean = value.replace(/[\s\u00a0\u202f]/g, ""); return /^\d{1,9}$/.test(clean) ? Number(clean) : NaN; };

    function stateOf(lot) {
      const last = lastOf(lot);
      if (last && last.mine) return ["Ти попереду", "lead"];
      if (lot.was) return ["Перебили", "lost"];
      return [last ? count(lot.n, "ставка", "ставки", "ставок") : "Без ставок", ""];
    }
    const lotRow = (lot) => {
      const last = lot.mode === "bid" && lastOf(lot), [state, tone] = lot.mode === "bid" ? stateOf(lot) : ["", ""];
      return `<button type="button" class="lab-lot" ${act("view", lot.id)} style="--c:${toneOf(lot.item)}">${picture(lot.item)}<span><b>${nameOf(lot.item)}</b><em>${markOf(lot.item)}</em><small>${lot.mode === "bid" ? "ще " + left(lot.endsAt - host.now()) : lot.mine ? "твій лот" : plain(lot.seller)}</small></span>`
        + `<strong>${uah(lot.mode === "bid" ? (last ? last.amount : lot.start) : lot.price)}${state ? `<small class="${tone}">${state}</small>` : lot.item.card && lot.item.card.worn ? '<small class="worn">Потрібен ремонт</small>' : ""}</strong></button>`;
    };
    const rows = (key, list) => `<div class="lab-lots" data-key="${key}">${list.join("")}</div>`;
    const note = (order, big = false) => {
      const [what, how] = wantOf(order.want), fit = !order.mine && stored().some((item) => suits(order.want, item));
      const tone = `style="--c:${order.want.type === "card" ? COINS[order.want.chip][1] : PARTS[order.want.part][1]}"`;
      const inner = `<i class="glow" aria-hidden="true">${sprite(order.want.type === "card" ? "ch_" + order.want.chip : "p_" + order.want.part)}</i><b>${what}</b><small>${how}</small><strong>${uah(order.price)}</strong><small class="who">${order.mine ? "твоє" : plain(order.nick)}</small>${fit && !big ? "<em>Є на складі</em>" : ""}`;
      return big ? `<div class="lab-order big" ${tone}>${inner}</div>` : `<button type="button" class="lab-order" ${act("view", order.id)} ${tone}>${inner}</button>`;
    };

    // Everything about the thing: the buyer sees all of it.
    function facts(item) {
      if (!isCard(item)) return `<div class="lab-cells two"><div><span>Вдалість</span><b>${percent(item.q)}</b></div><div><span>Що дає карті</span><small class="gives">${effectOf(item.part, item.part === "chip" ? "new:" + item.q : item.q)}</small></div></div>`;
      const { card } = item;
      const bars = N.MACHINES.map((type, i) => `<div><span>${PARTS[type][0]}</span><i><u style="width:${card.parts[i] / 4}%;background:${PARTS[type][1]}"></u></i><b>${percent(card.parts[i])}</b></div>`).join("");
      return statCells([["Рейтинг", card.rating, (v) => num(v, 1), "%"], ...speedCells(card.chip, card)]) + `<div class="lab-bars">${bars}</div>`
        + (card.throttled ? warn("Тротлінг: охолодження слабше за пам’ять, і вона працює не на повну.", "slim") : "")
        + (card.worn ? warn("Плата зношена. Карта запрацює після ремонту на мультистанку.", "slim") : row("Відпрацювала після ремонту", `${num(card.workedH)} з ${num(card.repairFrom)}–${num(card.repairTo)} год`));
    }
    const debt = () => host.debt() > 0;
    const DEBT = "Поки є борг за світло, купувати, ставити й замовляти не можна. Продавати можна.";
    const short = (need) => (debt() ? text(DEBT, "hot") : host.money() < need ? text(`Бракує ${uah(N.round(need - host.money(), 2))}. Перекажи ₴ зі звичайного Банку на картку Сховища.`, "hot") : "");
    const able = (sum) => !debt() && host.money() >= sum;
    const ask = (rowsHtml, words, yes, name, arg = "") => ({ body: `<div class="lab-main">${rowsHtml}${text(words)}</div>`, foot: `<div class="lab-pair">${go("Назад", "stay", "", { kind: "sec" })}${go(yes, name, arg)}</div>` });

    function bidView(lot) {
      const now = host.now(), last = lastOf(lot), least = leastOf(lot), lead = Boolean(last && last.mine), rest = lot.endsAt - now, part = Math.max(0, Math.min(1, rest / (lot.endsAt - lot.startedAt)));
      const view = { title: `${nameOf(lot.item)} · ${markOf(lot.item)}`, sub: lot.mine ? "Ти продаєш на торгах" : "Продає " + plain(lot.seller), back: true };
      const base = last ? last.amount : lot.start, up = (share) => Math.max(least, Math.ceil(base * (1 + share) / 100) * 100);
      const offers = last ? [least, up(0.1), up(0.25)] : [least, up(0.1), up(0.25)];
      const sum = s.own ? sumOf(s.sum) : offers[s.raise];
      if (s.step === "sure") {
        return { ...view, title: "Внести ставку?", ...ask(row("Перейде в Аукціон", uah(sum), "money") + row("Залишиться у Сховищі", uah(N.round(host.money() - sum, 2))), "Якщо хтось дасть більше, гроші одразу повернуться у Сховище. Забрати ставку самому не можна.", `Внести ${uah(sum)}`, "bid", sum) };
      }
      const lcd = `<div class="lab-lcd ${lead ? "ok" : "owes"}"><div class="top"><span>${last ? "Остання ставка" : "Стартова ціна"}</span><b>${lead ? "Ти попереду" : last ? plain(last.nick) : "Ставок ще немає"}</b></div>${digits(base)}<div class="bar" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i class="${i < Math.ceil(part * 12) ? "on" : ""}"></i>`).join("")}</div>`
        + `<div class="ends"><span>${rest < LATE_MS ? "Нова ставка додасть 5 хв" : "До удару молотка"}</span><b>${left(rest)}</b></div></div>`;
      const past = lot.bids.slice(-4).reverse().map((bid) => `<div class="${bid.mine ? "me" : ""}"><span>${bid.mine ? "Ти" : plain(bid.nick)}</span><b>${uah(bid.amount)}</b><small>${left(now - bid.at)} тому</small></div>`).join("");
      const body = `<div class="lab-main">${lcd}${facts(lot.item)}${past ? `<h3>Ставки</h3><div class="lab-bids">${past}</div>` : ""}</div>`;
      if (lot.mine) return { ...view, body, foot: last ? text("Ставка вже є, тож зняти з торгів не можна.") : go("Зняти й повернути на склад", "drop", lot.id, { kind: "sec" }) };
      if (lead) return { ...view, body, foot: `<p class="lab-lead">${uah(last.amount)} лежать в Аукціоні. Якщо тебе переб’ють, вони повернуться у Сховище.</p>` };
      const good = sum >= least && able(sum);
      const picks = `<div class="lab-seg raise" role="group" aria-label="Скільки поставити">${offers.map((value, i) => `<button type="button" ${act("raise", i)} aria-pressed="${!s.own && s.raise === i}"><b>${uah(value)}</b></button>`).join("")}<button type="button" ${act("own")} aria-pressed="${s.own}"><b>Своя</b></button></div>`;
      return { ...view, body, foot: picks + (s.own ? field(`Не менше ${uah(least)}`, s.sum) : "") + (good ? "" : s.own && !(sum >= least) && !debt() ? "" : short(sum)) + go(sum >= least ? `Поставити ${uah(sum)}` : "Поставити", "step", "sure", { off: !good }) };
    }

    function lotView(lot) {
      const view = { title: `${nameOf(lot.item)} · ${markOf(lot.item)}`, sub: lot.mine ? "Твій лот" : "Продає " + plain(lot.seller), back: true };
      if (s.step === "sure") return { ...view, title: "Купити?", ...ask(row("Спишеться зі Сховища", uah(lot.price), "money") + row("Залишиться у Сховищі", uah(N.round(host.money() - lot.price, 2))), `${isCard(lot.item) ? "Карта" : "Деталь"} одразу з’явиться на твоєму складі.`, "Купити", "buy", lot.id) };
      const body = `<div class="lab-main"><div class="lab-price"><span>Ціна</span><b>${uah(lot.price)}</b></div>${facts(lot.item)}</div>`;
      if (lot.mine) return { ...view, body, foot: go("Зняти й повернути на склад", "drop", lot.id, { kind: "sec" }) };
      return { ...view, body, foot: short(lot.price) + go("Купити · " + uah(lot.price), "step", "sure", { off: !able(lot.price) }) };
    }

    // What suits, the least good first: nobody gives away the best by mistake.
    function orderView(order) {
      const [what] = wantOf(order.want), fee = feeOf(order.price), view = { title: "Замовлення", sub: order.mine ? "Твоє, гроші чекають в Аукціоні" : plain(order.nick) + " чекає", back: true };
      if (order.mine) return { ...view, body: `<div class="lab-main">${note(order, true)}</div>`, foot: go(`Зняти й повернути ${uah(order.price)}`, "undo", order.id, { kind: "sec" }) };
      const fit = stored().filter((item) => suits(order.want, item)).reverse(), chosen = fit.find((item) => keyOf(item) === s.give) || fit[0];
      const pays = row("Комісія", "−" + uah(fee)) + row("Прийде у Сховище", uah(N.round(order.price - fee, 2)), "get");
      if (s.step === "sure" && chosen) return { ...view, title: "Віддати?", ...ask(row(nameOf(chosen), markOf(chosen)) + pays, "Річ одразу піде покупцеві, повернути її не можна.", "Віддати", "give", `${order.id}|${keyOf(chosen)}`) };
      const list = fit.map((item) => `<button type="button" class="lab-lot pick" ${act("pickGive", keyOf(item))} aria-pressed="${item === chosen}" style="--c:${toneOf(item)}">${picture(item)}<span><b>${nameOf(item)}</b><em>${markOf(item)}</em></span></button>`);
      return { ...view, body: `<div class="lab-main">${note(order, true)}<h3>На твоєму складі</h3>${fit.length ? rows("fit", list) + pays : none(`Того, що підходить, немає. Потрібно: ${what.toLowerCase().replace(/cryp|blue|bitc/, (v) => ({ cryp: "CRYP", blue: "Blue", bitc: "Bitc" }[v]))}, ${wantOf(order.want)[1]}.`)}</div>`,
        foot: chosen ? go(`Віддати за ${uah(order.price)}`, "step", "sure") : "" };
    }

    function orderForm() {
      const { want } = s, price = sumOf(s.sum), good = price >= 1 && able(price), view = { title: "Нове замовлення", sub: purse(), back: true };
      const picks = want.type === "card" ? choice("Валюта карти", N.CHIP_IDS.map((chip) => [chip, COINS[chip][0]]), want.chip, "wantChip")
        : `<div class="lab-seg parts" role="group" aria-label="Деталь">${crafted().map((part) => `<button type="button" ${act("wantPart", part)} aria-pressed="${want.part === part}" aria-label="${PARTS[part][0]}">${sprite("p_" + part)}</button>`).join("")}</div>`;
      return { ...view, body: `<div class="lab-main">${note({ want, price: good ? price : 0, mine: true }, true)}${choice("Що шукаєш", [["card", "Карту"], ["part", "Деталь"]], want.type, "wantType")}${picks}`
        + `<label class="lab-slide" style="--c:${PINK}"><span>${want.type === "card" ? "Кожна деталь від" : "Вдалість від"}</span><b>${want.min} %</b><input type="range" min="0" max="100" step="5" value="${want.min}" data-auction="min"></label>${field("Скільки платиш, ₴", s.sum)}${text("Гроші одразу перейдуть зі Сховища в Аукціон. Замовлення висить, доки його не виконають або ти його не знімеш.")}</div>`,
        foot: (debt() || price > host.money() ? short(price) : "") + go(good ? `Замовити за ${uah(price)}` : "Замовити", "order", "", { off: !good }) };
    }

    function sellPick() {
      const list = stored().filter(shown).map((item) => `<button type="button" class="lab-lot" ${act("pick", keyOf(item))} style="--c:${toneOf(item)}">${picture(item)}<span><b>${nameOf(item)}</b><em>${markOf(item)}</em>${item.card && item.card.worn ? "<small>Потрібен ремонт</small>" : ""}</span>${item.n > 1 ? `<strong>× ${item.n}</strong>` : ""}</button>`);
      return { title: s.mode === "bid" ? "Що виставити на торги?" : "Що продати лотом?", sub: "Зі складу. Карту із сервера спершу зніми", back: true, body: `<div class="lab-main">${filters()}${list.length ? rows("sell-" + s.filter, list) : none("На складі нічого немає.")}</div>` };
    }
    function sellForm() {
      const { item, mode } = s, price = sumOf(s.sum), good = price >= 1, fee = good ? feeOf(price) : 0;
      return { title: `${nameOf(item)} · ${markOf(item)}`, sub: "Виставити на Аукціон", back: true,
        body: `<div class="lab-main">${choice("Як продати", [["bid", "На торги"], ["lot", "Лотом"]], mode, "mode")}${text(mode === "bid" ? "Покупці змагаються, річ забирає найбільша ставка." : "Тверда ціна. Лот висить, доки його не куплять або ти не знімеш.")}${field(mode === "bid" ? "Стартова ціна, ₴" : "Ціна, ₴", s.sum)}`
          + `${mode === "bid" ? choice("Тривалість", HOURS.map((hours) => [hours, hours + " год"]), s.hours, "hours") : ""}${row("Комісія Аукціону", good ? "−" + uah(fee) : "—")}${row(mode === "bid" ? "Отримаєш щонайменше" : "Отримаєш", good ? uah(N.round(price - fee, 2)) : "—", "get")}${text("Комісія: 5 % до 50 000 ₴ і 10 % з того, що вище.")}</div>`,
        foot: go(mode === "bid" ? "Виставити на торги" : "Виставити лот", "sell", "", { off: !good }) };
    }

    const HOME = {
      bid: () => { const list = live().filter((lot) => shown(lot.item)); return { body: filters() + (list.length ? rows("bid-" + s.filter, list.map(lotRow)) : none("Зараз торгів немає. Створити їх можна в розділі «Моє».")) }; },
      lot: () => { const list = fixed().filter((lot) => shown(lot.item)); return { body: filters() + (list.length ? rows("lot-" + s.filter, list.map(lotRow)) : none("Лотів зараз немає.")) }; },
      order: () => {
        const list = market.orders.slice().sort((a, b) => stored().some((item) => suits(b.want, item)) - stored().some((item) => suits(a.want, item)) || b.price - a.price);
        return { body: list.length ? `<div class="lab-orders" data-key="orders">${list.map((order) => note(order)).join("")}</div>` : none("Дошка порожня. Повісь перше замовлення."), foot: go("Нове замовлення", "step", "order") };
      },
      mine: () => {
        const selling = market.lots.filter((lot) => lot.mine), bids = market.lots.filter((lot) => !lot.mine && lot.was), orders = market.orders.filter((order) => order.mine);
        const part = (title, html) => (html ? `<h3>${title}</h3>${html}` : "");
        const body = part("Продаю", selling.length ? rows("selling", selling.map(lotRow)) : "") + part("Мої ставки", bids.length ? rows("bids", bids.map(lotRow)) : "") + part("Мої замовлення", orders.length ? `<div class="lab-orders" data-key="mine">${orders.map((order) => note(order)).join("")}</div>` : "");
        return { body: body || none("Тут будуть твої товари, ставки й замовлення."), foot: `<div class="lab-make" role="group" aria-label="Створити">${["bid", "lot", "order"].map((mode) => `<button type="button" ${act("create", mode)} style="--c:${ROOMS[mode][1]}"${host.busy() ? " disabled" : ""}>+ ${{ bid: "Торги", lot: "Лот", order: "Замовлення" }[mode]}</button>`).join("")}</div>` };
      }
    };

    function panel() {
      const lot = lotNow(), order = orderNow();
      const view = s.step === "pick" ? sellPick() : s.step === "form" && s.item ? sellForm() : s.step === "order" ? orderForm() : lot ? (lot.mode === "bid" ? bidView(lot) : lotView(lot)) : order ? orderView(order)
        : { title: "Аукціон", sub: purse(), top: tabs(), ...HOME[s.room]() };
      return { ...view, key: `${s.room}-${s.view || ""}-${s.step || ""}-`, body: paper() + view.body };
    }

    // The hammer has fallen: the thing is ours.
    // The card itself is read from the storage first (lab.js); a card that is no longer there is shown as the news tell of it.
    function wonScreen() {
      const won = wonNow();
      if (!won) return "";
      const { amount } = won, full = won.item.type === "card" && host.cards().find((card) => card.id === won.item.id);
      if (won.item.type === "card" && !full && !host.loaded()) return "";
      const item = full ? { type: "card", card: full } : asItem(won.item), able = Boolean(full) && !full.worn;
      return `<div class="lab-made lab-won" role="dialog" aria-label="Продано" style="--c:${toneOf(item)}"><div class="lab-made-top"><i class="ray"></i><i class="shade"></i><div class="txt"><h2>${got ? "КУПЛЕНО!" : "ПРОДАНО!"}</h2><p>Твоє за ${uah(amount)}</p></div><div class="card">${picture(item, 3)}</div></div>`
        + `<div class="lab-made-low txt"><div class="lab-rating">${isCard(item) ? "Рейтинг" : nameOf(item)}<b>${markOf(item)}</b></div>${full ? statCells([...speedCells(item.card.chip, item.card), ["До ремонту", item.card, () => `${num(item.card.repairFrom)}–${num(item.card.repairTo)}`, "год"]]) : ""}${able ? go("Поставити на сервер", "wonPut") : ""}${go("На склад", "wonStore", "", { kind: "sec" })}</div></div>`;
    }

    // ---- What the player does ----
    const set = (change) => { s = { ...s, ...change }; host.render(); };
    // `kind` for the server, then the change of the menu when it is done.
    async function send(type, payload, change) { if (await host.send(type, payload)) set(change); }
    const wonDone = () => { const won = wonNow(); if (got) got = null; else markRead([won.id]); return won.item; };
    const thingOf = (key) => { const [type, one, q] = key.split(":"); return type === "card" ? { cardId: one } : { part: one, q: Number(q) }; };
    const ACTS = {
      room: (room) => host.goto("a_" + room),
      filter: (filter) => set({ filter }),
      view: (view) => set({ view, step: null, raise: 0, own: false, sum: "", give: null }),
      stay: () => set({ step: null }),
      step: (step) => set({ step, ...(step === "sure" ? {} : { sum: "", item: null }) }),
      create: (mode) => set(mode === "order" ? { step: "order", sum: "" } : { step: "pick", mode, item: null, sum: "" }),
      raise: (raise) => set({ raise: Number(raise), own: false }),
      own: () => { const lot = lotNow(); set({ own: true, sum: num(leastOf(lot)) }); },
      bid: async (sum) => { const id = s.view; if (await host.send("bid", { id, amount: Number(sum) })) { hits += 1; markRead(news.filter((one) => one.kind === "outbid" && one.lot === id).map((one) => one.id)); set({ step: null, own: false, raise: 0 }); } else set({ step: null }); },
      buy: async (id) => { const { price } = lotNow(), data = await host.send("buy", { id }); if (data) { got = { item: data.result.item, amount: price }; set({ view: null, step: null }); } else set({ step: null }); },
      drop: (id) => send("drop", { id }, { view: null, step: null }),
      undo: (id) => send("undo", { id }, { view: null, step: null }),
      pickGive: (give) => set({ give }),
      give: (arg) => { const [id, key] = arg.split("|"); send("give", { id, ...thingOf(key) }, { view: null, step: null, give: null }); },
      wantType: (type) => set({ want: { ...s.want, type } }),
      wantChip: (chip) => set({ want: { ...s.want, chip } }),
      wantPart: (part) => set({ want: { ...s.want, part } }),
      order: () => { const { type, chip, part, min } = s.want; send("order", { want: type === "card" ? { type, chip, min } : { type, part, min }, price: sumOf(s.sum) }, { step: null, sum: "" }); },
      pick: (key) => set({ step: "form", item: stored().find((item) => keyOf(item) === key), sum: "" }),
      mode: (mode) => set({ mode }),
      hours: (hours) => set({ hours: Number(hours) }),
      sell: () => { const { mode, hours, item } = s; send("sell", { mode, hours, price: sumOf(s.sum), ...thingOf(keyOf(item)) }, { step: null, item: null, sum: "" }); },
      noted: (id) => { markRead([id]); host.render(); },
      wonPut: () => host.toServer(wonDone().id),
      wonStore: () => host.goto("store", { tab: wonDone().type === "card" ? "cards" : "parts" })
    };

    return {
      adopt, every, world, panel, wonScreen, rev: () => market.rev,
      act: (arg) => { const cut = arg.indexOf(":"), run = ACTS[arg.slice(0, cut)]; if (run) run(arg.slice(cut + 1)); },
      input(node) {
        if (node.dataset.auction === "min") return set({ want: { ...s.want, min: Number(node.value) } });
        // The spaces between thousands are put in while the caret is at the end.
        const sum = node.value.replace(/\D/g, "").slice(0, 9), spaced = sum ? num(Number(sum)) : "";
        if (node.selectionStart === node.value.length) node.value = spaced;
        return set({ sum: spaced });
      },
      // What stood in the menu is read when the player goes on.
      enter: (room) => { if (told) markRead([told.id]); told = null; s = fresh(room); },
      leave: () => { if (told) markRead([told.id]); told = null; },
      // For the top of the screen, wherever the player is: [what has happened, where to look].
      strip: () => { const [first] = papers(); return first ? [sayNews(first)[0], first.kind === "outbid" && market.lots.some((lot) => lot.id === first.lot) ? "a_bid" : "a_mine"] : null; },
      back: () => set(s.step === "sure" ? { step: null } : s.step === "form" ? { step: "pick", item: null } : { step: null, view: null, item: null }),
      stateFor: (id) => {
        if (id === "a_bid") { const lost = market.lots.some((lot) => lot.was && !lastOf(lot).mine); return lost ? ["Перебили", "debt"] : live().length ? [String(live().length), ""] : null; }
        if (id === "a_lot") return fixed().length ? [String(fixed().length), ""] : null;
        return id === "a_order" && market.orders.length ? [String(market.orders.length), ""] : null;
      },
      viewing: () => (host.open() ? s.view : null), isWon: () => Boolean(wonNow()), closeWon: () => ACTS.wonStore(),
      fonts: () => { painter.reset(); faces.clear(); }
    };
  }

  root.CrypLabAuction = { create, things, ROOMS, feeOf, leastOf, suits };
})(typeof self !== "undefined" ? self : this);
