(function (root, factory) {
  "use strict";
  const api = factory(typeof module === "object" && module.exports ? require("./lab-numbers.js") : root.CrypLabNumbers);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypLab = api;
})(typeof self !== "undefined" ? self : this, function (N) {
  "use strict";

  /*
   * Laboratory (browser): the way in, the building and every panel. Loaded by game.js (openLab) on the first visit.
   * The server owns the laboratory (Cloud Function labAction, functions/lib/lab-engine.js): this file shows what it
   * returned, moves the timers and the wallets between two answers, and sends what the player wants to do.
   *
   *  - The top half (constants, `live`, `panel`, `plates`, `art` ...) is pure: state in, HTML out. tests/lab.test.js reads it.
   *  - create() holds the only running laboratory: the screen, the camera, the lift, the entrance and the requests.
   *  - Everything is drawn with patch(): the new HTML is compared with the page and only the difference is changed, so a
   *    timer that ticks every second never disturbs a slider, a typed sum or a scrolled list.
   * Rules: docs/lab/RULES.md. Look, sizes and timings: docs/lab/DESIGN.md and docs/lab/mockups.
   */
  const ART = "assets/lab/";
  // The building and its layers are one drawing: a new one gets a new number, so that the browser never mixes it with an old piece.
  const partOf = (name) => `${ART}${name}.png?v=2`;
  const { MACHINES, CRAFT, RAW, CHIP_IDS, PRICES, RAW_NAMES, isOwnChip } = N;
  const CHIP_NAMES = { ...N.CHIP_NAMES }; // the own coins of the player join it as "own:c2" ... (ownWallets)

  // ---- The building, in screen pixels (assets/lab/layout.json, already x2) ----
  const WORLD = { width: 1606, height: 1740, lift: 1508, tops: [160, 392, 624, 856, 1088, 1336] };
  const FLOORS = ["5 · Ринок монет", "4 · Аукціон", "3 · Дизайн", "2 · Поле лабораторії", "1 · Майстерня", "П · Підвал"];
  const FIELD_FLOOR = 3;
  const PINK = "#FF4FA8", CYAN = "#3FE0FF", GOLD = "#FBBF24", GREEN = "#4ADE80", VIOLET = "#8B6CFF", QUIET = "#6D5FD0";
  const SHADES = { [PINK]: "#B8237A", [CYAN]: "#1689B8", [GOLD]: "#92400E", [GREEN]: "#14604E", [VIOLET]: "#4C3A9A", [QUIET]: "#2A2160", "#FF9B7D": "#A8432C", "#A99CF0": "#4C3A9A", "#A78BFA": "#4C3A9A", "#FFE3A8": "#8A6A2A", "#FFC59A": "#8A4A5E", "#9BD8FF": "#2F5C9E", "#C9A8FF": "#4F2F9E" };
  // Every thing the player can press: [name, centre x, floor (0 is the top one), colour, box of the button].
  const THINGS = {
    mem: ["Пам’ять", 124, 4, PINK, [33, 1104, 182, 204]],
    cool: ["Охолодження", 308, 4, CYAN, [217, 1104, 182, 204]],
    power: ["Живлення", 492, 4, GOLD, [401, 1104, 182, 204]],
    board: ["Плата", 676, 4, GREEN, [585, 1104, 182, 204]],
    firm: ["Прошивка", 860, 4, VIOLET, [769, 1104, 182, 204]],
    chip: ["Чип", 1044, 4, "#A99CF0", [953, 1104, 182, 204]],
    multi: ["Мультистанок", 1228, 4, GOLD, [1137, 1104, 182, 204]],
    table: ["Стіл збирання", 1412, 4, CYAN, [1321, 1104, 182, 204]],
    s1: ["Сервер 1", 1388, 3, CYAN, [1290, 872, 196, 204]],
    s2: ["Сервер 2", 956, 3, CYAN, [858, 872, 196, 204]],
    s3: ["Сервер 3", 464, 3, CYAN, [366, 872, 196, 204]],
    fund: ["Фонд", 680, 5, PINK, [625, 1352, 110, 232]],
    meter: ["Щитова", 900, 5, CYAN, [820, 1352, 160, 232]],
    vault: ["Сховище", 1126, 5, GOLD, [1011, 1352, 230, 232]],
    store: ["Склад", 1414, 5, VIOLET, [1326, 1352, 176, 232]],
    soon0: ["Ринок монет", null, 0, QUIET],
    soon1: ["Аукціон", null, 1, QUIET],
    soon2: ["Дизайн", null, 2, QUIET]
  };
  // The machines of the design floor join THINGS as "d_paint", "d_press" ... when the server sends `lab.design` (lab-studio.js).
  const isStudio = (id) => id.startsWith("d_");
  // The places of the auction hall join THINGS as "a_bid", "a_lot" ... when the server sends `lab.market` (lab-auction.js).
  const isHall = (id) => id.startsWith("a_");
  // The places of the market of coins join THINGS as "m_rates" ... when the server sends `lab.coins` (lab-exchange.js).
  const isFair = (id) => id.startsWith("m_");
  // The cat (lab-cat.js) joins THINGS as "cat" while its menu is open: it is pressed itself and has no plate.
  const isMenu = (id) => isStudio(id) || isHall(id) || isFair(id); // their menus are tall
  // What is there: without the studios their floor is dark, with them it has no "скоро".
  const isThere = (id, { studio, auction, exchange }) => (id === "cat" ? false : isStudio(id) ? Boolean(studio) : isHall(id) ? Boolean(auction) : isFair(id) ? Boolean(exchange) : !(id === "soon2" && studio) && !(id === "soon1" && auction) && !(id === "soon0" && exchange));
  const SOON_ROOMS = [80, 450, 850, 1230]; // the sign "скоро" stands in every room of the dark floors
  const SERVERS = ["s1", "s2", "s3"];
  // Native pixels of building.png. Each layer is a strip: the base picture and 3 frames.
  const LAYERS = {
    mem: [34, 617, 56, 6], multi: [502, 531, 190, 134], store: [661, 698, 92, 86], fund: [287, 665, 93, 150], meter: [380, 665, 120, 143], vault: [500, 665, 167, 125],
    chip: [414, 544, 214, 124] // over the light of the multi-machine: one strip without it, another with it
  };
  const RACKS = [[649, 451], [433, 451], [187, 451]];
  // Every server has its own look, server-1.png ... server-3.png (drawn by docs/lab/mockups/servers/servers.py): the first row is the rack
  // (at rest, then the 4 steps of its movement, then the light that runs over it), the others are the slots: SLOT_KINDS, then
  // the three coins in steps 1 to 3 and at their brightest, then the sparks of a worn card.
  const LOWER = (server, slot) => [0, 7 - (slot % 3) * 2, 1][server]; // how much lower than on server 1 a card stands in the tile of its slot
  const RACK_TILE = [106, 94], SLOT_TILE = [62, 45], SLOT_KINDS = ["shut", "", "worn", "cryp", "blue", "bitc"];
  const SLOT_AT = [[5, 5, 25], [4, 12, 23], [4, 4, 25]]; // the first slot of every rack and the step down to the next
  const FRAMES = ["", "lab-f1", "lab-f2", "lab-f3"];

  // The camera: where floor `f` is, how far the picture is moved up for a cabin at `c`, and back.
  const cabinAt = (floor) => WORLD.tops[floor] + (floor === 5 ? 122 : 116);
  const LIFT_TOP = cabinAt(0), LIFT_BOTTOM = cabinAt(5);
  const scrollUp = (c, height) => Math.max(0, WORLD.height - height) * (c - LIFT_TOP) / (LIFT_BOTTOM - LIFT_TOP);
  // A wide screen (a computer) shows every floor whole: the picture (1666 px with the shaft) is scaled to the width.
  const FULL_WIDTH = 1666, WIDE = 760;
  // A phone turned on its side (low and long) is no computer, however wide: the building keeps its size (x1), the lift stands
  // at the right edge of the screen, the exit and the guide live over the top floor and there is no strip at the bottom.
  const FLAT = 500, SHAFT = 66;
  const isFlat = (width, height) => width > height && height < FLAT;
  const isWideOf = (width, height) => width >= WIDE && !isFlat(width, height);
  const fitOf = (width, height) => (isWideOf(width, height) ? Math.min(2, width / FULL_WIDTH) : 1);
  const FLOOR_STEP = WORLD.tops[1] - WORLD.tops[0], LIFT_PULL = 90; // one floor of the lift for 90 px of the finger
  const nearestFloor = (c) => WORLD.tops.reduce((best, _, floor) => (Math.abs(cabinAt(floor) - c) < Math.abs(cabinAt(best) - c) ? floor : best), 0);

  // ---- What the player reads ----
  const COINS = { cryp: ["CRYP", PINK, "с"], blue: ["Blue", CYAN, "с"], bitc: ["Bitc", "#FFAD3D", "год"] };
  const CARD_PRICES = { cryp: 10000, blue: 1000, bitc: 20 }; // the bank card of a currency costs its own coins (bank.js)
  // The cards of the vault, in the order they are swiped: [what the card is called, its colour].
  const WALLETS = { uah: ["₴", "#4ADE80"], cryp: ["CRYP", "#FF7ABC"], blue: ["Blue", CYAN], bitc: ["Bitc", "#FFAD3D"] };
  const WALLET_IDS = Object.keys(WALLETS);
  // Every issued coin of the player has a card too, after the others: create() keeps them in WALLETS as "own:c2" ...
  const isOwn = (currency) => currency.startsWith("own:");
  // So has every coin of another player this one has bought: "coin:m3", its number in lab.coinCards.
  const isBought = (currency) => currency.startsWith("coin:");
  const isMinted = (currency) => isOwn(currency) || isBought(currency);
  const walletIds = () => WALLET_IDS.concat(Object.keys(WALLETS).filter(isOwn), Object.keys(WALLETS).filter(isBought));
  const numbersOf = (lab) => ({ ...lab.numbers, ...Object.fromEntries(Object.entries(lab.coinCards || {}).map(([id, number]) => ["coin:" + id, number])) });
  // Both kinds of coins on the picture of a card or beside a name.
  const coinFace = (currency) => (isBought(currency) ? traded && traded.coinFace(currency.slice(5)) : painted && painted.coinFace(currency.slice(4))) || "";
  const CARD_STEP = 332; // a card and the gap to the next one
  const DOTS_MOST = 12; // under more cards than this there is a number instead of the dots
  const HOLD_S = 10; // the sender may cancel during this time (transfers.js, HOLD_MS)
  const RAW_OF = { cu: "міді", al: "алюмінію", pl: "пластику", si: "кремнію" };
  const RAW_COLORS = { cu: "#E08A4A", al: "#B9C6E8", pl: PINK, si: "#6FD6E8" };
  // [name, picture, colour, "choose ...", "improving of ..."]
  const PARTS = {
    chip: ["Чип", "p_chip", "#A99CF0", "чип", "чипа"], mem: ["Пам’ять", "p_mem", PINK, "пам’ять", "пам’яті"], cool: ["Охолодження", "p_cool", CYAN, "охолодження", "охолодження"],
    power: ["Живлення", "p_power", GOLD, "живлення", "живлення"], board: ["Плата", "p_board", GREEN, "плату", "плати"], firm: ["Прошивка", "p_firm", "#A48BFF", "прошивку", "прошивки"]
  };
  const SLIDERS = {
    mem: ["Частота калібрування", "Тиск преса", "Синхронізація шин"], cool: ["В’язкість пасти", "Кут лопатей", "Щільність радіатора"],
    power: ["Напруга пайки", "Фаза струму", "Пульсація струму"], firm: ["Глибина компіляції", "Ключ шифрування", "Рівень оптимізації"],
    board: ["Товщина шару", "Температура печі", "Кількість шарів"], chip: ["Фокус променя", "Чистота пластини", "Глибина травлення"]
  };
  const START_SLIDERS = [50, 50, 50, 50];
  const PART_TYPES = ["chip"].concat(MACHINES);

  const num = (value, digits = 0) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: digits });
  const uah = (value) => Number(value).toLocaleString("uk-UA", { minimumFractionDigits: Number.isInteger(N.round(value, 2)) ? 0 : 2, maximumFractionDigits: 2 }) + " ₴";
  const grams = (value) => num(value) + " г";
  const percent = (q) => num(q / 4, 2) + " %";
  const count = (n, one, few, many) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? few : many}`;
  // Coins, rounded down so that never more is shown than there is: the bigger the sum, the fewer digits.
  function coins(value) {
    const digits = value >= 10000 ? 0 : value >= 1000 ? 1 : value >= 100 ? 2 : 3;
    return num(Math.floor(value * Math.pow(10, digits) + 1e-6) / Math.pow(10, digits), digits);
  }
  const moneyOf = (currency, value) => (currency === "uah" ? uah(value) : `${num(value, 6)} ${COINS[currency][0]}`);
  // A typed sum: spaces and a comma are fine. NaN when it is not a number.
  const typed = (value) => (/^\d+([.,]\d*)?$/.test(value.replace(/[\s\u00a0\u202f]/g, "")) ? Number(value.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".")) : NaN);
  const kyivDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kiev", year: "numeric", month: "2-digit", day: "2-digit" }); // like the server's dayKey
  const speedOf = (chip, speed) => num(speed, chip === "bitc" || isOwnChip(chip) ? 1 : 3);
  const unitOf = (chip) => `${COINS[chip][0]}/${COINS[chip][2]}`;
  const clock = (ms) => new Date(ms).toLocaleTimeString("uk-UA", { timeZone: "Europe/Kiev", hour: "2-digit", minute: "2-digit" });
  const timeLeft = (ms) => (ms > N.MINUTE_MS ? Math.ceil(ms / N.MINUTE_MS) + " хв" : Math.max(1, Math.ceil(ms / 1000)) + " с");
  const minutes = (ms) => num(ms / N.MINUTE_MS, 1) + " хв";

  // ---- Small pieces of HTML. Every value in them is a number, a server id or a text of this file. ----
  const ICONS = { back: "M15 6l-6 6 6 6", next: "M9 6l6 6-6 6", close: "M6 6l12 12M18 6L6 18", yes: "M4 13l5 5L20 6",
    swap: "M4 8h15m-4-4l4 4-4 4M20 16H5m4-4l-4 4 4 4", copy: "M8 8h12v12H8zM4 16V4h12", plus: "M12 5v14M5 12h14", alert: "M12 4v10M12 19v1", search: "M4 4h10v10H4zM15 15l5 5",
    into: "M12 4v12M7 11l5 5 5-5M5 20h14", out: "M12 17V5M7 10l5-5 5 5M5 20h14", turn: "M4 3h7v13H4zM13 20h8v-7h-7M15 3c3 0 5 2 5 5m-3-2l3 3 3-3", light: "M13 3L6 13h5l-1 8 7-11h-5z",
    chip: "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4", bank: "M3 9l9-6 9 6zM5 12v6M10 12v6M14 12v6M19 12v6M3 21h18", vaultBank: "M3 3h18v16H3zM6 19v2M18 19v2M12 7v8M8 11h8"
  };
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"></path></svg>`;
  const sprite = (name, k = 1, style = "") => `<i class="lab-sprite" aria-hidden="true" style="${N.spriteStyle(name, k)};${style}"></i>`;
  // A nickname is what another player has typed: never let it become a part of the page.
  const plain = (value) => String(value).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
  const row = (label, value, tone = "") => `<div class="lab-row"><span>${label}</span><b class="${tone}">${value}</b></div>`;
  const text = (value, tone = "") => `<p class="lab-text ${tone}">${value}</p>`;
  const warn = (value, tone = "") => `<div class="lab-warn ${tone}">${value}</div>`;
  const none = (value, tone = "") => `<div class="lab-none ${tone}">${value}</div>`;
  const main = (...items) => `<div class="lab-main">${items.join("")}</div>`;
  // `off`: not possible now. `wait`: a request is on the way, so nothing can be sent twice.
  const button = (label, act, { kind = "", arg = "", off = false, wait = false } = {}) => `<button type="button" class="lab-btn ${kind}" data-do="${act}" data-arg="${arg}"${off || wait ? " disabled" : ""}>${label}</button>`;
  const pair = (left, right, tone = "") => `<div class="lab-pair ${tone}">${left}${right}</div>`;

  // ---- The laboratory between two answers of the server ----

  // Cards that stand on a server, with their places: [{ card, server, slot }].
  const placed = (lab) => lab.servers.flatMap((server, s) => (server ? server.slots.map((id, slot) => ({ card: id && lab.field[id], server: s, slot })) : [])).filter((item) => item.card);
  const jobOf = (machine, now) => (!machine || !machine.job ? "free" : machine.job.endsAt > now ? "busy" : "done");

  /*
   * The laboratory at `now`: the wallets and the meter moved on from `settledAt` as the server will do it, the light bills
   * (a bill whose time is over is a debt already) and the cards that mine. The server has the last word.
   */
  function live(lab, now) {
    const { bills, debt: known, meterKwMs, meterHour, autoPay, prepaid = 0 } = lab.electricity;
    const rest = (bill) => N.round(bill.amount - (bill.paid || 0), 2);
    const waiting = bills.filter((bill) => bill.status === "unpaid" && rest(bill) > 0);
    const late = waiting.filter((bill) => bill.dueAt <= now);
    const due = waiting.filter((bill) => bill.dueAt > now);
    const sum = (list) => N.round(list.reduce((total, bill) => total + rest(bill), 0), 2);
    const debt = N.round(known + sum(late), 2);
    const working = debt > 0 ? [] : placed(lab).filter((item) => !item.card.worn);
    const ms = Math.max(0, now - lab.settledAt);
    // The wallets, and under "own:c2" the own coins that wait for their next batch: what the server has counted already and what has come since.
    const vault = { ...lab.vault };
    Object.entries(lab.mined || {}).forEach(([id, n]) => { vault["own:" + id] = n; });
    if (hasCoins(lab)) lab.coins.coins.forEach((coin) => { if (!coin.mine && (lab.coinCards || {})[coin.id]) vault["coin:" + coin.id] = coin.hold.n; });
    working.forEach(({ card }) => { vault[card.chip] = (vault[card.chip] || 0) + N.speedPerMs(card.chip, card.speed) * ms; });
    return {
      vault, debt, due, unpaid: sum(due), owed: N.round(debt + sum(due), 2), autoPay, prepaid, working,
      dueAt: due.length ? Math.min(...due.map((bill) => bill.dueAt)) : null,
      kw: working.reduce((total, { card }) => total + card.kw, 0),
      meterKwh: (meterKwMs + working.reduce((total, { card }) => total + card.kw, 0) * Math.min(ms, Math.max(0, meterHour + N.HOUR_MS - lab.settledAt))) / N.HOUR_MS
    };
  }

  const hasParts = (lab, type) => Object.values(lab.parts[type]).some((n) => n > 0);
  // The chip machine works when there is a market of coins; before that it stands switched off.
  const hasCoins = (lab) => Boolean(lab && lab.coins);
  // The market of coins comes only with some of the answers; between them the last one stays.
  // The Bitc on sale come only with some answers too.
  const withCoins = (next, before) => ({ ...(before && before.bitcMarket ? { bitcMarket: before.bitcMarket } : {}), ...(hasCoins(before) ? { coins: before.coins } : {}), ...next });
  const craftOf = (lab) => (hasCoins(lab) && lab.parts.chip ? CRAFT : MACHINES);
  // A chip on the table and in the storage: "bitc"; "own:c2:320" is bound to the coin c2 and has 80 %; "new:320" belongs to no coin yet.
  const chipOf = (value) => { const [kind, coin, q] = String(value).split(":"); return kind === "own" ? { id: `own:${coin}`, q: Number(q) } : { id: String(value), q: 0 }; };
  const boundOf = (lab) => Object.entries(lab.bound || {}).flatMap(([coin, chips]) => Object.entries(chips).map(([q, n]) => ({ type: "chip", value: `own:${coin}:${q}`, n }))).filter((pile) => pile.n > 0 && COINS[chipOf(pile.value).id]).sort((a, b) => chipOf(b.value).q - chipOf(a.value).q);
  const freshOf = (lab) => (hasCoins(lab) ? Object.entries(lab.parts.chip || {}).map(([q, n]) => ({ type: "chip", value: "new:" + q, n })).filter((pile) => pile.n > 0).sort((a, b) => b.value.slice(4) - a.value.slice(4)) : []);
  // The picture of a chip; a bound one carries its coin.
  const chipPicture = (value) => (String(value).startsWith("new:") ? sprite("p_chip") : isOwnChip(chipOf(value).id) ? `<i class="lab-own-chip" aria-hidden="true">${sprite("p_chip")}${painted ? `<img alt="" src="${painted.coinFace(chipOf(value).id.slice(4))}">` : ""}</i>` : sprite("ch_" + value));
  // The cards of own coins look on a server like those of the nearest of the three colours.
  function kindOfCard(card) {
    if (card.worn) return "worn";
    if (!isOwnChip(card.chip)) return card.chip;
    const parse = (colour) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)), own = parse((COINS[card.chip] || COINS.bitc)[1]);
    const far = (chip) => parse(COINS[chip][1]).reduce((sum, value, i) => sum + (value - own[i]) ** 2, 0);
    return CHIP_IDS.reduce((best, chip) => (far(chip) < far(best) ? chip : best));
  }
  const isStoreEmpty = (lab, cards) => !RAW.some((item) => lab.raw[item]) && !CHIP_IDS.some((chip) => lab.chips[chip]) && !craftOf(lab).some((type) => hasParts(lab, type)) && !boundOf(lab).length && !(cards && cards.length);

  // ---- The picture ----

  // What the player has painted (lab-studio.js); create() sets it while the studios are open.
  let painted = null;
  let traded = null; // the market of coins (lab-exchange.js), for the cards of the coins the player has bought

  // building.png and its frames, then one layer for each thing the player has (docs/lab/DESIGN.md, section 3).
  function art({ lab, cards, now }) {
    const { vault, debt, working } = live(lab, now);
    const picture = (style) => ["building", "building-f1", "building-f2", "building-f3"].map((name, i) => `<img alt="" draggable="false" class="${FRAMES[i]}" src="${partOf(name)}" style="${style}">`).join("");
    const box = (x, y, w, h, style, inner = "", tone = "") => `<span class="${tone}" style="left:${x * 2}px;top:${y * 2}px;width:${w * 2}px;height:${h * 2}px;${style}">${inner}</span>`;
    const shown = {
      chip: hasCoins(lab), mem: Boolean(lab.machines.mem.job) || hasParts(lab, "mem"), multi: Boolean(lab.multi), store: !isStoreEmpty(lab, cards),
      fund: lab.fund > 0, meter: working.length > 0, vault: Object.values(vault).some((value) => value > 0)
    };
    let html = picture("left:0");
    Object.entries(LAYERS).forEach(([name, [x, y, w, h]]) => {
      if (shown[name]) html += box(x, y, w, h, "", FRAMES.map((tone, i) => `<i class="${tone}" style="background:url(${partOf(name === "chip" && lab.multi ? "chip-multi" : name)}) ${-i * w * 2}px 0/${w * 8}px ${h * 2}px"></i>`).join(""));
    });
    lab.servers.forEach((server, s) => {
      if (!server) return;
      const [x, y] = RACKS[s], [rackW, rackH] = RACK_TILE, [slotW, slotH] = SLOT_TILE;
      const tile = (left, top, w, h, sheetX, sheetY, tone = "", style = "") => box(left, top, w, h, `background:url(${ART}server-${s + 1}.png?v=2) ${-sheetX * 2}px ${-sheetY * 2}px/2604px 728px${style}`, "", tone);
      const kinds = server.slots.map((id, slot) => {
        const card = id && lab.field[id];
        return slot >= server.columns * N.SLOTS_PER_COLUMN ? "shut" : !card ? "" : kindOfCard(card);
      });
      const rack = (n) => tile(0, 0, rackW, rackH, n * rackW, 0);
      // `column` of the sheet: what stands there; a coin has 3 more steps and its light, 3 columns on each; the sparks begin at 18.
      const slots = (list, column) => list.map((slot) => tile(1 + Math.floor(slot / 3) * 42, 2 + (slot % 3) * 25, slotW, slotH, column(slot) * slotW, rackH + slot * slotH)).join("");
      const step = (n) => (slot) => SLOT_KINDS.indexOf(kinds[slot]) + n * 3;
      const all = kinds.map((_, slot) => slot), shining = all.filter((slot) => CHIP_IDS.includes(kinds[slot])), worn = all.filter((slot) => kinds[slot] === "worn");
      const layer = (tone, content) => (content ? `<i class="${tone}">${content}</i>` : "");
      // The cards the player has painted, over the usual ones and over their light, which would wash the colours out.
      const own = (n) => (painted ? shining.map((slot) => { const face = painted.slotFace(server.slots[slot], n); return face ? box(1 + Math.floor(slot / 3) * 42, 2 + (slot % 3) * 25 + LOWER(s, slot), slotW, slotH, `background:url(${face}) 0 0/100% 100%`) : ""; }).join("") : "");
      // The shining cards come last: their light falls on the slots around them.
      let inner = rack(0) + slots(all.filter((slot) => !shining.includes(slot)), step(0)) + slots(shining, step(0));
      // The cabinet (server 2) has a lamp for each slot at the top.
      if (s === 1) inner += worn.concat(shining).map((slot) => box(81 + (slot % 3) * 4, 12 + Math.floor(slot / 3) * 3, 3, 2, `background:${kinds[slot] === "worn" ? GOLD : COINS[kinds[slot]][1]}`, "", kinds[slot] === "worn" && debt <= 0 ? "lab-alarm" : "")).join("");
      // During a debt nothing works, so nothing moves.
      if (debt <= 0) {
        const light = (left, top, tone, style) => tile(left, top, 15, 15, 5 * rackW, 0, tone, style);
        if (shining.length) {
          // The fans turn; the cards breathe with light, every second one in its turn.
          inner += rack(1) + FRAMES.slice(1).map((tone, i) => layer(tone, rack(i + 2) + slots(shining, step(i + 1)))).join("")
            + layer("lab-glow", slots(shining.filter((_, i) => i % 2 === 0), step(4))) + layer("lab-glow late", slots(shining.filter((_, i) => i % 2), step(4)))
            + own(0) + layer("lab-f0", own(4)) + FRAMES.slice(1).map((tone, i) => layer(tone, own(i + 1))).join("");
          // The light of the server: along the shelves with working cards, behind the grille, around the neon tube.
          if (s === 0) inner += [0, 1, 2].filter((shelf) => shining.some((slot) => slot % 3 === shelf)).map((shelf) => light(4, [27, 52, 78][shelf], "lab-run1", `;animation-delay:${-shelf * 1.3}s`)).join("");
          else inner += s === 1 ? light(36, 7, "lab-run2") : light(3, 3, "lab-run3");
        }
        // Sparks under the wrench of a worn card.
        inner += [1, 2, 3].map((n) => layer("lab-spark" + n, slots(worn, () => 17 + n))).join("");
      } else inner += own(0);
      html += box(x - 8, y - 8, rackW, rackH, `--d:${-s * 1.1}s`, inner);
    });
    if (debt > 0) {
      html += box(0, 432, 754, 109, "background:rgba(6,3,20,.7)");
      [694, 478, 232].forEach((x) => {
        html += box(x - 13, 432, 90, 70, "background:radial-gradient(closest-side at 50% 20%,rgba(255,72,96,.6),rgba(255,72,96,0))", "", "lab-alarm") + box(x + 26, 434, 12, 8, `background:url(${ART}lamp.png) 0 0/100% 100%`);
      });
    }
    // The lift shaft stands between x = 1508 and the outer wall, so the picture is shown in two parts.
    return `<div style="left:0;width:${WORLD.lift}px">${html}</div><div style="left:1574px;width:92px">${picture(`left:0;width:92px;object-fit:cover;object-position:${-WORLD.lift}px 0`)}</div>`;
  }

  // The dark floors, and the chip machine: it makes only chips of the players' own coins, and there are none yet.
  const isSoon = (id, lab) => (id === "chip" && !hasCoins(lab)) || id.startsWith("soon");

  // The state of a thing on its sign: [text, look].
  function tagOf(id, { lab, now, auction, exchange }) {
    if (isSoon(id, lab)) return ["скоро", "soon"];
    if (isHall(id)) return auction ? auction.stateFor(id) : null;
    if (isFair(id)) return exchange ? exchange.stateFor(id) : null;
    if (id === "multi" && !lab.multi) return ["купити", "warm"];
    const machine = id === "multi" ? lab.multi : lab.machines[id];
    if (machine) {
      const state = jobOf(machine, now);
      return state === "busy" ? [timeLeft(machine.job.endsAt - now), "busy"] : state === "done" ? ["Готово", "done"] : null;
    }
    const server = SERVERS.indexOf(id);
    if (server >= 0) return !lab.servers[server] ? ["купити", ""] : placed(lab).some((item) => item.server === server && item.card.worn) ? ["Ремонт", "busy"] : null;
    if (id !== "meter") return null;
    const { debt, dueAt } = live(lab, now);
    return debt > 0 ? ["Борг", "debt"] : dueAt ? ["Сплатити до " + clock(dueAt), "pay"] : null;
  }

  function plates(c) {
    const plate = (id, [left, top, width, height], extra = "") => {
      const [name, , floor, color] = THINGS[id];
      const tag = tagOf(id, c);
      const tone = isSoon(id, c.lab) ? "soon" : floor === 5 ? "low" : "";
      return `<button type="button" class="${tone}" data-do="open" data-arg="${id}"${extra} style="left:${left}px;top:${top}px;width:${width}px;height:${height}px;--c:${color};--s:${SHADES[color]}"><span>${name}${tag ? `<span class="lab-tag ${tag[1]}">${tag[0]}</span>` : ""}</span></button>`;
    };
    const moving = c.studio && c.studio.arranging();
    return Object.keys(THINGS).filter((id) => isThere(id, c) && !(moving && isStudio(id))).map((id) => (id.startsWith("soon")
      ? SOON_ROOMS.map((x, i) => plate(id, [x, WORLD.tops[THINGS[id][2]] + 16, 220, 204], i ? ' tabindex="-1" aria-hidden="true"' : "")).join("")
      : plate(id, THINGS[id][4]))).join("") + (moving ? c.studio.places() : "");
  }

  // The strip at the bottom: the things of this floor and the lift. The frame (what is on the screen) moves with the camera.
  function minimap(c) {
    const dots = Object.keys(THINGS).filter((id) => THINGS[id][2] === c.ui.floor && THINGS[id][1] && isThere(id, c)).map((id) => {
      const tag = tagOf(id, c);
      return `<i class="${tag && ["busy", "done"].includes(tag[1]) && !SERVERS.includes(id) ? tag[1] : ""}" style="left:${(THINGS[id][1] / WORLD.width * 100).toFixed(2)}%"></i>`;
    }).join("");
    const pet = c.cat && c.cat.isSeen() && c.cat.spot()[1] === c.ui.floor ? `<i class="cat" style="left:${(c.cat.spot()[0] / WORLD.width * 100).toFixed(2)}%"></i>` : "";
    return `<div class="lab-map" aria-hidden="true">${dots}${pet}<i class="lift" style="left:${((WORLD.lift + 36) / WORLD.width * 100).toFixed(2)}%"></i><b></b></div>`;
  }

  // Over the building: the debt under the title, the cards that have stopped at the bottom (said once, on the entry).
  // `turn`: the advice to turn the phone on its side; it waits until the message about the cards is closed.
  function alerts({ lab, now, auction, exchange }, note, turn = false) {
    const { debt } = live(lab, now);
    const worn = placed(lab).filter((item) => item.card.worn);
    const [title, more] = worn.length === 1 ? [`Карта ${CHIP_NAMES[worn[0].card.chip] || ""} зупинилась`, "Їй потрібен ремонт на мультистанку."] : ["Зупинились " + count(worn.length, "карта", "карти", "карт"), "Їм потрібен ремонт на мультистанку."];
    const news = debt > 0 ? null : (auction && auction.strip()) || (exchange && exchange.strip()); // the debt goes first: there is one place at the top
    return (debt > 0 ? `<button type="button" class="lab-strip" data-do="open" data-arg="meter"><span>Борг ${uah(debt)}</span><span>Сплатити →</span></button>` : "")
      + (news ? `<button type="button" class="lab-strip news" data-do="open" data-arg="${news[1]}"><span>${news[0]}</span><span>${isFair(news[1]) ? "Ринок монет" : "Аукціон"} →</span></button>` : "")
      + (note && worn.length ? `<div class="lab-note" role="status"><div><b>${title}</b><p>${more}</p></div><button type="button" data-do="noted" aria-label="Закрити">${icon("close")}</button>${button(lab.multi ? "До мультистанка" : "Купити мультистанок · " + uah(PRICES.multi), "open", { arg: "multi", kind: "gold" })}</div>`
        : turn ? `<div class="lab-note turn" role="status"><i>${icon("turn")}</i><div><b>Поверни телефон</b><p>Горизонтально лабораторію видно краще. Якщо екран не повертається, увімкни автоповорот.</p></div><button type="button" data-do="turned" aria-label="Закрити">${icon("close")}</button></div>` : "");
  }

  const adminIcon = () => '<button type="button" class="lab-admin-icon" data-do="admin" aria-label="Адмін-консоль гри">\u2699</button>';

  const bookIcon = ({ lab }) => {
    const page = (n) => `<span class="lab-p${n}">${sprite("bk" + n, 2)}</span>`;
    return `<button type="button" class="lab-book-icon ${lab.bookOpened ? "" : "new"}" data-do="book" aria-label="Відкрити посібник лаборанта">${[0, 1, 2, 3].map(page).join("")}${lab.bookOpened ? "" : '<b aria-hidden="true">!</b>'}</button>`;
  };

  // ---- Panels: { title, sub, back, tabs, body, foot }. `ui.step` is the screen inside a panel; `foot` never scrolls away. ----

  const tabsOf = (ui, list) => `<div class="lab-tabs" role="group" aria-label="Дії">${list.map(([id, name]) => `<button type="button" data-do="tab" data-arg="${id}" aria-pressed="${ui.tab === id}">${name}</button>`).join("")}</div>`;

  // What a part gives to a card. `chip`: the card already has this chip.
  function effectOf(type, value, chip) {
    if (type === "chip" && String(value).startsWith("new:")) return Number(value.slice(4)) ? `до ${num(value.slice(4) / 4, 1)} монет за годину` : "спершу покращ його";
    if (type === "chip" && isOwnChip(chipOf(value).id)) return `до ${num(chipOf(value).q / 4, 1)} монет за годину`;
    if (type === "chip") {
      const { min, max, per } = N.CHIPS[value];
      return `від ${num(min, 3)} до ${num(max, 3)} за ${per === "s" ? "секунду" : "годину"}`;
    }
    const share = value / N.Q_MAX;
    if (type === "mem" && chip && isOwnChip(chipOf(chip).id)) return `візьме ${num(50 + 50 * share, 1)} % монет чипа`;
    if (type === "mem" && chip) return `до ${speedOf(chip, N.CHIPS[chip].min + (N.CHIPS[chip].max - N.CHIPS[chip].min) * share)} ${unitOf(chip)}`;
    if (type === "mem") return value ? `приріст швидкості ${percent(value)}` : "найменша швидкість";
    if (type === "cool") return value ? `тримає пам’ять до ${percent(value)}` : "пам’ять не дасть приросту";
    if (type === "power") return value ? `світла менше на ${num(share * 50, 1)} %` : "звичайне споживання";
    if (type === "board") return `до ремонту ${num(3 + 9 * share)}–${num(6 + 18 * share)} год`;
    return `без тебе ${Math.round(1 + 59 * share)} хв`;
  }

  // The same parts lie in one pile. Chips first, then the strongest: [{ type, value, n }].
  const pilesOf = (lab, type) => (type === "chip" ? boundOf(lab).concat(CHIP_IDS.map((chip) => ({ type, value: chip, n: lab.chips[chip] })))
    : Object.keys(lab.parts[type]).map(Number).sort((a, b) => b - a).map((q) => ({ type, value: q, n: lab.parts[type][q] }))).filter((pile) => pile.n > 0);

  // One pile. With `act` it is a button (the part is being chosen).
  function pileRow({ type, value, n }, { act = "", chip = "" } = {}) {
    const isChip = type === "chip";
    const [name, picture, color] = PARTS[type];
    const { id, q } = isChip ? chipOf(value) : {}, made = isChip && value.startsWith("new:"), share = made ? Number(value.slice(4)) : q;
    const inner = `${isChip ? chipPicture(value) : sprite(picture)}<span><b>${made ? "Твій чип" : isChip ? "Чип " + CHIP_NAMES[id] : name}</b><small>${effectOf(type, value, chip)}</small></span><strong class="${value && value !== "new:0" ? "" : "zero"}">${isChip ? (made || q ? percent(share) : "") : percent(value)}<em>× ${n}</em></strong>`;
    const style = `style="--c:${isChip && !made ? COINS[id][1] : color}"`;
    return act ? `<button type="button" class="lab-part" data-do="${act}" data-arg="${type}:${value}" ${style}>${inner}</button>` : `<div class="lab-part" ${style}>${inner}</div>`;
  }
  // What an improved part does for a card, in one line of the result.
  function gainOf(type, q) {
    const share = q / N.Q_MAX;
    if (type === "chip") return ["Монет за годину", "до " + num(q / 4, 1)];
    if (type === "mem") return ["Приріст швидкості", percent(q)];
    if (type === "cool") return ["Тримає пам’ять", "до " + percent(q)];
    if (type === "power") return ["Споживання карти", `−${num(share * 50, 1)} %`];
    if (type === "board") return ["До ремонту", `${num(3 + 9 * share)}–${num(6 + 18 * share)} год`];
    return ["Працює без тебе", Math.round(1 + 59 * share) + " хв"];
  }
  const list = (key, items) => `<div class="lab-list" data-key="${key}">${items.join("")}</div>`;

  // ---- Money ----
  // Everything bought in the laboratory is paid from the UAH card of the vault.
  const purse = (c) => live(c.lab, c.now).vault.uah;
  const tooLittle = (missing) => text(`Бракує ${uah(missing)}. Перекажи ₴ зі звичайного Банку на картку Сховища.`, "hot") + button("Відкрити Банк", "bank", { kind: "sec" });
  // The button of a purchase; when the vault has too little, it is off and says how much is missing.
  function offer(c, label, price, step, kind = "") {
    const have = purse(c);
    return (have < price ? text(`У Сховищі ${uah(have)}.`) + tooLittle(N.round(price - have, 2)) : "") + button(`${label} · ${uah(price)}`, "step", { arg: step, kind, off: have < price });
  }
  const amountField = (label, value) => `<div class="lab-amount"><span>${label}</span><input type="text" inputmode="decimal" autocomplete="off" data-amount="1" aria-label="${label}" value="${value.replace(/[^\d.,\s]/g, "")}"><button type="button" data-do="all">Усе</button></div>`;
  // Every purchase asks once more, with what is left after it.
  const confirm = (c, title, price, label, act, arg = "") => main(`<h3>${title}</h3>`, row("Спишеться зі Сховища", uah(price), "money"), row("Залишиться у Сховищі", uah(purse(c) - price)),
    pair(button("Назад", "back", { kind: "sec", wait: c.wait }), button(label, act, { arg, wait: c.wait, off: purse(c) < price })));

  // ---- Work of a machine (the five machines and the multi-machine) ----
  const levelCells = (level, times) => `<div class="lab-levels">${times.map((time, i) => `<div class="${i + 1 === level ? "on" : ""}"><b>${i + 1}</b><span>${time} хв</span></div>`).join("")}</div>`;
  // The question before a start: nothing that has started can be stopped.
  const askStart = (c, title, time, act, rows = "") => main(`<h3>${title}</h3>`, rows, row("Триватиме", time), text("Запущену роботу скасувати не можна."),
    pair(button("Назад", "back", { kind: "sec", wait: c.wait }), button("Запустити", act, { wait: c.wait })));

  function jobName(job, type) {
    if (job.kind === "repair") return "Ремонт карти";
    if (job.kind === "melt") return "Переплавка " + (job.part === "card" ? "карти" : PARTS[job.part][4]);
    return (job.kind === "make" ? "Виготовлення " : "Покращення ") + PARTS[type][4];
  }
  // The machine that works or waits with something ready; null when it is free.
  function working({ now, wait }, id, { job }, notes) {
    if (!job) return null;
    if (job.endsAt <= now) return main(row(jobName(job, id), "завершено", "good"), text(notes.ready), button("Забрати", "take", { kind: "ok", wait }));
    const done = Math.min(100, Math.max(0, (now - job.startedAt) / (job.endsAt - job.startedAt) * 100));
    return main(`<div class="lab-left"><span>${jobName(job, id)}</span><b>${timeLeft(job.endsAt - now)}</b></div>`, `<div class="lab-progress"><i style="width:${done.toFixed(1)}%"></i></div>`, text(notes.busy));
  }

  // ---- The last attempts of a machine: [[q, time, a, b, c], ...], the newest first (the server keeps them) ----
  // Where the sliders stand: as the player left them; before the first touch, as in the last attempt.
  const slidersOf = (ui, tries) => ui.sliders[ui.sel] || (tries.length ? tries[0].slice(1) : START_SLIDERS);
  const bestTry = (tries) => tries.reduce((best, item) => (best && best[0] >= item[0] ? best : item), null);
  // The attempt the sliders repeat now (the pressed one when several are the same); -1 for a new combination.
  function tryNow(tries, sliders, pressed) {
    const same = (item) => Boolean(item) && sliders.every((value, i) => value === item[i + 1]);
    return same(tries[pressed]) ? pressed : tries.findIndex(same);
  }
  // Bars from the oldest to the newest: a press puts the sliders where they were. Under them: what was changed and what came of it.
  function triesBox(tries, sliders, pressed, { names, write, wait }) {
    if (!tries.length) return `<div class="lab-tries"><h3>Твої спроби</h3>${text("Тут з’являться результати твоїх покращень, щоб їх порівнювати. Список однаковий на всіх твоїх пристроях.")}</div>`;
    const best = bestTry(tries), now = tryNow(tries, sliders, pressed);
    const title = (i) => `Спроба ${tries.length - i} з ${tries.length}: ${percent(tries[i][0])}`;
    // The number on a bar is rounded down: 99,75 % must not look like 100.
    const bars = tries.map((item, i) => `<button type="button" class="${item === best ? "best" : ""}" data-do="again" data-arg="${i}" aria-pressed="${i === now}" aria-label="${title(i)}${item === best ? ", найкраща" : ""}"${wait ? " disabled" : ""}><b>${Math.floor(item[0] / 4)}</b><i style="--h:${(item[0] / N.Q_MAX).toFixed(2)}"></i></button>`).reverse();
    const free = Array(N.TRIES_KEPT - tries.length).fill("<span></span>");
    let head = "Нова комбінація", note = "Такої у списку ще немає.";
    if (now >= 0) {
      const [q, ...places] = tries[now], before = tries[now + 1];
      head = title(now);
      if (!before) note = tries.length === 1 ? "Поки що єдина спроба у списку." : "Найдавніша спроба у списку.";
      else {
        const moves = names.map((name, i) => (places[i] === before[i + 1] ? "" : `${name} ${write(before[i + 1], i)} → ${write(places[i], i)}`)).filter(Boolean);
        const gain = q - before[0];
        note = `${moves.join(", ") || "Повзунки стояли так само"}: <em class="${gain < 0 ? "worse" : ""}">${gain ? `${gain > 0 ? "краще" : "гірше"} на ${percent(Math.abs(gain))}` : "результат той самий"}</em>`;
      }
    }
    return `<div class="lab-tries"><div class="top"><h3>Твої спроби</h3><span>найкраща ${percent(best[0])}</span></div><div class="lab-tries-bars" role="group" aria-label="Натисни спробу, щоб поставити повзунки як тоді">${bars.concat(free).join("")}</div>`
      + `<div class="note" aria-live="polite"><b>${head}</b><p>${note}</p></div></div>`;
  }
  // The green mark under a slider: where it stood in the best attempt. The thumb is 18 px wide.
  function bestMark(value, min) {
    const share = Math.min(1, Math.max(0, (value - min) / (N.SLIDER_MAX - min)));
    return `<i class="lab-best" aria-hidden="true" style="left:calc(${(share * 100).toFixed(1)}% + ${(3 - share * 18).toFixed(1)}px)"></i>`;
  }

  const machineSub = ({ level }, state) => `Рівень ${level} · ${{ free: "вільний", busy: "працює", done: "готово" }[state]}`;
  const bigResult = (label, value) => `<div class="lab-result"><span>${label}</span><b>${value}</b></div>`;

  // ---- Cards ----
  // [name, value or null, how to write it, unit] -> four small cells.
  const statCells = (cells) => `<div class="lab-stats">${cells.map(([name, value, write, unit]) => `<div class="${value === null ? "none" : ""}"><span>${name}</span><b>${value === null ? "—" : write(value)}</b><span>${unit}</span></div>`).join("")}</div>`;
  const speedCells = (chip, { speed, kw, offlineMin }) => [["Швидкість", speed, (v) => speedOf(chip, v), chip ? unitOf(chip) : "монет"], ["Світло", kw, (v) => num(v, 1), "кВт"], ["Без тебе", offlineMin, (v) => Math.round(v), "хв"]];
  // The whole interval from the shortest to the longest work: when exactly the card stops nobody knows.
  const cardCells = (card) => statCells([...speedCells(card.chip, card), ["До ремонту", card, () => (card.worn ? "0" : `${num(card.repairFrom)}–${num(card.repairTo)}`), "год"]]);
  const throttle = (mem, cool) => warn(`Тротлінг: пам’ять ${percent(mem)} працює як ${percent(cool)}, бо охолодження слабше.`, "slim");
  // Parts lying on the table: only those that are still in the storage.
  const onTable = (lab, table) => Object.fromEntries(Object.entries(table).filter(([type, value]) => (type !== "chip" ? lab.parts[type][value] : isOwnChip(chipOf(value).id) ? ((lab.bound || {})[chipOf(value).id.slice(4)] || {})[chipOf(value).q] : lab.chips[value]) > 0));
  // Raw materials a melted part ("card": a whole card with this chip) gives back: [[item, grams]].
  const backTo = (part, chip) => Object.entries(N.meltReturn(part, chip)).filter(([, count]) => count);
  const backWords = (part, chip) => backTo(part, chip).map(([item, count]) => `${count} г ${RAW_OF[item]}`).join(" · ");
  const inRepair = ({ multi }) => (multi && multi.job && multi.job.cardId) || null;

  // The picture of a card: the usual one, or the one the player has painted.
  const cardPicture = (card, k = 1) => {
    const face = painted && painted.cardFace(card.id);
    return face ? `<i class="lab-sprite" aria-hidden="true" style="width:${101 * k}px;height:${54 * k}px;background:url(${face}) 0 0/100% 100%"></i>` : sprite("card", k);
  };

  function cardRow(card, act, { note = "", off = false } = {}) {
    return `<button type="button" class="lab-card ${card.worn ? "worn" : ""}" data-do="${act}" data-arg="${card.id}"${off ? " disabled" : ""} style="--c:${COINS[card.chip][1]}">${cardPicture(card)}<span><b>${CHIP_NAMES[card.chip]}</b><small>${note || `${speedOf(card.chip, card.speed)} ${unitOf(card.chip)}<br>${num(card.kw, 1)} кВт`}</small></span><strong>${num(card.rating, 1)} %</strong></button>`;
  }
  // The cards of the storage (they come from the server only when a panel needs them), the strongest first.
  function cardList(c, act, empty) {
    if (!c.cards) return main(none(c.wait ? "Дістаю карти зі складу…" : "Карти не завантажились."), c.wait ? "" : button("Спробувати ще раз", "cards", { kind: "sec" }));
    const cards = c.cards.slice().sort((a, b) => b.rating - a.rating || b.madeAt - a.madeAt);
    if (!cards.length) return main(empty);
    return main(list("cards", cards.map((card) => {
      const repair = card.id === inRepair(c.lab);
      return cardRow(card, act, { note: repair ? "У ремонті" : card.worn ? "Потрібен ремонт" : "", off: act === "put" && (c.wait || repair) });
    })));
  }

  // The card in its slot, cut out of the picture of its server (42 x 29 native pixels); its fans turn while it mines.
  function slotPicture(server, slot, card, turning) {
    const top = 9 + LOWER(server, slot), kind = SLOT_KINDS.indexOf(kindOfCard(card));
    const own = (n) => { const face = painted && !card.worn && painted.slotFace(card.id, n); return face ? `<i style="background:url(${face}) -20px -18px/124px 90px"></i>` : ""; };
    return `<i class="pic" aria-hidden="true">${FRAMES.slice(0, turning && !card.worn ? 4 : 1).map((tone, n) => `<i class="${tone}" style="background:url(${ART}server-${server + 1}.png?v=2) ${-((kind + n * 3) * SLOT_TILE[0] + 10) * 2}px ${-(RACK_TILE[1] + slot * SLOT_TILE[1] + top) * 2}px/2604px 728px">${own(n)}</i>`).join("")}${turning && !card.worn ? `<i class="lab-f0">${own(4)}</i>` : ""}</i>`;
  }

  // One card with everything it can do; it stands on a server or lies in the storage.
  function cardView(c, id) {
    const spot = placed(c.lab).find((item) => item.card.id === id);
    const card = spot ? spot.card : (c.cards || []).find((item) => item.id === id);
    if (!card) return { title: "Карта", sub: "", back: true, body: main(none("Цієї карти вже немає.")) };
    const repair = id === inRepair(c.lab);
    // The fans of a card that mines turn here too (card-fans.png: 3 more places of the blades).
    const blades = (i) => (painted && painted.cardFace(id, i + 1) ? `url(${painted.cardFace(id, i + 1)}) 0 0/202px 108px` : `url(${ART}card-fans.png) ${-i * 202}px 0/606px 108px`);
    const fans = spot && !card.worn && live(c.lab, c.now).debt <= 0 ? FRAMES.slice(1).map((tone, i) => `<i class="${tone}" style="background:${blades(i)}"></i>`).join("") : "";
    const bar = (type, q) => `<div><span>${PARTS[type][0]}</span><i><u style="width:${q / 4}%;background:${PARTS[type][2]}"></u></i><b>${percent(q)}</b></div>`;
    const bars = (card.chipQ ? bar("chip", card.chipQ) : "") + MACHINES.map((type, i) => bar(type, card.parts[i])).join("");
    return { title: "Карта " + CHIP_NAMES[card.chip], sub: spot ? "Стоїть на сервері " + (spot.server + 1) : repair ? "У ремонті на мультистанку" : "Лежить на складі", back: true,
      body: main(`<div class="lab-face ${card.worn ? "worn" : ""}" style="--c:${COINS[card.chip][1]}"><div class="lab-fans">${cardPicture(card, 2)}${fans}</div><span>Рейтинг<b>${num(card.rating, 1)} %</b></span></div>`, cardCells(card), `<div class="lab-bars">${bars}</div>`,
        card.worn && !repair ? warn("Карта зупинилась: плата зношена. Після ремонту рейтинг не зміниться.") + button("Відремонтувати", "fix", { arg: id, wait: c.wait }) : card.throttled ? throttle(card.parts[0], card.parts[1]) : "",
        spot ? button("Зняти на склад", "remove", { arg: `${spot.server}:${spot.slot}`, kind: "sec", wait: c.wait }) : repair || card.worn ? "" : button("Поставити на сервер", "hand", { arg: id })) };
  }

  // The new card: six parts fly together, a flash, and it is there.
  const MADE_PARTS = [["chip", 24, 120], ["mem", 168, 84], ["cool", 306, 124], ["power", 26, 470], ["board", 172, 512], ["firm", 304, 468]];
  function madeScreen(card) {
    const parts = MADE_PARTS.map(([type, x, y]) => `<span class="part" style="left:${x}px;top:${y}px">${type === "chip" ? chipPicture(card.chip) : sprite(PARTS[type][1])}</span>`).join("");
    return `<div class="lab-made" role="dialog" aria-label="Карта готова" style="--c:${COINS[card.chip][1]}"><div class="lab-made-top"><i class="ray"></i><i class="shade"></i><div class="txt"><h2>КАРТА ГОТОВА</h2><p>майнить ${CHIP_NAMES[card.chip]}</p></div>`
      + `<div class="card">${sprite("card", 3)}</div>${parts}</div><i class="flash"></i><div class="lab-made-low txt"><div class="lab-rating">Рейтинг<b>${num(card.rating, 1)} %</b></div>${cardCells(card)}`
      + `${button("Поставити на сервер", "madePut")}${button("На склад", "madeStore", { kind: "sec" })}</div></div>`;
  }

  // ---- The light: the display shows how much to pay, the receipts show what for ----
  const kyivDate = (ms, month) => new Date(ms).toLocaleDateString("uk-UA", { timeZone: "Europe/Kiev", day: month === "long" ? "numeric" : "2-digit", month });
  const hoursOf = (ms) => `${clock(ms)}–${clock(ms + N.HOUR_MS)}`;
  const kwh = (value) => num(value, 1) + " кВт·год";
  const costOf = (value) => Math.floor(value * N.LIGHT_PRICE + 1e-6); // the running hour, in whole hryvnias: never more than there is
  const restOf = (bill) => N.round(bill.amount - (bill.paid || 0), 2);

  // How long the money lasts at the present consumption; "" while nothing takes light. What has already run up this hour is
  // taken off first: from the prepaid money, then from the vault.
  function lastsFor(money, state) {
    const minutes = state.kw > 0 ? Math.floor(Math.max(0, money) / (state.kw * N.LIGHT_PRICE) * 60) : 0;
    return minutes > 0 ? `≈ ${minutes >= 60 ? Math.floor(minutes / 60) + " год " : ""}${minutes % 60} хв світла` : "";
  }

  // Seven-segment digits, like on the switchboard in the picture: [segments of a digit], each drawn on a 12 x 20 grid.
  const SEGMENTS = { a: "M2 0h8v2h-8z", b: "M10 2h2v7h-2z", c: "M10 11h2v7h-2z", d: "M2 18h8v2h-8z", e: "M0 11h2v7h-2z", f: "M0 2h2v7h-2z", g: "M2 9h8v2h-8z" };
  const DIGITS = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];
  const segments = (list) => [...list].map((name) => SEGMENTS[name]).join("");
  function digits(value) {
    const signs = [...uah(value).slice(0, -2)];
    // Every sign is a part of a digit wide; a long sum gets smaller digits, so that it always fits.
    const share = (sign) => (/\d/.test(sign) ? 1 : 0.25);
    const wide = Math.min(27, Math.floor((286 - signs.length * 5) / signs.reduce((sum, sign) => sum + share(sign), 0)));
    return `<div class="lab-num" role="img" aria-label="${uah(value)}" style="--w:${wide}px">${signs.map((sign) => (/\d/.test(sign) ? `<svg viewBox="0 0 12 20"><path d="${segments("abcdefg")}" opacity=".13"></path><path d="${segments(DIGITS[sign])}"></path></svg>` : `<i class="${sign === "," ? "dot" : ""}"></i>`)).join("")}<b>₴</b></div>`;
  }

  // What the switchboard says: { tone, chip, label, sum, left, right, part (of the bar, 0-1), paper, id (of the receipt it opens) }.
  function display(lab, state, now) {
    const { bills } = lab.electricity, due = state.due[0];
    const part = (ms) => Math.min(1, Math.max(0, ms / N.HOUR_MS));
    const next = Math.floor(now / N.HOUR_MS) * N.HOUR_MS + N.HOUR_MS; // bills follow clock hours
    if (state.debt > 0) {
      const late = bills.find((bill) => bill.status === "debt" || (bill.status === "unpaid" && bill.dueAt <= now));
      return { tone: "debt", chip: "Борг", label: "До сплати", sum: state.owed, paper: `Борг ${uah(state.debt)}${due ? ` + рахунок ${uah(state.unpaid)}` : ""}`, id: late ? late.id : "",
        ...(due ? { left: "Рахунок стане боргом о " + clock(state.dueAt), right: "ще " + timeLeft(state.dueAt - now), part: part(state.dueAt - now) } : {}) };
    }
    if (due) {
      return { tone: "owes", chip: "Треба сплатити", label: "До сплати", sum: state.owed, left: "Сплатити до " + clock(state.dueAt), right: "ще " + timeLeft(state.dueAt - now), part: part(state.dueAt - now),
        paper: `${state.due.length > 1 ? count(state.due.length, "рахунок", "рахунки", "рахунків") : "Рахунок " + hoursOf(due.hour)}, ${kwh(state.due.reduce((sum, bill) => sum + bill.kwh, 0))}`, id: due.id };
    }
    const taking = state.kw > 0 || state.meterKwh > 0, last = bills[bills.length - 1];
    if (!bills.length && !taking) return { tone: "zero", chip: "Рахунків ще немає", label: "Світло лабораторії", sum: 0, text: "Рахунки почнуть приходити щогодини, коли на сервері запрацює перша карта." };
    return { tone: "ok", chip: "Усе сплачено", label: "Набігло за цю годину", sum: costOf(state.meterKwh),
      ...(taking ? { left: "Рахунок прийде о " + clock(next), right: "ще " + timeLeft(next - now), part: part(N.HOUR_MS - (next - now)) } : { text: "Поле зараз не бере світла." }),
      ...(state.meterKwh > 0 ? { paper: "Ця година, " + kwh(state.meterKwh), id: "now" } : last ? { paper: `Останній чек, ${kyivDate(last.hour, "2-digit")}, ${hoursOf(last.hour)}`, id: last.id } : {}) };
  }

  const slot = (tone = "") => `<div class="lab-slit ${tone}" aria-hidden="true"></div>`;
  const line = (name, value) => `<div class="line"><span>${name}</span><b>${value}</b></div>`;
  // A receipt out of the slit. `key`: another receipt is a new sheet, so it comes out again.
  const receipt = (key, tone, { title, date, lines, name, sum, note = "", stamp }) => `<div class="lab-paper ${tone}">${slot()}<div class="window"><article data-key="${key}"><h3>${title}</h3><p>${date}</p>`
    + `${lines.map((group) => `<hr>${group.join("")}`).join("")}<hr><div class="line sum"><span>${name}</span><b>${sum}</b></div><p class="note">${note}</p>${stamp ? `<em class="${stamp[1]}">${stamp[0]}</em>` : ""}</article></div></div>`;
  const STAMPS = { paid: ["Сплачено", "paid"], debt: ["Борг", "debt"], part: ["Частина", "part"] };

  // The receipts the player can turn over: the bills from the oldest, then the hour that is still counted.
  function rollOf(lab, state, now) {
    const bills = lab.electricity.bills.map((bill) => ({ ...bill, status: bill.status === "unpaid" && bill.dueAt <= now ? "debt" : bill.status }));
    return state.meterKwh > 0 ? bills.concat({ id: "now", hour: lab.electricity.meterHour, kwh: state.meterKwh, status: "now" }) : bills;
  }
  function billReceipt(bill, now) {
    const paper = { title: "Рахунок за світло", date: `${kyivDate(bill.hour, "long")}, ${hoursOf(bill.hour)}`, lines: [[line("Спожито", kwh(bill.kwh)), line("Тариф", `${N.LIGHT_PRICE} ₴ за кВт·год`)]] };
    if (bill.status === "now") {
      const next = bill.hour + N.HOUR_MS;
      return receipt("now", "feed", { ...paper, title: "Ця година ще триває", name: "Набігло", sum: uah(costOf(bill.kwh)), note: next > now ? `Рахунок о ${clock(next)}, ще ${timeLeft(next - now)}` : "Рахунок уже друкується" });
    }
    if (bill.status === "paid") return receipt(bill.id, "feed", { ...paper, name: "Сума", sum: uah(bill.amount), stamp: STAMPS.paid });
    if (bill.paid > 0) paper.lines.push([line("Сума", uah(bill.amount)), line("Уже сплачено", uah(bill.paid))]);
    return receipt(bill.id, "feed", { ...paper, name: "До сплати", sum: uah(restOf(bill)), ...(bill.status === "debt" ? { note: "Перейшов у борг", stamp: STAMPS.debt } : { note: "Сплатити до " + clock(bill.dueAt) }) });
  }

  // The bars over the receipts: a press takes out that receipt. The days stand under their bars when there is room.
  function rollBars(roll, chosen) {
    const most = Math.max(...roll.map((bill) => bill.kwh)), days = [];
    roll.forEach((bill) => {
      const day = kyivDate(bill.hour, "2-digit");
      if (!days.length || days[days.length - 1].day !== day) days.push({ day, bars: [] });
      days[days.length - 1].bars.push(`<button type="button" class="${bill.status}" data-do="receipt" data-arg="${bill.id}" aria-pressed="${bill === chosen}" aria-label="${day}, ${hoursOf(bill.hour)}: ${kwh(bill.kwh)}"><i style="--h:${(bill.kwh / most).toFixed(3)}"></i></button>`);
    });
    return `<div class="lab-roll" role="group" aria-label="Чеки: вищий стовпчик — більше світла">${days.map(({ day, bars }) => `<div style="flex-grow:${bars.length};max-width:${bars.length * 24}px"><div>${bars.join("")}</div><span>${bars.length > 2 ? day : ""}</span></div>`).join("")}</div>`;
  }

  // Who takes the light now: every server with its cards.
  function consumers(lab, state) {
    const all = placed(lab);
    return lab.servers.map((server, s) => {
      const cards = all.filter((item) => item.server === s).map(({ card }) => card);
      if (!cards.length) return "";
      const kwOf = (card) => (card.worn || state.debt > 0 ? 0 : card.kw);
      return `<div class="lab-load"><h4><span>${THINGS[SERVERS[s]][0]}</span><b>${num(cards.reduce((sum, card) => sum + kwOf(card), 0), 1)} кВт</b></h4><div class="lab-cells">${cards.map((card) => `<div class="${kwOf(card) ? "" : "off"}" style="--c:${COINS[card.chip][1]}"><span>${CHIP_NAMES[card.chip]} · ${num(card.rating, 1)} %</span><small>${card.worn ? "на ремонт" : state.debt > 0 ? "стоїть" : num(card.kw, 1) + " кВт"}</small></div>`).join("")}</div></div>`;
    }).join("");
  }

  // The money that has just been paid, printed. Without `parts` (a server older than this file) only the sum is known.
  function paidReceipt({ amount, parts = [], owed = 0, prepaid = 0, before = 0, at, kind, freed }) {
    const covered = kind === "pay" ? amount : N.round(parts.reduce((sum, part) => sum + part.amount, 0), 2), ahead = N.round(amount - covered, 2);
    const lines = parts.map((part) => line(`${part.debt ? "Борг" : "Рахунок"} ${hoursOf(part.hour)}`, uah(part.amount)));
    if (!lines.length && covered > 0) lines.push(line("За світло", uah(covered)));
    if (kind === "prepay" && ahead > 0) lines.push(line("Наперед", uah(ahead)));
    const rows = [];
    if (kind === "prepay") rows.push(line("Передоплата тепер", uah(prepaid)));
    if (covered > 0) rows.push(line(`У Фонд, ${num(N.FUND_RATE * 100)} % оплати`, uah(N.round(covered * N.FUND_RATE, 2))));
    return main(receipt("paid-" + at, "print", { title: covered > 0 ? "Оплата світла" : "Передоплата", date: `${kyivDate(at, "long")}, ${clock(at)}`, lines: [lines, rows].filter((group) => group.length),
      name: covered > 0 ? "Сплачено" : "Внесено", sum: uah(amount), note: owed > 0 ? "Лишилось " + uah(owed) : "", stamp: before > 0 && owed > 0 ? STAMPS.part : covered > 0 ? STAMPS.paid : ["Внесено", "paid"] }),
    freed ? '<p class="lab-freed">Борг погашено, поле знову працює</p>' : "", button("Готово", "receiptTaken", { kind: "ok" }));
  }

  // ---- The vault, the second bank of the player: a card for every currency, transfers, the history ----

  // Card numbers: 3001-3004 are the vault, 9001-9004 the ordinary bank, both in the order of WALLET_IDS. The first four
  // digits say whose bank it is and which currency; the nickname comes from the server (labFind) with the last one.
  const CARD_LENGTH = 16;
  const groups = (digits) => digits.replace(/(\d{4})(?=\d)/g, "$1 ");
  const digitsOf = (value) => value.replace(/\D/g, "").slice(0, CARD_LENGTH);
  const bankOf = (number) => (number.startsWith("300") ? "lab" : number.startsWith("900") ? "bank" : null);
  // The coins of the players go on after them: 3005, 3006 ... `coins`: the market.
  function currencyOf(number, coins) {
    const coin = coins && coins.coins.find((one) => one.code && number.startsWith(one.code)), usual = bankOf(number) && WALLET_IDS[Number(number[3]) - 1];
    return coin ? { currency: "coin:" + coin.id, name: plain(coin.tick), where: "lab" } : usual ? { currency: usual, name: WALLETS[usual][0], where: bankOf(number) } : null;
  }
  // What can be said about a typed number before the server is asked: { text, bad } or null when it is time to ask.
  function hintOf(number, currency, numbers, coins = null) {
    if (number.length < 4) return { text: "Введи номер, і банк одразу покаже, чия це картка." };
    const found = currencyOf(number, coins), code = isBought(currency) && numbers[currency] ? numbers[currency].slice(0, 4) : null;
    if (!found) return { bad: true, text: `Такого номера немає. ${code ? `Картки ${WALLETS[currency][0]} починаються з ${code}.` : "Картки Сховища починаються з 300, картки звичайного Банку — з 900."}` };
    const { where } = found;
    if (found.currency !== currency) return { bad: true, text: `Це картка ${found.name}, а ти переказуєш ${WALLETS[currency][0]}.` };
    if (number.length < CARD_LENGTH) return { text: `Картка ${where === "lab" ? "Сховища" : "звичайного Банку"}, ${WALLETS[currency][0]}. Ще ${count(CARD_LENGTH - number.length, "цифра", "цифри", "цифр")}.` };
    return number === numbers[currency] ? { bad: true, text: "Це та сама картка, з якої ти переказуєш." } : null;
  }

  const BANK_NAMES = { lab: ["Сховище", "vaultBank", GOLD], bank: ["Звичайний Банк", "bank", "#7FB4FF"] };
  const digitsIn = (currency) => (currency === "uah" ? 2 : isBought(currency) ? 0 : 6);
  // The picture of a card, as wide as `width`; the four stand one under another on a sheet of 160 x 392.
  const cardArt = (currency, width) => { const k = width / 160; return `background:url(${ART}vault-cards.png) 0 ${-WALLET_IDS.indexOf(currency) * 98 * k}px/${width}px ${392 * k}px;width:${width}px;height:${98 * k}px`; };
  const cardThumb = (currency, width) => (isBought(currency) ? `background:url(${coinFace(currency)}) center/contain no-repeat;width:${width * 0.6}px;height:${width * 0.6}px` : cardArt(currency, width));
  const walletMoney = (currency, value = 0) => (currency === "uah" ? uah(value) : `${coins(value)} ${WALLETS[currency][0]}`);
  // Never more than there is: the sum behind "Усе".
  const mostOf = (currency, have) => Math.floor(have * Math.pow(10, digitsIn(currency)) + 1e-6) / Math.pow(10, digitsIn(currency));

  // One face of the vault: the card with its balance and number. Without a number (a server older than this file) it has dots.
  const bankCard = (currency, vault, numbers, on) => {
    const own = isOwn(currency) ? painted.issued().find((one) => "own:" + one.id === currency) : isBought(currency) ? traded.cards({ [currency.slice(5)]: true })[0] : null;
    return `<button type="button" class="lab-bank-card ${own ? own.tone : ""}" data-do="currency" data-arg="${currency}" aria-pressed="${on}" aria-label="Картка ${WALLETS[currency][0]}, ${walletMoney(currency, vault[currency])}" style="${own ? `width:320px;height:196px;--line:${own.line}` : cardArt(currency, 320)};--c:${WALLETS[currency][1]}">${own ? `${own.skin}<img class="coin" alt="" src="${coinFace(currency)}">` : ""}`
    + `<span class="brand">СХОВИЩЕ</span><span class="code">${WALLETS[currency][0]}</span><span class="label">${own ? own.name : "Баланс"}</span><b>${walletMoney(currency, vault[currency])}</b><span class="number">${numbers && numbers[currency] ? groups(numbers[currency]) : "•••• •••• •••• ••••"}</span></button>`;
  };

  // What has been mined or paid for the light today, the seconds since the last answer of the server included.
  function todayOf(lab, vault, now) {
    const totals = (lab.days || {})[kyivDay.format(new Date(now))] || {};
    return { light: totals.light || 0, ...Object.fromEntries(CHIP_IDS.map((chip) => [chip, (totals[chip] || 0) + vault[chip] - lab.vault[chip]])) };
  }

  /*
   * The history of one card, or of all of them (currency null): the transfers, then the totals of a day, the newest day
   * first. [{ day, currency, icon, tone, title, note, sum, comment }]
   */
  function historyOf({ lab, bank, now }, vault, currency) {
    const today = kyivDay.format(new Date(now)), rows = [];
    ((bank && bank.items) || []).forEach((item) => {
      const other = item.lab ? "lab" : "bank";
      rows.push({
        day: kyivDay.format(new Date(item.at)), at: item.at, currency: item.currency, icon: item.outgoing ? "out" : "into", tone: item.outgoing ? "bad" : "get",
        title: item.own ? (item.outgoing ? "Собі" : "Від себе") : `${item.outgoing ? "Кому" : "Від"}: ${plain(item.nickname)}`,
        note: `${clock(item.at)} · ${item.outgoing ? { lab: "у Сховище", bank: "у звичайний Банк" }[other] : { lab: "зі Сховища", bank: "зі звичайного Банку" }[other]}`, sum: item.outgoing ? -item.amount : item.amount, comment: item.comment ? plain(item.comment) : ""
      });
    });
    const days = { ...(lab.days || {}), [today]: todayOf(lab, vault, now) };
    Object.entries(days).forEach(([day, totals]) => {
      CHIP_IDS.forEach((chip) => { if (totals[chip] >= 0.001) rows.push({ day, at: 0, currency: chip, icon: "chip", tone: "get", title: "Намайнено за день", note: "карти на серверах", sum: totals[chip] }); });
      if (totals.light > 0) rows.push({ day, at: 0, currency: "uah", icon: "light", tone: "warm", title: "Світло за день", note: "чеки в Щитовій", sum: -totals.light });
    });
    // A coin whose creator has left the game has no card any more.
    return rows.filter((item) => (currency ? item.currency === currency : WALLETS[item.currency])).sort((a, b) => (a.day === b.day ? b.at - a.at : a.day < b.day ? 1 : -1));
  }
  function dayName(day, now) {
    if (day === kyivDay.format(new Date(now))) return "Сьогодні";
    return day === kyivDay.format(new Date(now - 24 * N.HOUR_MS)) ? "Вчора" : kyivDate(Date.parse(day + "T12:00:00Z"), "long");
  }
  // A transfer is shown to the last digit, the total of a day like a balance.
  const sumOf = ({ currency, sum, at }) => (sum < 0 ? "−" : "+") + (currency === "uah" ? uah(Math.abs(sum)) : `${at ? num(Math.abs(sum), 6) : coins(Math.abs(sum))} ${WALLETS[currency][0]}`);
  const opRow = (item, before = "") => `<div class="lab-op ${item.tone}"><i>${icon(item.icon)}</i><span><b>${item.title}</b><small>${before}${item.note}</small>${item.comment ? `<em>«${item.comment}»</em>` : ""}</span><strong>${sumOf(item)}</strong></div>`;

  const noRows = (bank) => none(!bank ? "Завантажую історію…" : bank.items ? "Операцій ще немає." : "Історію не завантажено. Відкрий Сховище ще раз.");

  function vaultHome(c, state) {
    const { lab, ui, now, bank } = c, { currency } = ui, { vault } = state;
    const today = todayOf(lab, vault, now), rows = historyOf(c, vault, currency).slice(0, 3);
    const rate = state.working.filter(({ card }) => card.chip === currency).reduce((sum, { card }) => sum + N.speedPerMs(card.chip, card.speed) * N.HOUR_MS, 0);
    const issued = isOwn(currency) && hasCoins(lab) ? lab.coins.coins.find((coin) => coin.mine && "own:" + coin.id === currency) : null; // an own coin: its batch on the market
    const cell = (name, value, tone = "") => `<div><span>${name}</span><b class="${tone}">${value}</b></div>`;
    const numbers = numbersOf(lab), bought = isBought(currency) ? traded.cards({ [currency.slice(5)]: true })[0] : null;
    const came = ((bank && bank.items) || []).filter((item) => !item.outgoing && item.currency === "uah" && kyivDay.format(new Date(item.at)) === kyivDay.format(new Date(now))).reduce((sum, item) => sum + item.amount, 0);
    const facts = bought ? cell("Якщо продати зараз", uah(bought.worth), "get") + cell("Створив", bought.nick) : currency === "uah" ? cell("Світло за сьогодні", today.light > 0 ? "−" + uah(today.light) : uah(0), "warm") + cell("Надійшло сьогодні", !bank || !bank.items ? "…" : came > 0 ? "+" + uah(came) : uah(0), "get")
      : (isOwn(currency) ? cell("Чекають на Ринку", num(issued && issued.closing ? issued.closing.mine : 0)) : cell("Намайнено сьогодні", "+" + coins(today[currency] || 0), "get")) + cell("Майнить зараз", `${num(rate, 1)} / год`);
    return { sub: "Банк лабораторії", body: main(
      `<div class="lab-bank"><div class="track" style="transform:translateX(${-walletIds().indexOf(currency) * CARD_STEP}px)">${walletIds().map((id) => bankCard(id, vault, numbers, id === currency)).join("")}</div></div>`,
      walletIds().length > DOTS_MOST ? `<p class="lab-text page">Картка ${walletIds().indexOf(currency) + 1} з ${walletIds().length}</p>` : `<div class="lab-dots" role="group" aria-label="Картки">${walletIds().map((id) => `<button type="button" data-do="currency" data-arg="${id}" aria-pressed="${id === currency}" aria-label="${WALLETS[id][0]}" style="--c:${WALLETS[id][1]}"><i></i></button>`).join("")}</div>`,
      `<div class="lab-pair bank">${button(icon("swap") + "Переказати", "toSend", { off: !lab.numbers || isOwn(currency) })}${button(icon("copy") + "Номер", "copy", { kind: "sec", off: !numbers[currency] })}</div>`,
      isOwn(currency) ? text("Свої монети не переказують, їх продають на Ринку.") : "", lab.numbers ? "" : text("Картки отримають номери, щойно оновиться сервер. Зайди трохи пізніше."),
      state.debt > 0 ? warn(`Борг за світло ${uah(state.debt)}. Комісія за перекази ${num(N.DEBT_FEE_RATE * 100)} %.`, "bad") : "",
      `<div class="lab-cells two vault">${facts}</div>`,
      `<div class="lab-ops"><div class="top"><h3>Історія картки</h3><button type="button" data-do="log">Уся ${icon("next")}</button></div>${rows.map((item) => opRow(item, item.day === kyivDay.format(new Date(now)) ? "" : dayName(item.day, now).toLowerCase() + ", ")).join("")
        || noRows(bank)}</div>`) };
  }

  function vaultLog(c, { vault }) {
    const { ui, now, bank } = c, rows = historyOf(c, vault, ui.logOf === "all" ? null : ui.logOf);
    const days = [...new Set(rows.map((item) => item.day))];
    const chip = (id, name, color) => `<button type="button" data-do="logOf" data-arg="${id}" aria-pressed="${ui.logOf === id}" style="--c:${color}">${name}</button>`;
    return { title: "Історія", sub: ui.logOf === "all" ? "Усі картки Сховища" : "Картка " + WALLETS[ui.logOf][0], back: true, body: main(
      `<div class="lab-tabs ${walletIds().length > 5 ? "many" : ""}" role="group" aria-label="Чия історія">${chip("all", "Усі", GOLD)}${walletIds().map((id) => chip(id, WALLETS[id][0], WALLETS[id][1])).join("")}</div>`,
      days.map((day) => `<div class="lab-ops"><h3>${dayName(day, now)}</h3>${rows.filter((item) => item.day === day).map((item) => opRow(item)).join("")}</div>`).join("")
        || noRows(bank)) };
  }

  // The saved cards of this currency. The two banks share the list: the cards of the own vault (`own`) are saved for the
  // ordinary bank. They count towards the limit, but nobody transfers from the vault to itself.
  const contactsOf = ({ bank, ui }) => ((bank && bank.contacts) || []).filter((item) => item.currency === ui.currency);

  // Whose card has been typed.
  function whoBox(c) {
    const { ui } = c, { who } = ui, hint = hintOf(ui.to, ui.currency, numbersOf(c.lab), c.lab.coins);
    const line = (tone, name, message) => `<div class="lab-who ${tone}">${icon(name)}<span>${message}</span></div>`;
    if (hint) return line(hint.bad ? "bad" : "empty", hint.bad ? "alert" : "search", hint.text);
    if (!who) return line("empty", "search", "Шукаю отримувача…");
    if (who.error) return line("bad", "alert", plain(who.error));
    const [name, picture, color] = BANK_NAMES[who.lab ? "lab" : "bank"];
    const note = who.lab ? "Той самий банк лабораторії" : who.own ? "Твоя картка в іншому банку" : "Це переказ в інший банк";
    const saved = who.own || contactsOf(c).some((item) => item.cardNumber === ui.to) || contactsOf(c).length >= N.CONTACTS_KEPT;
    return `<div class="lab-who found" data-key="${ui.to}" style="--c:${color}"><i>${icon(picture)}</i><span><b>${plain(who.nickname)}</b><em>${name}</em><small>${note}</small></span>${saved ? "" : `<button type="button" data-do="keep" aria-label="Зберегти картку ${plain(who.nickname)}"${c.wait ? " disabled" : ""}>${icon("plus")}</button>`}</div>`;
  }

  // The typed sum and what the vault takes for it: { amount, good, fee, receive }.
  // `left`: what the daily limit still lets out (only Bitc have one, transfers.js, vaultLeft).
  function sendingOf({ ui, lab, now }, state) {
    const { currency } = ui, have = mostOf(currency, state.vault[currency]), sent = lab.sentBitc;
    const left = currency === "bitc" && sent ? Math.max(0, N.round(N.VAULT_BITC_DAY - (sent.day === kyivDay.format(new Date(now)) ? sent.bitc : 0), 6)) : Infinity;
    const amount = ui.all ? Math.min(have, left) : typed(ui.amount);
    const whole = isBought(currency), typedWell = amount >= (whole ? 1 : N.MIN_TRANSFER) && amount <= have && amount <= left && Math.abs(N.round(amount, digitsIn(currency)) - amount) < 1e-9;
    // Of coins the fee is whole too, rounded up (lab-coins.js, sendPrice): one coin cannot be sent during a debt.
    const fee = typedWell && state.debt > 0 ? (whole ? Math.ceil(amount * N.DEBT_FEE_RATE - 1e-9) : N.round(amount * N.DEBT_FEE_RATE, digitsIn(currency))) : 0, good = typedWell && fee < amount;
    return { amount, have, left, good, fee, receive: good ? N.round(amount - fee, digitsIn(currency)) : 0 };
  }

  function vaultSend(c, state) {
    const { lab, ui, accounts, wait } = c, { currency } = ui, [name] = WALLETS[currency], numbers = numbersOf(lab);
    const { amount, have, left, good, fee, receive } = sendingOf(c, state), limited = left < Infinity;
    const own = accounts[currency] && accounts[currency].cardNumber;
    const pick = (number, label) => `<button type="button" data-do="pickTo" data-arg="${number}" aria-pressed="${ui.to === number}">${label}</button>`;
    const saved = (own ? pick(own, "Мій Банк") : "") + contactsOf(c).filter((item) => !item.own).map((item) => pick(item.cardNumber, plain(item.nickname))).join("");
    const known = Boolean(ui.who && !ui.who.error) && !hintOf(ui.to, currency, numbers, lab.coins);
    return { title: "Переказ", sub: state.debt > 0 ? `Борг за світло: комісія ${num(N.DEBT_FEE_RATE * 100)} %` : limited ? "Без комісій" : "Без лімітів і комісій", back: true, body: main(
      `<div class="lab-from"><i style="${cardThumb(currency, 80)}"></i><span><small>З картки ${name} · •• ${numbers[currency] ? numbers[currency].slice(-4) : "••••"}</small><b>${walletMoney(currency, state.vault[currency])}</b></span></div>`,
      `<div class="lab-amount one"><span>Номер картки отримувача</span><input type="text" inputmode="numeric" autocomplete="off" data-number="1" maxlength="19" placeholder="0000 0000 0000 0000" aria-label="Номер картки отримувача" value="${groups(ui.to)}">${saved ? `<div class="lab-picks" role="group" aria-label="Збережені картки">${saved}</div>` : ""}</div>`,
      `<div aria-live="polite">${whoBox(c)}</div>`,
      isBought(currency) ? text(state.debt > 0 ? "Під час боргу можна переказати щонайменше 2 монети: чверть, округлена вгору, згорає." : `Картку ${name} має кожен, хто хоч раз купив цю монету.`) : own ? "" : text(`Щоб переказати собі, відкрий картку ${name} у Банку.${CARD_PRICES[currency] ? ` Вона коштує ${num(CARD_PRICES[currency])} ${name}.` : ""}`),
      amountField((isBought(currency) ? "Скільки " : "Сума, ") + name, ui.all ? num(amount, digitsIn(currency)) : ui.amount),
      limited ? row(`Ліміт ${num(N.VAULT_BITC_DAY)} Bitc на день, сьогодні ще`, moneyOf(currency, left), left > 0 ? "" : "bad") : "",
      `<div class="lab-amount one words"><span>Коментар (необов’язково)</span><input type="text" autocomplete="off" data-comment="1" maxlength="${N.COMMENT_MAX}" placeholder="Його побачить отримувач" aria-label="Коментар до переказу" value="${plain(ui.comment || "")}"></div>`,
      row("Комісія", state.debt > 0 ? `${num(N.DEBT_FEE_RATE * 100)} %${good ? " · " + moneyOf(currency, fee) : ""}` : "немає", state.debt > 0 ? "bad" : ""), row("Отримає", moneyOf(currency, receive), "get"),
      button(amount > have ? "На картці стільки немає" : amount > left || left < N.MIN_TRANSFER ? left < N.MIN_TRANSFER ? "Денний ліміт вичерпано" : "Більше за денний ліміт" : good ? "Переказати " + moneyOf(currency, amount) : "Переказати", "sendMoney", { off: !known || !good, wait })) };
  }

  const whoLine = ({ nickname, lab }) => `<p>Отримувач: <b>${plain(nickname)}</b><br>${BANK_NAMES[lab ? "lab" : "bank"][0]}</p>`;
  function vaultWait({ bank, now, wait }) {
    const item = bank.pending, left = Math.max(0, Math.ceil((item.executeAt - now) / 1000));
    return { title: "Переказ", sub: "Ще можна скасувати", body: main(
      `<div class="lab-sent"><i style="${cardThumb(item.currency, 160)}"></i><strong>${moneyOf(item.currency, item.amount)}</strong>${whoLine(item)}</div>`,
      `<div class="lab-hold"><div aria-hidden="true">${Array.from({ length: HOLD_S }, (_, i) => `<i class="${i < left ? "on" : ""}"></i>`).join("")}</div><p>${left > 0 ? `Надійде через <b>${left} с</b>` : "Надсилаю…"}</p></div>`,
      button("Надіслати зараз", "sendNow", { wait }), button("Скасувати", "sendStop", { kind: "sec", wait, off: left === 0 })) };
  }
  const vaultDone = ({ ui }, { vault }) => ({ title: "Переказано", sub: ui.sent.own ? "Гроші вже на твоїй картці" : isBought(ui.sent.currency) ? "Монети вже в отримувача" : "Гроші вже в отримувача", body: main(
    `<div class="lab-sent"><i class="ok">${icon("yes")}</i><strong>${moneyOf(ui.sent.currency, ui.sent.amount)}</strong>${whoLine(ui.sent)}</div>`,
    ui.sent.receive < ui.sent.amount ? row("Отримано після комісії", moneyOf(ui.sent.currency, ui.sent.receive)) : "", row("Лишилось на картці", walletMoney(ui.sent.currency, vault[ui.sent.currency])),
    button("Гаразд", "sentOk", { kind: "ok" })) });

  // The multi-machine writes a coin into a chip: two places, a chip and a coin, and what comes of them.
  function bindView(c, view) {
    const { lab, ui, wait, studio } = c, chips = freshOf(lab).filter((pile) => pile.value !== "new:0"), all = studio ? studio.design().coins : [];
    const named = (one) => String(one.name).trim() && String(one.tick).trim(), coins = all.filter(named), q = chips.some((pile) => pile.value === "new:" + ui.bindQ) ? ui.bindQ : chips.length ? Number(chips[0].value.slice(4)) : null;
    const coin = coins.find((one) => one.id === ui.bindTo) || (coins.length === 1 ? coins[0] : null) || (coins.filter((one) => !one.issued).length === 1 ? coins.find((one) => !one.issued) : null);
    if (ui.step === "bindChip") return { ...view, tabs: null, title: "Обери чип", sub: "Найсильніші зверху", back: true, body: main(list("bind-chip", chips.map((pile) => pileRow(pile, { act: "bindChip" })))) };
    if (ui.step === "bindCoin") {
      const line = (one) => `<button type="button" class="lab-part" data-do="bindCoin" data-arg="${one.id}" style="--c:${GOLD}"><img class="coin" alt="" src="${studio.coinFace(one.id)}"><span><b>${plain(one.name)}</b><small>${one.issued ? "вже має чип" : "ще без чипа"}</small></span><strong>${plain(one.tick)}</strong></button>`;
      return { ...view, tabs: null, title: "Обери монету", sub: "Її вигляд після прив’язки не змінити", back: true, body: main(list("bind-coin", coins.map(line))) };
    }
    if (ui.step === "bindSure" && q && coin) {
      return { ...view, tabs: null, title: "Прив’язати назавжди?", sub: "", back: true, body: main(row("Чип", percent(q)), row("Монета", plain(coin.name)), row("Карта дасть", `до ${num(q / 4, 1)} ${plain(coin.tick)} за годину`, "good"),
        text(`Чип майнитиме лише цю монету, і продати його вже не можна.${coin.issued ? "" : " Назва й вигляд монети теж лишаться назавжди."}`), pair(button("Назад", "back", { kind: "sec", wait }), button("Прив’язати", "bind", { arg: `${q}:${coin.id}`, wait }))) };
    }
    const place = (act, has, picture, label, note) => `<button type="button" class="${has ? "has" : ""}" data-do="step" data-arg="${act}"${has === null ? " disabled" : ""}>${picture}<b>${label}</b><small>${note}</small></button>`;
    const places = `<div class="lab-bind">${chips.length ? place("bindChip", true, chipPicture("new:" + q), "Чип " + percent(q), chips.length > 1 ? "змінити" : "твій чип") : place("bindChip", null, "<i>?</i>", "Чип", "ще немає")}<i class="plus" aria-hidden="true">+</i>`
      + `${coin ? place("bindCoin", true, `<img class="coin" alt="" src="${studio.coinFace(coin.id)}">`, plain(coin.name), coins.length > 1 ? "змінити" : plain(coin.tick)) : place("bindCoin", coins.length ? false : null, "<i>?</i>", "Монета", coins.length ? "обери" : "ще немає")}</div>`;
    const next = !chips.length ? button(lab.parts.chip[0] ? "Спершу покращ чип" : "Спершу зроби чип", "goto", { arg: lab.parts.chip[0] ? "chip:up" : "chip:make" })
      : !coins.length ? button("Спершу намалюй монету", "goto", { arg: "d_press" }) : button("Прив’язати", "step", { arg: "bindSure", off: !coin });
    return { ...view, body: main(text("Поєднай свій чип зі своєю монетою, і карта з ним почне її майнити."), places, coin && q ? row("Карта дасть", `до ${num(q / 4, 1)} ${plain(coin.tick)} за годину`, "good") : "", row("Ціна", "безкоштовно, одразу")), foot: next };
  }

  const PANELS = {
    cat: (c) => c.cat.menu({ button, text, where: FLOORS[c.cat.spot()[1]].slice(4) }),
    machine(c) {
      const { lab, ui, wait } = c;
      const id = ui.sel, machine = lab.machines[id], color = THINGS[id][3], isChip = id === "chip", thing = isChip ? "чип" : "деталь";
      const view = { title: "Станок: " + THINGS[id][0].toLowerCase(), sub: machineSub(machine, jobOf(machine, c.now)) };
      if (ui.result) {
        const { kind, q } = ui.result;
        if (isChip) {
          return { ...view, body: kind === "make" ? main("<h3>Чип готовий</h3>", text("Він простий, 0 %. Тепер покращ його: що більша вдалість, то більше монет за годину."), button("Покращити чип", "goto", { arg: "chip:up" }), button("Потім", "shut", { kind: "sec" }))
            : main(bigResult("Вдалість чипа", percent(q)), row(...gainOf(id, q), "good"), text("Чип на складі. Прив’яжи його до своєї монети або продай на Аукціоні."), q ? button("Прив’язати до монети", "goto", { arg: "multi:bind" }) : "", button("На склад", "shut", { kind: "sec" })) };
        }
        const end = kind === "make" ? text("Проста деталь уже на складі. Її можна один раз покращити.") : row(...gainOf(id, q), "good") + text("Деталь уже на складі. Відсоток лишається назавжди.");
        return { ...view, body: main(bigResult("Вдалість деталі", percent(q)), end, button("Гаразд", "shut")) };
      }
      const work = working(c, id, machine, {
        busy: `Станок зайнятий: одночасно він робить лише ${isChip ? "один чип" : "одну деталь"}. Коли закінчить, на табличці з’явиться «Готово».`,
        ready: isChip ? "Чип чекає в станку. Забери його, щоб побачити результат." : "Деталь чекає в станку. Забери її, щоб побачити результат і звільнити станок."
      });
      if (work) return { ...view, body: work };
      const full = N.FULL_MINUTES[machine.level - 1];
      const tries = c.tries(id), sliders = slidersOf(ui, tries);
      const timeOf = (value) => minutes(N.improveMs(machine.level, value));
      if (ui.step === "make") return { ...view, body: askStart(c, `Виготовити ${thing}?`, full + " хв", "make") };
      if (ui.step === "improve") return { ...view, body: askStart(c, "Почати покращення?", timeOf(sliders[0]), "improve") };
      if (ui.step === "level") return { ...view, body: confirm(c, `Покращити станок до рівня ${machine.level + 1}?`, PRICES.levels[machine.level], "Покращити", "upgrade", id) };
      view.tabs = [["make", "Виготовити"], ["up", "Покращити"], ["level", "Рівень"]];
      if (ui.tab === "make") {
        const recipe = RAW.filter((item) => N.RECIPES[id][item]);
        const enough = (item) => lab.raw[item] >= N.RECIPES[id][item];
        const cells = recipe.map((item) => `<div style="--c:${RAW_COLORS[item]}"><span>${RAW_NAMES[item]}</span><b>${grams(N.RECIPES[id][item])}</b><small class="${enough(item) ? "" : "short"}">є ${grams(lab.raw[item])}</small></div>`).join("");
        const next = recipe.every(enough) ? button("Виготовити " + thing, "step", { arg: "make" })
          : text(`${RAW.some((item) => lab.raw[item]) ? "Сировини не вистачає." : "Сировини ще немає."} Її продають у Магазині, у розділі «Лабораторія».`) + button("Купити сировину в Магазині", "shop", { kind: "sec" });
        return { ...view, body: main(isChip ? text("Чип вирішує, скільки твоїх монет за годину майнитиме карта. 1 % вдалості — 1 монета.") : "", `<div class="lab-cells">${cells}</div>`, row("Час", full + " хв"), row("Вийде", isChip ? "простий чип, 0 %" : "проста деталь, 0 %"), next) };
      }
      if (ui.tab === "up") {
        const simple = lab.parts[id][0] || 0;
        const names = ["Час"].concat(SLIDERS[id]), best = bestTry(tries);
        const write = (value, i) => (i ? value : timeOf(value));
        const sliderRows = names.map((name, i) => {
          const min = i ? 0 : N.TIME_MIN;
          return `<label class="lab-slide" style="--c:${i ? "#C4B5FD" : color}"><span>${name}</span><b>${write(sliders[i], i)}</b><input type="range" min="${min}" max="${N.SLIDER_MAX}" step="1" value="${sliders[i]}" data-slide="${i}"${wait ? " disabled" : ""}>${best ? bestMark(best[i + 1], min) : ""}</label>`;
        }).join("");
        return { ...view, body: main(triesBox(tries, sliders, ui.tried, { names, write, wait }),
          `<div class="lab-slides">${sliderRows}${best ? '<p class="lab-text lab-best-key"><i class="lab-best" aria-hidden="true"></i>так стояли повзунки в найкращій спробі</p>' : ""}</div>`,
          row(isChip ? "Чип зі складу" : "Деталь зі складу", simple ? `${isChip ? "простий" : "проста"}, 0 % × ${simple}` : isChip ? "немає простих чипів" : "немає простих деталей")),
          foot: simple ? button("Почати покращення", "step", { arg: "improve" }) : button("Спершу виготов " + thing, "tab", { arg: "make", kind: "sec" }) };
      }
      const last = machine.level === N.MAX_LEVEL;
      return { ...view, body: main(levelCells(machine.level, N.FULL_MINUTES), row("Повний час роботи", last ? full + " хв" : `${full} хв → ${N.FULL_MINUTES[machine.level]} хв`, "good"),
        text(`Рівень лише пришвидшує станок. На вдалість ${isChip ? "чипа" : "деталі"} він не впливає.`), last ? none("Найвищий рівень") : offer(c, "Покращити станок", PRICES.levels[machine.level], "level")) };
    },

    soon: () => ({ sub: "Поверх ще закритий", body: main(text("Поверх уже є в будівлі, але світло тут увімкнеться, коли вийде його система. Окремо платити за нього не треба.")) }),

    chip: () => ({ title: "Станок: чип", sub: "Ще не працює", body: main(text("Тут ти робитимеш чипи для власної монети. Станок увімкнеться, коли в грі з’являться власні монети гравців."),
      text("Чипи CRYP, Blue і Bitc продає Магазин, у розділі «Лабораторія»."), button("Купити чип у Магазині", "shop", { kind: "sec" })) }),

    store(c) {
      const { lab, ui } = c;
      const view = { sub: "Усе, що не стоїть на полі", tabs: [["raw", "Сировина"], ["parts", "Деталі"], ["cards", "Карти"]] };
      if (ui.tab === "raw") {
        return { ...view, body: main(...RAW.map((item) => `<div class="lab-raw" style="--c:${RAW_COLORS[item]}"><i></i><span>${RAW_NAMES[item]}</span><b>${grams(lab.raw[item])}</b></div>`), button("Купити в Магазині", "shop", { kind: "sec" })) };
      }
      if (ui.tab === "parts") {
        const stored = (type) => (type === "chip" ? freshOf(lab) : []).concat(pilesOf(lab, type));
        if (!PART_TYPES.some((type) => stored(type).length)) return { ...view, body: main(none("Тут лежатимуть чипи з Магазину й деталі, які ти забереш зі станків.", "big")) };
        const filters = ["all"].concat(PART_TYPES).map((type) => `<button type="button" data-do="filter" data-arg="${type}" aria-label="${type === "all" ? "Усі деталі" : PARTS[type][0]}" aria-pressed="${ui.filter === type}">${type === "all" ? "Усі" : sprite(PARTS[type][1])}</button>`).join("");
        const piles = (ui.filter === "all" ? PART_TYPES : [ui.filter]).flatMap(stored);
        return { ...view, body: main(`<div class="lab-filter" role="group" aria-label="Показати">${filters}</div>`, list("parts-" + ui.filter, piles.map((pile) => pileRow(pile)))) };
      }
      if (ui.step === "card") return { ...cardView(c, ui.view), tabs: null };
      return { ...view, body: cardList(c, "view", none("Тут лежатимуть зібрані карти, які не стоять на сервері.", "big")) };
    },

    table(c) {
      const { lab, ui, wait } = c;
      const chosen = onTable(lab, ui.table);
      const type = ui.pick;
      if (ui.step === "pick") {
        const piles = pilesOf(lab, type);
        const missing = type === "chip" ? none("На складі немає чипів. Їх продають у Магазині, у розділі «Лабораторія».") + button("Купити чип у Магазині", "shop", { kind: "sec" })
          : none(`На складі такої деталі немає. Її роблять на станку «${PARTS[type][0]}».`) + button("До станка", "goto", { arg: type, kind: "sec" });
        return { title: "Обери " + PARTS[type][3], sub: "Зі складу, найсильніші зверху", back: true, body: main(piles.length ? list("pick-" + type, piles.map((pile) => pileRow(pile, { act: "choose", chip: chosen.chip }))) : missing) };
      }
      const chip = chosen.chip === undefined ? null : chipOf(chosen.chip), stats = N.cardStats(chip && chip.id, MACHINES.map((part) => chosen[part]), chip ? chip.q : 0);
      const numbers = statCells([["Рейтинг", stats.rating, (v) => num(v, 1), "%"], ...speedCells(chip && chip.id, stats)]);
      const left = PART_TYPES.filter((part) => chosen[part] === undefined).length;
      const heat = stats.throttled ? throttle(chosen.mem, chosen.cool) : "";
      if (ui.step === "sure" && !left) {
        return { title: "Зібрати карту?", sub: "З 6 деталей одна карта", back: true, body: main(numbers, heat, text("Розібрати карту не можна: усі 6 деталей залишаться в ній назавжди."),
          pair(button("Назад", "back", { kind: "sec", wait }), button("Зібрати", "assemble", { wait }))) };
      }
      const places = PART_TYPES.map((part) => {
        const value = chosen[part], has = value !== undefined, [name, picture, color] = PARTS[part];
        return `<button type="button" class="${has ? "has" : ""}" data-do="pick" data-arg="${part}" aria-label="${name}${has ? ", обрано" : ", обрати"}"${has ? ` style="--c:${part === "chip" ? COINS[chipOf(value).id][1] : color}"` : ""}>`
          + `${!has ? "<i>+</i>" : part === "chip" ? chipPicture(value) : sprite(picture)}<b>${!has ? name : part === "chip" ? CHIP_NAMES[chipOf(value).id] : percent(value)}</b></button>`;
      }).join("");
      return { sub: "З 6 деталей одна карта", body: main(`<div class="lab-places">${places}</div>`, numbers, heat || text("Збирання миттєве й безповоротне. Потрібні всі 6 деталей."),
        left ? `<p class="lab-more">${left === 6 ? "Обери 6 деталей" : "Ще " + count(left, "деталь", "деталі", "деталей")}</p>` : button("Зібрати карту", "step", { arg: "sure" })) };
    },

    server(c) {
      const { lab, ui } = c;
      const index = SERVERS.indexOf(ui.sel), server = lab.servers[index];
      if (!server) {
        const price = PRICES.servers[index];
        if (ui.step === "server") return { sub: "Ще не куплено", body: confirm(c, `Купити сервер ${index + 1}?`, price, "Купити", "buyServer", index) };
        return { sub: "Ще не куплено", body: main(row("Слоти одразу", N.SLOTS_PER_COLUMN), row("Другий стовпчик", `ще ${N.SLOTS_PER_COLUMN}, купується окремо`), offer(c, "Купити сервер", price, "server", "cyan")) };
      }
      if (ui.step === "card") return cardView(c, ui.view);
      if (ui.step === "column") return { sub: "Другий стовпчик", body: confirm(c, "Відкрити другий стовпчик?", PRICES.columns[index], "Купити", "buyColumn", index) };
      if (ui.step === "choose") {
        return { title: "Обери карту", sub: "Стане у слот " + (ui.slot + 1), back: true,
          body: cardList(c, "put", none("На складі немає вільних карт. Спершу збери карту на столі.") + button("До столу збирання", "goto", { arg: "table", kind: "sec" })) };
      }
      const open = server.columns * N.SLOTS_PER_COLUMN;
      const cards = server.slots.slice(0, open).map((id) => id && lab.field[id]);
      const taken = cards.filter(Boolean).length, free = open - taken;
      const hand = ui.hand && (c.cards || []).find((card) => card.id === ui.hand);
      const placing = hand && free;
      const turning = live(lab, c.now).debt <= 0;
      const slots = [0, 3, 1, 4, 2, 5].map((slot) => {
        if (slot >= open) return '<button type="button" class="shut" disabled aria-label="Закритий слот"><b>закрито</b></button>';
        const card = cards[slot];
        if (!card) return `<button type="button" class="empty ${hand ? "here" : ""}" data-do="slot" data-arg="${slot}" aria-label="Порожній слот ${slot + 1}"${c.wait ? " disabled" : ""}><b>${hand ? "Сюди" : "+ Поставити"}</b></button>`;
        const name = `${CHIP_NAMES[card.chip]} · ${num(card.rating, 1)} %`;
return `<button type="button" class="card ${placing ? "dim" : card.worn ? "worn" : ""}" data-do="view" data-arg="${card.id}"${placing ? " disabled" : ""} style="--c:${COINS[card.chip][1]}" aria-label="Карта ${name}${card.worn ? ", потрібен ремонт" : ""}">${slotPicture(index, slot, card, turning)}`
          + `<span><small>${CHIP_NAMES[card.chip]}</small><b>${num(card.rating, 1)} %</b><small>${card.worn ? "Ремонт" : `${speedOf(card.chip, card.speed)}/${COINS[card.chip][2]}`}</small></span></button>`;
      }).join("");
      const note = hand && !free ? text(`Вільних слотів немає. Карта чекає на складі: зніми іншу${server.columns < 2 ? " або купи другий стовпчик" : ""}.`, "hot")
        : text(hand ? "Натисни на порожній слот." : taken ? "Натисни на карту, щоб побачити її або зняти на склад." : "Збери карту на столі й постав її сюди.");
      return { title: hand ? "Куди поставити?" : THINGS[ui.sel][0], back: Boolean(hand),
        sub: hand ? `Карта: ${CHIP_NAMES[hand.chip]}, ${num(hand.rating, 1)} %` : `${count(taken, "карта", "карти", "карт")}, ${count(free, "вільний слот", "вільні слоти", "вільних слотів")}`,
        body: main(`<div class="lab-slots">${slots}</div>`, note, placing || server.columns > 1 ? "" : offer(c, "Другий стовпчик", PRICES.columns[index], "column", "sec")) };
    },

    vault(c) {
      const state = live(c.lab, c.now), { step } = c.ui;
      if (step === "wait" && c.bank && c.bank.pending) return vaultWait(c);
      if (step === "done" && c.ui.sent) return vaultDone(c, state);
      if (step === "send") return vaultSend(c, state);
      return step === "log" ? vaultLog(c, state) : vaultHome(c, state);
    },

    multi(c) {
      const { lab, ui } = c;
      const machine = lab.multi;
      if (!machine) {
        if (ui.step === "multi") return { sub: "Ще не куплено", body: confirm(c, "Купити мультистанок?", PRICES.multi, "Купити", "buyMulti") };
        return { sub: "Ще не куплено", body: main(text(`Ремонтує карти, які зупинилися, і переплавляє непотрібні деталі й карти: повертає ${num(N.MELT_RETURN * 100)} % матеріалів.${hasCoins(lab) ? " Прив’язує чип до твоєї монети." : ""}`), row("Одночасно", "одна робота"), row("Ремонт карти", N.REPAIR_MINUTES[0] + " хв"),
          offer(c, "Купити", PRICES.multi, "multi", "gold")) };
      }
      const view = { sub: machineSub(machine, jobOf(machine, c.now)) };
      const time = { repair: N.REPAIR_MINUTES[machine.level - 1] + " хв", melt: N.MELT_MINUTES[machine.level - 1] + " хв" };
      if (ui.result) {
        const { kind, card, part, chip } = ui.result;
        if (kind === "melt") return { ...view, body: main(`<h3>${part === "card" ? "Карту" : "Деталь"} переплавлено</h3>`, ...backTo(part, chip).map(([item, count]) => row(RAW_NAMES[item], "+ " + grams(count), "good")), text("Сировина вже на складі."), button("Гаразд", "shut")) };
        return { ...view, body: main(card ? bigResult("Рейтинг карти " + CHIP_NAMES[card.chip], num(card.rating, 1) + " %") : "<h3>Карту відремонтовано</h3>", text("Карта знову як нова й лежить на складі."),
          card ? button("Поставити на сервер", "hand", { arg: card.id }) + button("На склад", "stored", { kind: "sec" }) : button("На склад", "stored")) };
      }
      const work = working(c, "multi", machine, {
        busy: "Мультистанок зайнятий: одночасно він робить лише одну роботу. Коли закінчить, на табличці з’явиться «Готово».",
        ready: machine.job && machine.job.kind === "melt" ? "Сировина чекає в мультистанку. Забери її, щоб звільнити його." : "Карта чекає в мультистанку. Забери її, щоб звільнити його."
      });
      if (work) return { ...view, body: work };
      view.tabs = [["repair", "Ремонт"], ["melt", hasCoins(lab) ? "Плавка" : "Переплавка"], ...(hasCoins(lab) ? [["bind", "Прив’язка"]] : []), ["level", "Рівень"]];
      if (ui.tab === "bind") return bindView(c, view);
      if (ui.step === "level") return { ...view, tabs: null, body: confirm(c, `Покращити мультистанок до рівня ${machine.level + 1}?`, PRICES.levels[machine.level], "Покращити", "upgrade", "multi") };
      if (ui.tab === "repair") {
        const needs = RAW.filter((item) => N.REPAIR_COST[item]);
        const enough = needs.every((item) => lab.raw[item] >= N.REPAIR_COST[item]);
        const cost = row("Сировина", needs.map((item) => `${N.REPAIR_COST[item]} г ${RAW_OF[item]}`).join(" · "), enough ? "" : "bad");
        const toShop = text(`На складі ${needs.map((item) => `${grams(lab.raw[item])} ${RAW_OF[item]}`).join(", ")}. Сировину продають у Магазині, у розділі «Лабораторія».`) + button("Купити сировину в Магазині", "shop", { kind: "sec" });
        const all = placed(lab).map(({ card, server }) => ({ card, server })).concat((c.cards || []).map((card) => ({ card }))).filter(({ card }) => card.worn).sort((a, b) => b.card.rating - a.card.rating);
        if (ui.step === "worn") {
          return { ...view, tabs: null, title: "Обери карту", sub: "Зупинені, найсильніші зверху", back: true, body: !c.cards ? cardList(c) : main(all.length ? list("worn", all.map(({ card, server }) => cardRow(card, "fix", { note: server === undefined ? "На складі" : "На сервері " + (server + 1), off: c.wait }))) : none("Жодна карта не потребує ремонту.")) };
        }
        const chosen = ui.step === "repair" && all.find(({ card }) => card.id === ui.view);
        if (chosen) {
          return { ...view, tabs: null, title: "Відремонтувати карту?", back: true, body: main(cardRow(chosen.card, "", { off: true }), cost, row("Триватиме", time.repair), text("Лічильник роботи обнулиться, рейтинг не зміниться. Запущену роботу скасувати не можна."),
            enough ? pair(button("Назад", "back", { kind: "sec", wait: c.wait }), button("Запустити", "repair", { arg: ui.view, wait: c.wait })) : toShop) };
        }
        return { ...view, body: main(text("Обери карту, яка зупинилася. Лічильник роботи обнулиться, рейтинг не зміниться."), cost, row("Час", time.repair), enough ? "" : toShop, button("Обрати карту", "step", { arg: "worn" })) };
      }
      if (ui.tab === "melt") {
        if (ui.step === "parts") {
          const piles = (hasCoins(lab) ? Object.entries(lab.parts.chip).map(([q, n]) => ({ type: "chip", value: "new:" + q, n })) : []).concat(MACHINES.flatMap((type) => pilesOf(lab, type)));
          return { ...view, tabs: null, title: "Обери деталь", sub: "Зі складу", back: true, body: main(piles.length ? list("melt", piles.map((pile) => pileRow(pile, { act: "scrap" }))) : none("На складі немає деталей.")) };
        }
        if (ui.step === "melt") {
          const [part, q] = ui.view.replace("chip:new:", "chip:").split(":");
          return { ...view, tabs: null, body: askStart(c, "Переплавити деталь?", time.melt, "melt", row(PARTS[part][0], percent(Number(q))) + row("Повернеться", backWords(part), "get")) };
        }
        // A whole card: the weakest first. A card on a server goes to the storage before.
        const stock = (c.cards || []).filter((card) => card.id !== inRepair(lab)).sort((a, b) => a.rating - b.rating || a.madeAt - b.madeAt);
        if (ui.step === "meltCards") {
          return { ...view, tabs: null, title: "Обери карту", sub: "Зі складу, найслабші зверху", back: true, body: !c.cards ? cardList(c) : main(stock.length ? list("melt-cards", stock.map((card) => cardRow(card, "scrapCard", { note: card.worn ? "Потрібен ремонт" : "", off: c.wait }))) : none("На складі немає карт."), text("Карту із сервера спершу зніми на склад.")) };
        }
        const doomed = ui.step === "meltCard" && stock.find((card) => card.id === ui.view);
        if (doomed) {
          return { ...view, tabs: null, back: true, title: "Переплавити карту?", body: main(cardRow(doomed, "", { off: true }), row("Повернеться", backWords("card", doomed.chip), "get"), row("Триватиме", time.repair),
            text(`Карта зникне назавжди, разом із її дизайном.${isOwnChip(doomed.chip) ? "" : " Чип із Магазину сировини не дає."}`, "hot"), pair(button("Назад", "back", { kind: "sec", wait: c.wait }), button("Переплавити", "meltCard", { arg: doomed.id, wait: c.wait }))) };
        }
        return { ...view, body: main(text("Непотрібну деталь або цілу карту можна переплавити на сировину."), row("Повертається", `${num(N.MELT_RETURN * 100)} % матеріалів`), row("Деталь", time.melt), row("Карта", time.repair),
          pair(button("Обрати карту", "step", { arg: "meltCards", kind: "sec" }), button("Обрати деталь", "step", { arg: "parts" }), "even")) };
      }
      const last = machine.level === N.MAX_LEVEL;
      const change = (times) => (last ? `${times[machine.level - 1]} хв` : `${times[machine.level - 1]} хв → ${times[machine.level]} хв`);
      return { ...view, body: main(levelCells(machine.level, N.REPAIR_MINUTES), row("Ремонт або переплавка карти", change(N.REPAIR_MINUTES), "good"), row("Переплавка деталі", change(N.MELT_MINUTES), "good"),
        text("Рівень лише пришвидшує мультистанок."), last ? none("Найвищий рівень") : offer(c, "Покращити мультистанок", PRICES.levels[machine.level], "level")) };
    },

    fund: ({ lab }) => (hasCoins(lab) ? { sub: "Піднімає ціну твоїх монет", body: main(row("Усього у Фонді", uah(lab.fund), "money"), row("Приходить щодня", "≈ " + uah(Math.round(lab.fundDay || 0)), "get"), text(`Сюди йде ${num(N.FUND_RATE * 100)} % грошей за світло лабораторії, ${num(N.FUND_MINED * 100)} % вартості того, що вона намайнила, і весь заробіток карт із твоїми чипами. Скільки з цього піде в резерв монети, вирішуєш ти, коли випускаєш її. Забрати гроші не можна.`)) } : { sub: "Для майбутніх власних монет", body: main(row("У фонді", uah(lab.fund), "money"), text(`Сюди йде ${num(N.FUND_RATE * 100)} % кожної оплати за світло лабораторії. Поки що фонд лише накопичується, зняти гроші не можна.`)) }),

    meter(c) {
      const { lab, ui, now, wait } = c;
      const state = live(lab, now), { owed, prepaid } = state, have = state.vault.uah, running = state.meterKwh * N.LIGHT_PRICE;
      const missing = N.round(owed - have, 2);
      if (ui.paid) return { sub: "Оплата пройшла", body: paidReceipt(ui.paid) };
      const short = missing > 0 ? tooLittle(missing) : "";
      if (ui.step === "pay" && owed > 0) {
        // Until the player types a sum, everything that can be paid is offered.
        const most = Math.min(owed, have), amount = ui.typed ? typed(ui.amount) : most;
        const known = amount >= 0.01 && amount <= most;
        return { title: "Сплатити за світло", sub: "Усе одразу або частину", back: true, body: main(row("Треба сплатити", uah(owed), "money"), row("₴ у Сховищі", uah(have)),
          most >= 0.01 ? amountField("Сума оплати, ₴", ui.typed ? ui.amount : num(most, 2)) + row("Лишиться сплатити", uah(N.round(owed - (known ? amount : 0), 2)), known && amount >= owed ? "get" : "")
            + button(known ? "Сплатити " + uah(amount) : "Сплатити", "pay", { off: !known, wait }) : "", short) };
      }
      if (ui.step === "prepay") {
        const amount = typed(ui.amount), known = amount >= 0.01 && amount <= have;
        const after = N.round(prepaid + Math.max(0, (known ? amount : 0) - owed), 2);
        return { title: "Внести передоплату", sub: "Зі Сховища, наперед за світло", back: true, body: main(row("₴ у Сховищі", uah(have)), amountField("Сума, ₴", ui.amount), owed > 0 ? row(state.debt > 0 ? "Спершу погасить борг і рахунки" : "Спершу закриє рахунок", uah(owed), "money") : "",
          row("Передоплата стане", uah(after), "get"), row("Вистачить", lastsFor(after - running, state) || "—"), text("Рахунки самі спишуться з передоплати. Повернути її у Сховище не можна."),
          button(known ? "Внести " + uah(amount) : "Внести", "prepay", { off: !known, wait })) };
      }

      const view = { sub: "Світло лабораторії", tabs: [["bill", "Рахунок"], ["use", "Споживання"], ["log", "Чеки"]] };
      if (ui.tab === "use") {
        const day = kyivDay.format(new Date(now));
        const today = lab.electricity.bills.reduce((sum, bill) => sum + (kyivDay.format(new Date(bill.hour)) === day ? bill.kwh : 0), 0) + state.meterKwh;
        return { ...view, body: main(`<div class="lab-cells two"><div><span>Зараз</span><b>${num(state.kw, 1)} <u>кВт</u></b><span>${uah(N.round(state.kw * N.LIGHT_PRICE, 2))} за годину</span></div><div><span>Сьогодні</span><b>${num(today, 1)} <u>кВт·год</u></b><span>${uah(costOf(today))}</span></div></div>`,
          "<h3>Хто споживає</h3>", consumers(lab, state) || none("На серверах ще немає карт.")) };
      }
      if (ui.tab === "log") {
        const roll = rollOf(lab, state, now);
        if (!roll.length) return { ...view, body: main(none("Чеків ще немає. Тут з’являться 24 останні.")) };
        // The chosen receipt; at first the one to pay, then the newest.
        const chosen = roll.find((bill) => bill.id === ui.bill) || roll.find((bill) => bill.status === "debt" || bill.status === "unpaid") || roll[roll.length - 1];
        const i = roll.indexOf(chosen);
        const turn = (to, name, side) => `<button type="button" class="turn" data-do="receipt" data-arg="${roll[to] ? roll[to].id : ""}" aria-label="${name}"${roll[to] ? "" : " disabled"}>${icon(side)}</button>`;
        return { ...view, body: main(rollBars(roll, chosen), `<div class="lab-turn">${turn(i - 1, "Попередній чек", "back")}${billReceipt(chosen, now)}${turn(i + 1, "Наступний чек", "next")}</div>`, `<p class="lab-text page">Чек ${i + 1} з ${roll.length}</p>`) };
      }

      const show = display(lab, state, now);
      const lcd = `<div class="lab-lcd ${show.tone}"><div class="top"><span>${show.label}</span><b>${show.chip}</b></div>${digits(show.sum)}${show.text ? `<p>${show.text}</p>` : ""}`
        + `${show.left ? `<div class="bar" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i class="${i < Math.ceil(show.part * 12) ? "on" : ""}"></i>`).join("")}</div><div class="ends"><span>${show.left}</span><b>${show.right}</b></div>` : ""}</div>`
        + (show.paper ? `${slot("full")}<button type="button" class="lab-tongue" data-do="receipt" data-arg="${show.id}"><span>${show.paper}</span>${icon("next")}</button>` : "");
      const purse = (name, value, note, tone = "") => `<div><span>${name}</span><b>${value}</b><small class="${tone}">${note}</small></div>`;
      const hint = state.autoPay ? "Рахунок сам спишеться з передоплати, а далі зі Сховища. Чого не вистачить, стане боргом."
        : prepaid > 0 ? "Рахунок спишеться з передоплати. Якщо її не вистачить, решта одразу стане боргом, і поле зупиниться." : "Рахунок треба сплатити до наступного, інакше він стане боргом, і поле зупиниться.";
      return { ...view, body: main(`<div>${lcd}</div>`,
        state.debt > 0 ? warn(`Поле стоїть, доки не сплатиш увесь борг. Перекази зі Сховища — з комісією ${num(N.DEBT_FEE_RATE * 100)} %.`, "bad") : "",
        owed > 0 ? button(missing > 0 ? "Сплатити" : "Сплатити " + uah(owed), "step", { arg: "pay" }) : "",
        `<div class="lab-purses">${purse("Передоплата", uah(prepaid), prepaid > 0 ? lastsFor(prepaid - running, state) : "не внесено")}${purse("₴ у Сховищі", uah(have), missing > 0 ? "бракує " + uah(missing) : lastsFor(have - owed - Math.max(0, running - prepaid), state), missing > 0 ? "bad" : "")}</div>`,
        // A server older than this file knows no prepayment: it sends none.
        button("Внести передоплату", "step", { arg: "prepay", kind: "sec", off: have < 0.01 || lab.electricity.prepaid === undefined }),
        `<button type="button" class="lab-auto" role="switch" aria-checked="${state.autoPay}" data-do="autoPay"${wait ? " disabled" : ""}><span><b>Автооплата зі Сховища</b><small>${hint}</small></span><b class="lab-switch"><i></i></b></button>`) };
    }
  };
  PANELS.studio = (c) => c.studio.panel();
  PANELS.auction = (c) => c.auction.panel();
  PANELS.exchange = (c) => c.exchange.panel();
  const kindOf = (id, lab) => (id.startsWith("soon") ? "soon" : isStudio(id) ? "studio" : isHall(id) ? "auction" : isFair(id) ? "exchange" : MACHINES.includes(id) || (id === "chip" && hasCoins(lab)) ? "machine" : SERVERS.includes(id) ? "server" : id);

  // The whole panel of the chosen thing.
  function panel(c) {
    const id = c.ui.sel;
    const make = PANELS[kindOf(id, c.lab)];
    const view = { title: THINGS[id][0], sub: "", ...(make ? make(c) : { body: "" }) };
    const back = view.back ? `<button type="button" data-do="back" aria-label="Назад">${icon("back")}</button>` : "";
    return `<div class="lab-head">${back}<div><h2>${view.title}</h2><p>${view.sub}</p></div>${view.tool || ""}<button type="button" data-do="shut" aria-label="Закрити">${icon("close")}</button></div>${view.top || ""}`
      + `<div class="lab-body" data-key="${view.key || ""}${id}-${c.ui.tab}-${c.ui.step || ""}${c.ui.result ? "-result" : ""}${c.ui.paid ? "-paid" : ""}">${view.tabs ? tabsOf(c.ui, view.tabs) : ""}${view.body}</div>${view.foot ? `<div class="lab-foot">${view.foot}</div>` : ""}`;
  }

  // ---- The night outside ----

  // `night`: { step: "buy" | "ask" | "light" | "failed", stage: lit floors 0-7, lit: the sign on the roof, sale: the plate }.
  // The stages light up from below: 1 the ground, 2 Майстерня, 3 Поле, 4 the lift, 5 Дизайн, 6 Аукціон, 7 Ринок монет.
  // `wide` (a computer): the building is cut out and stands in front of the night city, a canvas (lab-night.js).
  const STAGES = [0, 1, 2, 3, 4, 5, 6, 7], LIT = 7; // every picture of the building, and the one where it is wholly alight
  const nightName = (n, wide) => (wide ? "night-wide-" : "night-") + n;
  const nightPictures = (wide) => STAGES.map((n) => nightName(n, wide)).concat("night-neon", wide ? "night-wide" : []);
  function nightScene(night, wide = false) {
    const picture = (name, on, tone = "") => `<img alt="" draggable="false" class="${tone}" src="${ART}${name}.png" style="opacity:${on ? 1 : 0}">`;
    const city = wide ? '<canvas class="lab-city" width="1195" height="422" aria-hidden="true"></canvas>' : "";
    return `<div class="lab-night-fit" data-key="${wide ? "wide" : "tall"}"><div class="lab-scene">${city}${STAGES.map((n) => picture(nightName(n, wide), night.stage >= n)).join("")}${picture("night-neon", night.lit, "lab-neon")}`
      + `<h1 class="lab-sign">ЛАБОРАТОРІЯ</h1><span class="lab-sign lit" aria-hidden="true" style="opacity:${night.lit ? 1 : 0}">ЛАБОРАТОРІЯ</span>${night.sale ? '<span class="lab-sale">ПРОДАЄТЬСЯ</span>' : ""}</div></div>`;
  }

  function nightPanel(night, player, wait) {
    const price = PRICES.lab;
    const need = (ok, name, value) => `<li class="lab-need ${ok ? "ok" : ""}"><i>${icon(ok ? "yes" : "close")}</i><b>${name}</b><span>${value}</span></li>`;
    if (night.step === "failed") return `<div class="lab-body"><h2>Лабораторія не відкрилась</h2>${text(night.error)}${button("Спробувати ще раз", "retry")}</div>`;
    if (night.step === "ask") {
      return `<div class="lab-body"><h2>Точно відкрити?</h2>${row("Спишеться з твого банку", uah(price), "money")}${row("Залишиться", uah(player.cash - price))}`
        + `${pair(button("Назад", "unask", { kind: "sec", wait }), button("Відкрити", "buyLab", { wait }), "night")}</div>`;
    }
    const enough = player.cash >= price;
    const next = player.hasThirdField ? button("Відкрити лабораторію · " + uah(price), "ask", { off: !enough }) : button("Купити поле Bitc у Магазині →", "shop", { kind: "sec" });
    return `<div class="lab-body"><h2>Своя лабораторія</h2><p>Що потрібно для купівлі</p><ul>${need(player.hasThirdField, "Поле Bitc", player.hasThirdField ? "куплено" : "ще не куплено")}`
      + `${need(enough, uah(price), enough ? "на рахунку " + uah(player.cash) : "бракує " + uah(price - player.cash))}</ul>${next}</div>`;
  }

  // ---- Drawing ----

  // Makes the children of `node` those of `html`, changing only what differs. A node with another data-key is a new one.
  function patch(node, html) {
    if (node.labHtml === html) return;
    node.labHtml = html;
    const next = document.createElement("div");
    next.innerHTML = html;
    sync(node, next);
  }

  function sync(from, to) {
    const have = [...from.childNodes];
    const want = [...to.childNodes];
    want.forEach((node, i) => {
      const old = have[i];
      const same = old && old.nodeName === node.nodeName && (node.nodeType !== 1 || old.getAttribute("data-key") === node.getAttribute("data-key"));
      if (!old) from.append(node);
      else if (!same) old.replaceWith(node);
      else if (node.nodeType !== 1) { if (old.data !== node.data) old.data = node.data; }
      else {
        // `style` that the page itself has set (camera, cabin) is kept where the HTML has none.
        [...old.attributes].forEach(({ name }) => { if (name !== "style" && !node.hasAttribute(name)) old.removeAttribute(name); });
        [...node.attributes].forEach(({ name, value }) => { if (old.getAttribute(name) !== value) old.setAttribute(name, value); });
        // What the player is typing right now stays as it is.
        if (node.nodeName === "INPUT" && old.value !== node.getAttribute("value") && !(old.type === "text" && old === document.activeElement)) old.value = node.getAttribute("value");
        sync(old, node);
      }
    });
    have.slice(want.length).forEach((node) => node.remove());
  }

  // No movement: the system asks for less motion, or the player turned the laboratory's animations off (Info page).
  let calmPref = false;
  const calm = () => calmPref || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Steps of an even zoom: the size grows by the same ratio each moment. `out`: from the big picture back to 1.
  // Into the lift the picture comes nearer (perspective) and is not made bigger with scale(): for scale() a browser first draws every
  // layer as big as it will ever be in the movement, and a laptop froze on that for almost a second. On the way out the big moment is the
  // first one, behind the light, and scale() is the lighter of the two.
  const EYE = 1000;
  function zoom(big, dx, dy, ease, out) {
    return Array.from({ length: 41 }, (_, i) => {
      const t = ease(i / 40), u = out ? 1 - t : t, size = Math.exp(u * Math.log(big));
      if (out) return { transform: `translate(${(dx * u).toFixed(2)}px,${(dy * u).toFixed(2)}px) scale(${size.toFixed(4)})` };
      return { transform: `perspective(${EYE}px) translate3d(${(dx * u / size).toFixed(3)}px,${(dy * u / size).toFixed(3)}px,${(EYE - EYE / size).toFixed(3)}px)` };
    });
  }

  function create() {
    let host = null; // what game.js gives: player(), accounts(), serverNow(), request(type, payload), transfer(action, data), toShop(), toBank(), uid
    let el = null; // the page elements
    let session = 0; // grows with every open and close, so an old answer never touches a new visit
    let lab = null; // the last public laboratory of the server
    let cards = null; // the cards of the storage; null: not asked yet
    let looked = false; // asked for once already, because one of them stands in the showcase
    let ui = null;
    let bank = null; // the vault as a bank: { items, contacts, pending }; items is null when the history could not be read
    let swipe = null, asked = 0, gaveUp = null; // the finger on the cards of the vault; the last search for a recipient; a transfer left to the server
    let night = null; // the scene outside; null inside the laboratory
    let hurry = null; // ends the look at the building on the entry (the player touched the screen)
    let studio = null; // the design floor (lab-studio.js); null while the server does not send it
    let cat = null; // the pet (lab-cat.js), from the moment the player is inside
    let auction = null; // the auction hall (lab-auction.js); null while the server does not send it
    let exchange = null; // the market of coins (lab-exchange.js); null while the server does not send it
    let asking = false, askedAt = 0, answers = 0, wonAsked = false; // the looks at the auction; the answers of the server so far
    let coinsAskedAt = 0, shownCoins = null; // the looks at the market of coins; what it was drawn from
    let city = null; // what moves outside on a wide screen: { canvas, stop() }
    let wait = false; // a request is on the way
    let tries = null; // the last attempts this device kept before the server did
    let note = false; // the message about the cards that have stopped: once, on the entry
    let turnAt = null, turn = false; // when to advise a turn of the phone (null: not in this visit); the advice is on the screen
    let book = null; // the open guide
    let made = null; // the card that has just been assembled, shown over everything
    let camera = { x: 0, cabin: null };
    let drag = null, rider = null, scrub = null, hold = null, lastView = null, signsTimer = null, moved = false, toastTimer = null, ticker = null, watcher = null, timers = [], skipped = false, leaving = null;

    // A card that already stands on a server (put there on another device) is no longer in the storage.
    const context = () => ({ lab, ui, cards: cards && cards.filter((card) => !lab.field[card.id]), wait, now: host.serverNow(), player: host.player(), accounts: host.accounts(), bank, tries: triesOf, studio, auction, exchange, cat });
    // What is open. Between two panels only the filter, the sliders, the parts on the table and the card of the vault are kept.
    const freshUi = ({ filter = "all", sliders = {}, table = {}, currency = "uah" } = {}) => ({ floor: 4, ride: null, sel: null, tab: "", step: null, result: null, pick: null, slot: null, view: null, hand: null, bill: null, paid: null, bindQ: null, bindTo: null, currency, to: "", who: null, sent: null, logOf: "all", amount: "", typed: false, all: false, tried: null, filter, sliders, table });

    // The last attempts of every machine are in `lab.tries`, the same on every device. Until 24.12.2026 each device kept its own
    // list in localStorage: it moves to the server once, on the way in. It is also used while the server is older than this page.
    const triesKey = () => "crypLabTries:" + host.uid;
    function readTries() {
      if (tries) return tries;
      tries = {};
      try {
        const saved = JSON.parse(localStorage.getItem(triesKey())) || {};
        const good = (item) => Array.isArray(item) && item.length === 5 && item.every((value, i) => Number.isInteger(value) && value >= 0 && value <= (i ? N.SLIDER_MAX : N.Q_MAX));
        MACHINES.forEach((id) => { if (Array.isArray(saved[id])) tries[id] = saved[id].filter(good).slice(0, N.TRIES_KEPT); });
      } catch (error) { /* no storage: the list is simply empty */ }
      return tries;
    }
    function triesOf(id) { return (lab.tries || readTries())[id] || []; }
    async function bringTries(loaded) {
      const mine = session, old = readTries(), key = triesKey();
      if (!loaded.tries || !Object.keys(old).length) return loaded;
      try {
        const data = await host.request("bringTries", { tries: old });
        localStorage.removeItem(key);
        if (mine === session) tries = {};
        return { ...loaded, ...data.lab }; // the floors came only with the first answer
      } catch (error) { return loaded; } // the list stays here until the next visit
    }
    function keepTry(id, q, sliders) {
      readTries()[id] = [[q, ...sliders]].concat(triesOf(id)).slice(0, N.TRIES_KEPT);
      try { localStorage.setItem(triesKey(), JSON.stringify(tries)); } catch (error) { /* the list lives until the page is closed */ }
    }
    const size = () => ({ width: el.col.clientWidth, height: el.col.clientHeight });
    const isWide = () => isWideOf(size().width, size().height);
    const flat = () => isFlat(size().width, size().height);
    // The night with the whole city: a computer, and a phone on its side (the tall picture would show only the sky there).
    const isCity = () => isWide() || flat();
    // The notch and the rounded corners of a phone on its side (the laboratory is drawn under them, viewport-fit=cover).
    const safeSides = () => ({ left: el.safeLeft.offsetWidth, right: el.safeRight.offsetWidth });

    // ---- Time and animation ----
    const at = (ms, run) => timers.push(setTimeout(run, ms));
    const stopTimers = () => { timers.forEach(clearTimeout); timers = []; };
    function play(node, frames, options) {
      if (!node) return;
      node.getAnimations().forEach((animation) => animation.cancel());
      node.animate(frames, { fill: "both", ...options });
    }

    function toast(message) {
      clearTimeout(toastTimer);
      const node = document.createElement("span");
      node.textContent = message;
      el.toast.replaceChildren(node);
      toastTimer = setTimeout(() => el && el.toast.replaceChildren(), 4000);
    }

    // ---- The phone on its side ----
    // Told once on a device, some seconds after the way in, and only to a player who holds the phone upright.
    const TURN_AFTER_MS = 7000;
    const turnKey = () => "crypLabTurn:" + host.uid;
    const isPhone = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches && Math.min(size().width, size().height) < FLAT;
    function planTurn() {
      let told = false;
      try { told = localStorage.getItem(turnKey()) === "1"; } catch (error) { /* no storage: told on every visit */ }
      turnAt = told || !isPhone() ? null : Date.now() + TURN_AFTER_MS;
    }
    function checkTurn() {
      if (turn && flat()) turn = false; // turned: nothing more to say
      if (turnAt === null || Date.now() < turnAt) return;
      // It waits while something else is on the screen: a panel, the guide, a new card, the cat, the message about the cards.
      if (!flat() && (ui.sel || ui.ride !== null || made || book || petBar() || (note && placed(lab).some((item) => item.card.worn)) || (studio && studio.arranging()) || el.made.firstChild)) return;
      turnAt = null;
      turn = !flat();
      try { localStorage.setItem(turnKey(), "1"); } catch (error) { /* told again on the next visit */ }
    }
    // The installed game on Android is held upright by its manifest. Inside the laboratory it may turn; the Farm stays upright.
    // A browser that does not allow it (a usual tab, iPhone) refuses, and nothing changes there.
    function freeTurn(on) {
      const way = typeof screen === "undefined" ? null : screen.orientation;
      if (!way || !way.lock) return;
      try { if (on) way.lock("any").catch(() => {}); else way.unlock(); } catch (error) { /* not allowed here */ }
    }

    // ---- Drawing the screen ----
    function render(animated = null, opened = false) {
      if (!el) return;
      if (night) {
        patch(el.night, nightScene(night, isCity()) + (night.step === "light" ? '<button type="button" class="lab-skip" data-do="skip" aria-label="Пропустити анімацію"></button>' : `<button type="button" class="lab-exit" data-do="exit" aria-label="Назад на Ферму">${icon("back")}</button><section class="lab-panel night" style="--c:${PINK}">${nightPanel(night, host.player(), wait)}</section>`));
        fitNight();
      }
      el.night.hidden = !night;
      cityLife();
      if (!lab) return;
      if (studio) { Object.assign(THINGS, window.CrypLabStudio.things(studio.design().order)); ownWallets(); }
      if (auction) Object.assign(THINGS, window.CrypLabAuction.things());
      if (exchange) Object.assign(THINGS, window.CrypLabExchange.things());
      const c = context();
      patch(el.art, art(c));
      patch(el.studio, studio ? studio.world() : "");
      el.pet.classList.toggle("off", Boolean(studio && studio.arranging()));
      patch(el.hall, auction ? auction.world() : "");
      patch(el.fair, exchange ? exchange.world() : "");
      patch(el.plates, plates(c));
      el.plates.classList.toggle("off", Boolean(ui.sel));
      el.floors.forEach((node, floor) => {
        node.classList.toggle("on", (ui.ride ?? ui.floor) === floor);
        if (floor === 2) node.classList.toggle("dim", !studio);
        if (floor === 1) node.classList.toggle("dim", !auction);
        if (floor === 0) node.classList.toggle("dim", !exchange);
        node.classList.toggle("cat", Boolean(cat) && cat.isSeen() && cat.spot()[1] === floor);
        node.setAttribute("aria-pressed", String(ui.floor === floor));
      });
      el.cabinButton.setAttribute("aria-label", `Ліфт, зараз: ${FLOORS[ui.floor]}. Тягни вгору або вниз`);
      // An administrator of the game gets one more icon under the roof: the console (admin.html), where all the players,
      // the bans and the market maker of the auction and of the market of coins are. A player never sees it: the server
      // tells the game who is an administrator (initPlayer -> { admin: true }), and refuses the console to anybody else.
      patch(el.icon, (host.isAdmin && host.isAdmin() ? adminIcon() : "") + bookIcon(c));
      patch(el.made, made ? madeScreen(made) : (exchange && exchange.bigScreen()) || (auction ? auction.wonScreen() : ""));
      checkTurn();
      const tools = studio && !ui.sel && ui.floor === 2 && ui.ride === null ? studio.low() : "";
      const pet = petBar();
      patch(el.low, pet || tools + (ui.sel || isWide() || flat() || (studio && studio.arranging()) ? "" : minimap(c))); // a wide screen shows the floor whole; a phone on its side has no room
      patch(el.alerts, ui.sel ? "" : alerts(c, note && !pet, turn && !pet && !(studio && studio.arranging())));
      el.panel.hidden = !ui.sel;
      el.panel.classList.toggle("studio", Boolean(ui.sel) && isMenu(ui.sel));
      el.panel.classList.toggle("hall", Boolean(ui.sel) && (isHall(ui.sel) || isFair(ui.sel)));
      if (ui.sel) {
        el.panel.style.setProperty("--c", THINGS[ui.sel][3]);
        el.panel.setAttribute("aria-label", THINGS[ui.sel][0]);
        patch(el.panel, panel(c));
        steady(c);
        if (opened && !calm()) el.panel.animate([{ transform: flat() ? "translateX(100%)" : "translateY(100%)" }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.3,.7,.2,1)" });
      }
      place(animated);
      if (cat) cat.update();
      // A thing won while the player was away: its window needs the card.
      if (auction && !cards && !wait && !wonAsked && auction.isWon()) { wonAsked = true; readCards().then(() => { if (!cards && wonAsked) wonAsked = "failed"; }); }
      if (studio && ui.floor === 2 && ui.ride === null && !cards && !wait && !looked && studio.missing()) { looked = true; readCards(); }
    }

    // ---- The cat ----
    // What the player looks at: the floor and the part of it on the screen, in pixels of the building.
    function sight() {
      const { width, height } = size(), { k, wide, flat: level } = frameOf(width, height, cabinAt(ui.floor)), open = Boolean(ui.sel) && ui.sel !== "cat", thing = open ? THINGS[ui.sel][1] : null;
      const [from, to] = wide ? [0, WORLD.lift] : [camera.x, camera.x + (level ? width - SHAFT : width) / k];
      return { floor: ui.floor, riding: ui.ride !== null, open, mine: ui.sel === "cat", from: thing === null ? from : thing - 160, to: Math.min(WORLD.lift, thing === null ? to : thing + 160) };
    }
    const homeKey = () => "crypLabCat:" + host.uid;
    function openCat() {
      if (cat || !window.CrypLabCat) return;
      cat = window.CrypLabCat.create({
        place: el.pet, cabin: el.cabin, tops: WORLD.tops, calm, view: sight, changed: () => render(),
        // The window with the sofa of the design floor is no thing, but it changes places with the machines too.
        thing: (id) => (id === "d_view" ? studio && [window.CrypLabStudio.middleOf("view", studio.design().order), 2] : THINGS[id] && isThere(id, context()) && (!SERVERS.includes(id) || lab.servers[SERVERS.indexOf(id)]) ? [THINGS[id][1], THINGS[id][2]] : null), hasSofa: () => Boolean(exchange), isNight: () => window.CrypLabExchange.timeOf(host.serverNow()) === "night",
        read: () => { try { return JSON.parse(localStorage.getItem(homeKey())); } catch (error) { return null; } },
        keep: (home) => { try { localStorage.setItem(homeKey(), JSON.stringify(home)); } catch (error) { /* it lives here until the page is closed */ } }
      });
    }
    function pressCat(wish) {
      if (!cat) return;
      if (cat.offer() !== null) { cat.wish(wish || "stroke"); render(); return; }
      if (ui.sel === "cat") { cat.wish(wish || "stroke"); if (wish && wish !== "stroke") shut(); return; }
      if (ui.sel) { shut(); return; }
      cat.look(); cat.meet();
      const [x, floor] = cat.spot();
      THINGS.cat = ["Котик", x, floor, "#F79B3E"];
      go("cat");
    }

    // At the bottom of the screen: while it is carried, where it would sit; then the question.
    const petBar = () => (!cat || ui.sel ? "" : hold && hold.on ? window.CrypLabCat.carryOf(hold.words) : cat.offer() !== null ? window.CrypLabCat.offerOf(cat.offer(), { button, icon }) : "");
    // A long press lifts it: then it goes with the finger until it is let go. Moved sooner, the finger only moves the building.
    const HOLD = 330, EDGE = 48;
    function holdCat(event) {
      if (!cat || !event.isPrimary || event.button > 0 || (ui.sel && ui.sel !== "cat") || !event.target.closest(".lab-cat")) return;
      hold = { id: event.pointerId, x: event.clientX, y: event.clientY, fromX: event.clientX, fromY: event.clientY, touch: event.pointerType !== "mouse", on: false, words: "" };
      hold.timer = setTimeout(() => {
        if (!hold || !el || !cat.lift()) { hold = null; return; }
        Object.assign(hold, { on: true, was: performance.now() });
        drag = null; moved = true;
        el.view.setPointerCapture(hold.id);
        el.root.classList.add("carrying");
        if (navigator.vibrate) navigator.vibrate(15);
        if (ui.sel) shut(); else render();
        hold.frame = requestAnimationFrame(carry);
      }, HOLD);
    }
    // One frame: the building may move under the cat (the edge of the screen, the end of the menu), so its place is asked again every time.
    function carry(now) {
      if (!hold || !hold.on || !el) return;
      const { width, height } = size(), box = el.view.getBoundingClientRect(), x = hold.x - box.left, y = hold.y - box.top, step = Math.min(50, now - hold.was);
      hold.was = now;
      hold.far = hold.far || Math.hypot(hold.x - hold.fromX, hold.y - hold.fromY) > 24; // it may have been lifted at the very edge
      if (hold.far) {
        const right = flat() ? width - SHAFT : width, side = isWide() ? 0 : x < EDGE ? -1 : x > right - EDGE && x < right + 8 ? 1 : 0;
        if (side) { camera.x += side * step * 0.42; place(false); }
        const up = y < (flat() ? EDGE : 112) ? -1 : y > height - EDGE * 1.5 ? 1 : 0, floor = Math.max(0, Math.min(5, ui.floor + up));
        if (!up) hold.next = 0;
        else if (!hold.next) hold.next = now + 350;
        else if (now > hold.next && floor !== ui.floor) { hold.next = now + 750; ui = { ...ui, floor }; render(true); }
      }
      const world = el.world.getBoundingClientRect(), k = world.width / el.world.offsetWidth;
      const words = cat.over((hold.x - world.left) / k, (hold.y - world.top) / k + (hold.touch ? -14 : 30)); // over a finger, under an arrow
      if (words !== hold.words) { hold.words = words; patch(el.low, petBar()); }
      hold.frame = requestAnimationFrame(carry);
    }
    function moveCat(event) {
      if (!hold || event.pointerId !== hold.id) return false;
      hold.x = event.clientX; hold.y = event.clientY;
      if (!hold.on && Math.hypot(hold.x - hold.fromX, hold.y - hold.fromY) > 9) { clearTimeout(hold.timer); hold = null; }
      return Boolean(hold);
    }
    // `let go` over a place, or taken away by the phone (a call, another finger): then it just goes back.
    function dropCat(event) {
      if (!hold || (event && event.pointerId !== hold.id)) return false;
      const { on, timer, frame } = hold;
      clearTimeout(timer); cancelAnimationFrame(frame);
      hold = null;
      if (!on) return false;
      if (el) el.root.classList.remove("carrying");
      if (event && event.type === "pointerup") cat.drop(); else { cat.cancel(); if (event) render(); }
      setTimeout(() => { moved = false; }, 0);
      return true;
    }

    // ---- The design floor ----
    function dropWallets() { Object.keys(WALLETS).filter(isMinted).forEach((id) => { [WALLETS, COINS, CHIP_NAMES].forEach((names) => { delete names[id]; }); }); }
    function ownWallets() {
      dropWallets();
      studio.issued().forEach(({ id, name, tick, colour }) => { WALLETS["own:" + id] = [tick, colour]; COINS["own:" + id] = [tick, colour, "год"]; CHIP_NAMES["own:" + id] = name; });
      if (traded) traded.cards(lab.coinCards || {}).forEach(({ id, name, tick, colour }) => { WALLETS["coin:" + id] = [tick, colour]; COINS["coin:" + id] = [tick, colour, "год"]; CHIP_NAMES["coin:" + id] = name; });
      if (!WALLETS[ui.currency]) ui = { ...ui, currency: "uah" };
      if (ui.logOf !== "all" && !WALLETS[ui.logOf]) ui = { ...ui, logOf: "all" };
    }
    function openStudio(design) {
      if (!design || !window.CrypLabStudio) return;
      if (studio) { studio.adopt(design); return; }
      studio = painted = window.CrypLabStudio.create({
        panel: el.panel, view: el.view, world: el.studio, open: () => (ui && ui.sel && isStudio(ui.sel) ? ui.sel : null), near: () => Boolean(el && ui && !night && (ui.floor === 2 || ui.sel || ui.ride !== null)), calm,
        // Every card of the player: those in the storage first, they can be painted.
        cards: () => {
          const best = (a, b) => b.rating - a.rating || b.madeAt - a.madeAt, repair = inRepair(lab);
          return (cards || []).filter((card) => !lab.field[card.id]).sort(best).map((card) => ({ ...card, server: null, repair: card.id === repair })).concat(placed(lab).map(({ card, server }) => ({ ...card, server })).sort(best));
        },
        loaded: () => Boolean(cards), chipName: (id) => CHIP_NAMES[id], money: () => live(lab, host.serverNow()).vault.uah, busy: () => wait, nick: () => host.player().playerName || "CRYP", get trial() { return Boolean(host.preview) && !hasCoins(lab); }, coins: () => hasCoins(lab), way: (id) => { go("m_issue"); exchange.show(id); render(); }, toast, render: () => render(), goto: (id) => go(id), shut: () => shut(),
        buy: async (group, id) => { const data = await send("designBuy", { group, id }); return data && data.lab.design && data.lab.design.own; },
        // Goes in the background: the player keeps on painting. Returns whether the server has taken it.
        save: async (type, payload) => {
          const from = host, mine = session;
          try {
            const { result } = await from.request(type, payload);
            if (mine === session && result && result.card && cards) cards = cards.map((card) => (card.id === result.card.id ? result.card : card));
            return true;
          } catch (error) { if (mine === session) toast(error.message); return false; }
        },
        take: async (id) => {
          const spot = placed(lab).find((item) => item.card.id === id);
          if (spot && (await send("remove", { server: spot.server, slot: spot.slot }))) { if (cards) cards = cards.concat(spot.card); render(); }
        },
        look: (x) => { camera.x = x - size().width / 2; render(true); }, pan: (dx) => { camera.x += dx; place(false); },
        toWorld: (x) => { const { width, height } = size(), { k, ox } = frameOf(width, height, cabinAt(ui.floor)); return (x - el.view.getBoundingClientRect().left - ox) / k + (isWide() ? 0 : camera.x); }
      });
      studio.adopt(design);
    }

    // The pixel letters on coins and cards. enter() waits for them; if they are late, what was drawn without them is drawn again.
    const LETTERS = ['8px "Press Start 2P"', "АБВїєABC"];
    const letters = () => (document.fonts && document.fonts.load ? document.fonts.load(...LETTERS) : Promise.reject(new Error("no fonts"))).then(() => true, () => false);
    function lettersLater(again) { if (!(document.fonts && document.fonts.check && document.fonts.check(...LETTERS))) letters().then((here) => { if (here) again(); }); }

    // ---- The auction hall ----
    // What this device has already told the player: the ids of the news.
    const newsKey = () => "crypLabNews:" + host.uid;
    function readNews(key = newsKey()) { try { return JSON.parse(localStorage.getItem(key)); } catch (error) { return null; } }
    function keepNews(ids, key = newsKey()) { try { localStorage.setItem(key, JSON.stringify(ids)); } catch (error) { /* they are told again on the next visit */ } }
    function openAuction(market) {
      if (!auction && (!market || !window.CrypLabAuction)) return;
      if (!auction) {
        auction = window.CrypLabAuction.create({
          kit: { uah, num, row, text, warn, none, button, sprite, digits, timeLeft, count, effectOf, statCells, speedCells },
          open: () => (ui && ui.sel && isHall(ui.sel) ? ui.sel : null), now: () => host.serverNow(), money: () => live(lab, host.serverNow()).vault.uah, debt: () => live(lab, host.serverNow()).debt, busy: () => wait, render: () => render(), nick: () => host.player().playerName || "CRYP", loaded: () => Boolean(cards) || wonAsked === "failed", readNews, keepNews,
          cards: () => { const repair = inRepair(lab); return (cards || []).filter((card) => !lab.field[card.id] && card.id !== repair).sort((a, b) => b.rating - a.rating || b.madeAt - a.madeAt); },
          parts: () => lab.parts, coins: () => hasCoins(lab), design: () => (studio ? studio.design() : {}), goto: (id, more) => { if (auction) render(); go(id, more); }, toServer,
          send: async (type, payload) => {
            if (studio) await studio.flush();
            const data = await send("market", { ...payload, do: type }), { saved = [], dropped = [] } = (data && data.result) || {};
            if (!data) askedAt = 0; // somebody was faster: what is there now is asked for at once
            if (cards) cards = cards.filter((card) => !dropped.includes(card.id) && !saved.some((one) => one.id === card.id)).concat(saved);
            return data;
          }
        });
        lettersLater(() => { if (auction) { auction.fonts(); render(); } });
      }
      if (auction.adopt(market, lab.news)) { cards = null; wonAsked = false; if (!wait) needCards(); }
      if (market) askedAt = host.serverNow();
    }
    // ---- The market of coins ----
    // What this device has already told about the coins of the player.
    const coinNewsKey = () => "crypLabCoinNews:" + host.uid;
    function openExchange(coins) {
      if (!coins || !window.CrypLabExchange) return;
      if (!exchange) {
        const state = () => live(lab, host.serverNow());
        exchange = traded = window.CrypLabExchange.create({
          kit: { uah, num, row, text, warn, none, digits, count }, open: () => Boolean(ui && ui.sel && isFair(ui.sel)), readNews: () => readNews(coinNewsKey()), keepNews: (ids) => keepNews(ids, coinNewsKey()),
          now: () => host.serverNow(), money: () => state().vault.uah, vault: () => state().vault, rates: () => (host.rates ? host.rates() : {}), history: host.rateHistory, debt: () => state().debt, busy: () => wait, render: () => render(), toast: (message) => toast(message),
          design: () => (studio ? studio.design() : {}), nick: () => host.player().playerName || "CRYP", goto: (id, more) => go(id, more), toServer, 
          send: async (type, payload) => {
            const had = lab.coinCards || {}, data = await send("coins", { ...payload, do: type });
            if (!data) coinsAskedAt = 0; // somebody was faster: what is there now is asked for at once
            else if (Object.keys(lab.coinCards || {}).some((id) => !had[id])) toast("Картка цієї монети вже у твоєму Сховищі.");
            return data;
          },
          lab: () => lab, cards: () => (cards || []).filter((card) => !lab.field[card.id]).concat(Object.values(lab.field)), placed: () => placed(lab), mined: (id) => state().vault["own:" + id] || 0
        });
        lettersLater(() => { if (exchange) { exchange.fonts(); render(); } });
      }
      if (coins !== shownCoins) coinsAskedAt = host.serverNow();
      shownCoins = coins;
      exchange.adopt(coins, lab);
    }
    // The other players go on while this one looks: the auction and the market of coins are asked for again and again, but only while it
    // matters. Quiet: nothing waits for the answer, and an answer older than what the player has done meanwhile is thrown away.
    async function lookAgain() {
      if (wait || asking || document.hidden) return;
      const due = (floor, at) => { const gap = floor ? floor.every() : null; return gap !== null && host.serverNow() - at >= gap; };
      const what = due(auction, askedAt) ? "marketLook" : due(exchange, coinsAskedAt) ? "coinsLook" : null;
      if (!what) return;
      const mine = session, was = answers;
      asking = true;
      if (what === "marketLook") askedAt = host.serverNow(); else coinsAskedAt = host.serverNow();
      try {
        const data = await host.request(what, { rev: (what === "marketLook" ? auction : exchange).rev() });
        if (mine !== session || was !== answers || wait || !data.lab) return;
        lab = { ...lab, ...data.lab };
        openAuction(what === "marketLook" ? lab.market : null);
        openExchange(lab.coins);
        render();
      } catch (error) { /* the next look comes by itself */ } finally { if (mine === session) asking = false; }
    }

    // The storage and the switchboard keep the height of their tallest tab (parts shown whole), so switching tabs or filters
    // never moves the panel and the scene above it.
    function steady(c) {
      const tabs = c.ui.step || c.ui.paid ? [] : { store: ["raw", "parts", "cards"], meter: ["bill", "use", "log"] }[c.ui.sel] || [];
      let tallest = 0;
      if (tabs.length) {
        const ghost = el.panel.cloneNode(false);
        ghost.removeAttribute("aria-label");
        ghost.setAttribute("aria-hidden", "true");
        ghost.style.cssText += ";visibility:hidden;pointer-events:none;min-height:0";
        el.panel.after(ghost);
        for (const tab of tabs) {
          ghost.innerHTML = panel({ ...c, ui: { ...c.ui, tab, filter: "all" } });
          tallest = Math.max(tallest, ghost.offsetHeight);
        }
        ghost.remove();
      }
      el.panel.style.minHeight = tallest ? `min(${tallest}px, calc(100% - 84px - var(--safe-top)))` : "";
    }

    // The big card of the "ready" screen shrinks on a short screen, so that it never meets the rating.
    const fitMade = (height) => el.made.style.setProperty("--k", Math.max(0.5, Math.min(1, (height - 330) / 400)));

    // Puts the camera and the cabin. `animated`: true glides, false jumps, null keeps the running movement.
    // Where the building is drawn: `k` its scale, `ox` its left edge, `up` how far it is moved up (screen px).
    // `lift`: the left edge of the shaft on the screen. On a phone on its side it is pinned to the very right edge of the screen (over the rounded corner),
    // and the building may be moved under the notch on either side.
    function frameOf(width, height, cabin) {
      const k = fitOf(width, height), wide = isWideOf(width, height), level = isFlat(width, height);
      const sides = level ? safeSides() : { left: 0, right: 0 };
      if (wide) camera.x = 0;
      // At the right end the pinned shaft covers the building's own one exactly.
      else camera.x = Math.max(-sides.left, Math.min((level ? WORLD.lift + SHAFT : WORLD.width) - width, camera.x));
      const ox = wide ? Math.max(0, (width - FULL_WIDTH * k) / 2) : 0;
      const lift = level ? width - SHAFT : ox + (WORLD.lift - camera.x) * k;
      return { k, wide, flat: level, ox, lift, up: scrollUp(cabin, height / k) * k };
    }
    function place(animated) {
      const { width, height } = size();
      fitMade(height);
      const cabin = camera.cabin ?? cabinAt(ui.floor), { k: fit, wide, flat: level, ox, lift, up } = frameOf(width, height, cabin);
      el.lab.classList.toggle("wide", wide);
      el.root.classList.toggle("flat", level);
      if (animated !== null) {
        const ease = animated && !calm() ? "transform .45s cubic-bezier(.3,.7,.2,1)" : "none";
        el.world.style.transition = el.cabin.style.transition = el.shaft.style.transition = el.head.style.transition = ease;
        el.signs.style.transition = ease === "none" ? "opacity .3s" : ease + ", opacity .3s";
      }
      if (ui.sel) {
        // The menu of the design is tall, so its machine is not enlarged and stands in what is left above the menu.
        const menu = isMenu(ui.sel), above = height - el.panel.offsetHeight;
        const [, x, floor] = THINGS[ui.sel], k = (menu ? (wide ? 1.15 : 1) : wide ? 1.35 : level ? 1.25 : 1.55) * fit;
        const y = WORLD.tops[floor] + (ui.sel === "cat" ? cat.spot()[2] : floor === 5 ? 150 : menu ? 116 : 140);
        // A phone on its side: the panel stands at the right, the thing is shown in the middle of what is left.
        const middle = level ? (width - el.panel.offsetWidth) / 2 : width / 2;
        let tx = middle - (x ?? camera.x + width / 2 / fit) * k, ty = (level ? height / 2 : menu ? Math.max(154, (above + (wide ? 0 : 64)) / 2) : wide ? height * 0.3 : 238) - y * k;
        // On a wide screen the zoomed building still covers the whole window: nothing beyond its walls is shown.
        if (wide) { tx = Math.min(0, Math.max(width - FULL_WIDTH * k, tx)); ty = Math.min(0, Math.max(height - WORLD.height * k, ty)); }
        el.world.style.transform = `translate(${tx}px,${ty}px) scale(${k})`;
      } else el.world.style.transform = `translate(${ox - camera.x * fit}px,${-up}px) scale(${fit})`;
      // A phone on its side: the shaft moves against the building, so it stays at the edge of the screen (it hides while a
      // thing is open), and the exit, the title and the guide ride with the building: they are seen over the top floor only.
      el.shaft.classList.toggle("off", level && Boolean(ui.sel));
      if (!(level && ui.sel)) el.shaft.style.transform = level ? `translateX(${lift - WORLD.lift + camera.x}px)` : "";
      el.head.style.transform = level ? `translateY(${-up}px)` : "";
      el.lab.style.setProperty("--up", level ? `${up}px` : "0px");
      el.signs.style.transform = `translate(${ox}px,${-up}px) scale(${fit})`;
      el.signs.classList.toggle("off", Boolean(ui.sel));
      // The names of the floors are seen only while the building moves, and fade a moment after it stops.
      const view = el.world.style.transform + el.cabin.style.transform;
      if (view !== lastView) {
        if (lastView !== null && !ui.sel) {
          el.signs.classList.add("on");
          clearTimeout(signsTimer);
          signsTimer = setTimeout(() => el && el.signs.classList.remove("on"), 900);
        }
        lastView = view;
      }
      el.cabin.style.transform = `translateY(${cabin + 6}px)`;
      const frame = el.low.querySelector(".lab-map b");
      if (frame) {
        frame.style.transition = el.world.style.transition;
        frame.style.width = (width / WORLD.width * 100).toFixed(2) + "%";
        frame.style.transform = `translateX(${camera.x / WORLD.width * (width - 32)}px)`;
      }
    }

    // The night picture is 390 x 844; on a bigger screen it grows to cover the column. The city of a wide screen is 2390 px long.
    function fitNight() {
      const { width, height } = size();
      const scale = isCity() ? Math.max(height / 844, width / 2390) : Math.max(1, width / 390, height / 844);
      const fit = el.night.querySelector(".lab-night-fit"), sheet = el.night.querySelector(".lab-panel");
      el.root.classList.toggle("flat", flat());
      // A phone on its side: the panel stands at the right, so the building moves to the middle of what is left.
      const aside = flat() && sheet ? sheet.offsetWidth / 2 : 0;
      if (fit) fit.style.transform = `translateX(${-aside}px) scale(${scale}) translateX(-195px)`;
      return { width, height, scale };
    }

    // For the flight the night becomes one picture on one canvas: growing, a canvas keeps its sharp pixels and costs nothing.
    function flatten() {
      const scene = el.night.querySelector(".lab-scene"), layers = [...scene.querySelectorAll("img")];
      if (!layers.every((image) => image.complete && image.naturalWidth)) return; // a slow network: they fly as they are
      const paint = (g, left) => {
        g.globalAlpha = 1;
        layers.forEach((image) => { g.globalCompositeOperation = image.classList.contains("lab-neon") ? "screen" : "source-over"; g.drawImage(image, left, 0); });
        g.globalCompositeOperation = "source-over";
      };
      if (city) city.cover(paint);
      else {
        const canvas = Object.assign(document.createElement("canvas"), { className: "lab-tall", width: 195, height: 422 });
        paint(canvas.getContext("2d"), 0);
        scene.prepend(canvas);
      }
      layers.forEach((image) => { image.hidden = true; });
    }

    // The city moves only while it is on the screen.
    function cityLife() {
      const canvas = night ? el.night.querySelector(".lab-city") : null;
      if (city && city.canvas === canvas) return;
      if (city) city.stop();
      city = canvas ? { canvas, ...window.CrypLabNight.start(canvas, ART + "night-wide.png", calm()) } : null;
    }

    // ---- Requests ----
    // Sends one action; everything stays as it was if it fails. Returns the answer or null.
    async function send(type, payload) {
      if (wait) return null;
      const mine = session;
      wait = true;
      render();
      try {
        const data = await host.request(type, payload);
        if (mine !== session) return null;
        answers += 1;
        lab = withCoins(data.lab, lab);
        openStudio(lab.design);
        openAuction(lab.market);
        openExchange(lab.coins);
        return data;
      } catch (error) {
        if (mine === session) toast(error.message);
        return null;
      } finally {
        if (mine === session) { wait = false; render(); }
      }
    }

    // The bank side of the vault (Cloud Function bankTransfer): labFind, labCreate, labHistory, complete, cancel, contacts.
    // `quiet`: nothing waits for the answer and a failure is only returned as { error }.
    async function askBank(action, data = {}, quiet = false) {
      if (!quiet && wait) return null;
      const mine = session;
      if (!quiet) { wait = true; render(); }
      try {
        const answer = await host.transfer(action, data);
        if (mine !== session) return null;
        answers += 1;
        if (answer.lab && answer.lab.vault) { lab = withCoins(answer.lab, lab); openExchange(lab.coins); } // in labFind it is `true`: a card of the vault
        return answer;
      } catch (error) {
        if (mine !== session) return null;
        if (!quiet) toast(error.message);
        return quiet ? { error: error.message } : null;
      } finally {
        if (mine === session && !quiet) { wait = false; render(); }
      }
    }

    // Opening the vault: the balances of this very moment (somebody may have sent money), the history and the saved cards.
    async function openVault() {
      const mine = session;
      const fresh = wait ? null : host.request("state").then((data) => { if (mine === session && !wait) { lab = withCoins(data.lab, lab); openExchange(lab.coins); } }).catch(() => {});
      const [past, saved] = await Promise.all([askBank("labHistory", {}, true), bank && bank.contacts ? null : askBank("contacts", {}, true), fresh]);
      if (mine !== session) return;
      takeBank(past, saved);
    }
    function takeBank(past, saved) {
      bank = { items: past && past.items ? past.items : bank ? bank.items : null, contacts: saved && saved.items ? saved.items : bank ? bank.contacts : null, pending: past && past.items ? past.pending : bank ? bank.pending : null };
      if (bank.pending && bank.pending.id === gaveUp) bank.pending = null;
      if (bank.pending && ui && ui.sel === "vault" && !["wait", "done"].includes(ui.step)) ui = { ...ui, step: "wait" };
      render();
    }
    const reloadHistory = async () => { const past = await askBank("labHistory", {}, true); if (past && past.items) takeBank(past, null); };

    // The number has changed: when it is whole, the server says whose card it is.
    async function findOwner() {
      const { to, currency } = ui, turn = asked += 1;
      if (hintOf(to, currency, numbersOf(lab), lab.coins)) return;
      const answer = await askBank("labFind", { cardNumber: to, currency }, true);
      if (!answer || turn !== asked || !ui || ui.to !== to || ui.currency !== currency) return;
      set({ who: answer });
    }

    const NO_FORM = { to: "", who: null, amount: "", all: false, comment: "" };
    async function sendMoney() {
      const { currency, to, who } = ui, { amount, good, fee } = sendingOf(context(), live(lab, host.serverNow()));
      if (!good || !who) return;
      const answer = await askBank("labCreate", { currency, cardNumber: to, amount, fee, all: ui.all, comment: ui.comment });
      // The answer may have been lost while the money has already left: the history knows.
      if (!answer) { reloadHistory(); return; }
      const sent = { id: answer.id, currency, amount: answer.amount, receive: answer.receive, nickname: who.nickname, lab: who.lab, own: who.own, executeAt: answer.executeAt };
      // The form is kept while the transfer can be cancelled: after that the player is back in it.
      if (answer.status === "pending") { bank = { ...bank, pending: sent }; set({ step: "wait" }); }
      else { set({ ...NO_FORM, step: "done", sent }); reloadHistory(); }
    }

    // The end of the 10 seconds, wherever in the laboratory the player is by then. If it fails, the server ends it by itself.
    async function endTransfer(action) {
      const item = bank && bank.pending;
      if (!item || wait) return;
      const answer = await askBank(action, { id: item.id });
      if (!bank || bank.pending !== item) return;
      bank = { ...bank, pending: null };
      const here = ui.sel === "vault" && ui.step === "wait";
      if (!answer) { gaveUp = item.id; if (here) set({ ...NO_FORM, step: null }); reloadHistory(); return; }
      const done = answer.status === "done";
      if (here) set(done ? { ...NO_FORM, step: "done", sent: item } : { step: ui.to ? "send" : null });
      if (!done || !here) toast(done ? `${moneyOf(item.currency, item.amount)}: переказ виконано.` : "Переказ скасовано, кошти повернулися на картку.");
      reloadHistory();
    }
    const watchTransfer = () => { if (bank && bank.pending && !wait && bank.pending.executeAt <= host.serverNow()) endTransfer("complete"); };

    async function copyNumber() {
      const number = numbersOf(lab)[ui.currency];
      try { await navigator.clipboard.writeText(number); toast("Номер картки скопійовано."); } catch (error) { toast(groups(number)); }
    }
    // Another card of the vault: a number and a sum typed for the old one mean nothing here.
    const turnTo = (currency) => set({ currency, ...NO_FORM });

    // The cards of the vault follow the finger; a fifth of a card moves on to the next one.
    function onSwipeDown(event) {
      const track = event.isPrimary && event.target.closest(".lab-bank .track");
      moved = false;
      if (track) swipe = { id: event.pointerId, x: event.clientX, dx: 0, track, base: -walletIds().indexOf(ui.currency) * CARD_STEP };
    }
    function onSwipeMove(event) {
      if (!swipe || event.pointerId !== swipe.id) return;
      swipe.dx = event.clientX - swipe.x;
      if (!moved && Math.abs(swipe.dx) < 7) return;
      if (!moved) { moved = true; swipe.track.setPointerCapture(event.pointerId); }
      const edge = swipe.base + swipe.dx > 0 || swipe.base + swipe.dx < -(walletIds().length - 1) * CARD_STEP;
      swipe.track.style.transition = "none";
      swipe.track.style.transform = `translateX(${swipe.base + swipe.dx * (edge ? 0.3 : 1)}px)`;
    }
    function onSwipeUp(event) {
      if (!swipe || event.pointerId !== swipe.id) return;
      const { dx, track } = swipe, from = walletIds().indexOf(ui.currency);
      swipe = null;
      if (!moved) return;
      const to = Math.max(0, Math.min(walletIds().length - 1, from + (event.type !== "pointerup" || Math.abs(dx) < CARD_STEP / 5 ? 0 : dx < 0 ? 1 : -1)));
      track.style.transition = "";
      track.style.transform = `translateX(${-to * CARD_STEP}px)`;
      if (to !== from) turnTo(walletIds()[to]);
      setTimeout(() => { moved = false; }, 0);
    }

    // ---- Moving about ----
    function go(id, more = {}) {
      const opened = !ui.sel;
      ui = { ...freshUi(ui), floor: THINGS[id][2], sel: id, tab: id === "store" ? "raw" : id === "multi" ? "repair" : id === "meter" ? "bill" : "make", ...more };
      if (id === "vault" && bank && bank.pending) ui.step = "wait";
      if (studio && isStudio(id)) studio.enter(id.slice(2));
      if (auction && isHall(id)) auction.enter(id.slice(2));
      if (exchange && isFair(id)) exchange.enter(id.slice(2));
      render(true, opened);
      needCards();
      if (id === "vault") openVault();
    }
    // The cards of the storage are asked for by the first panel that shows them. The storage asks on any tab:
    // its height is that of its tallest tab, so the cards must be known before they are looked at.
    async function needCards() {
      const { sel, step } = ui;
      if (cards || wait || !(sel === "store" || step === "choose" || sel === "multi" || ui.hand || (sel && isMenu(sel) && (!isFair(sel) || sel === "m_issue")))) return;
      readCards();
    }
    async function readCards() {
      const data = await send("cards");
      if (data) { cards = data.result.cards; render(); }
    }
    function shut() {
      if (!ui.sel) return;
      const x = THINGS[ui.sel][1];
      if (x !== null) camera.x = x - size().width / 2;
      if (studio && isStudio(ui.sel)) studio.flush();
      if (auction && isHall(ui.sel)) auction.leave();
      if (exchange && isFair(ui.sel)) exchange.leave();
      ui = { ...freshUi(ui), floor: ui.floor };
      render(true);
    }
    const set = (change) => { ui = { ...ui, ...change }; render(); needCards(); };
    // An action that ends on the first screen of the panel.
    const act = async (type, payload, change = {}) => { if (await send(type, payload)) set({ step: null, ...change }); };
    // A started work: the machine is closed at once, its timer is on its plate and on the strip below.
    const start = async (type, payload) => { if (await send(type, payload)) shut(); };

    // The finished work. After a lost answer the server repeats the state without the result, so it is read from the storage.
    async function take() {
      const id = ui.sel, { job } = id === "multi" ? lab.multi : lab.machines[id], before = lab.parts[id];
      const data = await send("take", { machine: id });
      if (!data || !job) return;
      const result = { ...job, ...data.result };
      if (!data.result && before) result.q = Number(Object.keys(lab.parts[id]).find((q) => (lab.parts[id][q] || 0) > (before[q] || 0)) || 0);
      if (result.kind === "improve" && !lab.tries) keepTry(id, result.q, result.sliders);
      // The repaired card lies in the storage as a new one; without the answer the list is asked for again.
      if (result.kind === "repair") cards = cards && result.card ? cards.map((card) => (card.id === result.card.id ? result.card : card)) : null;
      set({ result });
    }

    const ACTS = {
      exit: () => leave(),
      // A new tab: the laboratory stays as it is, with its running jobs and its open floor.
      admin: () => window.open("admin.html", "_blank", "noopener"),
      studio: (arg) => studio.act(arg),
      auction: (arg) => auction.act(arg),
      exchange: (arg) => exchange.act(arg),
      cat: pressCat,
      shop: () => leave(host.toShop),
      open: (id) => { if (ui.sel) shut(); else go(id); },
      shut,
      // "multi:bind": a machine and its tab; "multi:bind:c2": with the coin already chosen.
      goto: (arg) => { const [id, tab, coin] = arg.split(":"); go(id, { ...(tab ? { tab } : {}), ...(coin ? { bindTo: coin } : {}) }); },
      back: () => (isHall(ui.sel) ? auction.back() : isFair(ui.sel) ? exchange.back() : set(ui.step === "card" && ui.hand ? { step: null, view: null } : { step: null, view: null, slot: null, hand: null, to: "", who: null, amount: "", all: false })),
      bank: () => leave(host.toBank),
      tab: (tab) => set({ tab, step: null, bill: null }),
      filter: (filter) => set({ filter }),
      floor: (floor) => { if (ui.sel) shut(); else { ui = { ...ui, floor: Number(floor) }; render(true); } },
      step: (step) => set({ step, amount: "", typed: false }),
      make: () => start("make", { machine: ui.sel }),
      improve: () => start("improve", { machine: ui.sel, sliders: slidersOf(ui, triesOf(ui.sel)) }),
      take,
      pick: (type) => set({ step: "pick", pick: type }),
      choose: (value) => { const cut = value.indexOf(":"), type = value.slice(0, cut), picked = value.slice(cut + 1); set({ step: null, table: { ...onTable(lab, ui.table), [type]: type === "chip" ? picked : Number(picked) } }); },
      assemble,
      madePut: () => { const { id } = made; made = null; toServer(id); },
      madeStore: () => { made = null; go("store", { tab: "cards" }); },
      view: (id) => set({ step: "card", view: id }),
      hand: (id) => toServer(id),
      slot: (slot) => { if (ui.hand) install(Number(slot), ui.hand); else set({ step: "choose", slot: Number(slot) }); },
      put: (id) => install(ui.slot, id),
      remove,
      cards: needCards,
      noted: () => { note = false; render(); },
      turned: () => { turn = false; render(); },
      buyMulti: () => act("buyMulti"),
      fix,
      repair: async (id) => { if (studio) await studio.flush(); if (await send("repair", { cardId: id })) shut(); else askCards(); },
      scrap: (value) => set({ step: "melt", view: value }),
      bindChip: (value) => set({ step: null, bindQ: Number(value.replace("chip:new:", "")) }),
      bindCoin: (id) => set({ step: null, bindTo: id }),
      bind: async (value) => {
        const cut = value.indexOf(":"), q = Number(value.slice(0, cut)), coin = value.slice(cut + 1);
        await studio.flush(); // the server must know the coin as it looks now
        if (await send("bind", { q, coin })) { shut(); exchange.bound(coin, q); render(); } else set({ step: null });
      },
      melt: () => { const [part, q] = ui.view.replace("chip:new:", "chip:").split(":"); start("melt", { part, q: Number(q) }); },
      scrapCard: (id) => set({ step: "meltCard", view: id }),
      meltCard: async (id) => { if (studio) await studio.flush(); if (await send("melt", { cardId: id })) { cards = cards && cards.filter((card) => card.id !== id); shut(); } else askCards(); },
      stored: () => go("store", { tab: "cards" }),
      buyServer: (server) => act("buyServer", { server: Number(server) }),
      buyColumn: (server) => act("buyColumn", { server: Number(server) }),
      currency: turnTo,
      toSend: () => set({ step: "send", ...NO_FORM }),
      log: () => {
        set({ step: "log", logOf: ui.currency });
        const chosen = el.panel.querySelector('.lab-tabs.many [aria-pressed="true"]'); // with many cards the row is longer than the screen
        if (chosen) chosen.parentNode.scrollLeft = chosen.offsetLeft - chosen.parentNode.offsetLeft - 60;
      },
      logOf: (logOf) => set({ logOf }),
      copy: copyNumber,
      pickTo: (to) => { set({ to, who: null }); findOwner(); },
      keep: async () => { const saved = await askBank("addContact", { cardNumber: ui.to, currency: ui.currency }); if (saved) { bank = { ...bank, contacts: saved.items }; toast("Картку збережено."); render(); } },
      sendMoney,
      sendNow: () => endTransfer("complete"),
      sendStop: () => endTransfer("cancel"),
      sentOk: () => set({ step: null, sent: null }),
      all: () => { if (document.activeElement) document.activeElement.blur(); set(ui.step === "prepay" ? { amount: num(lab.vault.uah, 2) } : { all: true, typed: false }); },
      pay: () => payLight("pay", ui.typed ? { amount: typed(ui.amount) } : { all: true }),
      prepay: () => payLight("prepay", { amount: typed(ui.amount) }),
      receipt: (id) => set({ tab: "log", bill: id }),
      receiptTaken: () => set({ paid: null, tab: "bill" }),
      autoPay: () => act("autoPay", { on: !lab.electricity.autoPay }),
      upgrade: () => act("upgrade", { machine: ui.sel }),
      again: (index) => set({ tried: Number(index), sliders: { ...ui.sliders, [ui.sel]: triesOf(ui.sel)[index].slice(1) } }),
      book: openBook,
      ask: () => { night.step = "ask"; render(); },
      unask: () => { night.step = "buy"; render(); },
      buyLab, skip, retry: enter
    };

    function onClick(event) {
      const target = event.target.closest("[data-do]");
      if (moved) return;
      if (target) { if (!target.disabled && ACTS[target.dataset.do]) ACTS[target.dataset.do](target.dataset.arg, target); }
      else if (ui && ui.sel && event.target.closest(".lab-view")) shut();
    }

    // A payment at the switchboard is printed as a receipt. After a lost answer nobody knows the sum, so it is only said.
    async function payLight(kind, payload) {
      const before = live(lab, host.serverNow());
      const data = await send(kind, payload);
      if (!data) return;
      const done = { step: null, tab: "bill", amount: "", typed: false, all: false };
      if (!data.result) { toast("Готово."); set(done); return; }
      const after = live(lab, host.serverNow());
      set({ ...done, paid: { owed: after.owed, ...data.result, kind, before: before.owed, at: host.serverNow(), freed: before.debt > 0 && after.debt <= 0 } });
    }

    async function assemble() {
      const { chip, ...parts } = onTable(lab, ui.table);
      const data = await send("assemble", { chip, parts });
      if (!data) return;
      ui = { ...ui, table: {}, step: null };
      // After a lost answer the card is known only from the storage: the newest one.
      const card = data.result ? data.result.card : null;
      if (card) { if (cards) cards = cards.concat(card); } else cards = null;
      if (card) made = card; else go("store", { tab: "cards" });
      render();
      if (made) showMade();
    }
    function showMade() {
      if (calm()) return;
      const all = (name) => [...el.made.querySelectorAll("." + name)];
      all("part").forEach((node, i) => {
        const x = 195 - (node.offsetLeft + node.offsetWidth / 2), y = 297 - (node.offsetTop + node.offsetHeight / 2);
        play(node, [{ transform: "scale(.4)", opacity: 0 }, { transform: "scale(1.7)", opacity: 1, offset: 0.35, easing: "cubic-bezier(.6,0,.9,.4)" }, { transform: `translate(${x}px,${y}px) scale(.5) rotate(${i % 2 ? 90 : -90}deg)`, opacity: 1 }], { duration: 900, delay: i * 55, fill: "backwards" });
      });
      play(all("flash")[0], [{ opacity: 0 }, { opacity: 0.85, offset: 0.25 }, { opacity: 0 }], { duration: 480, delay: 1080 });
      play(all("card")[0], [{ transform: "scale(.35)", opacity: 0 }, { transform: "scale(1.12)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], { duration: 420, delay: 1170, easing: "cubic-bezier(.2,.7,.3,1)", fill: "backwards" });
      all("txt").forEach((node) => play(node, [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: 1480, easing: "ease-out", fill: "backwards" }));
    }

    // A refusal may mean that the card has already been moved on another device.
    function askCards() {
      if (!ui) return;
      cards = null;
      needCards();
    }

    // To the first server with a free slot; the card waits "in hand" for a tap on the slot.
    function toServer(id) {
      const free = lab.servers.findIndex((server) => server && server.slots.slice(0, server.columns * N.SLOTS_PER_COLUMN).includes(null));
      go(SERVERS[Math.max(0, free)], { hand: id });
    }
    async function install(slot, cardId) {
      const server = SERVERS.indexOf(ui.sel);
      if (studio) await studio.flush(); // the card goes to the server with its last paint
      if (!(await send("install", { server, slot, cardId }))) return askCards();
      if (cards) cards = cards.filter((card) => card.id !== cardId);
      set({ step: null, slot: null, hand: null });
      flashSlot(server, slot);
    }

    // The card has just been put in: its slot lights up in the colour of the coin, a bright line goes down over it.
    function flashSlot(server, slot) {
      const card = lab.field[lab.servers[server].slots[slot]];
      if (calm() || !card) return;
      const [x, y] = RACKS[server], [left, top, step] = SLOT_AT[server], flash = document.createElement("div");
      flash.className = "lab-flash";
      flash.style.cssText = `left:${(x + left + Math.floor(slot / 3) * 42) * 2}px;top:${(y + top + (slot % 3) * step) * 2}px;--c:${COINS[card.chip][1]}`;
      flash.innerHTML = "<i></i>";
      el.world.append(flash);
      play(flash.firstChild, [{ transform: "none" }, { transform: "translateY(40px)" }], { duration: 480, easing: "steps(20, end)" });
      flash.animate([{ opacity: 1 }, { opacity: 0.75, offset: 0.25 }, { opacity: 0 }], { duration: 720, easing: "steps(8, end)", fill: "both" }).onfinish = () => flash.remove();
    }
    // To the multi-machine with this card already chosen; a card on a server goes to the storage first.
    async function fix(id) {
      const spot = placed(lab).find((item) => item.card.id === id);
      const free = lab.multi && !lab.multi.job;
      if (free && spot) {
        if (!(await send("remove", { server: spot.server, slot: spot.slot }))) return;
        if (cards) cards = cards.concat(spot.card);
      }
      note = false;
      go("multi", free ? { step: "repair", view: id } : {});
    }
    async function remove(spot) {
      const [server, slot] = spot.split(":").map(Number);
      const card = lab.field[lab.servers[server].slots[slot]];
      if (!(await send("remove", { server, slot }))) return;
      if (cards && card) cards = cards.concat(card);
      set({ step: null, view: null });
    }

    // Each book of the guide opens where it was closed: { start: page, guide: page }, remembered on this device.
    const pagesKey = () => "crypLabBooks:" + host.uid;
    function readPages() { try { return JSON.parse(localStorage.getItem(pagesKey())) || {}; } catch (error) { return {}; } }
    // The flight into the lift on every visit can be turned off on the Info page; remembered on this device.
    const introKey = () => "crypLabIntro:" + host.uid;
    function introOn() { try { return localStorage.getItem(introKey()) !== "off"; } catch (error) { return true; } }
    function calmOn() { try { return localStorage.getItem("crypLabCalm:" + host.uid) === "on"; } catch (error) { return false; } }
    function openBook() {
      if (book || !window.CrypLabBook) return;
      const pages = readPages();
      book = window.CrypLabBook.open(el.book, {
        pages, calm: calm(),
        onTurn: (id, n) => { pages[id] = n; try { localStorage.setItem(pagesKey(), JSON.stringify(pages)); } catch (error) { /* remembered until the page is closed */ } },
        onHide: (hidden) => { if (el) el.lab.classList.toggle("lab-rest", hidden); },
        onClose: () => { book = null; const button = el && el.icon.querySelector("button"); if (button) button.focus({ preventScroll: true }); }
      });
      if (lab.bookOpened) return;
      // The icon calms down at once; if the server does not hear about it, the icon will only call once more on the next visit.
      const mine = session;
      lab = { ...lab, bookOpened: true };
      host.request("bookOpened", {}).catch(() => {});
      if (mine === session) render();
    }

    function onInput(event) {
      if (event.target.dataset.studio) { studio.input(event.target); return; }
      if (event.target.dataset.auction) { auction.input(event.target); return; }
      if (event.target.dataset.exchange) { exchange.input(event.target); return; }
      if (event.target.dataset.number) {
        const field = event.target, to = digitsOf(field.value);
        // The spaces are put in while the caret is at the end; in the middle of the number they would throw it about.
        if (field.selectionStart === field.value.length && field.value !== groups(to)) field.value = groups(to);
        set({ to, who: null });
        findOwner();
        return;
      }
      if (event.target.dataset.comment) { set({ comment: event.target.value }); return; }
      if (event.target.dataset.amount) { set({ amount: event.target.value, typed: true, all: false }); return; }
      const { slide } = event.target.dataset;
      if (slide === undefined) return;
      const sliders = slidersOf(ui, triesOf(ui.sel)).slice();
      sliders[slide] = Number(event.target.value);
      set({ sliders: { ...ui.sliders, [ui.sel]: sliders } });
    }

    // Sideways: the whole building. Up and down: only the cabin of the lift.
    function onDown(event) {
      moved = false;
      holdCat(event);
      if (ui.sel || !event.isPrimary) return;
      drag = { x: event.clientX, y: event.clientY, from: camera.x, cabin: cabinAt(ui.floor), floor: ui.floor, lift: Boolean(event.target.closest(".lab-shaft")), way: "" };
    }
    function onMove(event) {
      if (moveCat(event) && hold.on) return;
      if (!drag || !event.isPrimary) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.way) {
        if (drag.lift && Math.abs(dy) > 6 && Math.abs(dy) >= Math.abs(dx)) drag.way = "lift";
        else if (Math.abs(dx) > 7 && !isWide()) drag.way = "side";
        else return;
        moved = true;
        el.view.setPointerCapture(event.pointerId);
      }
      if (drag.way === "side") { camera.x = drag.from - dx; place(false); return; }
      // The cabin rides one floor for every LIFT_PULL px of the finger, and follows the finger smoothly (ride()).
      drag.target = Math.max(LIFT_TOP, Math.min(LIFT_BOTTOM, drag.cabin + dy * FLOOR_STEP / LIFT_PULL));
      if (camera.cabin === null) camera.cabin = drag.cabin;
      if (!rider) rider = requestAnimationFrame(ride);
    }
    // One frame of the cabin: it closes a part of the way to the finger, so a jerk of the hand never throws it across floors.
    function ride() {
      rider = null;
      if (!drag || drag.way !== "lift" || camera.cabin === null) return;
      const gap = drag.target - camera.cabin;
      camera.cabin = Math.abs(gap) < 0.5 || calm() ? drag.target : camera.cabin + gap * 0.22;
      if (ui.ride !== nearestFloor(camera.cabin)) { ui = { ...ui, ride: nearestFloor(camera.cabin) }; render(false); }
      place(false);
      if (camera.cabin !== drag.target) rider = requestAnimationFrame(ride);
    }
    function onUp(event) {
      if (dropCat(event)) return;
      const done = drag;
      drag = null;
      if (!done || !done.way) return;
      if (done.way === "lift") {
        cancelAnimationFrame(rider);
        rider = null;
        const to = done.target ?? done.cabin;
        let floor = nearestFloor(to);
        if (floor === done.floor && Math.abs(to - done.cabin) > 50) floor = Math.max(0, Math.min(5, floor + (to > done.cabin ? 1 : -1)));
        camera.cabin = null;
        ui = { ...ui, floor, ride: null };
        render(true);
      }
      setTimeout(() => { moved = false; }, 0);
    }
    // The strip at the bottom: a touch or a drag on it brings that part of the floor to the screen.
    function scrubTo(event, animated) {
      const map = el.low.querySelector(".lab-map");
      if (!map) return;
      const box = map.getBoundingClientRect(), share = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
      camera.x = share * WORLD.width - size().width / 2;
      place(animated);
    }
    function onScrubDown(event) {
      if (ui.sel || !event.isPrimary || !event.target.closest(".lab-map")) return;
      event.preventDefault();
      scrub = event.pointerId;
      el.low.setPointerCapture(event.pointerId);
      scrubTo(event, true);
    }
    function onScrubMove(event) { if (scrub === event.pointerId) scrubTo(event, false); }
    function onScrubUp(event) { if (scrub === event.pointerId) scrub = null; }
    // The wheel: sideways on a phone-sized window; on a wide screen the floor is whole, so it rides the lift.
    let wheelSum = 0, wheelAt = 0;
    function onWheel(event) {
      if (ui.sel) return;
      if (!isWide()) { camera.x += event.deltaX || event.deltaY; place(false); return; }
      const now = performance.now();
      if (now - wheelAt > 250) wheelSum = 0;
      wheelAt = now;
      wheelSum += event.deltaY;
      if (Math.abs(wheelSum) < 60) return;
      const floor = Math.max(0, Math.min(5, ui.floor + Math.sign(wheelSum)));
      wheelSum = 0;
      if (floor !== ui.floor) { ui = { ...ui, floor }; render(true); }
    }
    function onKey(event) {
      if (book && ["ArrowLeft", "ArrowRight"].includes(event.key)) book.turn(event.key === "ArrowLeft" ? -1 : 1);
      if (event.key === "Escape") {
        event.preventDefault();
        if (book) book.close(); else if (made) ACTS.madeStore(); else if (exchange && exchange.isShown()) exchange.closeShown(); else if (auction && auction.isWon()) auction.closeWon(); else if (studio && studio.arranging()) { studio.stopArranging(); render(); } else if (ui && ui.sel) shut(); else if (!night || night.step !== "light") leave();
      } else if (el && event.target === el.cabinButton && ["ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        ui = { ...ui, floor: Math.max(0, Math.min(5, ui.floor + (event.key === "ArrowUp" ? -1 : 1))) };
        render(true);
      }
    }
    // A keyboard walks from thing to thing: the camera follows the focus.
    function onFocus(event) {
      if (event.target.dataset.exchange === "batch") event.target.select(); // all the coins stand there: one's own number replaces them
      const node = event.target.closest(".lab-plates [data-arg]");
      if (!node || !node.matches(":focus-visible") || ui.sel) return;
      const [, x, floor] = THINGS[node.dataset.arg];
      if (x !== null) camera.x = x - size().width / 2;
      ui = { ...ui, floor };
      render(true);
    }

    // ---- Coming in and going out ----
    function build() {
      const node = document.createElement("div");
      node.className = "lab-root";
      node.setAttribute("role", "dialog");
      node.setAttribute("aria-modal", "true");
      node.setAttribute("aria-label", "Лабораторія");
      node.innerHTML = `<div class="lab-col"><div class="lab-night" hidden></div><div class="lab away" hidden><div class="lab-view"><div class="lab-world"><div class="lab-art"></div><div class="lab-fair-place"></div><div class="lab-hall-place"></div><div class="lab-studio-place"></div><div class="lab-plates"></div><div class="lab-pet"></div>`
        + `<nav class="lab-shaft" aria-label="Ліфт"><img src="${ART}lift-shaft.png" alt="" draggable="false">${FLOORS.map((name, floor) => `<button type="button" class="${floor < 3 ? "dim" : ""}" data-do="floor" data-arg="${floor}" aria-label="Викликати ліфт: ${name.slice(4)}" style="top:${WORLD.tops[floor]}px"><span>${name[0]}</span></button>`).join("")}`
        + `<div class="lab-cabin"><i></i><button type="button"><img src="${ART}lift-cabin.png" alt="" draggable="false"></button></div></nav></div>`
        + `<div class="lab-signs">${FLOORS.map((name, floor) => `<span style="top:${WORLD.tops[floor] - 20}px">${name}</span>`).join("")}</div></div>`
        + `<div class="lab-roofbar"><div class="lab-top"></div><button type="button" class="lab-exit" data-do="exit" aria-label="Вийти з лабораторії">${icon("back")}</button><h1 class="lab-title">ЛАБОРАТОРІЯ</h1><div class="lab-icon-place"></div></div>`
        + `<i class="lab-safe left" aria-hidden="true"></i><i class="lab-safe right" aria-hidden="true"></i><div class="lab-alerts"></div><div class="lab-low"></div><section class="lab-panel" hidden></section></div><div class="lab-made-place"></div><div class="lab-book-place"></div><div class="lab-toast" role="status"></div></div><div class="lab-veil" aria-hidden="true"></div>`;
      const find = (selector) => node.querySelector(selector);
      el = {
        root: node, col: find(".lab-col"), night: find(".lab-night"), lab: find(".lab"), view: find(".lab-view"), world: find(".lab-world"), art: find(".lab-art"), studio: find(".lab-studio-place"), hall: find(".lab-hall-place"), fair: find(".lab-fair-place"),
        plates: find(".lab-plates"), pet: find(".lab-pet"), shaft: find(".lab-shaft"), head: find(".lab-roofbar"), safeLeft: find(".lab-safe.left"), safeRight: find(".lab-safe.right"), floors: [...node.querySelectorAll(".lab-shaft > button")], cabin: find(".lab-cabin"), cabinButton: find(".lab-cabin button"),
        signs: find(".lab-signs"), icon: find(".lab-icon-place"), alerts: find(".lab-alerts"), low: find(".lab-low"), panel: find(".lab-panel"), made: find(".lab-made-place"), book: find(".lab-book-place"), toast: find(".lab-toast"), veil: find(".lab-veil")
      };
      node.addEventListener("click", onClick);
      node.addEventListener("input", onInput);
      node.addEventListener("focusin", onFocus);
      el.panel.addEventListener("pointerdown", onSwipeDown);
      el.panel.addEventListener("pointermove", onSwipeMove);
      el.panel.addEventListener("pointerup", onSwipeUp);
      el.panel.addEventListener("pointercancel", onSwipeUp);
      el.view.addEventListener("pointerdown", onDown);
      el.view.addEventListener("pointermove", onMove);
      el.view.addEventListener("pointerup", onUp);
      el.view.addEventListener("pointercancel", onUp);
      el.pet.addEventListener("contextmenu", (event) => event.preventDefault()); // a long press of a finger asks for it
      el.low.addEventListener("pointerdown", onScrubDown);
      el.low.addEventListener("pointermove", onScrubMove);
      el.low.addEventListener("pointerup", onScrubUp);
      el.low.addEventListener("pointercancel", onScrubUp);
      el.view.addEventListener("wheel", onWheel, { passive: true });
      el.view.addEventListener("scroll", () => { el.view.scrollLeft = el.view.scrollTop = 0; }); // the browser must not scroll to a focused button
      document.body.append(node);
      watcher = new ResizeObserver(() => {
        const drawn = night && el.night.firstChild; // not yet during the first dip: the Farm is still on the screen
        if (drawn && isCity() !== Boolean(city)) render(); // the window has become wide or narrow
        else if (drawn) fitNight();
        if (lab) place(false);
      });
      watcher.observe(el.col);
    }

    // Back in the game after a break (the phone kept the page, above all the game on the home screen): the way in plays
    // again, as on a fresh start. Not after a short break (to copy a card number, for example), and not without the intro.
    const AGAIN_MS = 5 * 60000; // as LONG_BREAK_MS in game.js
    let hiddenAt = null;
    function onShow() {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (!el || away < AGAIN_MS || leaving || wait || night || !introOn() || calm() || !host.player().hasLab) return;
      const back = host;
      stop();
      open(back, true);
    }

    function open(next, again = false) {
      if (el) return;
      session += 1;
      host = next;
      lab = cards = night = tries = made = book = bank = swipe = gaveUp = null;
      looked = turn = false;
      turnAt = null;
      wait = skipped = false;
      leaving = hurry = null;
      ui = freshUi();
      markOpen(true);
      calmPref = calmOn();
      build();
      el.root.classList.toggle("calm", calmPref);
      el.root.classList.add("still"); // until stir()
      document.documentElement.classList.add("lab-open");
      cover(true);
      freeTurn(true);
      if (!again || !(history.state && history.state.crypLab)) history.pushState({ crypLab: true }, ""); // one entry, also when it plays again
      window.addEventListener("popstate", out);
      document.addEventListener("visibilitychange", onShow);
      document.addEventListener("keydown", onKey);
      ticker = setInterval(() => { if (!document.hidden && !swipe) render(); if (lab) { watchTransfer(); lookAgain(); } }, 1000);
      if (host.player().hasLab) enter();
      else {
        night = { step: "buy", stage: 0, lit: false, sale: true };
        const ready = pictures(nightPictures(isCity()));
        dip(() => { el.root.classList.add("on"); render(); }, isCity() ? ready : null);
      }
    }

    // While the laboratory is open the page is drawn under the notch and the rounded corners too (a phone on its side would
    // otherwise show two black bars); the Farm does not know about them, so it gets its usual page back on the way out.
    let viewportBefore = null;
    function cover(on) {
      const meta = document.querySelector('meta[name="viewport"]');
      if (!meta) return;
      if (on && viewportBefore === null) {
        viewportBefore = meta.getAttribute("content") || "";
        if (!/viewport-fit/.test(viewportBefore)) meta.setAttribute("content", viewportBefore + ", viewport-fit=cover");
      } else if (!on && viewportBefore !== null) {
        meta.setAttribute("content", viewportBefore);
        viewportBefore = null;
      }
    }

    // Read by game.js on the next start: a laboratory left open (the game was closed in it) opens again.
    function markOpen(on) {
      try {
        if (on) localStorage.setItem("crypLabWasOpen:" + host.uid, "1");
        else localStorage.removeItem("crypLabWasOpen:" + host.uid);
      } catch (error) { /* no storage: the game starts on the Farm */ }
    }

    // Removes everything at once (signed out, another account).
    function stop() {
      if (!el) return;
      session += 1;
      stopTimers();
      clearInterval(ticker);
      clearTimeout(toastTimer);
      clearTimeout(signsTimer);
      lastView = null;
      watcher.disconnect();
      window.removeEventListener("popstate", out);
      document.removeEventListener("visibilitychange", onShow);
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("lab-open");
      cover(false);
      freeTurn(false);
      if (book) book.destroy();
      if (city) city.stop();
      if (studio) studio.destroy();
      dropCat();
      if (cat) cat.stop();
      dropWallets();
      el.root.remove();
      asking = false; coinsAskedAt = 0; shownCoins = null;
      el = studio = auction = exchange = cat = painted = traded = host = lab = cards = ui = night = city = bank = swipe = null;
    }

    // The button and the phone's own "back" do the same: the browser history has one entry for the laboratory.
    function leave(then = null) {
      if (leaving) return;
      leaving = then || (() => {});
      if (history.state && history.state.crypLab) history.back(); else out();
    }
    function out() {
      if (!el) return;
      const then = leaving;
      leaving = () => {};
      session += 1; // an answer that comes now is too late
      markOpen(false); // the player left: the next start of the game is on the Farm
      dip(() => {
        el.root.classList.remove("on");
        el.col.hidden = true;
        cover(false);
        if (then) then();
        if (calm()) stop(); else at(400, stop);
      });
    }

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    // A short dip to dark between two screens, so that they never lie on top of each other. With `ready` (the pictures of the
    // new screen are here) it stays dark until then, but a second at most. The promise ends when the new screen opens.
    function dip(change, ready = null) {
      stopTimers();
      if (calm()) { change(); return Promise.resolve(); }
      const mine = session;
      el.veil.className = "lab-veil";
      play(el.veil, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-in" });
      const light = () => { if (mine === session && el && (night || !ready)) at(60, () => play(el.veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: "ease-out" })); };
      return new Promise((resolve) => at(215, () => {
        change();
        if (ready) Promise.race([ready, sleep(1000)]).then(light).then(resolve);
        else { light(); resolve(); }
      }));
    }

    const pictures = (names, fileOf = (name) => ART + name + ".png") => Promise.all(names.map((name) => new Promise((resolve) => {
      const image = new Image();
      image.onload = image.onerror = resolve;
      image.src = fileOf(name);
    })));
    const buildingPictures = () => Promise.all([pictures(["building", "building-f1", "building-f2", "building-f3"], partOf), pictures(["lift-shaft", "lift-cabin", "sprites", "card-fans", "cat"]), pictures(["server-1", "server-2", "server-3"], partOf)]);

    // The usual visit: the lit building at night, then the flight into the lift. The server is asked meanwhile.
    async function enter() {
      const mine = session;
      const again = Boolean(night);
      const quick = !introOn(); // straight into the laboratory: no night and no flight
      night = quick ? null : { step: "light", stage: LIT, lit: true, sale: false };
      skipped = quick;
      const load = async () => {
        const { lab: loaded } = await host.request("state");
        // Only cards may be left in the storage: the shelf is drawn full only if they are known.
        const stored = isStoreEmpty(loaded, null) ? (await host.request("cards")).result.cards : null;
        if (mine !== session) return;
        const complete = await bringTries(loaded);
        if (complete.design) await pictures(["design-room", "design-body", "design-light", "design-glow"]);
        if (complete.market) await pictures(["auction-room"], (name) => ART + name + ".png?v=6"); // the address in lab.css: with another one it would be loaded twice
        if (complete.coins && window.CrypLabExchange) await pictures([window.CrypLabExchange.timeOf(host.serverNow())], window.CrypLabExchange.roomOf);
        if (mine === session) openStudio(complete.design);
        if (mine === session) { lab = complete; cards = stored; note = placed(lab).some((item) => item.card.worn); openAuction(complete.market); openExchange(complete.coins); }
      };
      const wide = !quick && isCity();
      const seen = again ? render() : dip(() => { el.root.classList.add("on"); render(); }, wide ? pictures(nightPictures(true)) : null);
      // On a computer there is a whole city to look at: a little longer, and from the moment it is seen.
      const look = calm() || quick ? null : wide ? Promise.resolve(seen).then(() => sleep(1200)) : sleep(760);
      const touched = new Promise((resolve) => { hurry = resolve; });
      // The laboratory is drawn behind the night while the player looks at the building: nothing heavy is left for the flight.
      const ready = Promise.all([load(), buildingPictures(), Promise.race([letters(), sleep(1500)])]).then(async () => {
        // The coins and the cards of a floor are painted once and kept: floor by floor, so that the city does not stop for them.
        for (const floor of quick ? [] : [exchange, auction, studio]) { if (mine === session && floor) { floor.world(); await sleep(20); } }
        if (mine !== session) return;
        settleIn();
        if (!quick) await sleep(80);
      });
      try {
        await Promise.all([ready, Promise.race([look, touched])]);
        if (mine !== session) return;
        hurry = null;
        if (skipped) arrive(); else fly();
      } catch (error) {
        if (mine !== session) return;
        night = { step: "failed", stage: LIT, lit: true, sale: false, error: error.message };
        render();
      }
    }

    // The laboratory is drawn behind the night, at the lift, ready for the flight.
    function settleIn() {
      el.lab.hidden = false;
      camera = { x: WORLD.width, cabin: null };
      render(false);
    }

    // While enter() still waits for something, it goes in itself as soon as everything is loaded.
    function skip() { skipped = true; if (hurry) hurry(); else if (lab && !el.lab.hidden) arrive(); }

    async function buyLab() {
      const data = await send("buy");
      if (!data) return;
      cards = [];
      night = { ...night, step: "light" };
      buildingPictures();
      settleIn();
      power();
    }

    // Bought: the plate falls, all seven floors light up from the bottom, the sign on the roof blinks and burns, then the flight.
    function power() {
      stopTimers();
      if (calm()) return arrive();
      play(el.night.querySelector(".lab-sale"), [{ transform: "none", opacity: 1 }, { transform: "translateY(20px) rotate(5deg)", opacity: 1, offset: .35 }, { transform: "translateY(170px) rotate(16deg)", opacity: 0 }], { duration: 650, easing: "ease-in" });
      const glow = (value) => el.night.querySelectorAll(".lab-neon, .lab-sign.lit").forEach((node) => { node.style.opacity = value; });
      const floors = el.night.querySelectorAll(".lab-scene img");
      [620, 1120, 1620, 2120, 2620, 3120, 3620].forEach((ms, i) => at(ms, () => { floors[i + 1].style.opacity = 1; }));
      [[480, .9], [570, 0], [960, .55], [1050, 0], [1380, 1], [1470, .2], [1540, .8], [1640, 0], [2080, .9], [2220, .15], [2420, .85], [2560, .35], [2900, .9], [3060, .3], [3380, 1], [3520, .45], [3760, 1]].forEach(([ms, value]) => at(ms, () => glow(value)));
      at(4500, () => { night = { step: "light", stage: LIT, lit: true, sale: false }; render(); fly(); });
    }

    // Into the lit lift: its warm light fills the screen, and the laboratory opens from the same lift.
    function fly() {
      stopTimers();
      if (calm()) return arrive();
      const { width, height, scale } = fitNight();
      const long = 1500, landing = 1400;
      flatten();
      at(long * 0.6, () => { if (city) city.stop(); }); // the lift fills the screen: the city is behind its light
      el.veil.className = "lab-veil light";
      play(el.night.querySelector(".lab-scene"), zoom(24, -82, height / 2 / scale - 428, (t) => Math.pow(t, 1.7)), { duration: long, easing: "linear" });
      play(el.veil, [{ opacity: 0 }, { opacity: 0, offset: .55, easing: "ease-in-out" }, { opacity: 1, offset: .96 }, { opacity: 1 }], { duration: long });
      at(long, () => {
        const cabin = cabinAt(ui.floor), { k, lift, up } = frameOf(width, height, cabin);
        const x = lift + 33 * k, y = (cabin + 19) * k - up; // the middle of the cabin
        el.lab.style.transformOrigin = `${x}px ${y}px`;
        play(el.lab, zoom(12, width / 2 - x, height / 2 - y, (t) => 1 - Math.pow(1 - t, 3), true), { duration: landing, easing: "linear", fill: "backwards" });
        play(el.veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 850, delay: 80, easing: "ease-in-out" });
        inside();
        at(landing + 120, stir);
      });
    }

    // Touched during the animation: straight into the laboratory.
    function arrive() {
      stopTimers();
      el.veil.getAnimations().forEach((animation) => animation.cancel());
      inside();
      stir();
    }
    // The machines, the servers and the lights begin to move only when the camera has stopped: about a hundred layers less for the way in.
    function stir() { el.root.classList.remove("still"); planTurn(); }
    function inside() {
      night = null;
      el.lab.classList.remove("away");
      openCat();
      render(false);
    }

    // The laboratory that came with a heartbeat (it was settled on the server).
    function receive(next) {
      if (!el || !lab || wait) return;
      answers += 1;
      lab = withCoins(next, lab);
      openAuction(lab.market);
      openExchange(lab.coins);
      render();
    }

    return { open, stop, receive };
  }

  const running = typeof document === "undefined" ? {} : create();
  return { ...running, WORLD, THINGS, cabinAt, scrollUp, nearestFloor, isFlat, fitOf, live, art, plates, minimap, alerts, panel, tagOf, hintOf, nightPanel, nightScene, zoom, effectOf, timeLeft, uah, num, count };
});
