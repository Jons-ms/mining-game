(function (root) {
  "use strict";
  /*
   * The cat of the laboratory (the owner's wish of 27.12.2026): a small pet that only pleases the eye, it changes no number of the game.
   * It either goes with the player ("with": it rides the lift too and comes to where the player looks), or stays on the floor where it was
   * left ("stay"), or sits on its own cushion on the sofa of the market of coins ("sofa"), where it is in nobody's way.
   * lab.js makes one with create() when the player is inside, calls update() with every drawing of the screen and shows menu() as a panel.
   * What it does by itself is decided here; where it lives is kept on this device. The pictures: docs/lab/mockups/cat/cat.py
   */
  const CELL = [64, 52], ROWS = ["walk", "sit", "wash", "sleep", "glad", "watch", "nap"];
  const LIFT = 1500, LEFT = 60, RIGHT = 1470; // where it goes in and out of the lift; the ends of a floor
  const STEP = 176, CELLAR = 190; // how far under the top of a floor its picture begins, so that the paws are on the floor
  const SOFA = { floor: 0, x: 1062, y: 112 };
  const WALK = 70, RUN = 250; // px a second
  const HOME = { way: "stay", floor: 4, x: 1300, met: false }; // the first time: near the lift
  const WAYS = ["with", "stay", "sofa"];

  const isNear = (x, { from, to }) => x >= from && x <= to;
  // What is kept on the device may be anything: only a whole and possible answer is taken.
  function homeOf(saved) {
    const { way, floor, x, met } = saved || {};
    if (!WAYS.includes(way) || !Number.isInteger(floor) || floor < 0 || floor > 5 || !Number.isFinite(x)) return { ...HOME };
    return { way, floor, x: Math.max(LEFT, Math.min(RIGHT, x)), met: Boolean(met) };
  }

  /*
   * host: { place, cabin: where the cat and its picture in the lift are put; tops: the floors; read(), keep(home); calm(); hasSofa(); isNight();
   *   view(): { floor, riding, from, to, open: something else is looked at closely, mine: the menu of the cat is open } }
   */
  function create(host) {
    let home = homeOf(host.read());
    let floor = home.floor, x = home.x, y = STEP, left = true, pose = "sit"; // where it is
    let move = null, turn = 0, timer = null, aboard = false, busy = false, gone = false, asked = null, watched = false; // `turn`: a new wish stops what it was doing; `asked`: the floor it is on its way to
    const node = document.createElement("button"), bed = document.createElement("i"), rider = document.createElement("b");
    node.type = "button"; node.dataset.do = "cat"; node.setAttribute("aria-label", "Котик");
    node.innerHTML = "<i></i>";
    bed.className = "lab-cat-bed"; bed.style.cssText = `left:${SOFA.x - CELL[0] / 2}px;top:${host.tops[SOFA.floor] + SOFA.y}px`;
    rider.className = "lab-cat-rider"; rider.hidden = true;
    host.place.append(bed, node);
    host.cabin.append(rider);

    const save = (change) => { home = { ...home, ...change }; host.keep(home); };
    const onSofa = () => y === SOFA.y && floor === SOFA.floor;
    const yOn = (level) => (level === 5 ? CELLAR : STEP);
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
    async function down(mine) { return onSofa() ? hop(yOn(floor), mine) : true; }

    // ---- What it does ----
    // Something of its own: it sits, washes, walks a little, sleeps. With the player it stays in sight.
    async function live() {
      const mine = halt(), view = host.view(), follows = home.way === "with";
      busy = false;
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
    async function toSofa() {
      const mine = halt();
      busy = true;
      if (onSofa() && !gone && !aboard) return live();
      if (!host.calm()) {
        if (!aboard && !gone && floor !== SOFA.floor) { if (!(await go(LIFT, true, mine))) return; }
        if (aboard || gone || floor !== SOFA.floor) {
          aboard = false; gone = true; draw();
          await pause(700);
          if (mine !== turn) return;
          floor = SOFA.floor; y = STEP; x = LIFT; gone = false;
        }
        if (!(await go(SOFA.x, true, mine)) || !(await hop(SOFA.y, mine))) return;
      }
      floor = SOFA.floor; x = SOFA.x; y = SOFA.y; aboard = gone = false; left = true;
      return live();
    }

    // ---- What the player wants ----
    const WISHES = {
      with: () => { save({ way: "with" }); heart(0); follow(); },
      // From the sofa it comes down to the floor of the market.
      stay: async () => { const mine = halt(); busy = true; save({ way: "stay", floor, x: Math.round(x) }); if (await down(mine)) live(); },
      sofa: () => { save({ way: "sofa" }); toSofa(); },
      stroke: () => {
        halt();
        if (!onSofa()) show("glad");
        for (let i = 0; i < 4; i += 1) heart(i);
        timer = setTimeout(() => (host.view().mine ? look() : live()), 2600);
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
      const view = host.view();
      if (view.mine) { watched = true; return; }
      if (watched) { watched = false; if (!busy) live(); }
      if (home.way !== "with") return;
      if (view.riding) { board(); asked = null; return; }
      if (aboard || floor !== view.floor) { if (asked !== view.floor) follow(); return; }
      if (!busy && !view.open && !isNear(at().x, { from: view.from - 10, to: view.to + 10 })) follow();
    }

    if (home.way === "sofa" && !host.hasSofa()) { home = { ...home, way: "stay", floor: HOME.floor, x: HOME.x }; floor = home.floor; x = home.x; } // the floor is dark: only for this visit
    if (home.way === "sofa") { floor = SOFA.floor; x = SOFA.x; y = SOFA.y; live(); }
    else if (home.way === "with") { floor = host.view().floor; y = yOn(floor); x = LIFT; follow(); }
    else { y = yOn(floor); live(); }

    return {
      update, look, live,
      wish: (name) => { if (WISHES[name]) WISHES[name](); },
      meet: () => { if (!home.met) { save({ met: true }); draw(); } },
      // Where to look at it: [x, floor, how far under the top of the floor].
      spot: () => [Math.round(at().x), floor, y + 26],
      isSeen: () => !aboard && !gone,
      menu: (kit) => menuOf(home.way, { hasSofa: host.hasSofa(), ...kit }),
      stop: () => { halt(); node.remove(); bed.remove(); rider.remove(); }
    };
  }

  // The panel: `kit` has the pieces of lab.js. `where`: the name of the floor.
  function menuOf(way, { button, text, hasSofa, where }) {
    const sub = way === "with" ? "ходить за тобою" : way === "sofa" ? "живе на дивані, поверх «Ринок монет»" : `живе тут: ${where}`;
    return { title: "Котик", sub, body: `<div class="lab-main">${button("Погладити", "cat", { arg: "stroke" })}`
      + (way === "with" ? button("Залишити тут", "cat", { arg: "stay", kind: "sec" }) : button("Взяти з собою", "cat", { arg: "with", kind: "sec" }))
      + (way === "sofa" || !hasSofa ? "" : button("Відправити на диван", "cat", { arg: "sofa", kind: "sec" }))
      + text(way === "with" ? "Він їздить із тобою в ліфті. Якщо заважає, відправ його на диван." : way === "sofa" ? "Тут він нікому не заважає й дивиться на місто." : "Із собою він піде на будь-який поверх.") + "</div>" };
  }

  const api = { create, menuOf, homeOf, ROWS, CELL, SOFA, HOME };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypLabCat = api;
})(typeof self !== "undefined" ? self : this);
