(function (root, factory) {
  "use strict";
  const node = typeof module === "object" && module.exports;
  const api = factory(node ? require("./lab-numbers.js") : root.CrypLabNumbers);
  if (node) module.exports = api;
  else root.CrypLabBook = api;
})(typeof self !== "undefined" ? self : this, function (N) {
  "use strict";

  /*
   * A trial look of the guide: an old field journal (leather, parchment, ink). Three pages of "Знайомство", two of "Довідник".
   * The shelf and the turning of the pages are the same as in the pixel version (branch claude/lab-two-books).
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

  const ink = (name, label, kind = "") => `<img class="ink ${kind}" src="art/ink-${name}.webp" alt="${label}" draggable="false">`;
  const keep = (value, tilt = "") => `<div class="keep ${tilt}"><b>Запам’ятай</b><p>${value}</p></div>`;
  const START = [
    { id: "cover", title: "Знайомство" },
    { tone: "a", title: "Навіщо лабораторія", more: "mem", body: ink("card", "Ескіз відеокарти: удвічі швидша")
      + p(`На Фермі працюють карти з Магазину. Тут ти збираєш ${b("власні")}. Найкраща з них майнить удвічі швидше за найкращу карту з Магазину і ще до години працює, коли ти вийшов із гри. Натомість лабораторія бере світло, і за нього треба платити.`)
      + keep("Що кращі деталі, то краща карта.") },
    { tone: "b", title: "Увесь шлях", more: "recipes", body: ink("map", "Карта: твій банк, Магазин, Майстерня, Сервери, Сховище і знову твій банк. Світло для серверів оплачує Сховище.", "map")
      + p(`Купи сировину, зроби деталі, збери карту й постав на сервер. Монети самі прийдуть у ${b("Сховище")}.`)
      + keep("Тримай у Сховищі трохи ₴ на світло.", "left") },
    { tone: "a", title: "Як покращити деталь", more: "mem", body: ink("flask", "Колба, у яку вливають чотири складники: час і три таємні. Рівень показує вдалість від 0 до 100 %")
      + p(`Чотири повзунки, як чотири складники. ${b("Довший час")} завжди кращий. В інших трьох є таємне правильне місце: воно лише твоє і не змінюється.`)
      + keep("Одна деталь — одна спроба. Рухай по одному повзунку.") }
  ];
  const GUIDE = [
    { id: "cover", title: "Довідник" },
    { id: "recipes", tone: "b", section: "Сировина", title: "Рецепти деталей", body: ink("goods", "Мідь, алюміній, пластик, кремній")
      + table("recipes", ["грами", ...["мідь", "алюм.", "пласт.", "кремн."]], MACHINES.map((part) => [PART_NAMES[part], ...RAW.map((item) => N.RECIPES[part][item] || "—")]).concat([["Разом", ...RAW.map((item) => MACHINES.reduce((total, part) => total + N.RECIPES[part][item], 0))]]))
      + p(`Сировина на п’ять деталей: ${b(uah(partsPrice))}.`) + keep("Чипи купують готовими, у Магазині.", "left") },
    { id: "mem", tone: "a leafed", section: "Деталі", title: "Пам’ять", body: ink("press", "Ескіз станка з трьома позначками", "press")
      + `<p class="marks"><span><b>1</b> Тиск преса</span> <span><b>2</b> Синхронізація шин</span> <span><b>3</b> Частота калібрування</span></p>` + `<h3>Bitc за годину</h3>` + ink("graph", `Графік: від ${num(CHIPS.bitc.min)} Bitc при 0 % до ${num(CHIPS.bitc.max)} Bitc при 100 %`)
      + p(`Сильна пам’ять бере більше світла, до +${percent(card("cryp", 1, 0, 0, 0, 0).kw / card("cryp", ...plain).kw - 1)}, і потребує такого самого охолодження.`) }
  ];

  const BOOKS = { start: { name: "Знайомство", about: "Як працює лабораторія. Прочитай першою.", pages: START }, guide: { name: "Довідник", about: "Усі числа: рецепти, ціни, графіки.", pages: GUIDE } };
  const pageOf = (id) => Math.max(1, GUIDE.findIndex((page) => page.id === id));

  // The covers are simple for now: the owner chooses their look separately.
  const coverHtml = (book) => `<img class="flat" src="art/cover-${book}.webp" alt="${BOOKS[book].name}" draggable="false">`;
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
    let frame = 0, turning = false, drag = null, moved = false, closing = false;
    const fresh = !pages.start && !pages.guide;
    const spine = (id) => `<button type="button" class="spine" data-go="${id}"><img src="art/book-${id}.webp" alt="${BOOKS[id].name}" draggable="false">${id === "start" && fresh ? '<em>Почни тут</em>' : ""}<span>${BOOKS[id].about}</span></button>`;
    place.innerHTML = `<div class="lab-book" role="dialog" aria-modal="true" aria-label="Посібник лаборанта"><i class="veil"></i><div class="hold"><div class="fly"><div class="shelf"><h1>Посібник лаборанта</h1><div>${spine("start")}${spine("guide")}</div></div>`
      + `<div class="bk" hidden><i class="cover-back"></i><i class="edges"></i><div class="stage"><div class="leaves"></div><i class="shade"></i><i class="more-below" aria-hidden="true">${arrow("M6 9l6 6 6-6")}</i><div class="rings" aria-hidden="true">${"<i></i>".repeat(9)}</div></div>`
      + `<button type="button" class="books" data-book="shelf">${arrow("M15 5l-7 7 7 7")}Книги</button><div class="nav"><button type="button" data-book="prev" aria-label="Попередня сторінка">${arrow("M15 5l-7 7 7 7")}</button><button type="button" data-go="guide:contents"></button><div class="progress"><span></span><i><u></u></i></div><button type="button" data-book="next" aria-label="Наступна сторінка">${arrow("M9 5l7 7-7 7")}</button></div></div>`
      + `<button type="button" class="close" data-book="close" aria-label="Закрити посібник">${arrow("M6 6l12 12M18 6L6 18")}</button></div></div></div>`;
    const root = place.firstElementChild;
    const find = (name) => root.querySelector(name);
    const [stage, sheets, shade, below, bk, shelf, veil, label, progress, prev, next] = [".stage", ".leaves", ".shade", ".more-below", ".bk", ".shelf", ".veil", ".nav [data-go]", ".progress", "[data-book=prev]", "[data-book=next]"].map(find);

    // Drawn for 390 x 844. A narrow screen scales it, a short one gets shorter pages: the pictures shrink, the text stays.
    function fit() {
      const { width, height } = root.getBoundingClientRect();
      const k = Math.min(width / 390, Math.max(1, height / 844)) || 1;
      root.style.setProperty("--k", k);
      root.style.setProperty("--h", `${Math.min(844, height / k)}px`);
      hint();
    }
    const watcher = new ResizeObserver(fit);
    // A page that is still too long says so: an arrow at the bottom until the end is reached.
    function hint() {
      const leaf = leaves[n];
      below.classList.toggle("on", Boolean(leaf) && !turning && leaf.scrollHeight - leaf.clientHeight - leaf.scrollTop > 6);
    }

    // One leaf turns around the rings: t = 0 lies flat, 1 is fully turned over.
    function pose(leaf, under, t) {
      leaves[under].style.cssText = "visibility:visible;z-index:1;will-change:transform";
      shade.style.opacity = 0.55 * (1 - t);
      leaves[leaf].style.cssText = `visibility:visible;z-index:3;will-change:transform;transform:rotateY(${-t * 100}deg)`;
      darkness[leaf].style.opacity = 0.42 * Math.sin((Math.min(1, t) * Math.PI) / 2);
    }
    // The open page and its neighbours stay drawn on their own layers, so a turn never shows holes.
    function settle(to) {
      n = to;
      turning = false;
      shade.style.opacity = 0;
      leaves.forEach((leaf, i) => {
        leaf.style.cssText = i === n ? "visibility:visible;z-index:1;will-change:transform" : Math.abs(i - n) < 2 ? "will-change:transform" : "";
        leaf.inert = i !== n;
        darkness[i].style.opacity = 0;
        if (i !== n) leaf.scrollTop = 0;
      });
      label.textContent = `Зміст · ${n} із ${count - 1}`;
      progress.firstElementChild.textContent = n ? `${n} із ${count - 1}` : BOOKS[book].name;
      progress.querySelector("u").style.width = `${n / (count - 1) * 100}%`;
      prev.disabled = n === 0;
      next.disabled = n === count - 1;
      hint();
      onTurn(book, n);
    }
    function run(leaf, under, from, to, end) {
      const time = 120 + 380 * Math.abs(to - from), began = performance.now();
      turning = true;
      hint();
      const tick = (now) => {
        const k = Math.max(0, Math.min(1, (now - began) / time));
        pose(leaf, under, from + (to - from) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2));
        if (k < 1) frame = requestAnimationFrame(tick); else settle(end);
      };
      frame = requestAnimationFrame(tick);
    }
    function flip(to) {
      if (!book || turning || closing || to === n || to < 0 || to >= count) return;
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
      sheets.innerHTML = BOOKS[id].pages.map((_, i) => `<article class="${i ? "" : "first"}">${pageHtml(id, i)}<i class="dark"></i></article>`).join("");
      leaves = [...sheets.children];
      darkness = leaves.map((leaf) => leaf.lastElementChild);
      leaves.forEach((leaf) => leaf.addEventListener("scroll", hint, { passive: true }));
      shelf.hidden = true;
      bk.hidden = false;
      bk.dataset.open = id;
      settle(first && !calm ? 0 : Math.max(1, Math.min(count - 1, Math.round(page ?? pages[id]) || 1)));
      if (calm) return;
      bk.animate([{ transform: "scale(.7)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, easing: "cubic-bezier(.2,.75,.25,1)" });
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
        if (n + dir < 0 || n + dir >= count) return;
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
      event.stopPropagation(); // the laboratory under the books has its own buttons
      const target = event.target.closest("button");
      if (!target || (moved && stage.contains(target))) return;
      if (target.dataset.go) {
        const [id, name] = target.dataset.go.split(":");
        take(id, name ? pageOf(name) : null);
      } else if (target.dataset.book === "close") close();
      else if (target.dataset.book === "shelf") toShelf();
      else flip(n + (target.dataset.book === "next" ? 1 : -1));
    });

    fit();
    watcher.observe(root);
    if (!calm) {
      veil.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" });
      find(".fly").animate([{ transform: "scale(.12) rotate(-6deg)", opacity: 0 }, { transform: "scale(.7) rotate(-2deg)", opacity: 1, offset: 0.55 }, { transform: "none", opacity: 1 }], { duration: 460, easing: "cubic-bezier(.2,.75,.25,1)" });
    }
    const cover = setTimeout(() => onHide(true), calm ? 0 : 520);
    find(".spine").focus({ preventScroll: true });
    return { close, destroy, turn: (dir) => flip(n + dir) };
  }

  return { BOOKS, pageOf, pageHtml, open };
});
