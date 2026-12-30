(function (root) {
  "use strict";
  /*
   * The studios: floor «Дизайн» of the laboratory (docs/lab/DESIGN.md). lab.js makes one with create() when the server sends
   * `lab.design`; without it the floor stays dark, as before.
   *  - world(): the lit floor with its machines, in the order the player has chosen;
   *  - panel(room): the menu of the design, one for all machines; every tab moves the camera to its machine;
   *  - the canvases of the menu and of the showcase are painted in a loop of their own (paint()).
   * What the player has made is `design`: { own, order, exhibit, coins, paints, metals, drawings, looks, gone }. `coins` are the
   * designs of coins: as many as the player likes, also several for one coin; an issued one ({ issued: true }) never changes. The look
   * of a card is in the card (`look`) and changes only while the card lies in the storage. A change is shown at once and sent to
   * the server a moment later (save()); only a purchase waits for the server. The server's rules: functions/lib/lab-design.js.
   */
  const { Painter, Sheet, PAL, INKS, LISTS, FAMILY, WORD, PARTS, FORMS, METALS, LOOK, spot, money, loadSkins, skinHtml, lineCss } = root.CrypLabPaint;

  const HOME = ["view", "print", "press", "grave", "plot", "neon", "paint", "show"]; // from left to right; the lift is on the right
  const ROW = ["paint", "neon", "plot", "grave", "press", "print", "show", "view"]; // the rows of design-body.png and its light
  const TABS = ["paint", "neon", "plot", "grave", "press", "print", "show"];
  const LEFT = 32, STEP = 184, FLOOR = 2;
  // [name, colour, its shade, name of the tab, icon]
  const ROOMS = {
    paint: ["Фарбувальна камера", "#FF4FA8", "#B8237A", "Фарба", "M14 4l6 6-9 7-4-4zM7 13c-3 0-3 4-5 6 4 1 8 0 9-2"],
    neon: ["Неонова майстерня", "#3FE0FF", "#1689B8", "Неон", "M13 3L6 13h5l-1 8 8-11h-5z"],
    plot: ["Плотер", "#4ADE80", "#14604E", "Наліпки", "M4 4h16v10l-6 6H4zM14 20v-6h6"],
    grave: ["Гравер", "#FF9B7D", "#A8432C", "Напис", "M5 8V5h14v3M12 5v14M9 19h6"],
    press: ["Монетний прес", "#FBBF24", "#92400E", "Монета", "M12 3a9 9 0 100 18 9 9 0 000-18M12 8v8M9 10h4"],
    print: ["Друкарня карток", "#A78BFA", "#4C3A9A", "Картка", "M3 6h18v12H3zM3 10h18M6 15h4"],
    show: ["Вітрина", "#FFE3A8", "#8A6A2A", "Вітрина", "M5 4h14v11H5zM3 20h18M8 15v5M16 15v5"],
    view: ["Куточок", "#6E8BFF", "#2F3F9A", "", ""]
  };
  const COIN = { name: "Моя монета", tick: "MYC", tape: "", form: "metal", shape: "round", metal: "gold", edge: "gold", rim: "studs", field: "shine", icon: "crypto", finish: "relief", size: "l", fx: "shine", halo: "cyan", back: "one", scene: "planet", sky: "s0", mix: [200, 52], sign: "", motto: "", frame: "thin", ink: "white", gleam: "none" };
  const TALL = ["shape", "metal", "edge", "fx", "back", "size"]; // tiles with a whole coin
  const TEXTS_MAX = 8, STICKERS_MAX = 8, COINS_MAX = 20, MADE_MAX = 30, DRAWINGS_MAX = 40, LOOKS_MAX = 20, UNDO_MAX = 40;
  // One save costs 3-4 reads and 3 writes of Firestore, so while the player draws there is at most one in this time.
  // Closing the menu, leaving and hiding the game save at once.
  const SAVE_EVERY_MS = 30000;
  const SHEETS = [["scene", "Картина"], ["sky", "Кольори"], ["frame", "Рамка"], ["ink", "Напис"], ["gleam", "Ефект"]]; // the parts of a bank card
  const LIGHTS = [["glow", "Сяйво"], ["fan", "Вентилятори"], ["colour", "Кольори"]]; // the parts of the neon workshop
  const KINDS = { card: "Відеокарти", coin: "Монети", bank: "Банківські картки" }; // what can stand in the showcase
  const TAKEN = ["CRYP", "BLUE", "BITC"]; // short names of the game's own coins
  const UNDO = "M9 5L4 10l5 5M4 10h10a5 5 0 010 10h-4";

  // What the player types is never let into the page as HTML.
  const plain = (value) => String(value).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
  const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"></path></svg>`;
  const act = (name, arg = "") => `data-do="studio" data-arg="${name}:${arg}"`;
  const button = (label, name, arg = "", tone = "", off = false) => `<button type="button" class="${tone}" ${act(name, arg)}${off ? " disabled" : ""}>${label}</button>`;

  // Where the machines stand: { room: [name, centre x, floor, colour, box of the button, shade] } for THINGS of lab.js.
  const middleOf = (id, order = HOME) => LEFT + order.indexOf(id) * STEP + STEP / 2;
  const things = (order = HOME) => Object.fromEntries(order.filter((id) => id !== "view").map((id) => {
    const x = LEFT + order.indexOf(id) * STEP;
    return ["d_" + id, [ROOMS[id][0], middleOf(id, order), FLOOR, ROOMS[id][1], [x + 1, 640, STEP - 2, 204]]];
  }));

  function create(host) {
    let design = null, saveTimer = null, saving = null, dirty = false, raf = 0, last = 0, hits = 0, tileTimer = null, gone = false;
    let s = null; // what is open now: nothing of it is kept
    let grab = null, place = null; // the finger on a canvas; the finger on a machine that is being moved
    const past = [];
    let tag = null;
    const turn = { a: 0, to: 0, held: false };
    let guest = null; // while the tiles are drawn: what came on the card that is open
    const painter = new Painter(() => (guest ? { ...design, paints: { ...design.paints, ...guest.paints }, drawings: { ...design.drawings, ...guest.drawings } } : design), host.nick);
    const faces = new Map(); // the painted cards as pictures

    const fresh = () => ({ side: "front", trial: null, word: 0, part: "shape", sheet: "scene", light: "glow", reverse: false, draw: null, ink: "r", card: null, coin: null, shelf: false, ask: false, wipe: false, arrange: false, drag: null, hit: null });
    s = fresh();

    // ---- What the player has ----
    const edits = new Map(); // looks that are not on the server yet: { card id: look, null for a card without paint }
    function adopt(next) {
      const full = { own: {}, order: HOME, exhibit: { kind: "card", card: null, coin: null }, paints: {}, metals: {}, drawings: {}, looks: [], gone: [], ...next };
      full.exhibit = { ...full.exhibit, kind: KINDS[full.exhibit.kind] ? full.exhibit.kind : "coin" }; // "coins", all of them at once, was there on the first day
      full.coins = (next.coins && next.coins.length ? next.coins : [{}]).map((one, i) => ({ ...COIN, id: "c" + (i + 1), ...one }));
      design = design && (dirty || saving) ? { ...design, own: full.own } : full; // the last changes are still on their way to the server
    }
    function changed(what = true) {
      if (what) dirty = true;
      saveTimer = saveTimer || setTimeout(save, SAVE_EVERY_MS);
      host.render();
    }
    // Everything that waits goes to the server: first the design (a look may use a colour made just now), then the looks.
    function save() {
      clearTimeout(saveTimer);
      saveTimer = null;
      if (!saving) saving = send().then((done) => { saving = null; if (done && !gone && (dirty || edits.size) && !saveTimer) saveTimer = setTimeout(save, SAVE_EVERY_MS); });
      return saving;
    }
    // Returns false when something was not taken: it stays here and goes with the next change or when the menu is closed.
    async function send() {
      const { own, ...sent } = design, looks = [...edits];
      if (dirty) {
        dirty = false;
        if (!(await host.save("designSave", { design: sent }))) { dirty = true; return false; }
      }
      for (const [id, look] of looks) {
        const done = await host.save("designCard", { cardId: id, look });
        // A card that cannot be painted any more (it has just been put on a server) keeps the look it has there.
        const card = host.cards().find((item) => item.id === id);
        if (edits.get(id) === look && (done || !card || isFixed(card))) edits.delete(id);
        if (!done) return false;
      }
      return true;
    }
    // Before a card leaves the storage or the player leaves the laboratory.
    const flush = async () => { if (saving) await saving; if (dirty || edits.size) await save(); };

    // What the player deletes goes out of the lists at once (`gone`), but stays where it is already used: on a card in a server, on an
    // issued coin. It is thrown away when nothing needs it any more.
    const mine = (list) => Object.keys(list).filter((id) => !design.gone.includes(id));
    const nextId = (name, list) => name + (Math.max(0, ...Object.keys(list).map((id) => Number(id.slice(name.length)))) + 1);
    function tidy() {
      if (!design.gone.length || !host.loaded()) return;
      const used = JSON.stringify([host.cards().map((card) => made(card.id)), design.coins, design.looks, past]), free = design.gone.filter((id) => !used.includes(`"${id}"`));
      if (!free.length) return;
      const without = (list) => Object.fromEntries(Object.entries(list).filter(([id]) => !free.includes(id)));
      design = { ...design, paints: without(design.paints), metals: without(design.metals), drawings: without(design.drawings), gone: design.gone.filter((id) => !free.includes(id)) };
      dirty = true;
    }

    const names = new Proxy({ cryp: "CRYP", blue: "Blue", bitc: "Bitc" }, { get: (list, id) => list[id] || (host.chipName && host.chipName(id)) || "Монета" });
    // The cards that can be painted come first. { id, chip, rating, look, server: 0-2 or null, repair }
    const cards = () => { const all = host.cards(); return all.length ? all : [{ id: "sample", chip: "cryp", rating: null, server: null }]; };
    // In the showcase the menu shows what stands there; the machines keep the thing the player works on.
    const cardNow = () => cards().find((card) => card.id === (open() === "show" ? design.exhibit.card : s.card)) || cards()[0];
    const isFixed = (card) => card.server !== null || Boolean(card.repair);
    const made = (id) => { if (edits.has(id)) return edits.get(id); const card = host.cards().find((item) => item.id === id); return (card && card.look) || null; };
    // What came on a card that was bought on the auction: { own: ["sticker:dragon", ...], paints, drawings } or null. The player may use
    // it on this card and on no other; it goes with the look to the painter and never to the server.
    const cameOf = (id) => { const card = host.cards().find((item) => item.id === id); return (card && card.came) || null; };
    const dressed = (id, look) => { const came = cameOf(id); return came ? { ...look, came } : look; };
    const bare = ({ came, ...look }) => look;
    const isGuest = (id) => /^x\d+$/.test(id);
    const lookOf = (id) => dressed(id, { ...LOOK, ...made(id) });
    const isBought = (group, id) => { const item = LISTS[group][id]; return !item || !item[1] || Boolean(design.own[(FAMILY[group] || group) + ":" + id]); };
    const isMine = (group, id) => { if (isBought(group, id)) return true; const came = group in COIN ? null : cameOf(cardNow().id); return Boolean(came && came.own.includes((FAMILY[group] || group) + ":" + id)); };
    // Whether everything on the look is the player's own, so that it may be put on other cards too.
    const isOwnLook = (look) => {
      const had = (group, id, list) => Boolean(list && list[id]) || (!isGuest(id) && isBought(group, id));
      return (look.paint === "mix" || had("paint", look.paint, design.paints)) && ["pattern", "fan", "c1", "c2", "glow"].every((group) => had(group, look[group]))
        && look.stickers.every((item) => had("sticker", item.id, design.drawings)) && look.texts.every((one) => had("tstyle", one.style) && had("c1", one.color));
    };

    // One step back for the cards and the coin. Steps with the same `name` in a row are one step.
    function keep(name = null) {
      if (name && name === tag) return;
      tag = name;
      const { id } = cardNow();
      past.push({ id, look: made(id), coins: design.coins });
      if (past.length > UNDO_MAX) past.shift();
    }
    function undo() {
      const was = past.pop();
      tag = null;
      if (!was) return;
      design = { ...design, coins: was.coins };
      const card = host.cards().find((item) => item.id === was.id);
      if (made(was.id) !== was.look && !(card && isFixed(card))) edits.set(was.id, was.look);
      s = { ...s, trial: null, word: 0, ask: false };
      changed();
      tilesSoon(0);
    }
    function change(patch) {
      const card = cardNow(), old = lookOf(card.id);
      if (isFixed(card)) return;
      edits.set(card.id, bare({ ...old, ...(typeof patch === "function" ? patch(old) : patch) }));
      changed(false);
    }
    // The design of a coin that is open now. An issued coin stays as it is for ever.
    const coinNow = () => (open() === "show" ? inCase() : design.coins.find((one) => one.id === s.coin) || design.coins[0]);
    const locked = () => Boolean(coinNow().issued);
    const inCase = () => design.coins.find((one) => one.id === design.exhibit.coin) || design.coins[0];
    const setCoin = (patch) => {
      const { id, issued } = coinNow();
      if (issued) return;
      design = { ...design, coins: design.coins.map((one) => (one.id === id ? { ...one, ...patch } : one)) };
      changed();
    };
    const setText = (patch) => change((look) => ({ texts: look.texts.map((one, i) => (i === s.word ? { ...one, ...patch } : one)) }));

    // With the thing the player only tries on.
    function look() {
      const base = lookOf(cardNow().id), t = s.trial;
      if (!t) return base;
      if (t.group === "sticker") return { ...base, stickers: [...base.stickers, { id: t.id, ...spot(base, s.side) }] };
      if (WORD[t.group]) return { ...base, texts: base.texts.map((one, i) => (i === s.word ? { ...one, [WORD[t.group]]: t.id } : one)) };
      return t.group in base ? { ...base, [t.group]: t.id } : base;
    }
    const coin = () => (s.trial && s.trial.group in COIN ? { ...coinNow(), [s.trial.group]: s.trial.id } : coinNow());

    function flash(room = open()) { hits += 1; s = { ...s, hit: room }; host.render(); }
    const open = () => (host.open() || "").slice(2) || null;

    function settle(group, id) {
      keep();
      if (WORD[group]) setText({ [WORD[group]]: id });
      else if (group === "sticker") change((old) => ({ stickers: [...old.stickers.slice(1 - STICKERS_MAX), { id, ...spot(old, s.side) }] }));
      else if (group in COIN) { setCoin({ [group]: id }); tilesSoon(); }
      else change({ [group]: id });
      flash();
    }
    function pick(group, id) {
      if (group in COIN ? locked() : isFixed(cardNow())) return;
      if (WORD[group]) { const one = lookOf(cardNow().id).texts[s.word]; if (!one) return; s = { ...s, side: one.side }; }
      if (isMine(group, id)) { s = { ...s, trial: null }; settle(group, id); } else { s = { ...s, trial: { group, id } }; host.render(); }
    }
    async function buy() {
      const { group, id } = s.trial;
      const own = await host.buy(FAMILY[group] || group, id);
      if (!own || !design) return;
      design = { ...design, own };
      s = { ...s, trial: null };
      settle(group, id);
    }

    // ---- The small pictures of the menu ----
    let drawnFor = null;
    function drawTiles() {
      const room = open(), letter = coinNow().sign || coinNow().tick, came = cameOf(cardNow().id), key = JSON.stringify([letter, design.looks, design.paints, Object.keys(design.drawings), came]);
      if (!room) return;
      if (key !== drawnFor) { guest = came; painter.tiles(letter, design.looks); guest = null; drawnFor = key; }
      if (room === "press") painter.coinTiles(s.part, coin());
      host.render();
    }
    function tilesSoon(ms = 40) { clearTimeout(tileTimer); tileTimer = setTimeout(() => { if (!gone && design) drawTiles(); }, ms); }

    // ---- The floor ----
    const at = (id) => (s.drag && s.drag.id === id ? s.drag.left : design.order.indexOf(id) * STEP);
    function world() {
      const layer = (tone, dx) => ROW.map((id, n) => `<i class="${tone}" style="left:${at(id) + dx}px;background-position-y:${-n * 272}px"></i>`).join("");
      const { kind } = design.exhibit;
      const [w, h] = kind === "coin" ? [64, 64] : [117, 66], thing = kind === "bank" ? skin(inCase()) : `<canvas data-canvas="exhibit" data-key="${kind}" width="${w}" height="${h}"></canvas>`;
      return `<div class="lab-studio"><div class="room"></div>${layer("light", -184)}${layer("body", -20)}<div class="case" style="left:${at("show") + 24}px">${thing}</div>${layer("glow", -20)}`
        + `${s.hit ? `<b data-key="hit${hits}" style="left:${at(s.hit)}px"></b>` : ""}</div>`;
    }
    // While the machines are being moved: a frame around each one instead of its sign.
    const places = () => design.order.map((id) => `<div class="lab-place ${s.drag && s.drag.id === id ? "held" : ""}" data-place="${id}" style="left:${LEFT + at(id)}px;--c:${ROOMS[id][1]}"><span>${ROOMS[id][0]}</span><div>`
      + `<button type="button" ${act("left", id)} aria-label="${ROOMS[id][0]}: ліворуч">‹</button><button type="button" ${act("right", id)} aria-label="${ROOMS[id][0]}: праворуч">›</button></div></div>`).join("");
    const low = () => (s.arrange
      ? `<div class="lab-arrange"><p>Тягни станок на нове місце або посувай стрілками</p><div class="lab-pair"><button type="button" class="lab-btn sec" ${act("home")}>Як було</button><button type="button" class="lab-btn ok" ${act("arranged")}>Готово</button></div></div>` : "");
    function shift(id, by) {
      const order = [...design.order], from = order.indexOf(id), to = from + by;
      if (to < 0 || to > 7) return;
      order.splice(from, 1);
      order.splice(to, 0, id);
      design = { ...design, order };
      host.look(LEFT + to * STEP + STEP / 2);
      changed();
    }

    // ---- The menu ----
    function group(name, title, more = []) {
      const now = coin(), painted = look(), t = s.trial, word = painted.texts[s.word], family = FAMILY[name] || name;
      const chosen = WORD[name] ? word && word[WORD[name]] : name in now ? now[name] : painted[name];
      const items = [...more.map(([id, label]) => [id, label, 0, true]), ...Object.entries(LISTS[name]).map(([id, item]) => [id, item[0], item[1], false])];
      const tone = name === "sticker" || name === "icon" ? "shelf" : name === "glow" ? "shelf glows" : "";
      return tiles(title, items.map(([id, label, price, own]) => {
        const bought = price && isMine(name, id), brought = isGuest(id) || (bought && !isBought(name, id));
        return { label, img: painter.imgs[family + ":" + id], tall: TALL.includes(name) || family === "sticker", on: name === "sticker" ? Boolean(t && t.group === name && t.id === id) : chosen === id, arg: [own && s.wipe && !isGuest(id) ? "drop" : "pick", name + "," + id],
          note: brought ? "з картою" : own ? (s.wipe ? "видалити" : "моє") : bought ? "куплено" : price ? money(price) : "безплатно", tone: own && s.wipe && !brought ? "bad" : own || bought ? "get" : price ? "gold" : "" };
      }), tone, family === "sticker" ? `<button type="button" class="new" ${act("draw", name)}><b>+</b><span>Своя</span></button>` : "") + (more.some(([id]) => !isGuest(id)) ? button(s.wipe ? "Готово" : "Видалити свої", "wipe", "", "lab-quiet") : "");
    }
    const tiles = (title, items, tone = "", first = "") => `<div class="lab-tiles ${tone}"><h3>${title}</h3><div>${first}${items.map((item) => `<button type="button" ${act(...item.arg)} aria-pressed="${item.on}"><img src="${item.img || "data:,"}" alt="" class="${item.tall ? "tall" : ""}"><span>${item.label}</span><small class="${item.tone || ""}">${item.note || ""}</small></button>`).join("")}</div></div>`;
    const field = (label, name, value, max, tone = "") => `<label class="lab-field ${tone}">${label}<input type="text" autocomplete="off" data-studio="${name}" value="${plain(value)}" maxlength="${max}"></label>`;
    const slider = (label, name, value, min, max) => `<label class="lab-mix">${label}<input type="range" class="${name}" data-studio="${name}" min="${min}" max="${max}" value="${value}"></label>`;
    const note = (value, tone = "") => `<p class="lab-text ${tone}">${value}</p>`;

    const percent = (card) => `${card.rating.toLocaleString("uk-UA", { maximumFractionDigits: 1 })} %`;
    // The picture of a bank card with its colours, its frame and its effect. Until the pictures have come it is plain.
    function skin(one) {
      const face = cached("skin" + [one.scene, one.sky, one.frame], () => { const sheet = painter.skin(one); return sheet ? url(sheet) : ""; });
      return skinHtml(one, face);
    }
    // The colour of its letters: a class, and the colour of the picture for the two that follow it.
    const inkOf = (one) => ({ tone: "ink-" + one.ink, line: cached("line" + [one.scene, one.sky], () => lineCss(painter, one)) });
    // The bank card of the player's coin, as in the vault.
    function bankCard() {
      const now = coin(), { tone, line } = inkOf(now);
      return `<div class="lab-bank-card ${tone}" style="width:320px;height:196px;--c:${line};--line:${line}">${skin(now)}<span class="brand">СХОВИЩЕ</span><span class="code">${plain(now.tick)}</span><span class="label">${plain(now.name)}</span><b>12 500 ${plain(now.tick)}</b><span class="number">3005 •••• •••• ••••</span><canvas class="coin" data-canvas="coin" width="64" height="64"></canvas></div>`;
    }
    // One part of the bank card: every choice is shown on the player's own card.
    function sheet(name) {
      const now = coin(), base = coinNow();
      return `<div class="lab-tiles shelf banks"><div>${Object.entries(LISTS[name]).map(([id, [label, price]]) => {
        const one = { ...base, [name]: id }, { tone, line } = inkOf(one), bought = price && isMine(name, id);
        return `<button type="button" ${act("pick", name + "," + id)} aria-pressed="${now[name] === id}"><i class="bank ${tone}" style="--line:${line}">${skin(one)}${name === "ink" ? "<b>12 500</b>" : ""}<img alt="" src="${coinSmall(one)}"></i><span>${label}</span><small class="${bought ? "get" : price ? "gold" : ""}">${bought ? "куплено" : price ? money(price) : "безплатно"}</small></button>`;
      }).join("")}</div></div>`;
    }

    function preview(room) {
      const kind = room === "press" ? "coin" : room === "print" ? "bank" : room === "show" ? design.exhibit.kind : "card";
      const back = button(icon(UNDO), "undo", "", "undo", !past.length);
      if (kind === "card") return [`<canvas data-canvas="card" class="${room === "plot" || room === "grave" ? "move" : ""}" width="117" height="66"></canvas>`, kind];
      if (kind === "bank") return [bankCard(), kind];
      const mine = design.coins.length, place = design.coins.indexOf(coinNow()) + 1;
      const form = ([id, [name, price]]) => `<button type="button" ${act("form", id)} aria-pressed="${coin().form === id}">${name}${isMine("form", id) ? "" : `<small>${money(price)}</small>`}</button>`;
      const tools = room !== "press" ? "" : `<button type="button" class="coins" ${act("shelf")} aria-pressed="${s.shelf}">Монети<small>${place} з ${mine}</small></button>`
        + (locked() ? `<b class="lock">Випущена</b>` : button("Навмання", "luck", "", "luck") + `<div class="forms" role="group" aria-label="З чого монета">${Object.entries(FORMS).map(form).join("")}</div>`);
      return [`<canvas data-canvas="coin" class="turn" width="64" height="64"></canvas>${tools}${button(s.reverse ? "Лице" : "Реверс", "turn", "", "side")}${room === "show" ? "" : back.replace('class="undo"', 'class="undo" aria-label="Крок назад"')}`, kind];
    }

    function drawing() {
      const icons = open() === "press";
      return { top: `<div class="lab-draw"><canvas data-canvas="pad" width="272" height="272"></canvas><div>${INKS.map(([id, label]) => `<button type="button" ${act("ink", id)} aria-label="${label}" aria-pressed="${s.ink === id}" style="background:${id === "." ? "#221A55" : PAL[id]}">${id === "." ? "гумка" : ""}</button>`).join("")}</div></div>`,
        body: note(icons ? "Малюй пальцем. Значок з’явиться на монеті й на картці." : "Малюй пальцем. Готова наліпка лишиться серед твоїх.") + `<div class="lab-three">${button("Назад", "drawBack", "", "lab-btn sec")}${button("Стерти", "drawClear", "", "lab-btn sec")}${button("Зберегти", "drawSave", "", "lab-btn ok")}</div>` };
    }

    const coinTile = (one, name, on) => `<button type="button" ${act(name, one.id)} aria-pressed="${on}"><img class="tall" alt="" src="${coinFace(one.id, true)}"><span>${plain(one.name) || "Без назви"}</span><small class="${one.issued ? "get" : ""}">${one.issued ? "випущена" : "чернетка"}</small></button>`;
    // Everything the player can put in the showcase, one kind at a time.
    function showcase(kind) {
      const now = kind === "card" ? cardNow() : inCase(), tile = (id, picture, name, small, tone = "") => `<button type="button" ${act("stand", id)} aria-pressed="${id === now.id}">${picture}<span>${name}</span><small class="${tone}">${small}</small></button>`;
      if (kind === "card" && now.id === "sample") return note("Карт ще немає. Першу збирають у Майстерні, на Столі збирання, і тоді її можна буде поставити сюди.");
      const list = kind === "card" ? cards().map((card) => tile(card.id, `<img alt="" src="${cardThumb(card.id)}">`, `${names[card.chip]} ${percent(card)}`, card.repair ? "у ремонті" : card.server === null ? "на складі" : `сервер ${card.server + 1}`))
        : kind === "coin" ? design.coins.map((one) => coinTile(one, "stand", one === now))
          : design.coins.map((one) => tile(one.id, `<i class="bank">${skin(one)}<img alt="" src="${coinSmall(one)}"></i>`, plain(one.name) || "Без назви", plain(one.tick)));
      return `<div class="lab-tiles shelf ${kind}s"><div>${list.join("")}</div></div>` + note("Натисни, щоб поставити у вітрину.");
    }
    // The whole look of a card, kept to be put on another one.
    function kept(fixed) {
      const { looks } = design, list = looks.map((one, i) => ({ label: "Вигляд " + (i + 1), img: painter.imgs["look:" + i], on: false, note: s.wipe ? "видалити" : "поставити", tone: s.wipe ? "bad" : "get", arg: ["useLook", i] }));
      return (looks.length && !fixed ? tiles("Мої вигляди", list) : "<h3>Мої вигляди</h3>") + note("Вигляд — це все оформлення карти: колір, світло, наліпки й написи. Збережи його тут і став на інші карти.")
        + (looks.length && !fixed ? `<div class="lab-pair even">${button("Зберегти вигляд", "keepLook", "", "lab-quiet")}${button(s.wipe ? "Готово" : "Видалити зайві", "wipe", "", "lab-quiet")}</div>` : button("Зберегти вигляд цієї карти", "keepLook", "", "lab-btn"));
    }
    // All the coins of the player: drafts and issued ones.
    function shelf() {
      const now = coinNow(), full = drafts() >= COINS_MAX;
      const tile = (one) => coinTile(one, "coin", one.id === now.id);
      return `<div class="lab-tiles shelf"><h3>Мої монети</h3><div>${full ? "" : `<button type="button" class="new" ${act("newCoin")}><b>+</b><span>Нова</span></button>`}${design.coins.map(tile).join("")}</div></div>`
        + `<div class="lab-pair even">${button("Зробити копію", "copyCoin", "", "lab-quiet", full)}${button("Видалити", "dropCoin", "", "lab-quiet", now.issued)}</div>`
        + (host.coins && host.coins() && !now.issued ? button("Далі: зробити чип", "way", "", "lab-btn", !now.name.trim() || !now.tick.trim()) : "")
        + (host.trial && !now.issued ? button("Випустити (проба)", "ask", "", "lab-btn gold") : "")
        + note(host.coins && host.coins() && !now.issued ? "Коли монета намальована, їй потрібен чип: він її майнитиме." : !host.trial && !now.issued ? "Випускати монети можна буде, коли відкриється Ринок монет. Чернетки збережуться." : full ? `Більше ${COINS_MAX} чернеток не поміститься. Видали одну, щоб почати нову.` : "Хочеш кілька виглядів для однієї монети? Зроби копії, зміни кожну й випусти найкращу.");
    }
    const lockedNote = () => `<div class="lab-warn">Монету ${plain(coinNow().tick)} випущено. Її назва, вигляд і картка вже не зміняться.</div>` + button("Зробити копію і змінити", "copyCoin", "edit", "lab-btn");
    // A card on a server or in repair is only looked at.
    const fixedNote = (card) => (card.repair ? `<div class="lab-warn">Карта в ремонті. Перефарбувати її можна буде, коли вона повернеться на склад.</div>`
      : `<div class="lab-warn">Карта стоїть на сервері ${card.server + 1}. Щоб змінити її вигляд, забери її на склад.</div>` + button("Забрати на склад", "takeCard", "", "lab-btn", host.busy()));

    // The menu of one room: { title, sub, top, body, foot }.
    function panel() {
      const room = open(), painted = look(), now = coin(), card = cardNow(), part = s.part, t = s.trial;
      const [scene, kind] = preview(room);
      const came = cameOf(card.id) || { paints: {}, drawings: {} };
      const own = (list, name, guests = {}) => Object.keys(guests).map((id, i) => [id, `З картою ${i + 1}`]).concat(mine(list).map((id, i) => [id, `${name} ${i + 1}`]));
      const parts = [];
      let hint = "";
      const fixed = ["paint", "neon", "plot", "grave"].includes(room) && isFixed(card);
      if (fixed) parts.push(fixedNote(card), room === "paint" ? kept(true) : "");
      else if (room === "paint") parts.push(group("paint", "Колір корпусу", own(design.paints, "Мій", came.paints)), group("pattern", "Візерунок"));
      if (room === "neon" && !fixed) parts.push(...(s.light === "glow" ? [group("glow", "Сяйво навколо карти")] : s.light === "fan" ? [group("fan", "Вентилятори")] : [group("c1", "Лівий колір"), group("c2", "Правий колір")]));
      if (room === "plot" && !fixed) {
        if (lookOf(card.id).stickers.length) parts.push(button("Зняти останню наліпку", "unstick", "", "lab-quiet"));
        parts.push(group("sticker", "Вибери наліпку", own(design.drawings, "Моя", came.drawings)));
        hint = "Тягни наліпку по карті, щоб поставити її де хочеш. На звороті найбільше місця.";
      }
      if (room === "grave" && !fixed) {
        const { texts } = painted, word = texts[s.word];
        parts.push(note("Тягни напис куди завгодно або торкнись місця на карті, і він стане туди.", "hot"),
          `<div class="lab-words">${texts.map((one, i) => `<button type="button" ${act("word", i)} aria-pressed="${i === s.word}">${plain(one.v) || "порожній"}</button>`).join("")}${texts.length < TEXTS_MAX ? button("+ Додати напис", "addText", "", "add") : ""}</div>`);
        if (word) {
          parts.push(`<label class="lab-field"><input type="text" autocomplete="off" aria-label="Текст напису" data-studio="word" value="${plain(word.v)}" maxlength="14"></label>`,
            `<div class="lab-pair even">${button("Повернути", "turnText", "", "lab-quiet")}${button("Прибрати", "dropText", "", "lab-quiet")}</div>`, group("tstyle", "Стиль"), group("tsize", "Розмір"));
          if (word.style === "flat" || word.style === "neon") parts.push(group("tcolor", "Колір"));
        }
      }
      if (room === "press" && s.shelf) parts.push(shelf());
      else if ((room === "press" || room === "print") && locked()) parts.push(lockedNote());
      else if (room === "press") {
        if (part === "shape") parts.push(group("shape", "Форма монети"));
        if (part === "metal") parts.push(group("metal", "Середина", own(design.metals, "Мій")), group("edge", "Край", own(design.metals, "Мій")));
        if (part === "rim") { parts.push(group("rim", "Обідок")); if (now.rim === "gems") parts.push(group("halo", "Колір камінців")); }
        if (part === "field") parts.push(group("field", "Тло під значком"));
        if (part === "icon") {
          parts.push(["letter", "crypto"].includes(now.icon) ? field("Своя літера, цифра або знак", "sign", now.sign, 2, "big") : "", group("icon", "Значок", own(design.drawings, "Мій")), group("finish", "Колір значка"), group("size", "Розмір"));
          if (now.finish === "enamel" && ["letter", "crypto"].includes(now.icon)) parts.push(group("halo", "Колір літери"));
        }
        if (part === "words") parts.push(`<div class="lab-names">${field("Назва", "name", now.name, 14)}${field("Коротко", "tick", now.tick, 5, "big")}</div>`, field("Слово на стрічці", "tape", now.tape, 8, "big"));
        if (part === "fx") { parts.push(group("fx", "Ефект")); if (["halo", "orbit"].includes(now.fx)) parts.push(group("halo", "Колір ефекту")); }
        if (part === "back") parts.push(now.back === "words" ? field("Текст на реверсі", "motto", now.motto, 16, "big") : "", group("back", "Що на реверсі"));
        hint = part === "words" ? "Якщо слово прибрати, стрічка зникне." : part === "icon" && ["letter", "crypto"].includes(now.icon) ? "Без своєї літери на монеті стоїть перша з короткої назви." : part === "back" && now.back === "words" ? "До 16 знаків. Слова самі стають у рядки." : "Крути монету пальцем.";
      }
      const tools = room === "press" && !s.shelf && !locked();
      if ((room === "paint" && !fixed) || (tools && part === "metal")) {
        const [h, l] = (room === "press" ? now.mix : painted.mix) || [280, 52];
        parts.push(`<div class="lab-own"><h3>Змішати свій колір</h3>${slider("Відтінок", "hue", h, 0, 359)}${slider("Яскравість", "shine", l, 15, 85)}${button("Зберегти цей колір", "keepColour", "", "lab-btn")}</div>`);
      }
      if (room === "print" && !locked()) { parts.push(sheet(s.sheet), `<div class="lab-pair even">${button("Навмання", "luckCard", "", "lab-quiet")}${button("Інша монета", "nextCoin", "", "lab-quiet", design.coins.length < 2)}</div>`); hint = "Так виглядатиме картка твоєї монети у Сховищі."; }
      if (room === "paint" && !fixed) parts.push(kept(false));
      if (room === "show") parts.push(showcase(kind));

      const tabs = `<div class="lab-rooms" role="group" aria-label="Що оформлюємо">${TABS.map((id) => `<button type="button" ${act("room", id)} aria-pressed="${id === room}">${icon(ROOMS[id][4])}${ROOMS[id][3]}</button>`).join("")}</div>`;
      const steps = room === "show" || (room === "print" && !locked()) ? "" : [kind === "coin" ? "" : button(icon(UNDO) + "Скасувати", "undo", "", "", !past.length), kind === "card" ? button(s.side === "front" ? "На зворот" : "На лице", "flip") + (cards().length > 1 ? button("Інша карта", "next") : "") : "",
        s.shelf ? button("До інструментів", "shelf") : kind === "bank" && design.coins.length > 1 ? button("Інша монета", "nextCoin") : ""].join("");
      const row = steps && `<div class="lab-steps">${steps}</div>`;
      // The parts of one thing: a row of buttons under its picture.
      const partsRow = (label, tone, name, list, chosen, more = "") => `<div class="lab-pieces ${tone}" role="group" aria-label="${label}">${list.map(([id, text]) => `<button type="button" ${act(name, id)} aria-pressed="${id === chosen}">${text}</button>`).join("")}${more}</div>`;
      const pieces = tools ? partsRow("Інструменти монети", "", "part", PARTS, part)
        : room === "print" && !locked() ? partsRow("Частини картки", "five", "sheet", SHEETS, s.sheet, button(icon(UNDO), "undo", "", "undo", !past.length).replace('class="undo"', 'class="undo" aria-label="Крок назад"'))
          : room === "neon" && !fixed ? partsRow("Що світиться", "even", "light", LIGHTS, s.light)
            : room === "show" ? partsRow("Що стоїть у вітрині", "three", "exhibit", Object.entries(KINDS), kind) : "";
      const item = t && LISTS[t.group][t.id], poor = item && item[1] > host.money(), sketch = s.draw && drawing();
      const where = card.repair ? "у ремонті" : card.server === null ? "на складі" : `на сервері ${card.server + 1}`;
      return {
        title: ROOMS[room][0],
        sub: kind !== "card" ? `${plain(now.name) || "Без назви"} · ${plain(now.tick)}` : card.rating === null ? "Зразок: карт ще немає" : `${names[card.chip]} ${percent(card)} · ${where}`,
        tool: `<button type="button" class="lab-shift" ${act("arrange")} aria-label="Переставити станки">${icon("M4 8h15m-4-4l4 4-4 4M20 16H5m4-4l-4 4 4 4")}<span>Переставити</span></button>`,
        key: room + (room === "show" ? "-" + kind : room === "print" ? "-" + s.sheet : room === "neon" ? "-" + s.light : "") + (fixed ? "-fixed" : "") + (tools ? "-" + part : "") + (s.shelf ? "-shelf" : "") + (s.draw ? "-draw" : ""),
        top: tabs + (sketch ? sketch.top : (scene ? `<div class="lab-stage ${kind}">${scene}</div>` : "") + row + pieces),
        body: sketch ? sketch.body : parts.join("") + (hint ? note(hint) : ""),
        foot: s.ask ? `<div class="lab-trial"><p><b>Випустити ${plain(now.tick)}?</b>Назву, вигляд і картку потім не змінити</p>${button("Ні", "ask", "", "lab-btn sec")}${button("Випустити", "issue", "", "lab-btn gold")}</div>` : item && !s.draw ? `<div class="lab-trial"><p><b>${item[0]}</b>${poor ? "Бракує ₴ у Сховищі" : "Приміряєш. Купується раз і назавжди"}</p>${button(money(item[1]), "buy", "", "lab-btn gold", poor || host.busy())}</div>` : ""
      };
    }

    const toHex = (colour) => "#" + colour.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");

    // ---- What the buttons do ----
    const ACTS = {
      room: (id) => { host.goto("d_" + id); },
      light: (light) => { s = { ...s, light, trial: null }; host.render(); },
      sheet: (sheet) => { s = { ...s, sheet, trial: null }; host.render(); },
      part: (part) => { s = { ...s, part, trial: null, wipe: false }; face(part === "back"); host.render(); tilesSoon(0); },
      pick: (value) => { const [name, id] = value.split(","); pick(name, id); },
      form: (id) => { if (coinNow().form !== id) pick("form", id); else { s = { ...s, trial: null }; host.render(); } },
      shelf: () => { s = { ...s, shelf: !s.shelf, trial: null, ask: false }; host.render(); if (!s.shelf) tilesSoon(0); },
      coin: (id) => openCoin(id),
      nextCoin: () => { const i = design.coins.indexOf(coinNow()); openCoin(design.coins[(i + 1) % design.coins.length].id); },
      newCoin: () => addCoin({ name: `Монета ${design.coins.length + 1}`, tick: `M${design.coins.length + 1}` }, true),
      way: () => host.way(coinNow().id),
      // "edit": from an issued coin straight to the tools.
      copyCoin: (where) => { const { id, issued, ...same } = coinNow(); addCoin(same, where === "edit"); },
      dropCoin: () => {
        const now = coinNow(), i = design.coins.indexOf(now);
        if (now.issued) return;
        keep();
        const coins = design.coins.filter((one) => one !== now);
        design = { ...design, coins: coins.length ? coins : [{ ...COIN, id: freshId() }] };
        s = { ...s, coin: design.coins[Math.max(0, i - 1)].id, trial: null, ask: false };
        host.toast("Чернетку видалено. Стрілка біля монети поверне її.");
        changed();
      },
      ask: () => { s = { ...s, ask: !s.ask }; host.render(); },
      issue: () => {
        const now = coinNow(), tick = now.tick.trim().toUpperCase();
        s = { ...s, ask: false };
        const why = !now.name.trim() || !tick ? "Спершу дай монеті назву й коротке ім’я." : TAKEN.includes(tick) || design.coins.some((one) => one.issued && one.tick.trim().toUpperCase() === tick) ? `Коротка назва ${tick} вже зайнята. Зміни її в «Написах».` : "";
        if (why) { host.toast(why); host.render(); return; }
        setCoin({ issued: true });
        s = { ...s, shelf: false };
        past.length = 0; // nothing brings an issued coin back to a draft
        flash();
      },
      buy, undo,
      flip: () => { s = { ...s, side: s.side === "front" ? "back" : "front" }; host.render(); },
      next: () => { const all = cards(), i = all.findIndex((card) => card.id === cardNow().id); tag = null; s = { ...s, card: all[(i + 1) % all.length].id, trial: null, word: 0 }; host.render(); tilesSoon(0); },
      turn: () => { face(!s.reverse); host.render(); },
      luck: () => {
        if (locked()) return;
        const any = (name) => { const ids = Object.keys(LISTS[name]).filter((id) => isMine(name, id)); return ids[Math.floor(Math.random() * ids.length)]; }, out = {};
        ["shape", "metal", "edge", "rim", "field", "icon", "finish", "size", "halo"].forEach((name) => { out[name] = any(name); });
        if (Math.random() < 0.5) out.edge = out.metal;
        keep();
        s = { ...s, trial: null };
        turn.to += 2 * Math.PI;
        setCoin(out);
        flash();
      },
      luckCard: () => {
        const any = (name) => { const ids = Object.keys(LISTS[name]).filter((id) => isMine(name, id)); return ids[Math.floor(Math.random() * ids.length)]; };
        keep();
        s = { ...s, trial: null };
        setCoin(Object.fromEntries(SHEETS.map(([name]) => [name, any(name)])));
        flash();
      },
      // An own sticker, icon or colour goes out of the lists.
      drop: (value) => {
        const [, id] = value.split(",");
        design = { ...design, gone: [...design.gone, id] };
        tidy();
        if (design.gone.includes(id)) host.toast("Видалено зі списку. Там, де вже стоїть, лишиться.");
        if (![design.paints, design.metals, design.drawings].some((list) => mine(list).length)) s = { ...s, wipe: false };
        changed();
        tilesSoon(0);
      },
      word: (i) => { s = { ...s, word: Number(i), side: lookOf(cardNow().id).texts[i].side, trial: null }; host.render(); },
      addText: () => {
        const n = lookOf(cardNow().id).texts.length;
        if (n >= TEXTS_MAX) return;
        keep();
        s = { ...s, word: n, trial: null };
        change((old) => ({ texts: [...old.texts, { v: n ? "НАПИС" : "МІЙ НАПИС", style: "cut", size: "s", color: "cyan", x: 42, y: [14, 25, 36, 20, 31, 12, 38, 25][n], side: s.side, turn: 0 }] }));
      },
      turnText: () => { keep(); setText({ turn: ((lookOf(cardNow().id).texts[s.word].turn || 0) + 1) % 4 }); },
      dropText: () => { const i = s.word; keep(); s = { ...s, word: 0, trial: null }; change((old) => ({ texts: old.texts.filter((_, n) => n !== i) })); },
      unstick: () => { keep(); change((old) => ({ stickers: old.stickers.slice(0, -1) })); },
      keepColour: () => {
        tidy();
        if ((open() === "press" ? loose("metals", ["metal", "edge"]) : loose("paints")) >= MADE_MAX) { host.toast(`Більше ${MADE_MAX} своїх кольорів не поміститься.`); return; }
        if (open() === "press") {
          const id = nextId("metal", design.metals);
          design = { ...design, metals: { ...design.metals, [id]: painter.metalsOf(coinNow()).mix.map(toHex) } };
          painter.done = {};
          setCoin({ metal: id, edge: id });
        } else {
          const id = nextId("own", design.paints);
          design = { ...design, paints: { ...design.paints, [id]: toHex(painter.paintOf({ ...lookOf(cardNow().id), paint: "mix" })) } };
          dirty = true;
          change({ paint: id });
        }
        tilesSoon(0);
        flash();
      },
      exhibit: (kind) => { if (kind !== design.exhibit.kind) stand({ kind }); },
      // The card or the coin of the showcase is then the one the machines open with.
      stand: (id) => { const what = design.exhibit.kind === "card" ? "card" : "coin"; if (id === (what === "card" ? cardNow() : inCase()).id) return; s = { ...s, [what]: id, word: 0 }; tag = null; stand({ [what]: id }); },
      takeCard: () => host.take(cardNow().id),
      keepLook: () => {
        const now = bare(lookOf(cardNow().id)), i = design.looks.findIndex((one) => sign(one) === sign(now));
        if (i >= 0) { host.toast(`Такий вигляд уже збережено: Вигляд ${i + 1}.`); return; }
        if (!isOwnLook(now)) { host.toast("На карті є те, що прийшло з нею від іншого гравця. Носити це можна, а копіювати на інші карти ні."); return; }
        if (design.looks.length >= LOOKS_MAX) { host.toast(`Більше ${LOOKS_MAX} виглядів не поміститься.`); return; }
        design = { ...design, looks: [...design.looks, now] };
        s = { ...s, wipe: false };
        host.toast(`Збережено: Вигляд ${design.looks.length}.`);
        changed();
        tilesSoon(0);
      },
      wipe: () => { s = { ...s, wipe: !s.wipe }; host.render(); },
      useLook: (i) => {
        if (!s.wipe) { keep(); change({ ...design.looks[i] }); flash(); return; }
        design = { ...design, looks: design.looks.filter((_, n) => n !== Number(i)) };
        if (!design.looks.length) s = { ...s, wipe: false };
        changed();
        tilesSoon(0);
      },
      draw: (kind) => { tidy(); if (loose("drawings", ["icon"]) >= DRAWINGS_MAX) { host.toast(`Більше ${DRAWINGS_MAX} своїх малюнків не поміститься.`); return; } s = { ...s, trial: null, wipe: false, draw: { group: kind, dots: Array(256).fill(".") } }; host.render(); drawPad(); },
      ink: (ink) => { s = { ...s, ink }; host.render(); },
      drawBack: () => { s = { ...s, draw: null }; host.render(); },
      drawClear: () => { s.draw.dots.fill("."); drawPad(); },
      drawSave,
      arrange: () => { s = { ...s, arrange: true }; host.shut(); },
      arranged: () => { s = { ...s, arrange: false, drag: null }; host.render(); },
      home: () => { design = { ...design, order: HOME }; changed(); },
      left: (id) => shift(id, -1),
      right: (id) => shift(id, 1)
    };
    function input(node) {
      const { studio: name } = node.dataset, value = node.value;
      if (open() === "press" && locked()) return;
      if (name === "word") { keep("word" + s.word); setText({ v: value }); }
      if (name === "name") { keep(name); setCoin({ name: value }); }
      if (name === "tick" || name === "tape") { keep(name); setCoin({ [name]: value.toUpperCase() }); if (name === "tick") tilesSoon(400); }
      if (name === "sign") { keep(name); const sign = [...value.trim().toUpperCase()].pop() || ""; node.value = sign; setCoin({ sign }); tilesSoon(200); }
      if (name === "motto") { keep(name); setCoin({ motto: value.toUpperCase() }); tilesSoon(400); }
      if (name === "hue" || name === "shine") {
        const coins = open() === "press", [h, l] = (coins ? coinNow().mix : lookOf(cardNow().id).mix) || [280, 52], mix = name === "hue" ? [Number(value), l] : [h, Number(value)];
        keep("mix");
        s = { ...s, trial: null };
        if (!coins && isFixed(cardNow())) return;
        if (coins) setCoin({ metal: "mix", edge: "mix", mix }); else change({ paint: "mix", mix });
      }
    }
    function stand(what) {
      design = { ...design, exhibit: { ...design.exhibit, ...what } };
      face(false);
      flash();
      changed();
    }
    // The same look has the same sign, however its fields are ordered.
    const sign = (value) => JSON.stringify(value, (_, one) => (one && typeof one === "object" && !Array.isArray(one) ? Object.fromEntries(Object.entries(one).sort()) : one));
    const freshId = () => { let n = design.coins.length + 1; while (design.coins.some((one) => one.id === "c" + n)) n += 1; return "c" + n; };
    function openCoin(id) { tag = null; s = { ...s, coin: id, trial: null, ask: false }; host.render(); tilesSoon(0); }
    // Only the drafts are counted, and of the player's own colours and drawings only what is not on an issued coin: it stays there for ever.
    const drafts = () => design.coins.filter((one) => !one.issued).length;
    const loose = (list, fields = []) => { const kept = design.coins.filter((one) => one.issued).flatMap((one) => fields.map((field) => one[field])); return Object.keys(design[list]).filter((id) => !kept.includes(id)).length; };
    function addCoin(like, edit = false) {
      if (drafts() >= COINS_MAX) { host.toast(`Більше ${COINS_MAX} чернеток монет не поміститься.`); return; }
      keep();
      const id = freshId(), i = design.coins.indexOf(coinNow()) + 1, coins = [...design.coins];
      coins.splice(like.metal ? i : coins.length, 0, { ...COIN, ...like, id }); // a copy lies next to its original
      design = { ...design, coins };
      s = { ...s, coin: id, trial: null, ask: false, shelf: !edit && open() === "press" };
      flash();
      changed();
      tilesSoon(0);
    }
    // A room has been opened: from the floor or from another tab.
    function enter(room) {
      s = { ...s, trial: null, draw: null, arrange: false, drag: null, hit: null, shelf: false, ask: false, wipe: false, word: 0, side: room === "grave" ? "back" : "front" };
      face(room === "press" && s.part === "back");
      tilesSoon(0);
    }

    // ---- The coin turns ----
    function face(reverse) {
      const now = Math.round(turn.to / Math.PI);
      if ((Math.abs(now) % 2 === 1) !== reverse) turn.to = (now + 1) * Math.PI;
      s = { ...s, reverse };
    }

    // ---- The canvases ----
    const canvas = (name) => (name === "exhibit" ? host.world : host.panel).querySelector(`canvas[data-canvas="${name}"]`);
    function paint(t) {
      const room = open(), spin = Math.max(0, t % 6 - 4.4) / 1.6 * 2 * Math.PI, calm = host.calm();
      const shown = canvas("exhibit"), { kind, card } = design.exhibit;
      if (shown && host.near()) (kind === "coin" ? painter.coinSheet(inCase().id === coinNow().id && room ? coin() : inCase(), t, calm ? 0 : spin) : painter.card(room && room !== "show" && card === cardNow().id ? look() : lookOf((cards().find((one) => one.id === card) || cards()[0]).id), "front", t)).show(shown);
      if (!room) return;
      const onCard = canvas("card"), onCoin = canvas("coin");
      if (onCard) painter.card(look(), s.side, t, room === "grave" && !s.trial ? s.word : -1).show(onCard);
      if (onCoin) {
        if (!turn.held) turn.a = calm || Math.abs(turn.to - turn.a) < 0.02 ? turn.to : turn.a + (turn.to - turn.a) * 0.16;
        painter.coinSheet(coin(), t, room === "print" ? 0 : turn.a, room !== "print").show(onCoin);
      }
    }
    function loop(ms) {
      raf = requestAnimationFrame(loop);
      if (place && place.drift) { host.pan(place.drift); moveTo(place.x); }
      const turning = open() && (turn.held || Math.abs(turn.to - turn.a) > 0.02);
      if (!design || !host.near() || ms - last < (turning ? 24 : 80)) return;
      last = ms;
      paint(host.calm() ? 1 : ms / 1000);
    }

    // ---- The fingers ----
    function onDown(event) {
      const node = event.target.closest && event.target.closest("canvas[data-canvas]"), name = node && node.dataset.canvas;
      if (!node || !open() || !event.isPrimary) return;
      const at = (e) => { const b = node.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
      const onCard = (e) => { const [x, y] = at(e); return [x * 117 - 8, y * 66 - 6]; };
      if (name === "card") {
        const room = open(), old = lookOf(cardNow().id), [x, y] = onCard(event), back = s.side === "back";
        let held = null;
        if (s.trial || isFixed(cardNow())) return;
        if (room === "grave" && old.texts.length) {
          // The inscription under the finger; an empty place calls the chosen one there.
          let hit = -1;
          old.texts.forEach((one, i) => { const box = painter.laid(one); if (one.side === s.side && Math.abs(one.x - x) <= Math.max(7, box.w / 2 + 2) && Math.abs(one.y - y) <= Math.max(7, box.h / 2 + 2)) hit = i; });
          keep();
          if (hit >= 0) s = { ...s, word: hit };
          else if (old.texts[s.word].side !== s.side) setText({ side: s.side });
          held = hit >= 0 ? { text: true, dx: old.texts[hit].x - x, dy: old.texts[hit].y - y } : { text: true, dx: 0, dy: 0 };
        } else if (room === "plot") {
          old.stickers.forEach((item, i) => { if (item.side === s.side && Math.abs(item.x - x) < 9 && Math.abs(item.y - y) < 9) held = { i, dx: item.x - x, dy: item.y - y }; });
          if (held) keep();
        }
        if (!held) return;
        const move = (e) => {
          const [px, py] = onCard(e), a = back ? 3 : 11, b = back ? 89 : 97;
          if (held.text) { // the whole inscription stays on the plate while it fits there
            const box = painter.laid(lookOf(cardNow().id).texts[s.word]), fit = (v, low, high, size) => (high - low >= size ? Math.max(low + size / 2, Math.min(high - size / 2, v)) : Math.max(low, Math.min(high, v)));
            setText({ x: Math.round(fit(px + held.dx, a, b + 1, box.w)), y: Math.round(fit(py + held.dy, 5, 46, box.h)) });
          } else change((now) => ({ stickers: now.stickers.map((item, i) => (i === held.i ? { ...item, x: Math.round(Math.max(a, Math.min(b, px + held.dx))), y: Math.round(Math.max(6, Math.min(44, py + held.dy))) } : item)) }));
        };
        grab = { move, end: () => {} };
        move(event);
      } else if (name === "coin" && node.classList.contains("turn")) {
        const from = event.clientX, a = turn.a;
        let moved = false;
        grab = {
          move: (e) => { const dx = e.clientX - from; if (Math.abs(dx) > 5) moved = true; if (moved) { turn.held = true; turn.a = a + dx * 0.02; } },
          end: () => { turn.held = false; turn.to = moved ? Math.round(turn.a / Math.PI) * Math.PI : turn.to + Math.PI; s = { ...s, reverse: Math.abs(Math.round(turn.to / Math.PI)) % 2 === 1 }; host.render(); }
        };
      } else if (name === "pad") {
        const dot = (e) => { const [x, y] = at(e).map((v) => Math.floor(v * 16)); if (x < 0 || y < 0 || x > 15 || y > 15 || !s.draw) return; s.draw.dots[y * 16 + x] = s.ink; drawPad(); };
        grab = { move: dot, end: () => {} };
        dot(event);
      }
      if (grab) { grab.id = event.pointerId; try { node.setPointerCapture(event.pointerId); } catch (error) { /* the finger has gone */ } }
    }
    const onMove = (event) => { if (grab && grab.id === event.pointerId) grab.move(event); };
    const onUp = (event) => { if (grab && grab.id === event.pointerId) { const { end } = grab; grab = null; end(); } };

    // A machine follows the finger, the others make room for it; at the edge of the screen the building moves on.
    function moveTo(x) {
      const left = Math.max(0, Math.min(7 * STEP, host.toWorld(x) - LEFT - place.grab)), order = design.order.filter((id) => id !== place.id);
      order.splice(Math.round(left / STEP), 0, place.id);
      design = { ...design, order };
      s = { ...s, drag: { id: place.id, left } };
      changed();
    }
    function onPlaceDown(event) {
      const node = s.arrange && event.isPrimary && event.target.closest("[data-place]");
      if (!node || event.target.closest("button")) return;
      event.stopPropagation();
      place = { id: node.dataset.place, pointer: event.pointerId, from: event.clientX, x: event.clientX, drift: 0, grab: host.toWorld(event.clientX) - LEFT - at(node.dataset.place), moved: false };
    }
    function onPlaceMove(event) {
      if (!place || event.pointerId !== place.pointer) return;
      event.stopPropagation();
      if (!place.moved && Math.abs(event.clientX - place.from) < 6) return;
      if (!place.moved) { place.moved = true; try { host.view.setPointerCapture(event.pointerId); } catch (error) { /* the finger has gone */ } }
      const box = host.view.getBoundingClientRect(), x = event.clientX - box.left;
      place.x = event.clientX;
      place.drift = x < 60 ? -7 : x > box.width - 60 ? 7 : 0;
      moveTo(event.clientX);
    }
    function onPlaceUp(event) {
      if (!place || event.pointerId !== place.pointer) return;
      event.stopPropagation();
      place = null;
      s = { ...s, drag: null };
      host.render();
    }

    // ---- Drawing an own sticker: 16 x 16 ----
    function drawPad() {
      const node = canvas("pad");
      if (!node || !s.draw) return;
      const g = node.getContext("2d");
      s.draw.dots.forEach((ink, i) => { const x = i % 16, y = Math.floor(i / 16); g.fillStyle = ink === "." ? ((x + y) % 2 ? "#1A1442" : "#221A55") : PAL[ink]; g.fillRect(x * 17, y * 17, 17, 17); });
    }
    function drawSave() {
      const { draw } = s, rows = Array.from({ length: 16 }, (_, y) => draw.dots.slice(y * 16, y * 16 + 16).join("")), full = (row) => /[^.]/.test(row);
      s = { ...s, draw: null };
      if (!rows.some(full)) { host.render(); return; }
      let top = 0, end = 15, left = 0, right = 15;
      const empty = (x) => rows.every((row) => row[x] === ".");
      while (!full(rows[top])) top += 1;
      while (!full(rows[end])) end -= 1;
      while (empty(left)) left += 1;
      while (empty(right)) right -= 1;
      const id = nextId("my", design.drawings);
      dirty = true;
      design = { ...design, drawings: { ...design.drawings, [id]: rows.slice(top, end + 1).map((row) => row.slice(left, right + 1)) } };
      settle(draw.group, id);
      if (draw.group === "icon" && coinNow().finish === "relief") setCoin({ finish: "enamel" });
      tilesSoon(0);
    }

    // ---- For the rest of the laboratory ----
    const url = (sheet) => { const node = document.createElement("canvas"); sheet.show(node); return node.toDataURL(); };
    function cached(key, make) {
      if (!faces.has(key)) { if (faces.size > 400) faces.delete(faces.keys().next().value); faces.set(key, make()); }
      return faces.get(key);
    }
    // For the showcase: any card as it stands there, and a coin of half the size (four pixels become one).
    const cropped = (look, t) => {
      const big = painter.card(look, "front", t), small = new Sheet(101, 54);
      for (let y = 0; y < 54; y++) for (let x = 0; x < 101; x++) { const i = ((y + 5) * 117 + x + 8) * 4; if (big.d[i + 3]) small.put(x, y, big.d.slice(i, i + 3), big.d[i + 3] / 255); }
      return url(small);
    };
    const cardThumb = (id) => { const look = lookOf(id); return cached("0" + JSON.stringify([look, design.paints[look.paint]]), () => cropped(look, 0)); };
    const coinSmall = (one) => cached("small" + JSON.stringify([one, design.metals, design.drawings[one.icon]]), () => {
      const { d } = painter.coinSheet({ ...one, fx: "none" }, 1, 0, false), small = new Sheet(32, 32);
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const sum = [0, 0, 0, 0];
        for (const i of [0, 1, 64, 65]) { const k = ((y * 2) * 64 + x * 2 + i) * 4, a = d[k + 3]; sum[0] += d[k] * a; sum[1] += d[k + 1] * a; sum[2] += d[k + 2] * a; sum[3] += a; }
        if (sum[3]) small.put(x, y, [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]], sum[3] / 1020);
      }
      return url(small);
    });
    // The painted card for a list or a panel, 101 x 54 pixels like the usual picture; null while it is not painted. `n`: a step of the fans.
    function cardFace(id, n = 0) {
      const mine = design && made(id);
      if (!mine) return null;
      const look = lookOf(id);
      return cached(n + JSON.stringify([look, design.paints[mine.paint]]), () => cropped(look, n * 0.09));
    }
    // The same card in its slot on a server. `step`: of the fans; 4 only when the light around the card moves.
    function slotFace(id, step = 0) {
      const mine = design && made(id);
      if (!mine || (step === 4 && !painter.moves(mine))) return null;
      const look = lookOf(id);
      return cached(`slot${step}` + JSON.stringify([look, design.paints[mine.paint]]), () => url(painter.mini(look, step)));
    }
    const coinOf = (id) => design.coins.find((one) => one.id === id) || design.coins[0];
    const coinFace = (id, stand = false) => { const one = coinOf(id); return cached("coin" + stand + JSON.stringify([one, design.metals, design.drawings[one.icon]]), () => url(painter.coinSheet({ ...one, fx: "none" }, 1, 0, stand))); };
    // For the vault: the issued coins, each with its colour and the picture of its card.
    const issued = () => design.coins.filter((one) => one.issued).map((one) => { const tone = METALS[one.edge]; return { id: one.id, name: plain(one.name), tick: plain(one.tick), colour: tone && tone[2] ? tone[2][1] : "#FDE68A", skin: skin(one), ...inkOf(one) }; });
    loadSkins("assets/lab/design-skins.png?v=2").then(() => { if (gone) return; faces.clear(); if (design) host.render(); });

    host.panel.addEventListener("pointerdown", onDown);
    host.panel.addEventListener("pointermove", onMove);
    host.panel.addEventListener("pointerup", onUp);
    host.panel.addEventListener("pointercancel", onUp);
    host.view.addEventListener("pointerdown", onPlaceDown, true);
    host.view.addEventListener("pointermove", onPlaceMove, true);
    host.view.addEventListener("pointerup", onPlaceUp, true);
    host.view.addEventListener("pointercancel", onPlaceUp, true);
    const fonts = document.fonts && document.fonts.load ? document.fonts.load('8px "Press Start 2P"', "АБВїєABC") : Promise.resolve();
    fonts.then(() => { if (gone) return; painter.reset(); faces.clear(); drawnFor = null; tilesSoon(0); }, () => {});
    raf = requestAnimationFrame(loop);
    // The game goes to the background: what is not saved yet goes now.
    const onHide = () => { if (document.hidden && design) flush(); };
    document.addEventListener("visibilitychange", onHide);

    return {
      // The card in the showcase lies in the storage, and the list of the storage has not been read yet.
      missing: () => design.exhibit.kind === "card" && Boolean(design.exhibit.card) && !host.cards().some((card) => card.id === design.exhibit.card),
      adopt, world, places, low, panel, input, enter, cardFace, slotFace, coinFace, issued,
      act: (arg) => { const cut = arg.indexOf(":"); const run = ACTS[arg.slice(0, cut)]; if (run) run(arg.slice(cut + 1)); },
      design: () => design, arranging: () => s.arrange, stopArranging: () => { s = { ...s, arrange: false, drag: null }; },
      flush,
      destroy() { document.removeEventListener("visibilitychange", onHide); flush(); gone = true; cancelAnimationFrame(raf); clearTimeout(tileTimer); }
    };
  }

  root.CrypLabStudio = { create, things, middleOf, ROOMS, HOME };
})(typeof self !== "undefined" ? self : this);
