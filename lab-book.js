(function (root, factory) {
  "use strict";
  const node = typeof module === "object" && module.exports;
  const api = factory(node ? require("./lab-numbers.js") : root.CrypLabNumbers);
  if (node) module.exports = api;
  else root.CrypLabBook = api;
})(typeof self !== "undefined" ? self : this, function (N) {
  "use strict";

  /*
   * "Посібник лаборанта": two books on one shelf (docs/lab/DESIGN.md, section 5).
   *  - "start", "Знайомство": read once, in order. Every page is one thought: a picture, a few plain sentences, "Запам'ятай".
   *  - "guide", "Довідник": opened when a number is needed. Every page: a picture or a chart, the numbers, the rules.
   * Every number of the game comes from lab-numbers.js, so a new price changes the books by itself.
   * On a computer an open book shows two pages at once.
   * lab.js opens the shelf: CrypLabBook.open(place, { pages, calm, onTurn, onHide, onClose }); `pages`: where each book was closed;
   * `onHide(true)`: nothing under the books is seen.
   */
  const { CHIP_IDS, RAW, MACHINES, PRICES, CHIPS, CHIP_NAMES, RAW_NAMES } = N;
  const num = (value) => value.toLocaleString("uk-UA");
  const uah = (value) => `${num(value)}\u00a0₴`;
  const percent = (rate) => `${num(N.round(rate * 100, 1))}\u00a0%`;
  const PART_NAMES = { mem: "Пам’ять", cool: "Охолодження", power: "Живлення", board: "Плата", firm: "Прошивка" };
  const PART_COLORS = { mem: "#D6307F", cool: "#1C9DC4", power: "#D98A00", board: "#2F9E6E", firm: "#7A5BE0" };

  // The ideal, the plain and any other card, counted by the formulas of the game. `all`: quality of the five parts, 0-1.
  const card = (chip, ...all) => N.cardStats(chip, all.map((part) => part * N.Q_MAX));
  const plain = [0, 0, 0, 0, 0], ideal = [1, 1, 1, 1, 1];
  const costOf = (part) => RAW.reduce((sum, item) => sum + (N.RECIPES[part][item] / 1000) * PRICES.raw[item], 0);
  const partsPrice = MACHINES.reduce((total, part) => total + costOf(part), 0);
  const places = PRICES.servers.length * 2 * N.SLOTS_PER_COLUMN;

  // ---- Pieces of a page ----
  const b = (value) => `<strong>${value}</strong>`;
  const p = (value) => `<p>${value}</p>`;
  const note = (value) => `<p class="note">${value}</p>`;
  const dots = (...items) => `<ul>${items.map((item) => `<li><i></i><span>${item}</span></li>`).join("")}</ul>`;
  const badge = (value, color = "") => `<b class="badge"${color ? ` style="background:${color}"` : ""}>${value}</b>`;
  // One picture of the sheet inside an SVG: at x, y, `k` times bigger.
  function sprite(name, x = 0, y = 0, k = 1) {
    const [left, top, width, height] = N.SPRITES[name];
    return `<svg x="${x}" y="${y}" width="${width * k}" height="${height * k}" viewBox="${left} ${top} ${width} ${height}"><image href="assets/lab/sprites.png" width="300" height="465"/></svg>`;
  }
  // The same picture alone: it fills the box it stands in.
  const picture = (name, label = "") => `<svg class="pic" viewBox="0 0 ${N.SPRITES[name][2]} ${N.SPRITES[name][3]}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${sprite(name)}</svg>`;
  // A framed picture on squared paper; it takes the room the text leaves.
  const view = (inner) => `<div class="view">${inner}</div>`;
  const drawing = (width, height, label, inner) => `<svg class="pic" viewBox="0 0 ${width} ${height}" role="img" aria-label="${label}">${inner}</svg>`;
  const cells = (tag, items) => items.map((item) => `<span role="${tag}">${item}</span>`).join("");
  const table = (kind, head, rows) => `<div role="table" class="table ${kind}"><div role="row" class="head">${cells("columnheader", head)}</div>${rows.map((row) => `<div role="row">${cells("cell", row)}</div>`).join("")}</div>`;
  // Horizontal bars: [name, share 0-1, text, colour].
  const bars = (kind, rows) => `<div class="bars ${kind}">${rows.map(([name, share, value, color]) => `<div><span>${name}</span><i><u style="width:${(share * 100).toFixed(1)}%${color ? `;background:${color}` : ""}"></u></i><span>${value}</span></div>`).join("")}</div>`;

  /*
   * A chart of what one part gives: from the plain part (0 %, on the left) to the ideal one (100 %).
   * `lines`: lists of values at equal steps, two lines are drawn as a band. `top`: the highest value of the axis.
   * `from`, `to`: what is written at the two ends of the line; `mark`: [share, value] of a square on it.
   */
  function chart(title, lines, top, from, to, mark = null) {
    const X = 10, Y = 52, W = 282, H = 78;
    const high = (value) => Y + H - H * value / top;
    const point = (value, i, all) => `${(X + W * i / (all.length - 1)).toFixed(1)},${high(value).toFixed(1)}`;
    const path = (line) => line.map(point).join(" ");
    // A text at an end of the line stands above everything the line does over its width.
    const upper = lines[0], valueAt = (share) => { const at = share * (upper.length - 1), i = Math.min(upper.length - 2, Math.floor(at)); return upper[i] + (upper[i + 1] - upper[i]) * (at - i); };
    const above = (value, end) => { const share = Math.min(1, value.length * 9 / W); return (high(Math.max(valueAt(end), valueAt(end ? 1 - share : share))) - 8).toFixed(1); };
    const under = lines.length > 1 ? lines[1].map(point).reverse().join(" ") : `${X + W},${Y + H} ${X},${Y + H}`;
    return `<svg class="chart" viewBox="0 0 302 158" role="img" aria-label="${title}: ${from} при 0 %, ${to} при 100 %">`
      + `<text x="10" y="19">${title}</text>`
      + [0, 0.5, 1].map((share) => `<path class="grid" d="M${X} ${Y + H * share}h${W}"/>`).join("")
      + `<polygon class="area" points="${path(lines[0])} ${under}"/>${lines.map((line) => `<polyline class="line" points="${path(line)}"/>`).join("")}`
      + (mark ? `<rect class="mark" x="${X + W * mark[0] - 5}" y="${(high(mark[1]) - 5).toFixed(1)}" width="10" height="10"/>` : "")
      + `<text class="end" x="${X + 2}" y="${above(from, 0)}">${from}</text><text class="end" x="${X + W}" y="${above(to, 1)}" text-anchor="end">${to}</text>`
      + `<text class="axis" x="10" y="150">деталь 0 %</text><text class="axis" x="292" y="150" text-anchor="end">100 %</text></svg>`;
  }

  // ---- "Знайомство": how the laboratory works ----
  // `more`: the page of the other book with the numbers.
  const story = (tone, title, picture, text, remember, more) => ({ tone, title, more, body: `${picture}${p(text)}<p class="note"><b>Запам’ятай</b>${remember}</p>` });

  const step = (n, name, title, more) => `<li>${badge(n)}<span>${picture(name)}</span><span>${b(title)}<br>${more}</span></li>`;
  const chain = (...steps) => `<ol class="chain">${steps.map((item, i) => step(i + 1, ...item)).join("")}</ol>`;
  const floor = (n, title, more, color) => `<li>${badge(n, color)}<span>${b(title)}<br>${more}</span></li>`;
  const role = (part, does) => `<li><span>${picture("p_" + part)}</span><span>${b(PART_NAMES[part])}<br>${does}</span></li>`;

  // How money and things go round: boxes with pictures and arrows between them.
  function links() {
    const box = (x, y, name, k, label) => {
      const [, , width, height] = N.SPRITES[name];
      return `<rect class="box" x="${x}" y="${y}" width="86" height="66"/>${sprite(name, x + 43 - width * k / 2, y + 25 - height * k / 2, k)}<text x="${x + 43}" y="${y + 60}" text-anchor="middle">${label}</text>`;
    };
    const arrow = (d, x, y, turn) => `<path class="way" d="${d}"/><path class="tip" d="M0 -6L8 0L0 6z" transform="translate(${x} ${y}) rotate(${turn})"/>`;
    return `<svg class="links" viewBox="0 0 302 244" role="img" aria-label="Твій банк, Магазин, Майстерня, Сервери, Сховище і знову твій банк. Світло для серверів оплачує Сховище.">`
      + arrow("M86 33h14", 100, 33, 0) + arrow("M194 33h14", 208, 33, 0) + arrow("M259 66v15", 259, 81, 90) + arrow("M216 122h-14", 202, 122, 180) + arrow("M108 122h-14", 94, 122, 180) + arrow("M43 89v-15", 43, 74, -90)
      + arrow("M43 155v56h157", 200, 211, 0) + arrow("M259 155v15", 259, 170, 90)
      + `<rect class="box" x="0" y="0" width="86" height="66"/><text x="43" y="35" class="big" text-anchor="middle">₴</text><text x="43" y="60" text-anchor="middle">Твій банк</text>`
      + box(108, 0, "cu", 0.9, "Магазин") + box(216, 0, "firm", 0.52, "Майстерня") + box(216, 89, "server", 0.44, "Сервери")
      + `<rect class="box" x="108" y="89" width="86" height="66"/><rect x="125" y="104" width="16" height="16" fill="#D6307F" stroke="#211A4E" stroke-width="2"/><rect x="143" y="104" width="16" height="16" fill="#3FE0FF" stroke="#211A4E" stroke-width="2"/><rect x="161" y="104" width="16" height="16" fill="#FFAD3D" stroke="#211A4E" stroke-width="2"/><text x="151" y="149" text-anchor="middle">Монети</text>`
      + box(0, 89, "vault", 0.44, "Сховище") + box(216, 178, "meter", 0.46, "Щитова") + `<text x="122" y="203" text-anchor="middle">₴ за світло</text></svg>`;
  }

  const START = [
    { id: "cover", title: "Знайомство" },
    story("pink", "Навіщо лабораторія", view(drawing(190, 76, "Відеокарта, зібрана в лабораторії", sprite("card", 14, 12) + `<rect x="128" y="20" width="48" height="36" fill="#211A4E"/><text x="152" y="46" text-anchor="middle" style="font-size:28px;fill:#FFFFFF">×2</text>`)),
      `На Фермі працюють карти з Магазину. Тут ти збираєш ${b("власні")}. Найкраща з них майнить удвічі швидше за найкращу карту з Магазину і ще до години працює, коли ти вийшов із гри. Натомість лабораторія бере світло, і за нього треба платити.`,
      "Що кращі деталі, то краща карта.", "chips"),
    { tone: "pink", title: "Увесь шлях", more: "floors", body: p("Усе йде одним ланцюжком: кожен крок готує наступний.")
      + chain(["cu", "Сировина й чип", "купуєш у Магазині"], ["p_board", "Деталі", "робиш і покращуєш на станках"], ["card", "Карта", "збираєш на столі з 6 деталей"], ["server", "Монети", "карта майнить на сервері"], ["vault", "Сховище", "сюди йдуть намайнені монети"])
      + `<p class="note"><b>Запам’ятай</b>Щось не виходить? Подивись, якого кроку бракує.</p>` },
    { tone: "pink", title: "Як усе пов’язано", more: "vault", body: links()
      + p(`У лабораторії свій банк — ${b("Сховище")}. З його ₴-картки ти купуєш усе для лабораторії й платиш за світло, а намайнені монети самі падають на інші картки.`)
      + `<p class="note"><b>Запам’ятай</b>Поповнюй ₴-картку Сховища зі звичайного Банку: до 100 000 ₴ на добу без комісії.</p>` },
    { tone: "violet", title: "Як ходити будівлею", more: "floors", body: `<div class="lift"><div class="paper">${picture("lift", "Ліфт")}</div><ul>${floor("3–5", "Верхні поверхи", "Дизайн, Аукціон, Ринок монет", "#A8326E")}${floor(2, "Поле", "сервери з картами", "#0B6388")}${floor(1, "Майстерня", "станки і стіл", "#5A3FC0")}${floor("П", "Підвал", "склад, Сховище, Щитова", "#8A4B00")}</ul></div>`
      + p(`${b("Гортай убік")}, щоб побачити весь поверх. ${b("Тягни жовтий ліфт")}, щоб змінити поверх. ${b("Натисни на річ")}, щоб відкрити її.`)
      + `<p class="note"><b>Запам’ятай</b>Зелений квадрат на смужці внизу: деталь готова.</p>` },
    story("brown", "Сировина й чип", view(drawing(190, 84, "Мідь, алюміній, пластик, кремній і три чипи", sprite("cu", 4, 12) + sprite("al", 56, 3) + sprite("pl", 109, 0) + sprite("si", 154, 1) + sprite("ch_cryp", 34, 46) + sprite("ch_blue", 79, 46) + sprite("ch_bitc", 124, 46))),
      `Деталі роблять із міді, алюмінію, пластику й кремнію. Сировину й чипи продає Магазин, розділ «Лабораторія». ${b("Чип")} вирішує, яку монету майнитиме карта: CRYP, Blue чи Bitc.`,
      "Чип лишається в карті назавжди.", "raw"),
    story("violet", "Станок", view(picture("board", "Станок")),
      `Для кожної деталі є свій станок, а шостий робить чип твоєї монети. Станок бере сировину зі складу і за якийсь час робить ${b("просту деталь")}, на 0 %. Він працює й тоді, коли тебе немає в грі.`,
      "Готову деталь треба забрати, інакше станок стоїть. Запущену роботу не скасувати.", "machine"),
    story("violet", "Як покращити деталь", view(drawing(200, 92, "Чотири повзунки", ["Час", "?", "?", "?"].map((name, i) => `<text x="10" y="${20 + i * 21}">${name}</text><path d="M48 ${14 + i * 21}h142" stroke="#211A4E" stroke-width="4"/><rect x="${[150, 80, 118, 62][i]}" y="${6 + i * 21}" width="10" height="16" fill="${["#4ADE80", "#FF4FA8", "#3FE0FF", "#FBBF24"][i]}" stroke="#211A4E" stroke-width="2"/>`).join(""))),
      `Ставиш чотири повзунки, і деталь отримує ${b("вдалість")}: від 0 до 100 %. Довший час завжди кращий. В інших трьох є таємне правильне місце. Воно лише твоє, не змінюється, і знайти його можна тільки спробами.`,
      "Одна деталь — одна спроба. Рухай по одному повзунку, так видно, що допомогло.", "sliders"),
    { tone: "violet", title: "П’ять деталей", more: "mem", body: p("Кожна деталь відповідає за щось одне:")
      + `<ul class="roles">${role("mem", "карта майнить швидше")}${role("cool", "дає пам’яті працювати на повну")}${role("power", "менший рахунок за світло")}${role("board", "карта довше працює до ремонту")}${role("firm", "карта довше майнить без тебе")}</ul>`
      + `<p class="note"><b>Запам’ятай</b>Пам’ять і охолодження покращуй разом: слабше охолодження її стримує.</p>` },
    story("blue", "Карта", view(picture("table", "Стіл збирання")),
      `На столі збирання чип і п’ять деталей стають картою. ${b("Рейтинг")} карти — це середня вдалість п’яти деталей. Його видно ще до збирання, тож можна спокійно приміряти різні деталі.`,
      "Готову карту не розібрати, її можна лише продати або переплавити.", "rating"),
    story("blue", "Сервер і монети", view(drawing(240, 96, "Сервер і Сховище", sprite("server", 2, 2) + sprite("vault", 112, 2) + `<path d="M98 43h6v-7l10 12l-10 12v-7h-6z" fill="#211A4E"/>`)),
      "Постав карту на сервер, і вона почне майнити. Монети самі падають у Сховище в підвалі. Звідти ти переказуєш їх у звичайний Банк і продаєш на біржі.",
      "Щоб переказати монети собі, у Банку має бути картка цієї валюти.", "servers"),
    story("brown", "Світло", view(picture("meter", "Щитова")),
      `Карти на серверах беруть світло, і щогодини в Щитову приходить рахунок. Платиш ₴ зі Сховища, на це є година. Не встиг — рахунок стає ${b("боргом")}, і всі сервери стоять, доки його не сплатиш.`,
      "Увімкни автооплату і тримай ₴ у Сховищі.", "bill"),
    story("green", "Ремонт", view(picture("multi", "Мультистанок")),
      `Плата потроху зношується, і колись карта зупиниться. Її полагодить ${b("мультистанок")}, його купують окремо. Після ремонту карта знову як нова. А ще він переплавляє зайві деталі й карти й повертає частину сировини.`,
      "Що краща плата, то рідше ремонт.", "repair"),
    { tone: "green", title: "Твоя перша карта", more: "recipes", body: p("Тепер ти знаєш, як усе працює. Почни так:")
      + `<ol class="todo">${[`Купи по 1 кг кожної сировини (${uah(RAW.reduce((sum, item) => sum + PRICES.raw[item], 0))}) і чип CRYP (${uah(PRICES.chips.cryp)})`, "Зроби по деталі на кожному з 5 станків", "Збери карту на столі", "Поклади ₴ у Сховище на світло", "Постав карту на сервер"].map((item, i) => `<li>${badge(i + 1)}<span>${item}</span></li>`).join("")}</ol>`
      + `<p class="note"><b>Запам’ятай</b>Перша карта може бути проста. Покращувати деталі почнеш потім.</p><button type="button" class="next-book" data-go="guide:contents">Відкрити Довідник</button>` }
  ];

  // ---- "Довідник": all the numbers ----
  const sheet = (id, tone, section, title, ...body) => ({ id, tone, section, title, body: body.join("") });

  // A part: its machine, the three secret sliders, the chart from 0 to 100 %, the rules.
  const partPage = (part, tone, gives, sliders, graph, ...rules) => sheet(part, tone, "Деталі", PART_NAMES[part],
    `<div class="part"><div class="view">${picture(part, "Станок")}</div><div><p class="gives">${gives}</p><p class="small">Повзунки:<br>${sliders.join(",<br>")}</p></div></div>`, graph, dots(...rules));
  const hours = (value) => card("cryp", 0, 0, 0, value, 0);
  const steps = [0, 0.25, 0.5, 0.75, 1];
  const chipRow = (chip) => {
    const { min, max, per, kw } = CHIPS[chip];
    return `<div class="chip"><span>${picture("ch_" + chip)}</span><span>${b(CHIP_NAMES[chip])} · ${uah(PRICES.chips[chip])}<br><small>${num(min)} → ${num(max)} за ${per === "h" ? "годину" : "секунду"}<br>світло від ${num(kw)} кВт</small></span></div>`;
  };
  const EXAMPLE = [80, 90, 50, 40, 40];
  const example = EXAMPLE.reduce((total, value) => total + value, 0);
  const TILES = [["raw", "cu", "Сировина"], ["recipes", "store", "Рецепти"], ["chips", "p_chip", "Чипи"], ["machine", "board", "Станки"], ["sliders", "p_firm", "Повзунки"], ["mem", "p_mem", "П’ять деталей"], ["rating", "card", "Карта"], ["servers", "server", "Сервери"], ["light", "meter", "Світло"], ["repair", "multi", "Ремонт"], ["vault", "vault", "Сховище"], ["auction", "hammer", "Аукціон"], ["coin", "fund", "Своя монета"], ["floors", "lift", "Поверхи"]];

  // The hammer of the auction is not on the sheet of pictures.
  const HAMMER = `<svg class="pic" viewBox="0 0 20 20" aria-hidden="true" shape-rendering="crispEdges">${[[2, 3, 14, 8, "#211A4E"], [3, 4, 12, 6, "#FFB52E"], [3, 4, 12, 2, "#FFF1C2"], [5, 4, 1, 6, "#C27B00"], [12, 4, 1, 6, "#C27B00"], [8, 11, 3, 8, "#211A4E"], [9, 11, 1, 7, "#D6307F"], [2, 17, 5, 2, "#211A4E"]].map(([x, y, width, height, fill]) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`).join("")}</svg>`;
  const auctionFee = (price) => N.round(Math.min(price, N.AUCTION.feeFree) * N.AUCTION.feeLow + Math.max(0, price - N.AUCTION.feeFree) * N.AUCTION.feeHigh, 2);

  const GUIDE = [
    { id: "cover", title: "Довідник" },
    { id: "contents", title: "Зміст", tone: "violet", body: `<div class="tiles">${TILES.map(([id, name, title]) => `<button type="button" data-go="guide:${id}"><span>${name === "hammer" ? HAMMER : picture(name)}</span><b>${title}</b></button>`).join("")}</div>` },

    sheet("raw", "brown", "Сировина", "Чотири матеріали",
      `<div class="raw">${RAW.map((item) => `<div class="paper"><span>${picture(item)}</span><span>${b(RAW_NAMES[item])}<br>${uah(PRICES.raw[item])} за кг</span></div>`).join("")}</div>`,
      dots("Купуєш цілими кілограмами в Магазині, станок бере грами.", "Залишок лежить на складі, ліміту немає.", "Платиш ₴-карткою Сховища, не зі звичайного Банку.")),
    sheet("recipes", "brown", "Сировина", "Рецепти деталей",
      table("recipes", ["Грами", "Мідь", "Алюм.", "Пласт.", "Кремн."], MACHINES.map((part) => [PART_NAMES[part], ...RAW.map((item) => N.RECIPES[part][item] || "—")])
        .concat([["Разом", ...RAW.map((item) => MACHINES.reduce((total, part) => total + N.RECIPES[part][item], 0))]])),
      dots("Рецепт іде на виготовлення. Покращення сировини не бере.", "Чипи CRYP, Blue і Bitc купують готовими.")),
    sheet("cost", "brown", "Сировина", "Скільки коштує деталь",
      bars("cost", MACHINES.map((part) => [PART_NAMES[part], costOf(part) / Math.max(...MACHINES.map(costOf)), uah(costOf(part)), PART_COLORS[part]])),
      note(`Сировина на всі 5 деталей: ${b(uah(partsPrice))}. Чип окремо.`),
      dots("Це ціна сировини, яка піде на одну деталь.", "Найдорожчий матеріал — кремній, тому пам’ять коштує найбільше.")),
    sheet("chips", "brown", "Сировина", "Чипи", CHIP_IDS.map(chipRow).join(""),
      dots("Перше число: пам’ять 0 %, як у найслабшої карти з Магазину.", "Друге: пам’ять і охолодження 100 %, удвічі швидше за найкращу.", "Чип своєї монети робиш сам, на станку «Чип».")),

    sheet("machine", "violet", "Станки", "Що робить станок",
      table("does", ["", "Виготовити", "Покращити"], [["Бере", "сировину", "просту деталь"], ["Дає", "деталь 0 %", "від 0 до 100 %"], ["Триває", "повний час", `від ${N.TIME_MIN} % часу`], ["Скільки разів", "завжди", "лише раз"]]),
      dots("Одна робота за раз, скасувати її не можна.", "Працює й тоді, коли тебе немає в грі.", "Готова деталь чекає, доки не натиснеш «Забрати».", "Усі 6 станків уже в ціні лабораторії. Світла вони не беруть.")),
    sheet("levels", "violet", "Станки", "Рівні станка",
      bars("levels", N.FULL_MINUTES.map((time, i) => [badge(i + 1), time / N.FULL_MINUTES[0], `${b(`${time} хв`)}<br>${i ? uah(PRICES.levels[i]) : "одразу"}`])),
      dots("Смужка — повний час роботи.", "На вдалість деталі рівень не впливає.", "Кожен станок покращується окремо й миттєво.")),
    sheet("sliders", "violet", "Станки", "Повзунки",
      `<div class="quarters">${[["Час", "#2F9E6E"], ["Секрет 1", "#D6307F"], ["Секрет 2", "#1C7FA6"], ["Секрет 3", "#A86400"]].map(([name, color]) => `<div style="background:${color}">${b("25 %")}<span>${name}</span></div>`).join("")}</div>`,
      p("Кожен повзунок дає до 25 % вдалості."),
      dots(`${b("Час")}: більше — краще.`, `${b("Секрети")}: чим ближче до правильного місця, тим краще. Місця свої в кожного гравця й на кожному станку.`, "Правильні місця ніколи не змінюються.", `Станок показує ${N.TRIES_KEPT} останніх спроб стовпчиками. Натисни стовпчик, і повзунки стануть як тоді. Список живе лише на цьому пристрої.`)),

    partPage("mem", "pink", "Швидкість", ["Частота калібрування", "Тиск преса", "Синхронізація шин"],
      chart("Швидкість карти з чипом Bitc за годину", [steps.map((value) => card("bitc", value, value, 0, 0, 0).speed)], CHIPS.bitc.max, `${num(CHIPS.bitc.min)} Bitc`, `${num(CHIPS.bitc.max)} Bitc`),
      `Сильна пам’ять бере більше світла: до +${percent(card("cryp", 1, 0, 0, 0, 0).kw / card("cryp", ...plain).kw - 1)}.`, "Потребує охолодження, не слабшого за неї."),
    partPage("cool", "blue", "Не стримує пам’ять", ["В’язкість пасти", "Кут лопатей", "Щільність радіатора"],
      chart("Скільки працює пам’ять 80 %", [[0, 20, 40, 60, 80, 80]], 100, "не працює", "80 %", [0.8, 80]),
      "Охолодження слабше за пам’ять — це «Тротлінг». Пам’ять 80 % з охолодженням 50 % працює як 50 %.", "Світло така карта бере за повною пам’яттю."),
    partPage("power", "brown", "Менше світла", ["Напруга пайки", "Фаза струму", "Пульсація струму"],
      chart("Споживання карти", [steps.map((value) => card("cryp", 0, 0, value, 0, 0).kw / CHIPS.cryp.kw * 100)], 100, "звичайне", "удвічі менше"),
      "Найбільше допомагає картам Bitc: вони беруть найбільше світла."),
    partPage("board", "green", "Довше до ремонту", ["Товщина шару", "Температура печі", "Кількість шарів"],
      chart("Годин роботи до ремонту", [steps.map((value) => hours(value).repairTo), steps.map((value) => hours(value).repairFrom)], hours(1).repairTo, `${hours(0).repairFrom}–${hours(0).repairTo} год`, `${hours(1).repairFrom}–${hours(1).repairTo} год`),
      "Точний час щоразу випадковий, у межах смуги.", "Рахується лише час, коли карта майнить."),
    partPage("firm", "violet", "Довше без тебе", ["Глибина компіляції", "Ключ шифрування", "Рівень оптимізації"],
      chart("Хвилин роботи без тебе", [steps.map((value) => card("cryp", 0, 0, 0, 0, value).offlineMin)], 60, `${num(card("cryp", ...plain).offlineMin)} хв`, `${num(card("cryp", ...ideal).offlineMin)} хв`),
      "Відлік починається, щойно ти виходиш із гри.", "Потім карта чекає, доки ти повернешся."),

    sheet("rating", "blue", "Карта", "Рейтинг карти", p("Рейтинг — середня вдалість п’яти деталей. Чип не рахується. Приклад:"),
      bars("", MACHINES.map((part, i) => [PART_NAMES[part], EXAMPLE[i] / 100, EXAMPLE[i] + " %", PART_COLORS[part]])),
      note(`${EXAMPLE.join(" + ")} = ${example}<br>${example} : 5 = рейтинг ${b(`${example / 5} %`)}`)),
    sheet("depends", "blue", "Карта", "Що від чого залежить",
      table("depends", ["Характеристика", "Деталі"], [["Монета", "чип"], ["Швидкість", "чип, пам’ять, охолодження"], ["Світло, кВт", "чип, пам’ять, живлення"], ["Час без тебе", "прошивка"], ["До ремонту", "плата"]]),
      dots("Усе це видно на столі ще до збирання.", "Збирання миттєве й безкоштовне. Прості деталі, 0 %, теж підходять.", "Розібрати карту чи вийняти чип не можна.")),
    sheet("servers", "blue", "Карта", "Сервери",
      table("servers", ["Сервер", `${N.SLOTS_PER_COLUMN} слоти`, `ще ${N.SLOTS_PER_COLUMN} слоти`], PRICES.servers.map((price, i) => [i + 1, price ? uah(price) : "у ціні", uah(PRICES.columns[i])])),
      dots(`Усього поміщається ${places} карт.`, "Сюди стають лише карти, зібрані в лабораторії.", "Ставити й знімати карту можна безкоштовно і скільки завгодно.")),

    sheet("light", "brown", "Світло", "Скільки світла бере карта",
      table("light", ["кВт", "усе 0&nbsp;%", "пам’ять 100&nbsp;%", "живлення 100&nbsp;%", "усе 100&nbsp;%"], CHIP_IDS.map((chip) => [CHIP_NAMES[chip], ...[plain, [1, 0, 0, 0, 0], [0, 0, 1, 0, 0], ideal].map((parts) => num(card(chip, ...parts).kw))])),
      note(`1 кВт·год коштує ${b(uah(N.LIGHT_PRICE))}. Проста карта Bitc за годину: ${num(CHIPS.bitc.kw)} × ${N.LIGHT_PRICE} = ${b(uah(CHIPS.bitc.kw * N.LIGHT_PRICE))}.`),
      dots("Платять усі карти лабораторії, навіть CRYP.", "Зношена карта й карта на ремонті світла не беруть.")),
    sheet("bill", "brown", "Світло", "Рахунок і борг",
      `<ol class="todo">${[`${b("Щогодини")} приходить рахунок, окремий від рахунку ферми.`, `${b("Година")} на оплату: до наступного рахунку.`, `${b("Не сплачено")} — це борг. Сервери стоять, переказ зі Сховища коштує ${percent(N.DEBT_FEE_RATE)}.`, `${b("Сплачено все")} — карти запускаються самі.`].map((item, i) => `<li>${badge(i + 1)}<span>${item}</span></li>`).join("")}</ol>`,
      dots("Платити й гасити борг можна частинами, усі чеки лежать у Щитовій.", "Передоплату вносять зі Сховища, рахунки списуються з неї самі. Повернути її не можна.", "Автооплата бере решту зі Сховища. Чого бракує, одразу стане боргом.")),

    sheet("repair", "green", "Ремонт", "Ремонт карти",
      bars("levels", N.REPAIR_MINUTES.map((time, i) => [badge(i + 1), time / N.REPAIR_MINUTES[0], b(`${time} хв`)])),
      dots(`Мультистанок коштує ${b(uah(PRICES.multi))}, рівні — як у станків.`, `На ремонт треба ${N.REPAIR_COST.cu} г міді, ${N.REPAIR_COST.pl} г пластику, ${N.REPAIR_COST.si} г кремнію.`, "Зношену карту спершу зніми з сервера.", "Рейтинг не змінюється, відлік до ремонту починається знову.")),
    sheet("melt", "green", "Ремонт", "Переплавка",
      table("recipes", ["Повертає, г", "Мідь", "Алюм.", "Пласт.", "Кремн."], MACHINES.map((part) => { const back = N.meltReturn(part); return [PART_NAMES[part], ...RAW.map((item) => back[item] || "—")]; }).concat([[b("Уся карта"), ...RAW.map((item) => b(N.meltReturn("card")[item]))]])),
      dots(`Це ${percent(N.MELT_RETURN)} рецепта. Вдалість не важлива.`, `Деталь — ${N.MELT_MINUTES.join(", ")} хв на рівнях 1–${N.MAX_LEVEL}, карта — ${N.REPAIR_MINUTES.join(", ")} хв.`, "Карту бере зі складу, навіть зношену. Її дизайн зникає.", "Чип із Магазину сировини не дає, а чип монети дає.")),

    sheet("vault", "pink", "Сховище", "Сховище і перекази",
      table("fees", ["Переказ", "Комісія"], [["Зі Сховища будь-куди", "немає"], ["Bitc зі Сховища", `до ${N.VAULT_BITC_DAY} на добу`], ["Зі Сховища під час боргу", percent(N.DEBT_FEE_RATE)], [`₴ з Банку у своє Сховище, понад ${uah(N.TOP_UP_FREE)} за добу`, `${percent(N.TOP_UP_FEE_RATE)} з решти`], [`₴ з Банку в чуже Сховище, понад ${uah(N.OTHER_BANK_FREE)} за добу`, `${percent(N.OTHER_BANK_FEE_RATE)} з решти`]]),
      dots("У кожної валюти своя картка. Їхні номери починаються з 3001, 3002, 3003 і 3004.", "Купив чужу монету — отримав і її картку. Куплені монети можна переказувати, свої — лише продавати.", "Введи номер картки, і Сховище одразу покаже, чия вона.", "Собі гроші приходять миттєво. Переказ іншому гравцю 10 секунд можна скасувати.", "У Подіумі лабораторія поки не рахується.")),
    sheet("fund", "pink", "Сховище", "Фонд", view(picture("fund", "Фонд")),
      p("Гроші, які піднімають ціну твоїх монет. Сюди йде:"),
      dots(`${b(percent(N.FUND_RATE))} кожної оплати за світло лабораторії;`, `${b(percent(N.FUND_MINED))} вартості всього, що намайнили її карти (${CHIP_IDS.map((chip) => `${CHIP_NAMES[chip]} — ${uah(N.WORTH[chip])}`).join(", ")});`, "увесь заробіток карт із твоїм чипом."),
      note("Намайнене лишається тобі. Зняти гроші з Фонду не можна, вони йдуть лише в резерв твоїх монет.")),
    sheet("auction", "pink", "Аукціон", "Три способи торгувати",
      `<ul class="floors">${floor(1, "Торги", `ціна росте, річ забирає найбільша ставка; тривають ${N.AUCTION.hours.join(", ")} год`, "#A86400")}${floor(2, "Лот", "тверда ціна, купують одразу", "#1C7FA6")}${floor(3, "Замовлення", "пишеш, що шукаєш і скільки платиш", "#D6307F")}</ul>`,
      dots("Продають карти й окремі деталі зі складу. Карту із сервера спершу зніми.", "Покупець бачить усі відсотки й скільки годин карта відпрацювала після ремонту.", "Лот і замовлення висять, доки їх не виконають або власник не зніме.", "Усі гроші йдуть через Сховище. Під час боргу можна лише продавати.", "Дизайн переходить разом із картою.")),
    sheet("bids", "pink", "Аукціон", "Ставки й комісія",
      table("bids", ["Ціна", "Комісія", "Продавцю"], [20000, 50000, 100000, 300000].map((price) => [uah(price), uah(auctionFee(price)), uah(price - auctionFee(price))])),
      dots(`Комісію платить продавець: ${percent(N.AUCTION.feeLow)} до ${uah(N.AUCTION.feeFree)} і ${percent(N.AUCTION.feeHigh)} з того, що вище.`, `Нова ставка — щонайменше на ${percent(N.AUCTION.step)} більша. Її гроші одразу переходять зі Сховища в Аукціон.`, "Перебили — гроші одразу повертаються. Забрати ставку самому не можна.",
        `Ставка в останні ${N.AUCTION.lateMs / N.MINUTE_MS} хв додає ще ${N.AUCTION.lateMs / N.MINUTE_MS} хв.`, "Зняти річ із торгів можна, доки немає ставок.")),
    sheet("coin", "violet", "Своя монета", "Від малюнка до монет",
      `<ol class="todo">${["Намалюй монету на поверсі «Дизайн»", `Зроби чип: ${RAW.filter((item) => N.RECIPES.chip[item]).map((item) => `${N.RECIPES.chip[item]} г ${{ cu: "міді", al: "алюмінію", pl: "пластику", si: "кремнію" }[item]}`).join(", ")}`, "Покращ його повзунками", "Прив’яжи до монети на мультистанку", "Збери з ним карту й постав на сервер"].map((item, i) => `<li>${badge(i + 1)}<span>${item}</span></li>`).join("")}</ol>`,
      dots(`1 % вдалості чипа — 1 монета за годину. Слабка пам’ять бере до половини менше.`, `Світла така карта бере, як Bitc: від ${num(N.OWN.kw)} кВт.`, "Прив’язаний чип назавжди твій. Неприв’язаний можна продати на Аукціоні.", "Монет можна мати скільки завгодно, на Ринку одночасно — до 5.")),
    sheet("issue", "violet", "Своя монета", "Випуск і резерв",
      `<ul class="floors">${floor(1, "Скільки", "вибираєш сам, решта чекає", "#8A2FC0")}${floor(2, "Ціна", "будь-яка, її можна змінити", "#A86400")}${floor(3, "Резерв", "частка Фонду, вона лише росте", "#D6307F")}</ul>`,
      p(`${b("Резерв")} — гроші за монетою. Ціна резерву = резерв : усі монети партії. Фонд сам підкаже, яка частка пасує до твоєї ціни.`),
      dots("Поки ти граєш, Фонд поповнює резерв, і монета дорожчає.", "Через 30 днів партію можна закрити: резерв викуповує монети в гравців за повною ціною.", "Залишок резерву за твої непродані монети піде в наступну партію. Або поверни його у Фонд, або виведи у Сховище з комісією 15 %.")),
    sheet("coins", "violet", "Своя монета", "Ринок монет",
      table("fees", ["Що", "Комісія"], [["Купити в гравця", "немає"], ["Купити Bitc із Біржі", "курс + 3 %"], ["Продати CRYP, Blue, Bitc на Біржі", "немає"], ["Те саме під час боргу", "20 %"], ["Продати гравцям за своєю ціною", "немає"], ["Продати одразу, резерву", "3 % творцеві"], ["Коли партію закрито", "немає"]]),
      dots("Купуєш найдешевші монети першими, гроші йдуть через Сховище.", "Bitc, які гравці продали на Біржі, лежать тут. Купиш — вони прийдуть на картку Bitc у Сховищі.", "Вкладка «Біржа» показує курс усіх монет. Там же продають CRYP, Blue і Bitc зі Сховища; Bitc — до 20 за раз.", "Прогноз на 30 днів рахується з останнього тижня. Творець перестав грати — монета перестала рости.", "Свої монети купувати не можна.", "Під час боргу за світло можна лише продавати.")),
    sheet("floors", "green", "Будівля", "Поверхи",
      `<ul class="floors">${floor(5, "Ринок монет", "монети гравців: свої й чужі", "#544A8C")}${floor(4, "Аукціон", "торгівля картами й деталями", "#8A2FC0")}${floor(3, "Дизайн", "вигляд карт і власних монет", "#A8326E")}${floor(2, "Поле", "сервери 1–3", "#0B6388")}${floor(1, "Майстерня", "6 станків, мультистанок, стіл", "#5A3FC0")}${floor("П", "Підвал", "склад, Сховище, Щитова, Фонд", "#8A4B00")}</ul>`,
      dots("За нові поверхи доплачувати не треба."))
  ];

  const BOOKS = { start: { name: "Знайомство", about: "Як працює лабораторія. Прочитай першою.", cover: ["#15141B", "#FF5FAE"], pages: START }, guide: { name: "Довідник", about: "Усі числа: рецепти, ціни, графіки.", cover: ["#15141B", "#FFC53D"], pages: GUIDE } };
  const ART = "assets/lab/book-";
  const pageOf = (id) => GUIDE.findIndex((page) => page.id === id);

  // The covers (drawn by docs/lab/book-covers/covers.py): the closed book of the shelf, and the front for a short and a tall page.
  const coverHtml = (book) => ["", "-tall"].map((size) => `<img class="front${size}" src="${ART}${book}${size}.png" alt="${BOOKS[book].name}" draggable="false">`).join("");
  function pageHtml(book, n) {
    if (n === 0) return coverHtml(book);
    const { tone, section, title, body, more } = BOOKS[book].pages[n];
    const top = book === "start" ? `<span>${n}</span><button type="button" data-go="guide:${more}">У Довіднику: ${GUIDE[pageOf(more)].title} ›</button>` : `<span>${section || "Довідник"}</span><span>${n}</span>`;
    return `<div class="text ${tone} ${book}"><div class="top">${top}</div><h2>${title}</h2><div class="body">${body}</div></div>`;
  }

  // ---- The shelf and the open book ----
  const arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  function open(place, { pages = {}, calm = false, onTurn = () => {}, onHide = () => {}, onClose }) {
    let book = null, n = 0, count = 0; // the open book, its page and the number of its leaves; no book: the shelf
    let leaves = [], darkness = [];
    let wide = false; // two pages at once
    let frame = 0, turning = false, drag = null, moved = false, closing = false;
    const fresh = !pages.start && !pages.guide;
    const spine = (id) => `<button type="button" class="spine" data-go="${id}"><img src="${ART}${id}-shelf.png" width="116" height="165" alt="${BOOKS[id].name}" draggable="false">${id === "start" && fresh ? '<em>Почни тут</em>' : ""}<span>${BOOKS[id].about}</span></button>`;
    place.innerHTML = `<div class="lab-book" role="dialog" aria-modal="true" aria-label="Посібник лаборанта"><i class="veil"></i><div class="hold"><div class="fly"><div class="shelf"><h1>Посібник лаборанта</h1><div>${spine("start")}${spine("guide")}</div></div>`
      + `<div class="zoom"><div class="bk" hidden><div class="tome"><i class="cover-back"></i><i class="cover-back left"></i><div class="stage"><div class="leaves"></div><i class="shade"></i><i class="more-below" aria-hidden="true">${arrow("M6 9l6 6 6-6")}</i><div class="rings" aria-hidden="true">${"<i></i>".repeat(9)}</div></div></div>`
      + `<button type="button" class="books" data-book="shelf">${arrow("M15 5l-7 7 7 7")}Книги</button><div class="nav"><button type="button" data-book="prev" aria-label="Попередня сторінка">${arrow("M15 5l-7 7 7 7")}</button><button type="button" data-go="guide:contents"></button><div class="progress"><span></span><i><u></u></i></div><button type="button" data-book="next" aria-label="Наступна сторінка">${arrow("M9 5l7 7-7 7")}</button></div></div></div>`
      + `<button type="button" class="close" data-book="close" aria-label="Закрити посібник">${arrow("M6 6l12 12M18 6L6 18")}</button></div></div></div>`;
    const root = place.firstElementChild;
    const find = (name) => root.querySelector(name);
    const [stage, sheets, shade, below, bk, tome, leftSide, shelf, veil, label, progress, prev, next] = [".stage", ".leaves", ".shade", ".more-below", ".bk", ".tome", ".cover-back.left", ".shelf", ".veil", ".nav [data-go]", ".progress", "[data-book=prev]", "[data-book=next]"].map(find);

    // Drawn for 390 x 844. A narrow screen scales it, a short one gets shorter pages: the pictures shrink, the text stays.
    // A wide screen shows two pages, drawn for 756 x 700.
    function fit() {
      const width = root.clientWidth, height = root.clientHeight, before = wide;
      if (!width) return;
      wide = width >= 860 && height >= 560 && width > height * 1.1;
      // A phone on its side: one page as tall as the screen, the buttons beside it instead of above and below it.
      const flat = !wide && width > height && height < 560 && width >= 570;
      const k = wide ? Math.min(1.8, width / 756, height / 700) : flat ? 1 : Math.min(width / 390, Math.max(1, height / 844));
      const h = wide ? 700 : Math.min(844, height / k);
      root.style.setProperty("--k", k);
      root.style.setProperty("--h", `${h}px`);
      root.style.setProperty("--w", `${flat ? Math.min(width, 720) : 390}px`);
      root.classList.toggle("wide", wide);
      root.classList.toggle("flat", flat);
      root.classList.toggle("tall", h > 750);
      if (wide !== before && book) { cancelAnimationFrame(frame); drag = null; settle(startOf(n)); }
      hint();
    }
    const watcher = new ResizeObserver(fit);

    // `n` is the page on the screen; of two pages it is the left one (odd). The cover (0) is always alone.
    const startOf = (page) => (wide && page ? page - (page + 1) % 2 : page);
    const after = () => (wide && n ? n + 2 : n + 1);
    const before = () => (wide && n > 1 ? n - 2 : n - 1);
    // A page that is still too long says so: an arrow at the bottom until the end is reached.
    function hint() {
      const leaf = leaves[n];
      below.classList.toggle("on", Boolean(leaf) && !turning && leaf.scrollHeight - leaf.clientHeight - leaf.scrollTop > 6);
    }

    // Between two views, `from` (the earlier one) and `to`: t = 0 shows the first, 1 the second.
    const lay = (leaf, z, turn = 0) => { if (leaf) leaf.style.cssText = `visibility:visible;z-index:${z};will-change:transform${turn ? `;transform:rotateY(${turn}deg)` : ""}`; };
    function pose(from, to, t) {
      if (!wide) {     // one leaf turns around the rings
        lay(leaves[to], 1);
        shade.style.opacity = 0.55 * (1 - t);
        lay(leaves[from], 3, -t * 100);
        darkness[from].style.opacity = 0.42 * Math.sin((Math.min(1, t) * Math.PI) / 2);
        return;
      }
      // Two pages: the right one lifts up to the middle, then its other side comes down on the left.
      const right = from ? from + 1 : 0, up = t < 0.5, dark = 0.5 * Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
      if (from) lay(leaves[from], 1);
      lay(leaves[to + 1], 1);
      lay(leaves[right], 3, up ? -180 * t : -90);
      lay(leaves[to], 3, up ? 90 : 180 * (1 - t));
      leaves[right].style.visibility = up ? "visible" : "hidden";
      leaves[to].style.visibility = up ? "hidden" : "visible";
      darkness[right].style.opacity = darkness[to].style.opacity = dark;
      if (!from) hinge(t);
    }
    // The closed book lies in the middle; while its cover opens, the book moves to the right and shows its left side.
    function hinge(t) {
      tome.style.transform = wide && t < 1 ? `translateX(${-179 * (1 - t)}px)` : "";
      leftSide.style.transform = `rotateY(${t < 0.5 ? 90 : 180 * (1 - t)}deg)`;
      leftSide.style.visibility = t < 0.5 ? "hidden" : "visible";
    }
    // The open pages and their neighbours stay drawn on their own layers, so a turn never shows holes.
    function settle(to) {
      n = to;
      turning = false;
      shade.style.opacity = 0;
      const last = wide && n ? n + 1 : n;
      leaves.forEach((leaf, i) => {
        const shown = i >= n && i <= last;
        leaf.style.cssText = shown ? "visibility:visible;z-index:1;will-change:transform" : i >= n - 2 && i <= last + 2 ? "will-change:transform" : "";
        leaf.inert = !shown;
        darkness[i].style.opacity = 0;
        if (!shown) leaf.scrollTop = 0;
      });
      hinge(n ? 1 : 0);
      const shownLast = Math.min(last, count - 1), where = `${shownLast > n ? `${n}–${shownLast}` : n} із ${count - 1}`;
      label.textContent = n ? `Зміст · ${where}` : "Зміст";
      progress.firstElementChild.textContent = n ? where : BOOKS[book].name;
      progress.querySelector("u").style.width = `${shownLast / (count - 1) * 100}%`;
      prev.disabled = n === 0;
      next.disabled = after() >= count;
      hint();
      onTurn(book, n);
    }
    function run(from, to, start, stop, end) {
      const time = (wide ? 200 : 120) + 380 * Math.abs(stop - start), began = performance.now();
      turning = true;
      hint();
      const tick = (now) => {
        const k = Math.max(0, Math.min(1, (now - began) / time));
        pose(from, to, start + (stop - start) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2));
        if (k < 1) frame = requestAnimationFrame(tick); else settle(end);
      };
      frame = requestAnimationFrame(tick);
    }
    function flip(page) {
      if (!book || turning || closing || page < 0 || page >= count) return;
      const to = startOf(page);
      if (to === n) return;
      if (calm) settle(to);
      else if (to > n) run(n, to, 0, 1, to);
      else run(to, n, 1, 0, to);
    }

    // Takes a book from the shelf, or changes one for the other. A book opened for the first time shows its cover and turns it.
    function take(id, page = null) {
      if (turning || closing) return;
      if (id === book) { flip(page ?? n); return; }
      const first = page === null && !pages[id];
      book = id;
      count = BOOKS[id].pages.length;
      sheets.innerHTML = BOOKS[id].pages.map((_, i) => `<article class="${i ? (i % 2 ? "odd" : "even") : "first even"}">${pageHtml(id, i)}<i class="dark"></i></article>`).join("") + (count % 2 ? "" : `<article class="even blank">${picture(id === "start" ? "card" : "store")}<i class="dark"></i></article>`);
      leaves = [...sheets.children];
      darkness = leaves.map((leaf) => leaf.lastElementChild);
      leaves.forEach((leaf) => leaf.addEventListener("scroll", hint, { passive: true }));
      shelf.hidden = true;
      bk.hidden = false;
      bk.dataset.open = id;
      ["--cover", "--line"].forEach((name, i) => bk.style.setProperty(name, BOOKS[id].cover[i])); // the binding around the pages
      settle(first && !calm ? 0 : startOf(Math.max(1, Math.min(count - 1, Math.round(page ?? pages[id]) || 1))));
      if (calm) return;
      find(".zoom").animate([{ transform: "scale(.7)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.2,.75,.25,1)" });
      if (first) { clearTimeout(opening); opening = setTimeout(() => { if (book === id && n === 0 && !drag) flip(1); }, 620); }
    }
    let opening = 0;
    function toShelf() {
      if (turning || closing) return;
      clearTimeout(opening);
      pages = { ...pages, [book]: n };
      book = null;
      leaves = [];
      hint();
      bk.hidden = true;
      shelf.hidden = false;
      const mark = shelf.querySelector("em");
      if (mark) mark.remove();
      if (!calm) shelf.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      shelf.querySelector("button").focus({ preventScroll: true });
    }
    function close() {
      if (closing) return;
      closing = true;
      clearTimeout(cover);
      clearTimeout(opening);
      onHide(false);
      if (calm) { end(); return; }
      veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-in", fill: "forwards" });
      find(".fly").animate([{ transform: "none", opacity: 1 }, { transform: "scale(.12) rotate(-6deg)", opacity: 0 }], { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = end;
    }
    function end() { destroy(); onClose(); }
    function destroy() {
      clearTimeout(cover);
      clearTimeout(opening);
      cancelAnimationFrame(frame);
      watcher.disconnect();
      root.remove();
    }

    // A finger drags the leaf sideways; up and down it scrolls a page that does not fit.
    stage.addEventListener("pointerdown", (event) => {
      moved = false;
      if (book && !turning && !closing) drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dir: 0, t: 0 };
    });
    stage.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId || turning) return;
      const shift = event.clientX - drag.x;
      if (!drag.dir) {
        if (Math.abs(shift) < 8 || Math.abs(shift) < Math.abs(event.clientY - drag.y)) return;
        const dir = shift < 0 ? 1 : -1;
        if (dir > 0 ? after() >= count : n === 0) return;
        drag.dir = dir;
        moved = true;
        stage.setPointerCapture(event.pointerId);
      }
      drag.t = Math.max(0, Math.min(1, (-shift * drag.dir) / (wide ? 640 * root.clientHeight / 700 : 300)));
      if (calm) return;
      if (drag.dir > 0) pose(n, after(), drag.t); else pose(before(), n, 1 - drag.t);
    });
    const drop = (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const { dir, t } = drag;
      drag = null;
      if (!dir) return;
      const other = dir > 0 ? after() : before(), to = t > 0.16 ? other : n;
      if (calm) settle(to);
      else if (dir > 0) run(n, other, t, to === n ? 0 : 1, to);
      else run(other, n, 1 - t, to === n ? 1 : 0, to);
    };
    stage.addEventListener("pointerup", drop);
    stage.addEventListener("pointercancel", drop);
    root.addEventListener("click", (event) => {
      event.stopPropagation(); // the laboratory under the books has its own buttons
      const target = event.target.closest("button");
      if (!target || (moved && stage.contains(target))) return;
      if (target.dataset.go) {
        const [id, name] = target.dataset.go.split(":");
        take(id, name ? pageOf(name) : null);
      } else if (target.dataset.book === "close") close();
      else if (target.dataset.book === "shelf") toShelf();
      else flip(target.dataset.book === "next" ? after() : before());
    });

    fit();
    Object.keys(BOOKS).forEach((id) => { new Image().src = `${ART}${id}${root.classList.contains("tall") ? "-tall" : ""}.png`; }); // ready before a book is opened
    watcher.observe(root);
    if (!calm) {
      veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" });
      find(".fly").animate([{ transform: "scale(.12) rotate(-6deg)", opacity: 0 }, { transform: "scale(.7) rotate(-2deg)", opacity: 1, offset: 0.55 }, { transform: "none", opacity: 1 }], { duration: 460, easing: "cubic-bezier(.2,.75,.25,1)" });
    }
    const cover = setTimeout(() => onHide(true), calm ? 0 : 520);
    find(".spine").focus({ preventScroll: true });
    return { close, destroy, turn: (dir) => flip(dir > 0 ? after() : before()) };
  }

  return { BOOKS, pageOf, pageHtml, open };
});
