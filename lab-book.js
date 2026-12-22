(function (root, factory) {
  "use strict";
  const node = typeof module === "object" && module.exports;
  const api = factory(node ? require("./lab-numbers.js") : root.CrypLabNumbers);
  if (node) module.exports = api;
  else root.CrypLabBook = api;
})(typeof self !== "undefined" ? self : this, function (N) {
  "use strict";

  /*
   * "Посібник лаборанта": 25 pages that turn around the rings. The texts are approved by the owner (docs/lab/DESIGN.md,
   * section 5); every number of the game comes from lab-numbers.js, so a new price changes the book by itself.
   * lab.js opens it: CrypLabBook.open(place, { page, intro, onIntro, onTurn, onHide, onClose }); `intro`: the switch of the entry animation. `onHide(true)`: nothing under the book is seen.
   */
  const { CHIP_IDS, RAW, MACHINES, PRICES, CHIPS, CHIP_NAMES, RAW_NAMES } = N;
  const num = (value) => value.toLocaleString("uk-UA");
  const uah = (value) => `${num(value)}\u00a0₴`;
  const percent = (rate) => `${num(N.round(rate * 100, 1))}\u00a0%`;
  const PART_NAMES = { mem: "Пам’ять", cool: "Охолодження", power: "Живлення", board: "Плата", firm: "Прошивка" };

  // The ideal, the plain and any other card, counted by the formulas of the game. `all`: quality of the five parts, 0-1.
  const card = (chip, ...all) => N.cardStats(chip, all.map((part) => part * N.Q_MAX));
  const plain = [0, 0, 0, 0, 0], ideal = [1, 1, 1, 1, 1];
  const partsPrice = MACHINES.reduce((total, part) => total + RAW.reduce((sum, item) => sum + (N.RECIPES[part][item] / 1000) * PRICES.raw[item], 0), 0);
  const places = PRICES.servers.length * 2 * N.SLOTS_PER_COLUMN;
  const hours = (parts) => { const { repairFrom, repairTo } = card("cryp", ...parts); return `від ${repairFrom} до ${repairTo} годин`; };

  // ---- Pieces of a page ----
  const b = (value) => `<strong>${value}</strong>`;
  const p = (value, style = "") => `<p${style}>${value}</p>`;
  const note = (value) => `<p class="note">${value}</p>`;
  const dots = (...items) => `<ul>${items.map((item) => `<li><i></i><span>${item}</span></li>`).join("")}</ul>`;
  const picture = (name, k, label = "", at = "") => `<span class="pic" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'} style="${N.spriteStyle(name, k)}${at}"></span>`;
  const badge = (value, at = "") => `<b class="badge"${at ? ` aria-hidden="true" style="${at}"` : ""}>${value}</b>`;
  // A framed picture on squared paper: it stands on the bottom line unless `top` is given.
  const view = (height, name, left, { top = null, bottom = 6, label, over = "" }) => `<div class="view" style="height:${height}px">${picture(name, 2, label, `;position:absolute;left:${left}px;${top === null ? `bottom:${bottom}` : `top:${top}`}px`)}${over}</div>`;
  const cells = (tag, items) => items.map((item) => `<span role="${tag}">${item}</span>`).join("");
  const table = (kind, head, rows, striped = true) => `<div role="table" class="table ${kind} ${striped ? "striped" : ""}"><div role="row" class="head">${cells("columnheader", head)}</div>${rows.map((row) => `<div role="row">${cells("cell", row)}</div>`).join("")}</div>`;
  const page = (tone, section, title, ...body) => ({ tone, section, title, body: body.join("") });

  // A machine: where its three secret places are, what the part gives from 0 to 100 %.
  // `spots`: [text, badge x, badge y, line end x, line end y].
  function machine(id, tone, { height, left, top, spots, gives, from, to, more }) {
    const lines = spots.map(([, x, y, toX, toY]) => `<path d="M${x + 13} ${y + 13}L${toX} ${toY}"/><rect x="${toX - 3}" y="${toY - 3}" width="6" height="6"/>`).join("");
    const over = `<svg aria-hidden="true">${lines}</svg>${spots.map(([, x, y], i) => badge(i + 1, `left:${x}px;top:${y}px`)).join("")}`;
    return page(tone + " tight", "Станки", PART_NAMES[id], view(height, id, left, { top, label: PART_NAMES[id], over }),
      `<div class="spots">${spots.map(([name], i) => `<span>${b(i + 1)}&nbsp; ${name}</span>`).join("")}</div>`, `<p class="gives">${gives}</p>`,
      `<div class="scale"><div aria-hidden="true">${"<i></i>".repeat(10)}</div><span>${b("0 %")}<br>${from}</span><span>${b("100 %")}<br>${to}</span></div>`, p(more));
  }

  const CONTENTS = [["Перші кроки", 2], ["Будівля і ліфт", 3], ["Сировина і рецепти", 4], ["Чипи", 6], ["Станки й деталі", 7], ["Як покращити деталь", 13], ["Стіл збирання і рейтинг", 15], ["Сервери", 17], ["Ремонт і переплавка", 18], ["Світло і рахунки", 19], ["Сховище і перекази", 21], ["Що ще буде", 24]];
  const COVER = [["p_chip", 58, 198], ["p_mem", 146, 192], ["p_cool", 262, 196], ["p_power", 60, 392], ["p_board", 150, 398], ["p_firm", 252, 394]];
  const step = (n, name, k, title, more) => `<li>${badge(n)}<span>${picture(name, k)}</span><span>${b(title)}<br>${more}</span></li>`;
  const floor = (n, title, more, color = "") => `<li>${`<b class="badge"${color ? ` style="background:${color}"` : ""}>${n}</b>`}<span>${b(title)}<br>${more}</span></li>`;
  const chipCard = (chip) => {
    const { min, max, per } = CHIPS[chip];
    return `<div class="chip">${picture("ch_" + chip, 2)}<span>${b(CHIP_NAMES[chip])} · ${uah(PRICES.chips[chip])}<br><small>від ${num(min)} до ${num(max)} ${CHIP_NAMES[chip]} за ${per === "h" ? "годину" : "секунду"}</small></span></div>`;
  };
  const slider = (name, left, color) => `<div><span>${name}</span><i><u style="left:${left}%;background:${color}"></u></i></div>`;
  const EXAMPLE = [80, 90, 50, 40, 40];
  const example = EXAMPLE.reduce((total, value) => total + value, 0);
  const soon = (n, title, more, color) => `<div class="soon"><b class="badge" style="background:${color}">${n}</b><span>${b(title)}<br>${more}</span></div>`;

  const PAGES = [
    null, // the cover
    null, // the contents
    page("pink", "Початок", "Перші кроки", p("Від сировини до першої карти. П’ять кроків:"),
      `<ol>${step(1, "cu", 2, "Купи сировину й чип", "у Магазині")}${step(2, "p_mem", 2, "Зроби 5 деталей", "кожну на своєму станку")}${step(3, "firm", 1, "Покращ деталі", "можна пропустити, але карта буде слабша")}${step(4, "card", 1, "Збери карту", "на столі збирання")}${step(5, "server", 1, "Постав на сервер", "і карта почне майнити")}</ol>`,
      p("Намайнені монети самі йдуть у Сховище.")),
    page("pink", "Початок", "Будівля і ліфт",
      `<div class="lift"><div class="paper">${picture("lift", 3, "Ліфт")}</div><ul>${floor(5, "Ринок монет", "скоро")}${floor(4, "Аукціон", "скоро")}${floor(3, "Дизайн", "скоро")}${floor(2, "Поле", "сервери з картами", "#0B6388")}${floor(1, "Майстерня", "станки, стіл, склад", "#5A3FC0")}${floor("П", "Підвал", "Сховище, Щитова, Фонд", "#8A4B00")}</ul></div>`,
      dots(b("Гортай убік") + ", щоб побачити всю будівлю.", b("Тягни жовтий ліфт") + " угору чи вниз, щоб змінити поверх.", b("Смужка внизу") + " екрана показує, де ти. Зелений квадрат: деталь готова. Жовтий: станок працює.")),

    page("brown", "Сировина", "Чотири матеріали", p("Кожну деталь станок робить із цих матеріалів:"),
      `<div class="raw">${RAW.map((item) => `<div class="paper">${picture(item, 2)}<span>${b(RAW_NAMES[item])}<br>${uah(PRICES.raw[item])} за кг</span></div>`).join("")}</div>`,
      dots("Купуєш кілограмами, а станок бере грами. Залишок лежить на складі.", "Усе для лабораторії купується зі звичайного банку.", "Покращення деталей сировини не бере.")),
    page("brown", "Сировина", "Рецепти деталей", p("Скільки грамів іде на одну деталь:"),
      table("recipes", ["Деталь", "Мідь", "Алюм.", "Пласт.", "Кремн."], MACHINES.map((part) => [`<span>${picture("p_" + part, 1)}</span>${part === "cool" ? "Охолодж." : PART_NAMES[part]}`, ...RAW.map((item) => N.RECIPES[part][item] || "—")])
        .concat([["Разом", ...RAW.map((item) => MACHINES.reduce((total, part) => total + N.RECIPES[part][item], 0))]])),
      note(`Сировина на 5 деталей коштує приблизно ${b(uah(partsPrice))}. Чип купується окремо.`), p(`Не потрібна деталь? Мультистанок переплавить її й поверне ${percent(N.MELT_RETURN)} матеріалів.`)),
    page("brown", "Сировина", "Чипи", p("Чип вирішує, яку монету майнить карта і з якої швидкості вона починає."), CHIP_IDS.map(chipCard).join(""),
      dots("Чипи лише купують у Магазині, станка для них немає.", "Чип не можна вийняти з готової карти.", "Перше число: проста пам’ять, 0 %. Друге: ідеальна, 100 %, із таким самим охолодженням.")),

    page("violet", "Станки", "Як працює станок", view(160, "board", 71, { label: "Станок" }),
      dots(`${b("Виготовити.")} Із сировини виходить проста деталь, 0 %. На першому рівні це ${N.FULL_MINUTES[0]} хв.`, b("Покращити.") + " Проста деталь стає сильнішою. Зробити це можна лише раз.", b("Одна робота за раз.") + " Запущену роботу не можна скасувати.", b("«Готово»") + " на табличці: натисни «Забрати», і деталь піде на склад."),
      note("Усі 5 станків входять у ціну лабораторії. Світла вони не споживають.")),
    machine("mem", "pink", { height: 184, left: 69, top: 8, spots: [["Прес: «Тиск преса»", 8, 8, 149, 64], ["Плати: «Синхронізація шин»", 264, 140, 197, 100], ["Пульт: «Частота калібрування»", 8, 140, 103, 56]],
      gives: "Швидкість майнінгу", from: "як найслабша карта з Магазину", to: "удвічі швидше за найкращу", more: `Чим сильніша пам’ять, тим більше світла бере карта: до +${percent(card("cryp", 1, 0, 0, 0, 0).kw / card("cryp", ...plain).kw - 1)}. І їй потрібне добре охолодження.` }),
    machine("cool", "blue", { height: 184, left: 69, top: 12, spots: [["Бак: «В’язкість пасти»", 264, 112, 201, 112], ["Вентилятор: «Кут лопатей»", 8, 8, 125, 88], ["Ребра: «Щільність радіатора»", 264, 8, 201, 52]],
      gives: "Дає пам’яті працювати на повну", from: "пам’ять не дає приросту", to: "пам’ять працює вся", more: "Пам’ять 80 % з охолодженням 50 % працює як 50 %. На карті з’явиться значок «Тротлінг», а світло вона бере, як і раніше." }),
    machine("power", "brown", { height: 184, left: 71, top: 9, spots: [["Котушка: «Напруга пайки»", 8, 70, 99, 89], ["Розряд: «Фаза струму»", 264, 8, 163, 27], ["Екран: «Пульсація струму»", 264, 140, 155, 141]],
      gives: "Менший рахунок за світло", from: "звичайне споживання", to: "удвічі менше світла", more: "Найбільше допомагає картам Bitc: вони споживають найбільше." }),
    machine("board", "green", { height: 176, left: 71, top: 10, spots: [["Лазер: «Товщина шару»", 8, 8, 103, 50], ["Камера: «Температура печі»", 264, 74, 175, 70], ["Заготовка: «Кількість шарів»", 8, 130, 123, 94]],
      gives: "Скільки карта пропрацює до ремонту", from: hours(plain), to: hours(ideal), more: "Точний час щоразу випадковий. Зношена карта зупиняється, але її можна відремонтувати." }),
    machine("firm", "violet", { height: 176, left: 65, top: 12, spots: [["Екран: «Глибина компіляції»", 8, 8, 137, 44], ["Гніздо чипа: «Ключ шифрування»", 8, 128, 149, 126], ["Графік: «Рівень оптимізації»", 264, 8, 213, 60]],
      gives: "Скільки карта майнить без тебе", from: `${card("cryp", ...plain).offlineMin} хвилина`, to: `${card("cryp", ...ideal).offlineMin} хвилин`, more: "Відлік починається, щойно ти виходиш із гри." }),
    page("violet", "Станки", "Як покращити деталь", `<div class="paper sliders">${slider("Час", 78, "#4ADE80")}${slider("Секрет 1", 30, "#FF4FA8")}${slider("Секрет 2", 62, "#3FE0FF")}${slider("Секрет 3", 14, "#FBBF24")}</div>`,
      dots(`Кожен із 4 повзунків дає до ${b("25 %")} вдалості.`, b("Час") + " чесний: довша робота дає більше.", b("Три секретні") + " мають приховане правильне місце. Чим ближче повзунок, тим краще.",
        "Правильні місця в кожного гравця свої, і для кожної деталі теж. Вони ніколи не змінюються: знайдене один раз працює завжди.", "Вдалість деталі лишається назавжди. Щоб спробувати ще, зроби нову деталь.", `Станок пам’ятає ${N.TRIES_KEPT} останніх спроб, але лише на цьому пристрої.`)),
    page("violet", "Станки", "Рівні станка", p("Рівень пришвидшує і виготовлення, і покращення:"),
      table("levels", ["Рівень", "Повний час", "Ціна"], N.FULL_MINUTES.map((time, i) => [i + 1, `${time} хв`, i ? uah(PRICES.levels[i]) : "у ціні лабораторії"])),
      dots("Рівень піднімається миттєво.", "На вдалість деталі рівень не впливає: сильна деталь виходить і на першому.", "Кожен станок покращується окремо.", "Найменше значення повзунка «Час» — десята частина повного часу.")),

    page("blue", "Карта", "Стіл збирання", view(150, "table", 67, { label: "Стіл збирання" }), `<div class="six">${["chip", ...MACHINES].map((part) => `<div>${picture("p_" + part, 1)}<span>${part === "chip" ? "Чип" : PART_NAMES[part]}</span></div>`).join("")}</div>`,
      dots("Потрібні всі 6 деталей. Прості, на 0 %, теж підходять.", "Перед збиранням видно рейтинг, швидкість, кВт, автономність і чи буде тротлінг.", `Збирання миттєве, але ${b("розібрати карту не можна")}.`, "Готова карта йде на склад, звідти на сервер.")),
    page("blue", "Карта", "Рейтинг карти", view(132, "card", 48, { bottom: 10, label: "Готова карта" }), p("Рейтинг — це середня вдалість п’яти деталей. Чип не рахується. Приклад:"),
      `<div class="bars">${MACHINES.map((part, i) => `<div><span>${PART_NAMES[part]}</span><i><u style="width:${EXAMPLE[i]}%;background:${["#FF4FA8", "#1C9DC4", "#D98A00", "#2F9E6E", "#7A5BE0"][i]}"></u></i><span>${EXAMPLE[i]}</span></div>`).join("")}</div>`,
      note(`${EXAMPLE.join(" + ")} = ${example} із 500. Рейтинг карти ${b(`${example / 5} %`)}.`), p("Рейтинг 100 % має карта, у якої всі п’ять деталей ідеальні.")),
    page("blue", "Карта", "Сервери", view(196, "server", 53, { label: "Сервер" }),
      table("servers", ["Сервер", `${N.SLOTS_PER_COLUMN} слоти`, `ще ${N.SLOTS_PER_COLUMN} слоти`], PRICES.servers.map((price, i) => [i + 1, price ? uah(price) : "у ціні", uah(PRICES.columns[i])])),
      dots(`Новий сервер має один стовпчик на ${N.SLOTS_PER_COLUMN} карти. Другий стовпчик купується окремо.`, `Усього поміщається ${places} карт.`, "Сюди стають лише карти, зібрані в лабораторії.")),
    page("blue", "Карта", "Ремонт і переплавка", view(172, "multi", 60, { label: "Мультистанок" }), p(`${b("Мультистанок")} купується окремо, ${uah(PRICES.multi)}. Одна робота за раз.`),
      dots(`${b("Ремонт.")} Зношену карту зніми з сервера. Потрібно ${N.REPAIR_COST.cu} г міді, ${N.REPAIR_COST.pl} г пластику і ${N.REPAIR_COST.si} г кремнію. Карта знову як нова, рейтинг не змінюється.`, `${b("Переплавка.")} Непотрібна деталь повертає ${percent(N.MELT_RETURN)} матеріалів.`),
      table("multi", ["Рівень", ...N.REPAIR_MINUTES.map((_, i) => i + 1)], [["Ремонт, хв", ...N.REPAIR_MINUTES], ["Переплавка, хв", ...N.MELT_MINUTES]], false), p("Рівні коштують стільки ж, як у станків.")),

    page("brown", "Світло і банк", "Скільки світла бере карта", p(`1 кВт·год коштує ${b(uah(N.LIGHT_PRICE))}. Споживання карти в кВт:`),
      table("light", ["Чип", "усе 0&nbsp;%", "лише пам’ять 100&nbsp;%", "лише живлення 100&nbsp;%", "усе 100&nbsp;%"], CHIP_IDS.map((chip) => [CHIP_NAMES[chip], ...[plain, [1, 0, 0, 0, 0], [0, 0, 1, 0, 0], ideal].map((parts) => num(card(chip, ...parts).kw))])),
      note(`Приклад: проста карта Bitc бере ${num(CHIPS.bitc.kw)} кВт. За годину це ${num(CHIPS.bitc.kw)} × ${N.LIGHT_PRICE} = ${b(uah(CHIPS.bitc.kw * N.LIGHT_PRICE))}.`),
      dots("Платять усі карти лабораторії, навіть CRYP.", "Пам’ять збільшує споживання, живлення зменшує.", "Зношена карта й карта на ремонті світла не беруть.", "Рахунок лабораторії окремий від рахунку ферми.")),
    page("brown", "Світло і банк", "Щитова", view(188, "meter", 73, { label: "Щитова" }),
      dots("Рахунок приходить щогодини. На оплату є час до наступного рахунку.", `Несплачений рахунок стає ${b("боргом")}. Поки є борг, усі сервери стоять, а за перекази зі Сховища береться комісія ${percent(N.DEBT_FEE_RATE)}.`, "Борг можна гасити частинами.", b("Автооплата") + " спершу вимкнена. Вона бере ₴ лише зі Сховища. Якщо їх не вистачить, решта стане боргом.")),
    page("brown", "Світло і банк", "Сховище", view(196, "vault", 23, { label: "Сховище" }), p("Це банк лабораторії, окремий від звичайного."),
      dots("Намайнені монети самі йдуть у гаманці Сховища. Усі гаманці відкриті одразу.", "₴ у Сховищі потрібні, щоб платити за світло.", "Станки, сервери й сировину купуєш зі звичайного банку.", "У Подіумі лабораторія та її Сховище поки не рахуються.")),
    page("brown", "Світло і банк", "Перекази між банками", p(b("У Сховище") + " зі звичайного банку, щоб платити за світло:"),
      table("fees", ["₴ за добу", "Комісія"], [[`до ${num(N.TOP_UP_FREE)}`, "немає"], [`понад ${num(N.TOP_UP_FREE)}`, `${percent(N.TOP_UP_FEE_RATE)} із перевищення`]]), p(b("Зі Сховища") + " у свій звичайний банк:", ' class="low"'),
      dots("Можна забрати CRYP, Blue, Bitc і ₴.", `Без лімітів і без комісії, якщо немає боргу. Під час боргу комісія ${percent(N.DEBT_FEE_RATE)}.`, "Якщо у твоєму звичайному банку немає картки цієї валюти, переказ не пройде. Гроші лишаться у Сховищі.")),
    page("brown", "Світло і банк", "Фонд", view(190, "fund", 101, { bottom: 7, label: "Фонд" }), p(`Щоразу, коли ти платиш за світло лабораторії, ${b(percent(N.FUND_RATE))} цієї суми повертається у твій Фонд.`),
      dots("Поки що Фонд лише накопичується, зняти гроші не можна.", "Він знадобиться, коли з’являться власні монети гравців.")),

    page("green", "Далі", "Що ще буде", p("Три верхні поверхи вже стоять, але світла там поки немає:"), soon(3, "Дизайн", "Власний вигляд твоїх карт.", "#5A3FC0"), soon(4, "Аукціон", "Продаж зібраних карт іншим гравцям.", "#8A4B00"), soon(5, "Ринок монет", "Торгівля монетами, які створять гравці.", "#B3206F"),
      dots("Поверх засвітиться, коли вийде його система. Доплачувати за нього не треба.", "Непотрібні карти поки зберігай на складі."))
  ];

  function pageHtml(n) {
    if (n === 0) {
      return `<div class="cover"><h1>ПОСІБНИК<br>ЛАБОРАНТА</h1>${picture("card", 2, "Відеокарта, зібрана в лабораторії", ";position:absolute;left:92px;top:262px")}${COVER.map(([name, x, y]) => picture(name, 2, "", `;position:absolute;left:${x}px;top:${y}px`)).join("")}<p>Як працює лабораторія:<br>від сировини до монет</p><p class="hint">Гортай пальцем →</p></div>`;
    }
    if (n === 1) return `<div class="text contents"><h2>Зміст</h2>${CONTENTS.map(([name, to]) => `<button type="button" data-page="${to}"><span>${name}</span><span>${to}</span></button>`).join("")}</div>`;
    const { tone, section, title, body } = PAGES[n];
    return `<div class="text ${tone}"><div class="top"><span>${section}</span><span>${n}</span></div><h2>${title}</h2><div class="body">${body}</div></div>`;
  }

  // ---- The book itself ----
  const COUNT = PAGES.length;
  const arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  function open(place, { page: start = 0, calm = false, intro = true, onIntro = () => {}, onTurn = () => {}, onHide = () => {}, onClose }) {
    let n = Math.max(0, Math.min(COUNT - 1, Math.round(start) || 0));
    let frame = 0, turning = false, drag = null, moved = false, closing = false;
    place.innerHTML = `<div class="lab-book" role="dialog" aria-modal="true" aria-label="Посібник лаборанта"><i class="veil"></i><div class="hold"><div class="bk"><i class="cover-back"></i><i class="edges"></i><div class="stage">${PAGES.map((_, i) => `<article class="${i ? "" : "first"}">${pageHtml(i)}<i class="dark"></i></article>`).join("")}<i class="shade"></i><div class="rings" aria-hidden="true">${"<i></i>".repeat(9)}</div></div>`
      + `<button type="button" class="intro" data-book="intro" aria-pressed="${intro}"><span>Анімація входу</span><i aria-hidden="true"></i></button>`
      + `<button type="button" class="close" data-book="close" aria-label="Закрити посібник">${arrow("M6 6l12 12M18 6L6 18")}</button><div class="nav"><button type="button" data-book="prev" aria-label="Попередня сторінка">${arrow("M15 5l-7 7 7 7")}</button><button type="button" data-page="1"></button><button type="button" data-book="next" aria-label="Наступна сторінка">${arrow("M9 5l7 7-7 7")}</button></div></div></div></div>`;
    const root = place.firstElementChild;
    const find = (name) => root.querySelector(name);
    const [stage, shade, book, veil, label, prev, next] = [".stage", ".shade", ".bk", ".veil", ".nav [data-page]", "[data-book=prev]", "[data-book=next]"].map(find);
    const leaves = [...root.querySelectorAll("article")];
    const darkness = leaves.map((leaf) => leaf.lastElementChild);

    // Drawn for 390 x 844. A narrow screen scales it, a short one gets shorter pages that scroll.
    function fit() {
      const { width, height } = root.getBoundingClientRect();
      const k = Math.min(width / 390, Math.max(1, height / 844)) || 1;
      root.style.setProperty("--k", k);
      root.style.setProperty("--h", `${Math.min(844, height / k)}px`);
      root.style.setProperty("--fit", Math.min(1, (height / k - 138) / 706));
    }
    const watcher = new ResizeObserver(fit);

    // One leaf turns around the rings: t = 0 lies flat, 1 is fully turned over.
    function pose(leaf, under, t) {
      leaves[under].style.cssText = "visibility:visible;z-index:1;will-change:transform";
      shade.style.opacity = 0.55 * (1 - t);
      leaves[leaf].style.cssText = `visibility:visible;z-index:3;will-change:transform;transform:rotateY(${-t * 100}deg)`;
      darkness[leaf].style.opacity = 0.42 * Math.sin((Math.min(1, t) * Math.PI) / 2);
    }
    // The open page and its neighbours stay drawn on their own layers, so a turn never shows holes.
    function settle(to) {
      const changed = to !== n;
      n = to;
      turning = false;
      shade.style.opacity = 0;
      leaves.forEach((leaf, i) => {
        leaf.style.cssText = i === n ? "visibility:visible;z-index:1;will-change:transform" : Math.abs(i - n) < 2 ? "will-change:transform" : "";
        leaf.inert = i !== n;
        darkness[i].style.opacity = 0;
        if (i !== n) leaf.scrollTop = 0;
      });
      label.textContent = n ? `Зміст · ${n} із ${COUNT - 1}` : "Відкрити зміст";
      prev.disabled = n === 0;
      next.disabled = n === COUNT - 1;
      if (changed) onTurn(n);
    }
    function run(leaf, under, from, to, end) {
      const time = 120 + 380 * Math.abs(to - from), began = performance.now();
      turning = true;
      const tick = (now) => {
        const k = Math.max(0, Math.min(1, (now - began) / time));
        pose(leaf, under, from + (to - from) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2));
        if (k < 1) frame = requestAnimationFrame(tick); else settle(end);
      };
      frame = requestAnimationFrame(tick);
    }
    function flip(to) {
      if (turning || closing || to === n || to < 0 || to >= COUNT) return;
      if (calm) settle(to);
      else if (to > n) run(n, to, 0, 1, to);
      else run(to, n, 1, 0, to);
    }
    function close() {
      if (closing) return;
      closing = true;
      clearTimeout(cover);
      onHide(false);
      if (calm) { end(); return; }
      veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-in", fill: "forwards" });
      book.animate([{ transform: "none", opacity: 1 }, { transform: "scale(.12) rotate(-6deg)", opacity: 0 }], { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = end;
    }
    function end() { destroy(); onClose(); }
    function destroy() {
      clearTimeout(cover);
      cancelAnimationFrame(frame);
      watcher.disconnect();
      root.remove();
    }

    // A finger drags the leaf sideways; up and down it scrolls a page that does not fit.
    stage.addEventListener("pointerdown", (event) => {
      moved = false;
      if (!turning && !closing) drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dir: 0, t: 0 };
    });
    stage.addEventListener("pointermove", (event) => {
      if (!drag || drag.id !== event.pointerId || turning) return;
      const shift = event.clientX - drag.x;
      if (!drag.dir) {
        if (Math.abs(shift) < 8 || Math.abs(shift) < Math.abs(event.clientY - drag.y)) return;
        const dir = shift < 0 ? 1 : -1;
        if (n + dir < 0 || n + dir >= COUNT) return;
        drag.dir = dir;
        moved = true;
        stage.setPointerCapture(event.pointerId);
      }
      drag.t = Math.max(0, Math.min(1, (-shift * drag.dir) / 300));
      if (calm) return;
      if (drag.dir > 0) pose(n, n + 1, drag.t); else pose(n - 1, n, 1 - drag.t);
    });
    const drop = (event) => {
      if (!drag || drag.id !== event.pointerId) return;
      const { dir, t } = drag;
      drag = null;
      if (!dir) return;
      const to = t > 0.16 ? n + dir : n;
      if (calm) settle(to);
      else if (dir > 0) run(n, n + 1, t, to === n ? 0 : 1, to);
      else run(n - 1, n, 1 - t, to === n ? 1 : 0, to);
    };
    stage.addEventListener("pointerup", drop);
    stage.addEventListener("pointercancel", drop);
    root.addEventListener("click", (event) => {
      event.stopPropagation(); // the laboratory under the book has its own buttons
      const target = event.target.closest("button");
      if (!target || (moved && stage.contains(target))) return;
      if (target.dataset.page) flip(Number(target.dataset.page));
      else if (target.dataset.book === "close") close();
      else if (target.dataset.book === "intro") {
        intro = !intro;
        target.setAttribute("aria-pressed", String(intro));
        onIntro(intro);
      }
      else flip(n + (target.dataset.book === "next" ? 1 : -1));
    });

    fit();
    watcher.observe(root);
    settle(n);
    if (!calm) {
      veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" });
      book.animate([{ transform: "scale(.12) rotate(-6deg)", opacity: 0 }, { transform: "scale(.7) rotate(-2deg)", opacity: 1, offset: 0.55 }, { transform: "none", opacity: 1 }], { duration: 460, easing: "cubic-bezier(.2,.75,.25,1)" });
    }
    const cover = setTimeout(() => onHide(true), calm ? 0 : 520);
    find(".close").focus({ preventScroll: true });
    return { close, destroy, turn: (dir) => flip(n + dir) };
  }

  return { COUNT, CONTENTS, PAGES, pageHtml, open };
});
