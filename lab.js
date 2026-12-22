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
  const { MACHINES, RAW, CHIP_IDS, PRICES, RAW_NAMES, CHIP_NAMES } = N;

  // ---- The building, in screen pixels (assets/lab/layout.json, already x2) ----
  const WORLD = { width: 1606, height: 1740, lift: 1508, tops: [160, 392, 624, 856, 1088, 1336] };
  const FLOORS = ["5 · Ринок монет", "4 · Аукціон", "3 · Дизайн", "2 · Поле лабораторії", "1 · Майстерня", "П · Підвал"];
  const FIELD_FLOOR = 3;
  const PINK = "#FF4FA8", CYAN = "#3FE0FF", GOLD = "#FBBF24", GREEN = "#4ADE80", VIOLET = "#8B6CFF", QUIET = "#6D5FD0";
  const SHADES = { [PINK]: "#B8237A", [CYAN]: "#1689B8", [GOLD]: "#92400E", [GREEN]: "#14604E", [VIOLET]: "#4C3A9A", [QUIET]: "#2A2160" };
  // Every thing the player can press: [name, centre x, floor (0 is the top one), colour, box of the button].
  const THINGS = {
    mem: ["Пам’ять", 124, 4, PINK, [33, 1104, 182, 204]],
    cool: ["Охолодження", 308, 4, CYAN, [217, 1104, 182, 204]],
    power: ["Живлення", 492, 4, GOLD, [401, 1104, 182, 204]],
    board: ["Плата", 676, 4, GREEN, [585, 1104, 182, 204]],
    firm: ["Прошивка", 860, 4, VIOLET, [769, 1104, 182, 204]],
    multi: ["Мультистанок", 1044, 4, GOLD, [953, 1104, 182, 204]],
    table: ["Стіл збирання", 1228, 4, CYAN, [1137, 1104, 182, 204]],
    store: ["Склад", 1412, 4, VIOLET, [1321, 1104, 182, 204]],
    s1: ["Сервер 1", 1388, 3, CYAN, [1290, 872, 196, 204]],
    s2: ["Сервер 2", 956, 3, CYAN, [858, 872, 196, 204]],
    s3: ["Сервер 3", 464, 3, CYAN, [366, 872, 196, 204]],
    vault: ["Сховище", 1306, 5, GOLD, [1191, 1352, 230, 232]],
    fund: ["Фонд", 860, 5, PINK, [805, 1352, 110, 232]],
    meter: ["Щитова", 1080, 5, CYAN, [1000, 1352, 160, 232]],
    soon0: ["Ринок монет", null, 0, QUIET],
    soon1: ["Аукціон", null, 1, QUIET],
    soon2: ["Дизайн", null, 2, QUIET]
  };
  const SOON_ROOMS = [80, 450, 850, 1230]; // the sign "скоро" stands in every room of the dark floors
  const SERVERS = ["s1", "s2", "s3"];
  // Native pixels of building.png. Each layer is a strip: the base picture and 3 frames.
  const LAYERS = {
    mem: [34, 617, 56, 6], multi: [410, 531, 190, 134], store: [600, 545, 169, 120], fund: [377, 665, 93, 150], meter: [470, 665, 120, 143], vault: [590, 665, 167, 125]
  };
  const RACKS = [[649, 451], [433, 451], [187, 451]];
  const SLOT_X = [4, 46], SLOT_Y = [5, 30, 55], SLOT_KINDS = ["", "cryp", "blue", "bitc", "worn"];
  const FRAMES = ["", "lab-f1", "lab-f2", "lab-f3"];

  // The camera: where floor `f` is, how far the picture is moved up for a cabin at `c`, and back.
  const cabinAt = (floor) => WORLD.tops[floor] + (floor === 5 ? 122 : 116);
  const LIFT_TOP = cabinAt(0), LIFT_BOTTOM = cabinAt(5);
  const scrollUp = (c, height) => Math.max(0, WORLD.height - height) * (c - LIFT_TOP) / (LIFT_BOTTOM - LIFT_TOP);
  const nearestFloor = (c) => WORLD.tops.reduce((best, _, floor) => (Math.abs(cabinAt(floor) - c) < Math.abs(cabinAt(best) - c) ? floor : best), 0);

  // ---- What the player reads ----
  const COINS = { cryp: ["CRYP", PINK, "с"], blue: ["Blue", CYAN, "с"], bitc: ["Bitc", "#FFAD3D", "год"] };
  const RAW_COLORS = { cu: "#E08A4A", al: "#B9C6E8", pl: PINK, si: "#6FD6E8" };
  // [name, picture, colour, "choose ...", "improving of ..."]
  const PARTS = {
    chip: ["Чип", "p_chip", "#A99CF0", "чип", ""], mem: ["Пам’ять", "p_mem", PINK, "пам’ять", "пам’яті"], cool: ["Охолодження", "p_cool", CYAN, "охолодження", "охолодження"],
    power: ["Живлення", "p_power", GOLD, "живлення", "живлення"], board: ["Плата", "p_board", GREEN, "плату", "плати"], firm: ["Прошивка", "p_firm", "#A48BFF", "прошивку", "прошивки"]
  };
  const SLIDERS = {
    mem: ["Частота калібрування", "Тиск преса", "Синхронізація шин"], cool: ["В’язкість пасти", "Кут лопатей", "Щільність радіатора"],
    power: ["Напруга пайки", "Фаза струму", "Пульсація струму"], firm: ["Глибина компіляції", "Ключ шифрування", "Рівень оптимізації"],
    board: ["Товщина шару", "Температура печі", "Кількість шарів"]
  };
  const START_SLIDERS = [50, 50, 50, 50];
  const TRIES_KEPT = 10;
  const PART_TYPES = ["chip"].concat(MACHINES);

  const num = (value, digits = 0) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: digits });
  const uah = (value) => Number(value).toLocaleString("uk-UA", { minimumFractionDigits: Number.isInteger(N.round(value, 2)) ? 0 : 2, maximumFractionDigits: 2 }) + " ₴";
  const grams = (value) => num(value) + " г";
  const percent = (q) => num(q / 4, 2) + " %";
  const count = (n, one, few, many) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? few : many}`;
  const speedOf = (chip, speed) => num(speed, chip === "bitc" ? 1 : 3);
  const unitOf = (chip) => `${COINS[chip][0]}/${COINS[chip][2]}`;
  const clock = (ms) => new Date(ms).toLocaleTimeString("uk-UA", { timeZone: "Europe/Kiev", hour: "2-digit", minute: "2-digit" });
  const timeLeft = (ms) => (ms > N.MINUTE_MS ? Math.ceil(ms / N.MINUTE_MS) + " хв" : Math.max(1, Math.ceil(ms / 1000)) + " с");
  const minutes = (ms) => num(ms / N.MINUTE_MS, 1) + " хв";

  // ---- Small pieces of HTML. Every value in them is a number, a server id or a text of this file. ----
  const ICONS = { back: "M15 6l-6 6 6 6", close: "M6 6l12 12M18 6L6 18", yes: "M4 13l5 5L20 6" };
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"></path></svg>`;
  const sprite = (name, k = 1, style = "") => `<i class="lab-sprite" aria-hidden="true" style="${N.spriteStyle(name, k)};${style}"></i>`;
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
    const { bills, debt: known, meterKwMs, meterHour, autoPay } = lab.electricity;
    const rest = (bill) => N.round(bill.amount - (bill.paid || 0), 2);
    const waiting = bills.filter((bill) => bill.status === "unpaid" && rest(bill) > 0);
    const late = waiting.filter((bill) => bill.dueAt <= now);
    const due = waiting.filter((bill) => bill.dueAt > now);
    const sum = (list) => N.round(list.reduce((total, bill) => total + rest(bill), 0), 2);
    const debt = N.round(known + sum(late), 2);
    const working = debt > 0 ? [] : placed(lab).filter((item) => !item.card.worn);
    const ms = Math.max(0, now - lab.settledAt);
    const vault = { ...lab.vault };
    working.forEach(({ card }) => { vault[card.chip] += N.speedPerMs(card.chip, card.speed) * ms; });
    return {
      vault, debt, due, unpaid: sum(due), owed: N.round(debt + sum(due), 2), autoPay, working,
      dueAt: due.length ? Math.min(...due.map((bill) => bill.dueAt)) : null,
      kw: working.reduce((total, { card }) => total + card.kw, 0),
      meterKwh: (meterKwMs + working.reduce((total, { card }) => total + card.kw, 0) * Math.min(ms, Math.max(0, meterHour + N.HOUR_MS - lab.settledAt))) / N.HOUR_MS
    };
  }

  const hasParts = (lab, type) => Object.values(lab.parts[type]).some((n) => n > 0);
  const isStoreEmpty = (lab, cards) => !RAW.some((item) => lab.raw[item]) && !CHIP_IDS.some((chip) => lab.chips[chip]) && !MACHINES.some((type) => hasParts(lab, type)) && !(cards && cards.length);

  // ---- The picture ----

  // building.png and its frames, then one layer for each thing the player has (docs/lab/DESIGN.md, section 3).
  function art({ lab, cards, now }) {
    const { vault, debt, working } = live(lab, now);
    const picture = (x) => ["building", "building-f1", "building-f2", "building-f3"].map((name, i) => `<img alt="" draggable="false" class="${FRAMES[i]}" src="${ART}${name}.png" style="left:${x}px">`).join("");
    const box = (x, y, w, h, style, inner = "", tone = "") => `<span class="${tone}" style="left:${x * 2}px;top:${y * 2}px;width:${w * 2}px;height:${h * 2}px;${style}">${inner}</span>`;
    const shown = {
      mem: Boolean(lab.machines.mem.job) || hasParts(lab, "mem"), multi: Boolean(lab.multi), store: !isStoreEmpty(lab, cards),
      fund: lab.fund > 0, meter: working.length > 0, vault: Object.values(vault).some((value) => value > 0)
    };
    let html = picture(0);
    Object.entries(LAYERS).forEach(([name, [x, y, w, h]]) => {
      if (shown[name]) html += box(x, y, w, h, "", FRAMES.map((tone, i) => `<i class="${tone}" style="background:url(${ART}${name}.png) ${-i * w * 2}px 0/${w * 8}px ${h * 2}px"></i>`).join(""));
    });
    lab.servers.forEach((server, s) => {
      if (!server) return;
      const [x, y] = RACKS[s];
      if (s) html += box(x, y, 90, 86, `background:url(${ART}rack.png) 0 0/100% 100%`);
      server.slots.slice(0, server.columns * N.SLOTS_PER_COLUMN).forEach((id, slot) => {
        const card = id && lab.field[id];
        const kind = SLOT_KINDS.indexOf(card ? (card.worn ? "worn" : card.chip) : "");
        html += box(x + SLOT_X[Math.floor(slot / 3)], y + SLOT_Y[slot % 3], 40, 23, `background:url(${ART}slots.png) ${-kind * 80}px ${-(slot % 3) * 46}px/400px 138px`);
      });
    });
    if (debt > 0) {
      html += box(0, 432, 754, 109, "background:rgba(6,3,20,.7)");
      [694, 478, 232].forEach((x) => {
        html += box(x - 13, 432, 90, 70, "background:radial-gradient(closest-side at 50% 20%,rgba(255,72,96,.6),rgba(255,72,96,0))", "", "lab-alarm") + box(x + 26, 434, 12, 8, `background:url(${ART}lamp.png) 0 0/100% 100%`);
      });
    }
    // The lift shaft stands between x = 1508 and the outer wall, so the picture is shown in two parts.
    return `<div style="left:0;width:${WORLD.lift}px">${html}</div><div style="left:1574px;width:92px">${picture(-WORLD.lift)}</div>`;
  }

  // The state of a thing on its sign: [text, look].
  function tagOf(id, { lab, now }) {
    if (id.startsWith("soon")) return ["скоро", "soon"];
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
      const tone = id.startsWith("soon") ? "soon" : floor === 5 ? "low" : "";
      return `<button type="button" class="${tone}" data-do="open" data-arg="${id}"${extra} style="left:${left}px;top:${top}px;width:${width}px;height:${height}px;--c:${color};--s:${SHADES[color]}"><span>${name}${tag ? `<span class="lab-tag ${tag[1]}">${tag[0]}</span>` : ""}</span></button>`;
    };
    return Object.keys(THINGS).map((id) => (id.startsWith("soon")
      ? SOON_ROOMS.map((x, i) => plate(id, [x, WORLD.tops[THINGS[id][2]] + 16, 220, 204], i ? ' tabindex="-1" aria-hidden="true"' : "")).join("")
      : plate(id, THINGS[id][4]))).join("");
  }

  // The strip at the bottom: the things of this floor and the lift. The frame (what is on the screen) moves with the camera.
  function minimap(c) {
    const dots = Object.keys(THINGS).filter((id) => THINGS[id][2] === c.ui.floor && THINGS[id][1]).map((id) => {
      const tag = tagOf(id, c);
      return `<i class="${tag && ["busy", "done"].includes(tag[1]) && !SERVERS.includes(id) ? tag[1] : ""}" style="left:${(THINGS[id][1] / WORLD.width * 100).toFixed(2)}%"></i>`;
    }).join("");
    return `<div class="lab-map" aria-hidden="true">${dots}<i class="lift" style="left:${((WORLD.lift + 36) / WORLD.width * 100).toFixed(2)}%"></i><b></b></div>`;
  }

  const bookIcon = ({ lab }) => {
    const page = (n) => `<span class="lab-p${n}">${sprite("bk" + n, 2)}</span>`;
    return `<button type="button" class="lab-book-icon ${lab.bookOpened ? "" : "new"}" data-do="book" aria-label="Відкрити посібник лаборанта">${[0, 1, 2, 3].map(page).join("")}${lab.bookOpened ? "" : '<b aria-hidden="true">!</b>'}</button>`;
  };

  // ---- Panels: { title, sub, back, tabs, body }. `ui.step` is the screen inside a panel. ----

  const tabsOf = (ui, list) => `<div class="lab-tabs" role="group" aria-label="Дії">${list.map(([id, name]) => `<button type="button" data-do="tab" data-arg="${id}" aria-pressed="${ui.tab === id}">${name}</button>`).join("")}</div>`;

  // What a part gives to a card. `chip`: the card already has this chip.
  function effectOf(type, value, chip) {
    if (type === "chip") {
      const { min, max, per } = N.CHIPS[value];
      return `від ${num(min, 3)} до ${num(max, 3)} за ${per === "s" ? "секунду" : "годину"}`;
    }
    const share = value / N.Q_MAX;
    if (type === "mem" && chip) return `до ${speedOf(chip, N.CHIPS[chip].min + (N.CHIPS[chip].max - N.CHIPS[chip].min) * share)} ${unitOf(chip)}`;
    if (type === "mem") return value ? `приріст швидкості ${percent(value)}` : "найменша швидкість";
    if (type === "cool") return value ? `тримає пам’ять до ${percent(value)}` : "пам’ять не дасть приросту";
    if (type === "power") return value ? `світла менше на ${num(share * 50, 1)} %` : "звичайне споживання";
    if (type === "board") return `до ремонту ${num(3 + 9 * share)}–${num(6 + 18 * share)} год`;
    return `без тебе ${Math.round(1 + 59 * share)} хв`;
  }

  // The same parts lie in one pile. Chips first, then the strongest: [{ type, value, n }].
  const pilesOf = (lab, type) => (type === "chip" ? CHIP_IDS.map((chip) => ({ type, value: chip, n: lab.chips[chip] }))
    : Object.keys(lab.parts[type]).map(Number).sort((a, b) => b - a).map((q) => ({ type, value: q, n: lab.parts[type][q] }))).filter((pile) => pile.n > 0);

  // One pile. With `act` it is a button (the part is being chosen).
  function pileRow({ type, value, n }, { act = "", chip = "" } = {}) {
    const isChip = type === "chip";
    const [name, picture, color] = PARTS[type];
    const inner = `${sprite(isChip ? "ch_" + value : picture)}<span><b>${isChip ? "Чип " + CHIP_NAMES[value] : name}</b><small>${effectOf(type, value, chip)}</small></span><strong class="${value ? "" : "zero"}">${isChip ? "" : percent(value)}<em>× ${n}</em></strong>`;
    const style = `style="--c:${isChip ? COINS[value][1] : color}"`;
    return act ? `<button type="button" class="lab-part" data-do="${act}" data-arg="${type}:${value}" ${style}>${inner}</button>` : `<div class="lab-part" ${style}>${inner}</div>`;
  }
  // What an improved part does for a card, in one line of the result.
  function gainOf(type, q) {
    const share = q / N.Q_MAX;
    if (type === "mem") return ["Приріст швидкості", percent(q)];
    if (type === "cool") return ["Тримає пам’ять", "до " + percent(q)];
    if (type === "power") return ["Споживання карти", `−${num(share * 50, 1)} %`];
    if (type === "board") return ["До ремонту", `${num(3 + 9 * share)}–${num(6 + 18 * share)} год`];
    return ["Працює без тебе", Math.round(1 + 59 * share) + " хв"];
  }
  const list = (key, items) => `<div class="lab-list" data-key="${key}">${items.join("")}</div>`;

  // ---- Money ----
  // The button of a purchase; when the bank has too little, it is off and says how much is missing.
  function offer(c, label, price, step) {
    const { cash } = c.player;
    return (cash < price ? text(`На рахунку ${uah(cash)}, бракує ${uah(price - cash)}.`) : "") + button(`${label} · ${uah(price)}`, "step", { arg: step, off: cash < price });
  }
  // Every purchase asks once more, with what is left after it.
  const confirm = (c, title, price, label, act, arg = "") => main(`<h3>${title}</h3>`, row("Спишеться з твого банку", uah(price), "money"), row("Залишиться", uah(c.player.cash - price)),
    pair(button("Назад", "back", { kind: "sec", wait: c.wait }), button(label, act, { arg, wait: c.wait, off: c.player.cash < price })));

  // ---- Work of a machine (the five machines and the multi-machine) ----
  const levelCells = (level, times) => `<div class="lab-levels">${times.map((time, i) => `<div class="${i + 1 === level ? "on" : ""}"><b>${i + 1}</b><span>${time} хв</span></div>`).join("")}</div>`;
  // The question before a start: nothing that has started can be stopped.
  const askStart = (c, title, time, act, rows = "") => main(`<h3>${title}</h3>`, rows, row("Триватиме", time), text("Запущену роботу скасувати не можна."),
    pair(button("Назад", "back", { kind: "sec", wait: c.wait }), button("Запустити", act, { wait: c.wait })));

  function jobName(job, type) {
    if (job.kind === "repair") return "Ремонт карти";
    if (job.kind === "melt") return "Переплавка " + PARTS[job.part][4];
    return (job.kind === "make" ? "Виготовлення " : "Покращення ") + PARTS[type][4];
  }
  // The machine that works or waits with something ready; null when it is free.
  function working({ now, wait }, id, { job }, notes) {
    if (!job) return null;
    if (job.endsAt <= now) return main(row(jobName(job, id), "завершено", "good"), text(notes.ready), button("Забрати", "take", { kind: "ok", wait }));
    const done = Math.min(100, Math.max(0, (now - job.startedAt) / (job.endsAt - job.startedAt) * 100));
    return main(`<div class="lab-left"><span>${jobName(job, id)}</span><b>${timeLeft(job.endsAt - now)}</b></div>`, `<div class="lab-progress"><i style="width:${done.toFixed(1)}%"></i></div>`, text(notes.busy));
  }
  const machineSub = ({ level }, state) => `Рівень ${level} · ${{ free: "вільний", busy: "працює", done: "готово" }[state]}`;
  const bigResult = (label, value) => `<div class="lab-result"><span>${label}</span><b>${value}</b></div>`;

  const PANELS = {
    machine(c) {
      const { lab, ui, wait } = c;
      const id = ui.sel, machine = lab.machines[id], color = THINGS[id][3];
      const view = { title: "Станок: " + THINGS[id][0].toLowerCase(), sub: machineSub(machine, jobOf(machine, c.now)) };
      if (ui.result) {
        const { kind, q } = ui.result;
        const end = kind === "make" ? text("Проста деталь уже на складі. Її можна один раз покращити.") : row(...gainOf(id, q), "good") + text("Деталь уже на складі. Відсоток лишається назавжди.");
        return { ...view, body: main(bigResult("Вдалість деталі", percent(q)), end, button("Гаразд", "shut")) };
      }
      const work = working(c, id, machine, {
        busy: "Станок зайнятий: одночасно він робить лише одну деталь. Коли закінчить, на табличці з’явиться «Готово».",
        ready: "Деталь чекає в станку. Забери її, щоб побачити результат і звільнити станок."
      });
      if (work) return { ...view, body: work };
      const full = N.FULL_MINUTES[machine.level - 1];
      const sliders = ui.sliders[id] || START_SLIDERS;
      const timeOf = (value) => minutes(N.improveMs(machine.level, value));
      if (ui.step === "make") return { ...view, body: askStart(c, "Виготовити деталь?", full + " хв", "make") };
      if (ui.step === "improve") return { ...view, body: askStart(c, "Почати покращення?", timeOf(sliders[0]), "improve") };
      const tries = c.tries(id);
      if (ui.step === "log") {
        const rows = tries.map(([q, ...places], i) => `<button type="button" class="lab-try" data-do="again" data-arg="${i}"><b>${percent(q)}</b><span>Час ${timeOf(places[0])} · ${places.slice(1).join(" · ")}</span></button>`).join("");
        return { ...view, title: "Останні спроби", sub: view.title, back: true, body: main(rows ? text(`Останні ${TRIES_KEPT} спроб на цьому станку. Натисни, щоб повернути повзунки на ці місця.`) + `<div class="lab-tries">${rows}</div>` : none("Тут з’являться налаштування і результати твоїх покращень."), text("Список зберігається лише на цьому пристрої.")) };
      }
      if (ui.step === "level") return { ...view, body: confirm(c, `Покращити станок до рівня ${machine.level + 1}?`, PRICES.levels[machine.level], "Покращити", "upgrade", id) };
      view.tabs = [["make", "Виготовити"], ["up", "Покращити"], ["level", "Рівень"]];
      if (ui.tab === "make") {
        const recipe = RAW.filter((item) => N.RECIPES[id][item]);
        const enough = (item) => lab.raw[item] >= N.RECIPES[id][item];
        const cells = recipe.map((item) => `<div style="--c:${RAW_COLORS[item]}"><span>${RAW_NAMES[item]}</span><b>${grams(N.RECIPES[id][item])}</b><small class="${enough(item) ? "" : "short"}">є ${grams(lab.raw[item])}</small></div>`).join("");
        const next = recipe.every(enough) ? button("Виготовити деталь", "step", { arg: "make" })
          : text(`${RAW.some((item) => lab.raw[item]) ? "Сировини не вистачає." : "Сировини ще немає."} Її продають у Магазині, у розділі «Лабораторія».`) + button("Купити сировину в Магазині", "shop", { kind: "sec" });
        return { ...view, body: main(`<div class="lab-cells">${cells}</div>`, row("Час", full + " хв"), row("Вийде", "проста деталь, 0 %"), next) };
      }
      if (ui.tab === "up") {
        const simple = lab.parts[id][0] || 0;
        const sliderRows = ["Час"].concat(SLIDERS[id]).map((name, i) => `<label class="lab-slide" style="--c:${i ? "#C4B5FD" : color}"><span>${name}</span><b>${i ? sliders[i] : timeOf(sliders[0])}</b><input type="range" min="${i ? 0 : N.TIME_MIN}" max="${N.SLIDER_MAX}" step="1" value="${sliders[i]}" data-slide="${i}"${wait ? " disabled" : ""}></label>`).join("");
        return { ...view, body: main(`<div class="lab-slides">${sliderRows}</div>`, row("Деталь зі складу", simple ? `проста, 0 % × ${simple}` : "немає простих деталей"),
          `<button type="button" class="lab-row link" data-do="step" data-arg="log"><span>Останні спроби</span><b>${tries.length} →</b></button>`,
          simple ? button("Почати покращення", "step", { arg: "improve" }) : button("Спершу виготов деталь", "tab", { arg: "make", kind: "sec" })) };
      }
      const last = machine.level === N.MAX_LEVEL;
      return { ...view, body: main(levelCells(machine.level, N.FULL_MINUTES), row("Повний час роботи", last ? full + " хв" : `${full} хв → ${N.FULL_MINUTES[machine.level]} хв`, "good"),
        text("Рівень лише пришвидшує станок. На вдалість деталі він не впливає."), last ? none("Найвищий рівень") : offer(c, "Покращити станок", PRICES.levels[machine.level], "level")) };
    },

    soon: () => ({ sub: "Поверх ще закритий", body: main(text("Поверх уже є в будівлі, але світло тут увімкнеться, коли вийде його система. Окремо платити за нього не треба.")) }),

    store(c) {
      const { lab, ui } = c;
      const view = { sub: "Усе, що не стоїть на полі", tabs: [["raw", "Сировина"], ["parts", "Деталі"], ["cards", "Карти"]] };
      if (ui.tab === "raw") {
        return { ...view, body: main(...RAW.map((item) => `<div class="lab-raw" style="--c:${RAW_COLORS[item]}"><i></i><span>${RAW_NAMES[item]}</span><b>${grams(lab.raw[item])}</b></div>`), button("Купити в Магазині", "shop", { kind: "sec" })) };
      }
      if (ui.tab === "parts") {
        if (!PART_TYPES.some((type) => pilesOf(lab, type).length)) return { ...view, body: main(none("Тут лежатимуть чипи з Магазину й деталі, які ти забереш зі станків.", "big")) };
        const filters = ["all"].concat(PART_TYPES).map((type) => `<button type="button" data-do="filter" data-arg="${type}" aria-label="${type === "all" ? "Усі деталі" : PARTS[type][0]}" aria-pressed="${ui.filter === type}">${type === "all" ? "Усі" : sprite(PARTS[type][1])}</button>`).join("");
        const piles = (ui.filter === "all" ? PART_TYPES : [ui.filter]).flatMap((type) => pilesOf(lab, type));
        return { ...view, body: main(`<div class="lab-filter" role="group" aria-label="Показати">${filters}</div>`, list("parts-" + ui.filter, piles.map((pile) => pileRow(pile)))) };
      }
      return { ...view, body: main(none("Тут лежатимуть зібрані карти, які не стоять на сервері.", "big")) };
    }
  };
  const kindOf = (id) => (id.startsWith("soon") ? "soon" : MACHINES.includes(id) ? "machine" : SERVERS.includes(id) ? "server" : id);

  // The whole panel of the chosen thing.
  function panel(c) {
    const id = c.ui.sel;
    const make = PANELS[kindOf(id)];
    const view = { title: THINGS[id][0], sub: "", ...(make ? make(c) : { body: "" }) };
    const back = view.back ? `<button type="button" data-do="back" aria-label="Назад">${icon("back")}</button>` : "";
    return `<div class="lab-head">${back}<div><h2>${view.title}</h2><p>${view.sub}</p></div><button type="button" data-do="shut" aria-label="Закрити">${icon("close")}</button></div>`
      + `<div class="lab-body" data-key="${id}-${c.ui.tab}-${c.ui.step || ""}${c.ui.result ? "-result" : ""}">${view.tabs ? tabsOf(c.ui, view.tabs) : ""}${view.body}</div>`;
  }

  // ---- The night outside ----

  // `night`: { step: "buy" | "ask" | "light" | "failed", stage: lit floors 0-4, lit: the sign on the roof, sale: the plate }.
  function nightScene(night) {
    const picture = (name, on, tone = "") => `<img alt="" draggable="false" class="${tone}" src="${ART}night-${name}.png" style="opacity:${on ? 1 : 0}">`;
    return `<div class="lab-night-fit"><div class="lab-scene">${picture(0, true)}${[1, 2, 3, 4].map((n) => picture(n, night.stage >= n)).join("")}${picture("neon", night.lit, "lab-neon")}`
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
        if (node.nodeName === "INPUT" && old.value !== node.getAttribute("value")) old.value = node.getAttribute("value");
        sync(old, node);
      }
    });
    have.slice(want.length).forEach((node) => node.remove());
  }

  const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Steps of an even zoom: the scale grows by the same ratio each moment. `out`: from the big picture back to 1.
  function zoom(big, dx, dy, ease, out) {
    return Array.from({ length: 41 }, (_, i) => {
      const t = ease(i / 40), u = out ? 1 - t : t;
      return { transform: `translate(${(dx * u).toFixed(2)}px,${(dy * u).toFixed(2)}px) scale(${Math.exp(u * Math.log(big)).toFixed(4)})` };
    });
  }

  function create() {
    let host = null; // what game.js gives: player(), accounts(), serverNow(), request(type, payload), toShop(), toBank(), uid
    let el = null; // the page elements
    let session = 0; // grows with every open and close, so an old answer never touches a new visit
    let lab = null; // the last public laboratory of the server
    let cards = null; // the cards of the storage; null: not asked yet
    let ui = null;
    let night = null; // the scene outside; null inside the laboratory
    let wait = false; // a request is on the way
    let tries = null; // the last attempts, read from this device
    let camera = { x: 0, cabin: null };
    let drag = null, moved = false, toastTimer = null, ticker = null, watcher = null, timers = [], skipped = false, leaving = null;

    const context = () => ({ lab, ui, cards, wait, now: host.serverNow(), player: host.player(), accounts: host.accounts(), tries: (id) => readTries()[id] || [] });
    const freshUi = () => ({ floor: 4, ride: null, sel: null, tab: "", step: null, result: null, filter: "all", sliders: {} });

    // The last attempts of every machine live on this device only: [[q, time, a, b, c], ...], the newest first.
    const triesKey = () => "crypLabTries:" + host.uid;
    function readTries() {
      if (tries) return tries;
      tries = {};
      try {
        const saved = JSON.parse(localStorage.getItem(triesKey())) || {};
        const good = (item) => Array.isArray(item) && item.length === 5 && item.every((value, i) => Number.isInteger(value) && value >= 0 && value <= (i ? N.SLIDER_MAX : N.Q_MAX));
        MACHINES.forEach((id) => { if (Array.isArray(saved[id])) tries[id] = saved[id].filter(good).slice(0, TRIES_KEPT); });
      } catch (error) { /* no storage: the list is simply empty */ }
      return tries;
    }
    function keepTry(id, q, sliders) {
      readTries()[id] = [[q, ...sliders]].concat(tries[id] || []).slice(0, TRIES_KEPT);
      try { localStorage.setItem(triesKey(), JSON.stringify(tries)); } catch (error) { /* the list lives until the page is closed */ }
    }
    const size = () => ({ width: el.col.clientWidth, height: el.col.clientHeight });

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

    // ---- Drawing the screen ----
    function render(animated = null, opened = false) {
      if (!el) return;
      if (night) {
        patch(el.night, nightScene(night) + (night.step === "light" ? '<button type="button" class="lab-skip" data-do="skip" aria-label="Пропустити анімацію"></button>' : `<button type="button" class="lab-exit" data-do="exit" aria-label="Назад на Ферму">${icon("back")}</button><section class="lab-panel night" style="--c:${PINK}">${nightPanel(night, host.player(), wait)}</section>`));
        fitNight();
      }
      el.night.hidden = !night;
      if (!lab) return;
      const c = context();
      patch(el.art, art(c));
      patch(el.plates, plates(c));
      el.plates.classList.toggle("off", Boolean(ui.sel));
      el.floors.forEach((node, floor) => {
        node.classList.toggle("on", (ui.ride ?? ui.floor) === floor);
        node.setAttribute("aria-pressed", String(ui.floor === floor));
      });
      el.cabinButton.setAttribute("aria-label", `Ліфт, зараз: ${FLOORS[ui.floor]}. Тягни вгору або вниз`);
      patch(el.ride, ui.ride === null ? "" : `<span class="lab-ride ${WORLD.lift - camera.x < 170 ? "right" : ""}">${FLOORS[ui.ride]}</span>`);
      patch(el.icon, bookIcon(c));
      patch(el.low, ui.sel ? "" : minimap(c));
      el.panel.hidden = !ui.sel;
      if (ui.sel) {
        el.panel.style.setProperty("--c", THINGS[ui.sel][3]);
        el.panel.setAttribute("aria-label", THINGS[ui.sel][0]);
        patch(el.panel, panel(c));
        if (opened && !calm()) el.panel.animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(.3,.7,.2,1)" });
      }
      place(animated);
    }

    // Puts the camera and the cabin. `animated`: true glides, false jumps, null keeps the running movement.
    function place(animated) {
      const { width, height } = size();
      camera.x = Math.max(0, Math.min(WORLD.width - width, camera.x));
      const cabin = camera.cabin ?? cabinAt(ui.floor), up = scrollUp(cabin, height);
      if (animated !== null) {
        const ease = animated && !calm() ? "transform .45s cubic-bezier(.3,.7,.2,1)" : "none";
        el.world.style.transition = el.cabin.style.transition = ease;
        el.signs.style.transition = ease === "none" ? ease : ease + ", opacity .2s";
      }
      if (ui.sel) {
        const [, x, floor] = THINGS[ui.sel], k = 1.55;
        const y = WORLD.tops[floor] + (floor === 5 ? 150 : 140);
        el.world.style.transform = `translate(${width / 2 - (x ?? camera.x + width / 2) * k}px,${238 - y * k}px) scale(${k})`;
      } else el.world.style.transform = `translate(${-camera.x}px,${-up}px) scale(1)`;
      el.signs.style.transform = `translateY(${-up}px)`;
      el.signs.style.opacity = ui.sel ? 0 : 1;
      el.cabin.style.transform = `translateY(${cabin + 6}px)`;
      const frame = el.low.querySelector(".lab-map b");
      if (frame) {
        frame.style.width = (width / WORLD.width * 100).toFixed(2) + "%";
        frame.style.transform = `translateX(${camera.x / WORLD.width * (width - 32)}px)`;
      }
    }

    // The night picture is 390 x 844; on a bigger screen it grows to cover the column.
    function fitNight() {
      const { width, height } = size();
      const scale = Math.max(1, width / 390, height / 844);
      const fit = el.night.querySelector(".lab-night-fit");
      if (fit) fit.style.transform = `scale(${scale}) translateX(-195px)`;
      return { width, height, scale };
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
        lab = data.lab;
        return data;
      } catch (error) {
        if (mine === session) toast(error.message);
        return null;
      } finally {
        if (mine === session) { wait = false; render(); }
      }
    }

    // ---- Moving about ----
    function go(id, more = {}) {
      const opened = !ui.sel;
      ui = { ...freshUi(), filter: ui.filter, sliders: ui.sliders, floor: THINGS[id][2], sel: id, tab: id === "store" ? "raw" : id === "multi" ? "repair" : "make", ...more };
      render(true, opened);
    }
    function shut() {
      if (!ui.sel) return;
      const x = THINGS[ui.sel][1];
      if (x !== null) camera.x = x - size().width / 2;
      ui = { ...freshUi(), filter: ui.filter, sliders: ui.sliders, floor: ui.floor };
      render(true);
    }
    const set = (change) => { ui = { ...ui, ...change }; render(); };
    // An action that ends on the first screen of the panel.
    const act = async (type, payload, change = {}) => { if (await send(type, payload)) set({ step: null, ...change }); };

    // The finished work. After a lost answer the server repeats the state without the result, so it is read from the storage.
    async function take() {
      const id = ui.sel, { job } = id === "multi" ? lab.multi : lab.machines[id], before = lab.parts[id];
      const data = await send("take", { machine: id });
      if (!data || !job) return;
      const result = { ...job, ...data.result };
      if (!data.result && before) result.q = Number(Object.keys(lab.parts[id]).find((q) => (lab.parts[id][q] || 0) > (before[q] || 0)) || 0);
      if (result.kind === "improve") keepTry(id, result.q, result.sliders);
      set({ result });
    }

    const ACTS = {
      exit: () => leave(),
      shop: () => leave(host.toShop),
      open: (id) => { if (ui.sel) shut(); else go(id); },
      shut,
      back: () => set({ step: null }),
      tab: (tab) => set({ tab, step: null }),
      filter: (filter) => set({ filter }),
      floor: (floor) => { if (ui.sel) shut(); else { ui = { ...ui, floor: Number(floor) }; render(true); } },
      step: (step) => set({ step }),
      make: () => act("make", { machine: ui.sel }),
      improve: () => act("improve", { machine: ui.sel, sliders: ui.sliders[ui.sel] || START_SLIDERS }),
      take,
      upgrade: () => act("upgrade", { machine: ui.sel }),
      again: (index) => set({ step: null, tab: "up", sliders: { ...ui.sliders, [ui.sel]: readTries()[ui.sel][index].slice(1) } }),
      book: () => {},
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

    function onInput(event) {
      const { slide } = event.target.dataset;
      if (slide === undefined) return;
      const sliders = (ui.sliders[ui.sel] || START_SLIDERS).slice();
      sliders[slide] = Number(event.target.value);
      set({ sliders: { ...ui.sliders, [ui.sel]: sliders } });
    }

    // Sideways: the whole building. Up and down: only the cabin of the lift.
    function onDown(event) {
      moved = false;
      if (ui.sel || !event.isPrimary) return;
      drag = { x: event.clientX, y: event.clientY, from: camera.x, cabin: cabinAt(ui.floor), floor: ui.floor, lift: Boolean(event.target.closest(".lab-shaft")), way: "" };
    }
    function onMove(event) {
      if (!drag || !event.isPrimary) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.way) {
        if (drag.lift && Math.abs(dy) > 6 && Math.abs(dy) >= Math.abs(dx)) drag.way = "lift";
        else if (Math.abs(dx) > 7) drag.way = "side";
        else return;
        moved = true;
        el.view.setPointerCapture(event.pointerId);
      }
      if (drag.way === "side") camera.x = drag.from - dx;
      else {
        // The picture moves the other way while the cabin rides, so the finger's path is stretched to keep the cabin under it.
        const travel = LIFT_BOTTOM - LIFT_TOP;
        camera.cabin = Math.max(LIFT_TOP, Math.min(LIFT_BOTTOM, drag.cabin + dy * travel / Math.max(80, travel - (WORLD.height - size().height))));
        if (ui.ride !== nearestFloor(camera.cabin)) { ui = { ...ui, ride: nearestFloor(camera.cabin) }; render(false); }
      }
      place(false);
    }
    function onUp() {
      const done = drag;
      drag = null;
      if (!done || !done.way) return;
      if (done.way === "lift") {
        let floor = nearestFloor(camera.cabin);
        if (floor === done.floor && Math.abs(camera.cabin - done.cabin) > 50) floor = Math.max(0, Math.min(5, floor + (camera.cabin > done.cabin ? 1 : -1)));
        camera.cabin = null;
        ui = { ...ui, floor, ride: null };
        render(true);
      }
      setTimeout(() => { moved = false; }, 0);
    }
    function onKey(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (ui && ui.sel) shut(); else if (!night || night.step !== "light") leave();
      } else if (el && event.target === el.cabinButton && ["ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        ui = { ...ui, floor: Math.max(0, Math.min(5, ui.floor + (event.key === "ArrowUp" ? -1 : 1))) };
        render(true);
      }
    }
    // A keyboard walks from thing to thing: the camera follows the focus.
    function onFocus(event) {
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
      node.innerHTML = `<div class="lab-col"><div class="lab-night" hidden></div><div class="lab away" hidden><div class="lab-view"><div class="lab-world"><div class="lab-art"></div><div class="lab-plates"></div>`
        + `<nav class="lab-shaft" aria-label="Ліфт"><img src="${ART}lift-shaft.png" alt="" draggable="false">${FLOORS.map((name, floor) => `<button type="button" class="${floor < 3 ? "dim" : ""}" data-do="floor" data-arg="${floor}" aria-label="Викликати ліфт: ${name.slice(4)}" style="top:${WORLD.tops[floor]}px"><span>${name[0]}</span></button>`).join("")}`
        + `<div class="lab-cabin"><i></i><button type="button"><img src="${ART}lift-cabin.png" alt="" draggable="false"></button><div class="lab-ride-place"></div></div></nav></div>`
        + `<div class="lab-signs">${FLOORS.map((name, floor) => `<span style="top:${WORLD.tops[floor] - 20}px">${name}</span>`).join("")}</div></div>`
        + `<div class="lab-top"></div><button type="button" class="lab-exit" data-do="exit" aria-label="Вийти з лабораторії">${icon("back")}</button><h1 class="lab-title">ЛАБОРАТОРІЯ</h1><div class="lab-icon-place"></div>`
        + `<div class="lab-low"></div><section class="lab-panel" hidden></section></div><div class="lab-toast" role="status"></div></div><div class="lab-veil" aria-hidden="true"></div>`;
      const find = (selector) => node.querySelector(selector);
      el = {
        root: node, col: find(".lab-col"), night: find(".lab-night"), lab: find(".lab"), view: find(".lab-view"), world: find(".lab-world"), art: find(".lab-art"),
        plates: find(".lab-plates"), floors: [...node.querySelectorAll(".lab-shaft > button")], cabin: find(".lab-cabin"), cabinButton: find(".lab-cabin button"), ride: find(".lab-ride-place"),
        signs: find(".lab-signs"), icon: find(".lab-icon-place"), low: find(".lab-low"), panel: find(".lab-panel"), toast: find(".lab-toast"), veil: find(".lab-veil")
      };
      node.addEventListener("click", onClick);
      node.addEventListener("input", onInput);
      node.addEventListener("focusin", onFocus);
      el.view.addEventListener("pointerdown", onDown);
      el.view.addEventListener("pointermove", onMove);
      el.view.addEventListener("pointerup", onUp);
      el.view.addEventListener("pointercancel", onUp);
      el.view.addEventListener("wheel", (event) => { if (!ui.sel) { camera.x += event.deltaX || event.deltaY; place(false); } }, { passive: true });
      el.view.addEventListener("scroll", () => { el.view.scrollLeft = el.view.scrollTop = 0; }); // the browser must not scroll to a focused button
      document.body.append(node);
      watcher = new ResizeObserver(() => { if (night) fitNight(); if (lab) place(false); });
      watcher.observe(el.col);
    }

    function open(next) {
      if (el) return;
      session += 1;
      host = next;
      lab = cards = night = tries = null;
      wait = skipped = false;
      leaving = null;
      ui = freshUi();
      build();
      document.documentElement.classList.add("lab-open");
      history.pushState({ crypLab: true }, "");
      window.addEventListener("popstate", out);
      document.addEventListener("keydown", onKey);
      ticker = setInterval(() => { if (!document.hidden) render(); }, 1000);
      if (host.player().hasLab) enter();
      else {
        night = { step: "buy", stage: 0, lit: false, sale: true };
        dip(() => { el.root.classList.add("on"); render(); });
        pictures(["night-0", "night-1", "night-2", "night-3", "night-4", "night-neon"]);
      }
    }

    // Removes everything at once (signed out, another account).
    function stop() {
      if (!el) return;
      session += 1;
      stopTimers();
      clearInterval(ticker);
      clearTimeout(toastTimer);
      watcher.disconnect();
      window.removeEventListener("popstate", out);
      document.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("lab-open");
      el.root.remove();
      el = host = lab = cards = ui = night = null;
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
      dip(() => {
        el.root.classList.remove("on");
        el.col.hidden = true;
        if (then) then();
        if (calm()) stop(); else at(400, stop);
      });
    }

    // A short dip to dark between two screens, so that they never lie on top of each other.
    function dip(change) {
      stopTimers();
      if (calm()) return change();
      el.veil.className = "lab-veil";
      play(el.veil, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-in" });
      at(215, () => { change(); at(60, () => play(el.veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: "ease-out" })); });
    }

    const pictures = (names) => Promise.all(names.map((name) => new Promise((resolve) => {
      const image = new Image();
      image.onload = image.onerror = resolve;
      image.src = ART + name + ".png";
    })));
    const buildingPictures = () => pictures(["building", "building-f1", "building-f2", "building-f3", "lift-shaft", "lift-cabin", "sprites", "slots"]);

    // The usual visit: the lit building at night, then the flight into the lift. The server is asked meanwhile.
    async function enter() {
      const mine = session;
      const again = Boolean(night);
      night = { step: "light", stage: 4, lit: true, sale: false };
      skipped = false;
      const load = async () => {
        const { lab: loaded } = await host.request("state");
        // Only cards may be left in the storage: the shelf is drawn full only if they are known.
        const stored = isStoreEmpty(loaded, null) ? (await host.request("cards")).result.cards : null;
        if (mine === session) { lab = loaded; cards = stored; }
      };
      const loading = Promise.all([load(), buildingPictures(), new Promise((resolve) => setTimeout(resolve, calm() ? 0 : 760))]);
      if (again) render(); else dip(() => { el.root.classList.add("on"); render(); });
      try {
        await loading;
        if (mine !== session) return;
        settleIn();
        if (skipped) arrive(); else fly();
      } catch (error) {
        if (mine !== session) return;
        night = { ...night, step: "failed", error: error.message };
        render();
      }
    }

    // The laboratory is drawn behind the night, at the lift, ready for the flight.
    function settleIn() {
      el.lab.hidden = false;
      camera = { x: WORLD.width, cabin: null };
      render(false);
    }

    function skip() { skipped = true; if (lab) arrive(); }

    async function buyLab() {
      const data = await send("buy");
      if (!data) return;
      cards = [];
      night = { ...night, step: "light" };
      buildingPictures();
      settleIn();
      power();
    }

    // Bought: the plate falls, the floors light up from the bottom, the sign on the roof blinks and burns, then the flight.
    function power() {
      stopTimers();
      if (calm()) return arrive();
      play(el.night.querySelector(".lab-sale"), [{ transform: "none", opacity: 1 }, { transform: "translateY(20px) rotate(5deg)", opacity: 1, offset: .35 }, { transform: "translateY(170px) rotate(16deg)", opacity: 0 }], { duration: 650, easing: "ease-in" });
      const glow = (value) => el.night.querySelectorAll(".lab-neon, .lab-sign.lit").forEach((node) => { node.style.opacity = value; });
      const floors = el.night.querySelectorAll(".lab-scene img");
      [700, 1300, 2000, 2700].forEach((ms, i) => at(ms, () => { floors[i + 1].style.opacity = 1; }));
      [[480, .9], [570, 0], [960, .55], [1050, 0], [1380, 1], [1470, .2], [1540, .8], [1640, 0], [2080, .9], [2220, .15], [2420, .85], [2560, .35], [2860, 1]].forEach(([ms, value]) => at(ms, () => glow(value)));
      at(3700, () => { night = { step: "light", stage: 4, lit: true, sale: false }; render(); fly(); });
    }

    // Into the lit lift: its warm light fills the screen, and the laboratory opens from the same lift.
    function fly() {
      stopTimers();
      if (calm()) return arrive();
      const { width, height, scale } = fitNight();
      const long = 1500;
      el.veil.className = "lab-veil light";
      play(el.night.querySelector(".lab-scene"), zoom(24, -82, height / 2 / scale - 428, (t) => Math.pow(t, 1.7)), { duration: long, easing: "linear" });
      play(el.veil, [{ opacity: 0 }, { opacity: 0, offset: .55, easing: "ease-in-out" }, { opacity: 1, offset: .96 }, { opacity: 1 }], { duration: long });
      at(long, () => {
        const cabin = cabinAt(ui.floor);
        const x = width - 65, y = cabin + 19 - scrollUp(cabin, height); // the middle of the cabin
        el.lab.style.transformOrigin = `${x}px ${y}px`;
        play(el.lab, zoom(12, width / 2 - x, height / 2 - y, (t) => 1 - Math.pow(1 - t, 3), true), { duration: 1400, easing: "linear", fill: "backwards" });
        play(el.veil, [{ opacity: 1 }, { opacity: 0 }], { duration: 850, delay: 80, easing: "ease-in-out" });
        inside();
      });
    }

    // Touched during the animation: straight into the laboratory.
    function arrive() {
      stopTimers();
      el.veil.getAnimations().forEach((animation) => animation.cancel());
      inside();
    }
    function inside() {
      night = null;
      el.lab.classList.remove("away");
      render(false);
    }

    // The laboratory that came with a heartbeat (it was settled on the server).
    function receive(next) {
      if (!el || !lab || wait) return;
      lab = next;
      render();
    }

    return { open, stop, receive };
  }

  const running = typeof document === "undefined" ? {} : create();
  return { ...running, WORLD, THINGS, cabinAt, scrollUp, nearestFloor, live, art, plates, minimap, panel, tagOf, nightPanel, effectOf, timeLeft, uah, num, count };
});
