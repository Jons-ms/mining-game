(function (root) {
  "use strict";
  /*
   * The cat of the laboratory (the owner's wish of 27.12.2026): a small pet that only pleases the eye, it changes no number of the game.
   * It either goes with the player ("with": it rides the lift too and comes to where the player looks), or stays on the floor where it was
   * left ("stay"), or sits on its own cushion on the sofa of the market of coins ("sofa"), where it is in nobody's way.
   * A long press lifts it (lift, over, drop): it is carried to a machine, to the vault, to any place of a floor. It waits there (an offer) until
   * the player says "Залишити тут" (settle) or not (letGo). Where it was put by hand it goes nowhere, and falls asleep after a while.
   * lab.js makes one with create() when the player is inside, calls update() with every drawing of the screen and shows menu() as a panel.
   * What it does by itself is decided here; where it lives is kept on this device. The pictures: docs/lab/mockups/cat/cat.py
   */
  const CELL = [64, 52], ROWS = ["walk", "sit", "wash", "sleep", "glad", "watch", "nap", null, null, "held"]; // the two without a pose: the cushion and the signs
  const LIFT = 1500, LEFT = 60, RIGHT = 1470; // where it goes in and out of the lift; the ends of a floor
  const STEP = 176, CELLAR = 190; // how far under the top of a floor its picture begins, so that the paws are on the floor
  const SOFA = { floor: 0, x: 1062, y: 112 };
  const WALK = 70, RUN = 250; // px a second
  const HOME = { way: "stay", floor: 4, x: 1300, met: false }; // the first time: near the lift
  const WAYS = ["with", "stay", "sofa"];
  const SLEEPY = 40000, NEAR = 72; // left by hand, it falls asleep after this time; how close to a place it jumps onto it

  // Where it can sit: [how far from the middle of the thing (or x, when a floor is given), its surface under the top of the floor, where it is in words, floor].
  // A place of a thing is there while the thing is, and moves with it (the machines of the design floor change places).
  const SPOTS = {
    m_issue: [120, 182, "між лампами"], m_purse: [84, 187, "на столику з монетами"], m_rates: [126, 175, "біля великої монети"],
    a_mine: [-68, 50, "на капсулі «Моє»"], a_order: [-88, 50, "на дошці замовлень"], a_lot: [-114, 50, "на капсулі лотів"], a_bid: [36, 182, "на сцені торгів"],
    d_view: [-10, 196, "на дивані під вікном"], d_print: [64, 88, "на друкарні карток"], d_press: [62, 156, "на монетному пресі"], d_grave: [64, 70, "на гравері"],
    d_plot: [66, 66, "на плотері"], d_neon: [62, 166, "у неоновій майстерні"], d_paint: [67, 88, "на фарбувальній камері"], d_show: [62, 78, "на вітрині"],
    fans: [708, 54, "на вентиляторах", 3], desk: [1244, 166, "на пульті серверів", 3], s1: [80, 48, "на сервері 1"], s2: [80, 48, "на сервері 2"], s3: [80, 48, "на сервері 3"],
    mem: [48, 163, "на станку «Пам’ять»"], cool: [54, 150, "на станку «Охолодження»"], power: [0, 119, "на станку «Живлення»"], board: [52, 80, "на станку «Плата»"],
    firm: [0, 163, "на станку «Прошивка»"], chip: [68, 74, "на станку «Чип»"], multi: [-6, 198, "на мультистанку"], table: [50, 166, "на столі збирання"],
    crates: [218, 119, "на ящиках у підвалі", 5], engine: [398, 140, "на генераторі", 5], gold: [1160, 194, "на золоті Сховища", 5], vault: [164, 240, "біля Сховища"], store: [62, 78, "на полиці складу"]
  };

  const isNear = (x, { from, to }) => x >= from && x <= to;
  // What is kept on the device may be anything: only a whole and possible answer is taken.
  function homeOf(saved) {
    const { way, floor, x, met, on } = saved || {};
    if (!WAYS.includes(way) || !Number.isInteger(floor) || floor < 0 || floor > 5 || !Number.isFinite(x)) return { ...HOME };
    return { way, floor, x: Math.max(LEFT, Math.min(RIGHT, x)), met: Boolean(met), ...(way === "stay" && (on === "here" || Object.hasOwn(SPOTS, on)) ? { on } : {}) };
  }

  /*
   * host: { place, cabin: where the cat and its picture in the lift are put; tops: the floors; read(), keep(home); calm(); hasSofa(); isNight();
   *   thing(id): [x, floor] of a thing of the laboratory or null; changed(): draw the screen again;
   *   view(): { floor, riding, from, to, open: something else is looked at closely, mine: the menu of the cat is open } }
   */
  function create(host) {
    let home = homeOf(host.read());
    let floor = home.floor, x = home.x, y = STEP, left = true, pose = "sit"; // where it is
    let move = null, turn = 0, timer = null, aboard = false, busy = false, gone = false, asked = null, watched = false, held = null, offer = null, since = 0; // `turn`: a new wish stops what it was doing; `asked`: the floor it is on its way to
    // `held`: { near, floor, x } while it is carried; `offer`: { way, floor, x, y, on, words, seen } while it waits where it was put; `since`: when it was left there or woken
    const node = document.createElement("button"), bed = document.createElement("i"), rider = document.createElement("b");
    node.type = "button"; node.dataset.do = "cat"; node.setAttribute("aria-label", "Котик");
    node.innerHTML = "<i></i>";
    bed.className = "lab-cat-bed"; bed.style.cssText = `left:${SOFA.x - CELL[0] / 2}px;top:${host.tops[SOFA.floor] + SOFA.y}px`;
    rider.className = "lab-cat-rider"; rider.hidden = true;
    host.place.append(bed, node);
    host.cabin.append(rider);

    // `on`: the place where it was left by hand, "here" is just the floor.
    const save = ({ on, ...change }) => { const { on: _, ...rest } = home; home = { ...rest, ...change, ...(on ? { on } : {}) }; host.keep(home); };
    const onSofa = () => y === SOFA.y && floor === SOFA.floor;
    const yOn = (level) => (level === 5 ? CELLAR : STEP);
    const isUp = () => y !== yOn(floor);
    function placeOf(id) {
      const [dx, surface, words, level] = SPOTS[id], thing = level === undefined ? host.thing(id) : [0, level];
      return thing && { on: id, way: "stay", floor: thing[1], x: thing[0] + dx, y: surface - 50, words }; // the paws are 50 px under the top of the picture
    }
    const places = () => Object.keys(SPOTS).map(placeOf).concat(host.hasSofa() ? { ...SOFA, on: "sofa", way: "sofa", words: "на своєму дивані" } : []).filter(Boolean);
    // Where it lives now. Its thing may be gone or moved.
    const homePlace = () => (home.way === "sofa" ? SOFA : (home.on && home.on !== "here" && placeOf(home.on)) || { floor: home.floor, x: home.x, y: yOn(home.floor) });
    const at = () => (move ? { x: move.x + (x - move.x) * Math.min(1, (Date.now() - move.at) / move.ms), y } : { x, y });

    // ---- What is seen ----
    function draw() {
      node.className = `lab-cat ${pose}${left ? "" : " right"}${move && move.fast ? " fast" : ""}${home.met ? "" : " new"}`;
      node.hidden = aboard || gone;
      rider.hidden = !aboard;
      bed.hidden = !host.hasSofa() || (onSofa() && !node.hidden);
      node.style.transition = move ? `transform ${move.ms}ms steps(${Math.max(1, Math.round(move.far / 2))}, end)` : "none";
      node.style.transform = `translate(${Math.round(x) - CELL[0] / 2}px, ${host.tops[floor] + y}px)`;
    }
    function show(next) { pose = next; draw(); }
    // It stops where it is.
    function halt() {
      clearTimeout(timer);
      if (move) { x = at().x; move = null; }
      return ++turn;
    }
    const pause = (ms) => new Promise((resolve) => { timer = setTimeout(resolve, ms); });
    // Goes to `to`; false: it was called to do something else on the way.
    async function go(to, fast, mine) {
      if (mine !== turn) return false;
      const far = Math.abs(to - x);
      if (host.calm() || far < 2) { x = to; draw(); return mine === turn; }
      const from = x;
      draw(); void node.offsetWidth; // it is seen where it starts before it moves
      left = to < x; x = to; pose = "walk";
      move = { x: from, at: Date.now(), ms: Math.round(far / (fast ? RUN : WALK) * 1000), far, fast };
      draw();
      await pause(move.ms);
      if (mine !== turn) return false;
      move = null;
      return true;
    }
    // Up to the cushion or down from it.
    async function hop(to, mine) {
      y = to; pose = "sit";
      if (!host.calm()) { draw(); node.style.transition = "transform .26s cubic-bezier(.3,.8,.4,1)"; await pause(280); if (mine !== turn) return false; }
      return true;
    }
    async function down(mine) { return isUp() ? hop(yOn(floor), mine) : true; }

    // ---- What it does ----
    // Something of its own: it sits, washes, walks a little, sleeps. With the player it stays in sight.
    async function live() {
      const mine = halt(), view = host.view(), follows = home.way === "with";
      busy = false;
      if (home.on) return rest(mine);
      if (home.way === "sofa") { show(host.isNight() || (!host.calm() && Math.random() < 0.35) ? "nap" : "watch"); if (host.calm()) return; await pause(20000 + Math.random() * 25000); if (mine === turn) live(); return; }
      if (host.calm()) { show("sit"); return; }
      const chance = home.met ? Math.random() : 0.5; // until the player has met it, it only sits and calls
      if (chance < 0.3) {
        const middle = follows ? (view.from + view.to) / 2 : home.x, reach = follows ? Math.max(0, (view.to - view.from) / 2 - 50) : 170;
        const to = Math.max(LEFT, Math.min(RIGHT, middle + (Math.random() * 2 - 1) * Math.min(reach, 320)));
        if (!(await go(to, false, mine))) return;
      }
      show(chance > 0.84 && !follows ? "sleep" : chance > 0.62 ? "wash" : "sit");
      await pause(pose === "sleep" ? 18000 + Math.random() * 20000 : 5000 + Math.random() * 7000);
      if (mine === turn) live();
    }
    // Where it was put by hand it only sits and washes, and falls asleep after a while. It wakes now and then for a moment.
    async function rest(mine) {
      const sleeps = Date.now() - since > SLEEPY;
      show(sleeps ? "sleep" : Math.random() < 0.4 ? "wash" : "sit");
      await pause(sleeps ? 120000 + Math.random() * 180000 : 5000 + Math.random() * 7000);
      if (mine !== turn) return;
      if (sleeps) since = Date.now() - SLEEPY + 14000;
      live();
    }
    // Into the lift with the player, and out of it on the new floor.
    function board() { if (aboard) return; halt(); aboard = busy = true; y = STEP; draw(); }
    async function follow() {
      const mine = halt(), view = host.view();
      busy = true; asked = view.floor;
      if (aboard || floor !== view.floor) {
        board();
        const now = turn; // board() may have been a new turn
        if (!host.calm()) { await pause(480); if (now !== turn) return; }
        return stepOut(now);
      }
      if (!(await down(mine))) return;
      return come(mine);
    }
    async function stepOut(mine) {
      const view = host.view();
      if (view.riding) { asked = null; return; } // on again: it stays in the lift
      floor = view.floor; y = yOn(floor); x = LIFT; aboard = false; left = true;
      return come(mine);
    }
    async function come(mine) {
      const { from, to } = host.view(), room = Math.max(0, to - from - 120);
      const goal = Math.max(LEFT, Math.min(RIGHT, isNear(x, { from: from + 40, to: Math.min(RIGHT, to - 40) }) ? x : from + 60 + room * (0.35 + Math.random() * 0.4)));
      if (!(await go(goal, true, mine))) return;
      show("sit"); busy = false;
      await pause(2500);
      if (mine === turn) live();
    }
    // To the place where it lives: by itself, by the lift if it is on another floor.
    async function toHome() {
      const mine = halt(), to = homePlace(), isSeen = () => !aboard && !gone;
      busy = true;
      if (!host.calm() && !(isSeen() && floor === to.floor && x === to.x && y === to.y)) {
        if (isSeen() && !(await down(mine))) return;
        if (isSeen() && floor !== to.floor && !(await go(LIFT, true, mine))) return;
        if (!isSeen() || floor !== to.floor) {
          aboard = false; gone = true; draw();
          await pause(700);
          if (mine !== turn) return;
          floor = to.floor; y = yOn(floor); x = LIFT; gone = false;
        }
        if (!(await go(to.x, true, mine)) || (y !== to.y && !(await hop(to.y, mine)))) return;
      }
      ({ floor, x, y } = to); aboard = gone = false; left = true;
      return live();
    }

    // ---- In the hand ----
    const pads = [];
    function pad(place, kind) {
      const one = document.createElement("i");
      one.className = "lab-cat-pad" + kind;
      one.style.transform = `translate(${place.x}px, ${host.tops[place.floor] + place.y + 50}px)`;
      host.place.append(one);
      pads.push({ ...place, one });
    }
    // Lifted: the places where it can sit light up.
    function lift() {
      if (aboard || gone) return false;
      halt();
      offer = null; watched = false; busy = true; held = {};
      places().forEach((place) => pad(place, ""));
      pad({ floor: 0, x: 0, y: 0, words: "" }, " ground"); // where it would stand on the floor
      show("held");
      return true;
    }
    // Its paws are at (px, py) of the building. The nearest place calls it; without one it would stand on the floor under it. Returns the place in words.
    function over(px, py) {
      if (!held) return "";
      const far = (place) => Math.hypot(place.x - px, host.tops[place.floor] + place.y + 50 - py), ground = pads[pads.length - 1];
      const near = pads.slice(0, -1).reduce((best, place) => (far(place) < Math.min(NEAR, best ? far(best) : NEAR) ? place : best), null);
      const level = Math.max(0, host.tops.filter((top) => top <= py + 8).length - 1), gx = Math.round(Math.max(LEFT, Math.min(RIGHT, px)));
      held = { near, px, py, floor: level, x: gx };
      pads.forEach((place) => place.one.classList.toggle("near", place === near));
      ground.one.hidden = Boolean(near);
      ground.one.style.transform = `translate(${gx}px, ${host.tops[level] + yOn(level) + 50}px)`;
      node.style.transform = `translate(${Math.round(px) - CELL[0] / 2}px, ${Math.round(py) - 50}px)`;
      return near ? near.words : "";
    }
    function putDown() {
      pads.splice(0).forEach(({ one }) => one.remove());
      held = null;
    }
    // Let out of the hand: it lands and waits for the answer.
    function drop() {
      if (!held) return;
      if (held.px === undefined) { putDown(); letGo(); return; }
      const { near, px, py, floor: level, x: gx } = held, to = near || { on: "here", way: "stay", floor: level, x: gx, y: yOn(level), words: "" };
      const fall = Math.abs(host.tops[to.floor] + to.y + 50 - py);
      putDown();
      ({ floor, x, y } = to); left = true;
      offer = { way: to.way, on: to.on, floor, x, y, words: to.words, seen: host.view().floor };
      show(onSofa() ? "watch" : "sit");
      if (!host.calm()) {
        node.style.transform = `translate(${Math.round(px) - CELL[0] / 2}px, ${Math.round(py) - 50}px)`; void node.offsetWidth;
        node.style.transition = `transform ${Math.round(140 + Math.min(260, fall * 1.4))}ms cubic-bezier(.5,0,.9,.6)`;
        node.style.transform = `translate(${Math.round(x) - CELL[0] / 2}px, ${host.tops[floor] + y}px)`;
      }
      host.changed();
    }
    // "Залишити тут": now it lives there.
    function settle() {
      if (!offer) return;
      const { way, on, floor: level, x: gx } = offer;
      offer = null; since = Date.now();
      save({ way, floor: level, x: Math.round(gx), met: true, on: way === "sofa" ? null : on });
      heart(0); heart(1);
      live();
    }
    // Not here: it goes on with what it did before.
    function letGo() {
      offer = null; asked = null;
      if (home.way === "with") follow(); else toHome();
    }

    // ---- What the player wants ----
    const WISHES = {
      with: () => { offer = null; save({ way: "with" }); heart(0); follow(); },
      // From the sofa it comes down to the floor of the market.
      stay: async () => { const mine = halt(); busy = true; save({ way: "stay", floor, x: Math.round(x) }); if (await down(mine)) live(); },
      sofa: () => { offer = null; save({ way: "sofa" }); toHome(); },
      settle, back: letGo,
      stroke: () => {
        halt(); since = Date.now(); // it wakes up
        if (!onSofa()) show("glad");
        for (let i = 0; i < 4; i += 1) heart(i);
        timer = setTimeout(() => (offer ? show(onSofa() ? "watch" : "sit") : host.view().mine ? look() : live()), 2600);
      }
    };
    function heart(i) {
      const one = document.createElement("b");
      one.className = i % 2 ? "small" : "";
      one.style.cssText = `left:${[2, 24, -14, 12][i]}px;animation-delay:${i * 260}ms`;
      one.onanimationend = () => one.remove();
      setTimeout(() => one.remove(), 3200); // without animations
      node.append(one);
    }
    // Its menu is open: it stops and looks at the player.
    function look() { halt(); busy = false; if (!onSofa()) show("sit"); else draw(); }

    // Called with every drawing of the screen, at least once a second.
    function update() {
      if (held) return;
      const view = host.view();
      if (offer) { if (view.riding || view.floor !== offer.seen) letGo(); return; } // the player has gone without an answer
      if (view.mine) { watched = true; return; }
      if (watched) { watched = false; if (!busy) live(); }
      if (home.on && !busy) { const to = homePlace(); if (floor !== to.floor || x !== to.x || y !== to.y) { ({ floor, x, y } = to); draw(); } return; } // its machine was moved
      if (home.way !== "with") return;
      if (view.riding) { board(); asked = null; return; }
      if (aboard || floor !== view.floor) { if (asked !== view.floor) follow(); return; }
      if (!busy && !view.open && !isNear(at().x, { from: view.from - 10, to: view.to + 10 })) follow();
    }

    if (home.way === "sofa" && !host.hasSofa()) { home = { ...home, way: "stay", floor: HOME.floor, x: HOME.x }; } // the floor is dark: only for this visit
    if (home.way === "with") { floor = host.view().floor; y = yOn(floor); x = LIFT; follow(); }
    else { ({ floor, x, y } = homePlace()); live(); }

    return {
      update, look, live, lift, over, drop,
      cancel: () => { putDown(); letGo(); },
      // It waits for the answer: where it is, in words. "" is just the floor, null when there is nothing to answer.
      offer: () => (offer ? offer.words : null),
      wish: (name) => { if (WISHES[name]) WISHES[name](); },
      meet: () => { if (!home.met) { save({ met: true, on: home.on }); draw(); } },
      // Where to look at it: [x, floor, how far under the top of the floor].
      spot: () => [Math.round(at().x), floor, y + 26],
      isSeen: () => !aboard && !gone && !held,
      menu: ({ where, ...kit }) => { const place = home.on && home.on !== "here" ? placeOf(home.on) : null; return menuOf(home.way, { hasSofa: host.hasSofa(), where: place ? place.words : "тут: " + where, ...kit }); },
      stop: () => { halt(); putDown(); node.remove(); bed.remove(); rider.remove(); }
    };
  }

  // The panel: `kit` has the pieces of lab.js. `where`: the place in words.
  function menuOf(way, { button, text, hasSofa, where }) {
    const sub = way === "with" ? "ходить за тобою" : way === "sofa" ? "живе на дивані, поверх «Ринок монет»" : `живе ${where}`;
    return { title: "Котик", sub, body: `<div class="lab-main">${button("Погладити", "cat", { arg: "stroke" })}`
      + (way === "with" ? button("Залишити тут", "cat", { arg: "stay", kind: "sec" }) : button("Взяти з собою", "cat", { arg: "with", kind: "sec" }))
      + (way === "sofa" || !hasSofa ? "" : button("Відправити на диван", "cat", { arg: "sofa", kind: "sec" }))
      + text(way === "with" ? "Він їздить із тобою в ліфті. Якщо заважає, відправ його на диван." : way === "sofa" ? "Тут він нікому не заважає й дивиться на місто." : "Із собою він піде на будь-який поверх.")
      + text("Щоб перенести, затисни котика пальцем і тягни: він уміє сидіти навіть на станках.") + "</div>" };
  }

  // The question at the bottom of the screen after it was put somewhere.
  const carryOf = (words) => `<div class="lab-pet-ask carry${words ? " near" : ""}"><p><b>${words ? "Відпусти, і він сяде" : "Неси котика до лапки"}</b> ${words || "або постав просто на підлогу"}</p></div>`;
  const offerOf = (words, { button, icon }) => `<div class="lab-pet-ask" role="status"><p><b>Котик</b> ${words || "на новому місці"}</p>${button("Залишити тут", "cat", { arg: "settle", kind: "ok low" })}<button type="button" data-do="cat" data-arg="back" aria-label="Не залишати">${icon("close")}</button></div>`;

  const api = { create, menuOf, carryOf, offerOf, homeOf, ROWS, CELL, SOFA, HOME, SPOTS };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypLabCat = api;
})(typeof self !== "undefined" ? self : this);
