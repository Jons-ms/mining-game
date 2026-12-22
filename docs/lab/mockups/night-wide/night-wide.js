/*
 * The moving part of the wide night scene. One canvas of 1195 x 422 art pixels: the still picture, everything that moves over it,
 * and the same things upside down in the water. The laboratory itself (lab-0..4.png) and its neon lie above the canvas.
 */
(function () {
  "use strict";
  const W = 1195, H = 422, GROUND = 228, WATER = 233, CX = 500;
  const PINK = "#FF4FA8", CYAN = "#3FE0FF", AMBER = "#FFAD3D";

  // Numbers that look random but are the same every time.
  const hash = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function createNight(canvas, name, art, data) {
    canvas.width = W; canvas.height = H;
    const out = canvas.getContext("2d"), over = document.createElement("canvas");
    over.width = W; over.height = GROUND;
    const c = over.getContext("2d");
    out.imageSmoothingEnabled = c.imageSmoothingEnabled = false;
    const own = data[name];
    let born = 0, timer = 0, launched = 0, now = 0;

    const box = (x, y, w, h, colour, alpha = 1) => { c.globalAlpha = alpha; c.fillStyle = colour; c.fillRect(Math.round(x), Math.round(y), w, h); };
    const halo = (x, y, r, colour, alpha) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, colour); g.addColorStop(1, colour + "00");
      c.globalAlpha = alpha; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    };
    // Smoke and steam: opaque round puffs on a layer of their own, which is laid down with one transparency.
    const mist = document.createElement("canvas"); mist.width = W; mist.height = GROUND;
    const m = mist.getContext("2d");
    const puff = (x, y, r, light, dark) => {
      const cx = Math.round(x), cy = Math.round(y);
      for (let dy = -r; dy <= r; dy += 1) {
        const half = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
        if (cy + dy >= GROUND) break;
        m.fillStyle = dy > r * .35 ? dark : light; m.fillRect(cx - half, cy + dy, half * 2 + 1, 1);
      }
    };
    const lay = (alpha) => { c.globalAlpha = alpha; c.drawImage(mist, 0, 0); m.clearRect(0, 0, W, GROUND); };
    // Things that stand in front of the moving ones: they are cut out of the layer.
    const hide = (...boxes) => { c.globalAlpha = 1; c.fillStyle = "#000"; c.globalCompositeOperation = "destination-out"; boxes.forEach((b) => c.fillRect(...b)); c.globalCompositeOperation = "source-over"; };
    const lamps = (list) => hide(...list.flatMap((x) => [[x, 177, 2, 51], [x - 4, 174, 10, 4]]));
    const quarter = () => hide([CX - 14, 163, 28, 65], [CX + 12, 137, 14, 91], [CX + 150, 167, 31, 61], [CX + 176, 186, 32, 42], [CX + 181, 148, 26, 80]);

    function windows(t) {
      own.windows.forEach(([x, y], i) => {
        const long = 3 + hash(i) * 9, k = Math.floor(t / long + hash(i + 50) * 7);
        if (hash(k * 13 + i) < .4) box(x, y, 2, 2, "#19123F", .9);
      });
    }
    function stars(t) {
      own.stars.forEach(([x, y], i) => {
        const v = Math.sin(t * (1.4 + hash(i) * 2.4) + i * 2.1);
        if (v > .55) { box(x - 1, y, 3, 1, "#FFFFFF", .5); box(x, y - 1, 1, 3, "#FFFFFF", .5); box(x, y, 1, 1, "#FFFFFF"); } else if (v < -.5) box(x, y, 1, 1, "#1B1040", .75);
      });
    }
    const beacon = (t, list) => list.forEach(([x, y], i) => { if ((t * .9 + i * .37) % 1 < .5) { box(x, y, 2, 2, "#FF4860"); halo(x + 1, y + 1, 9, "#FF4860", .6); } });
    function shooting(t) {
      const k = Math.floor(t / 5), u = (t % 5) / .7;
      if (u > 1) return;
      const x0 = 120 + hash(k + 3) * 900, y0 = 8 + hash(k + 9) * 40;
      for (let i = 0; i < 16; i += 1) box(x0 + u * 90 - i, y0 + (u * 90 - i) * .38, 1, 1, "#FFFFFF", clamp((1 - i / 16) * (1 - u * u), 0, 1));
    }

    // Aurora: three curtains of rays, only where the sky is open. A new picture ten times a second.
    let burnt = -1;
    function aurora(t) {
      const step = Math.floor(t * 10);
      if (step === burnt) return;
      burnt = step;
      m.globalCompositeOperation = "source-over"; m.clearRect(0, 0, W, GROUND); m.globalCompositeOperation = "lighter";
      [[104, 20, 240, 0, 62, .62], [78, 16, 180, 1, 54, .5], [58, 11, 300, 2, 46, .4]].forEach(([base, amp, long, kind, high, power]) => {
        for (let x = 0; x < W; x += 2) {
          const foot = base + amp * Math.sin(x / long * 6.283 + base + t * .22) + amp * .45 * Math.sin(x / long * 15 - t * .35);
          const ray = .5 + .5 * Math.sin(x / 5.3 + 2.4 * Math.sin(x / 33 + t * .5) + t * .9) * Math.sin(x / 14 - t * .4);
          const wide = .5 + .5 * Math.sin(x / 120 + t * .3 + kind * 2), tall = Math.round(high * (.55 + .75 * ray));
          m.globalAlpha = power * (.3 + .7 * ray) * (.35 + .65 * wide);
          m.drawImage(strips[kind], 0, 0, 1, 64, x, Math.round(foot) - tall, 2, tall + 5);
        }
      });
      m.globalCompositeOperation = "destination-in"; m.globalAlpha = 1;
      m.drawImage(art["peaks-sky"], 0, 0);
      m.globalCompositeOperation = "source-over";
    }

    const SCENES = {
      city(t) {
        windows(t);
        stars(t);
        beacon(t, [[186, 20], [287, 0], [802, 26], [904, 0], [395, 38], [1009, 38], [81, 40]]);
        // flying cars between the towers
        for (let i = 0; i < 9; i += 1) {
          const right = i % 2 === 0, speed = 38 + hash(i) * 40, y = 62 + Math.floor(hash(i + 4) * 60);
          const x = ((right ? 1 : -1) * speed * t + hash(i + 8) * (W + 60)) % (W + 60), q = (x < 0 ? x + W + 60 : x) - 30;
          for (let j = 1; j < 9; j += 1) box(q - (right ? j : -j), y, 1, 1, right ? CYAN : PINK, .6 * (1 - j / 9));
          box(q, y, 2, 1, "#FFFFFF"); box(q - (right ? 1 : -1), y + 1, 3, 1, right ? "#2A6ACB" : "#A82A6A");
        }
        // the sign of CRYP trembles, a light runs over the coin
        if (hash(Math.floor(t * 9)) < .16 && t % 4 < 1.2) box(412, 116, 15, 48, "#0A0722", .62);
        const shine = (t * 26) % 90;
        for (let y = -13; y <= 13; y += 1) { const x = shine - 30 - y * .6; if (x * x + y * y < 150) box(853 + x, 72 + y, 2, 1, "#FFFFFF", .7); }
        // the trains
        [[330, CYAN], [1100, PINK]].forEach(([from, colour]) => {
          const length = 172, x = (from + 92 * t) % (W + length * 2) - length;
          for (let i = 0; i < 5; i += 1) {
            const a = x + i * 34;
            box(a, 189, 33, 10, "#CFC8FF"); box(a, 189, 33, 1, "#FFFFFF"); box(a, 196, 33, 2, colour); box(a, 198, 33, 1, "#3A2F86");
            for (let j = 0; j < 5; j += 1) box(a + 3 + j * 6, 191, 4, 4, "#FFE9A8");
          }
          box(x + 169, 190, 3, 8, "#CFC8FF"); halo(x + 176, 195, 24, "#FFF3CF", .75);
        });
        quarter();
        lamps([CX - 58, CX - 150, CX - 242, CX - 334, CX - 426, CX + 276, CX + 368, CX + 460, CX + 552, CX + 644, CX + 10, CX + 182]);
      },

      bridge(t) {
        stars(t);
        shooting(t + 4.6);
        beacon(t, [[306, 6], [890, 6]]);
        // light runs down the cables
        [[304, CYAN, PINK], [888, PINK, CYAN]].forEach(([p, a, b]) => {
          for (let k = 1; k < 14; k += 1) [-1, 1].forEach((side) => {
            const x1 = p + side * k * 13, y0 = 34 + k * 5;
            if (x1 > 488 && x1 < 705) return;
            const u = (t * .55 + k * .045) % 1.25;
            for (let i = 0; i < 9; i += 1) { const v = u - i * .012; if (v > 0 && v < 1) box(p + 2 + (x1 - p - 2) * v, y0 + (200 - y0) * v, 1, 1, "#FFFFFF", 1 - i / 9); }
            if (u < 1) box(x1, 199, 1, 1, k % 2 ? a : b);
          });
        });
        // the cars: white lights to the right, red to the left
        for (let i = 0; i < 46; i += 1) {
          const right = i % 2 === 0, speed = 46 + hash(i) * 26, span = W + 40;
          const x = (((right ? speed : -speed) * t + hash(i + 7) * span) % span + span) % span - 20, y = right ? 198 : 196;
          for (let j = 2; j < 9; j += 1) box(x - (right ? j : -j), y, 1, 1, right ? "#FFE9A8" : "#FF4860", .5 * (1 - j / 9));
          box(x, y - 1, 3, 1, "#2A1F6A"); box(x, y, 2, 1, right ? "#FFFFFF" : "#FF6A7C"); halo(x + 1, y, 5, right ? "#FFE9A8" : "#FF4860", .5);
        }
        quarter();
        hide([296, 196, 21, 4], [880, 196, 21, 4]);
        const list = [CX + 10, CX + 182];
        for (let x = CX - 80; x > 0; x -= 46) list.push(x);
        for (let x = CX + 274; x < W; x += 46) list.push(x);
        lamps(list);
      },

      peaks(t) {
        aurora(t);
        c.globalAlpha = 1; c.drawImage(mist, 0, 0);
        stars(t);
        shooting(t + 4.7);
        // the blades of the wind turbines
        data.turbines.forEach(([x, y, r], i) => {
          for (let k = 0; k < 3; k += 1) {
            const a = t * (1.5 + (i % 3) * .22) + i + k * 2.0944, dx = Math.cos(a), dy = Math.sin(a);
            for (let q = 1; q <= r; q += 1) {
              const px = x + 1 + dx * q, py = y + dy * q;
              box(px, py, q < r * .55 ? 2 : 1, q < r * .55 ? 2 : 1, "#FFFFFF"); if (q < r * .75) box(px - dy * 1.2, py + dx * 1.2, 1, 1, "#9FB0EE");
            }
          }
          box(x - 1, y - 1, 4, 4, "#FFFFFF"); if ((t + i * .3) % 1.6 < .5) { box(x, y - 4, 2, 2, "#FF4860"); halo(x + 1, y - 3, 8, "#FF4860", .6); }
        });
        // smoke over the cabins
        [[150, 26], [352, 24], [236, 20], [762, 24], [868, 26], [1040, 22], [52, 22]].forEach(([x, w], i) => {
          for (let k = 0; k < 7; k += 1) { const u = (t * .22 + k / 7 + i * .13) % 1, s = 2 + Math.round(u * 5); box(x + w - 6 + Math.sin(u * 7 + i) * 3 + u * 9, 199 - u * 34, s, s, "#B9C6F4", .36 * (1 - u)); }
        });
        // snow
        for (let i = 0; i < 150; i += 1) {
          const near = i % 3 === 0, y = (hash(i) * GROUND + t * (near ? 26 : 13) * (.8 + hash(i + 2) * .5)) % GROUND;
          box((hash(i + 5) * W + Math.sin(t * .8 + i) * 6 + t * 5) % W, y, 1, 1, "#FFFFFF", near ? .85 : .45);
        }
      },

      port(t) {
        stars(t);
        beacon(t, [[355, 55], [131, 67], [259, 104], [35, 104], [772, 82], [794, 96]]);
        windows(t);
        // steam of the cooling towers and smoke of the chimneys
        [[858, 105, 22, 30, 6], [944, 91, 26, 34, 7], [773, 82, 1, 30, 2], [795, 96, 1, 30, 2]].forEach(([x, y, half, count, big], j) => {
          for (let k = 0; k < count; k += 1) {
            const u = 1 - ((k / count - t * .1 + j * .07) % 1 + 1) % 1, sway = (hash(k + j * 40) - .5) * half * 1.7;
            const r = Math.round(big * (.5 + u * 2) * (u > .8 ? (1 - u) * 5 : 1));
            if (r > 0) puff(x + sway * (1 - u * .2) + u * u * 58 + Math.sin(u * 6 + k) * 2, y - u * 100 - r * .5 + 4, r, "#CBBEF0", "#9A84CC");
          }
        });
        lay(.6);
        // the trolleys of the cranes carry containers
        [[334, 0], [110, 2.4]].forEach(([x, late]) => {
          const u = (t * .16 + late * .2 + .08) % 1, out_ = u < .5 ? u * 2 : 2 - u * 2, e = out_ * out_ * (3 - 2 * out_);
          const tx = x - 62 + e * 42, drop = 126 + Math.sin(u * 6.283) * 14 + 8;
          box(tx, 111, 12, 3, "#FFE2A8"); box(tx + 1, 114, 1, drop - 114, "#C9B8F0"); box(tx + 10, 114, 1, drop - 114, "#C9B8F0");
          box(tx - 5, drop, 22, 2, "#FFE2A8"); box(tx - 5, drop + 2, 22, 9, late ? "#2A8AB8" : "#D8406E"); for (let k = 0; k < 6; k += 1) box(tx - 3 + k * 3 + (k > 2 ? 1 : 0), drop + 4, 1, 5, late ? "#1A4A78" : "#7A1E4A");
        });
        // sparks of a welder between the containers
        if (t % 1.7 < .9) for (let k = 0; k < 9; k += 1) { const u = (t * 2.4 + hash(k)) % 1; box(326 + (hash(k + 5) - .5) * 26 * u, 224 - 9 * u + 14 * u * u, 1, 1, k % 2 ? "#FFF3CF" : "#7DD3FC", 1 - u); if (!k) halo(326, 224, 11, "#BFE0FF", .8); }
        const list = [CX + 10, CX + 182];
        for (let x = CX + 226; x < W; x += 72) list.push(x);
        lamps(list);
      },

      space(t) {
        stars(t);
        shooting(t + 4.4);
        beacon(t, [[873, 72], [432, 176], [239, 159], [126, 172]]);
        const x = data.pad, gone = launched ? now - launched : -1;
        const fire = gone > 0, up = gone > .35 ? 34 * (gone - .35) ** 2 * 1.9 : 0, y = 112 - up + (fire && up < 3 ? Math.round(hash(Math.floor(now * 30))) : 0);
        const flame = (n) => { // the fire under the rocket
          for (let i = 0; i < n; i += 1) {
            const half = Math.max(0, Math.round((1 - i / n) * 5 + hash(i + Math.floor(now * 24) * 7) * 2 - .6));
            box(x - half, y + 99 + i, half * 2 + 1, 1, i < n * .3 ? "#FFFFFF" : i < n * .6 ? "#FFE28A" : i < n * .82 ? "#FF9A3D" : "#FF4F7A", 1 - i / n * .5);
          }
          halo(x, y + 104, 66, "#FF9A3D", .6);
        };
        if (fire) { // the trail, then the clouds that roll to both sides of the pad
          for (let k = 0; k < 34; k += 1) {
            const h = k / 34 * 230; if (h > up - 26) break;
            const old = clamp((up - h) / 200, 0, 1), r = 3 + Math.round(old * 7 + hash(k) * 2);
            puff(x + (hash(k + 4) - .5) * 9 * old, 206 - h, r, old < .3 ? "#FFE0B0" : "#C9BCEE", old < .3 ? "#FFC08A" : "#B6A8E4");
          }
          lay(.7);
          for (let k = 0; k < 74; k += 1) {
            const age = gone - (73 - k) / 74 * .9; if (age < 0) continue;
            const side = k % 2 ? 1 : -1, far = 1 - Math.exp(-age * 2.4), r = Math.round(2 + Math.min(11, age * 11) * (.5 + hash(k + 9) * .6));
            const warm = 1 - age * .8 - hash(k + 2) * .15;
            puff(x + side * far * (14 + hash(k + 30) * 72), 222 - r * .7 - Math.min(20, age * 12) * hash(k + 60), r,
              warm > .6 ? "#FFF0C8" : warm > .25 ? "#FFC79A" : "#CFC2F2", warm > .6 ? "#FFB45A" : warm > .25 ? "#D8708A" : "#8E7CC8");
          }
          lay(.94);
        }
        if (!fire || up < 260) {
          if (fire) flame(Math.round(clamp(up * .9, 7, 46)));
          c.globalAlpha = 1; c.drawImage(art.rocket, x - 14, Math.round(y));
          if (!fire) { // it breathes cold steam while it waits
            for (let k = 0; k < 10; k += 1) { const u = (t * .5 + k / 10) % 1; puff(x - 9 - u * 13, 168 + (k % 3) * 14 + u * 9, Math.round(1 + u * 3), "#DDE4FF", "#A9B4EC"); }
            lay(.42);
          }
        }
        quarter();
        lamps([CX + 10, CX + 182, CX + 236, CX + 424]);
      }
    };

    // Colours of the aurora, from the top to the foot.
    const strips = [["#5A3BFF00", "#3FA0FF55", "#36F0A8", "#D8FFE8", "#36F0A800"], ["#A24BFF00", "#8B6CFF66", "#36D8E0", "#C8FFF4", "#36D8E000"], ["#FF4FA800", "#C050FF66", "#7A6CFF", "#C8C8FF", "#7A6CFF00"]].map((stops) => {
      const strip = document.createElement("canvas"); strip.width = 1; strip.height = 64;
      const s = strip.getContext("2d"), g = s.createLinearGradient(0, 0, 0, 64);
      [0, .4, .82, .93, 1].forEach((at, i) => g.addColorStop(at, stops[i]));
      s.fillStyle = g; s.fillRect(0, 0, 1, 64);
      return strip;
    });

    function draw(time) {
      now = time;
      c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.clearRect(0, 0, W, GROUND);
      SCENES[name](time);
      out.globalAlpha = 1;
      out.drawImage(art[name], 0, 0);
      out.drawImage(over, 0, 0);
      for (let i = 0; i < H - WATER; i += 1) {
        out.globalAlpha = data.fade[i] * .9;
        out.drawImage(over, 0, GROUND - 1 - i, W, 1, -data.wave[i], WATER + i, W, 1);
      }
    }
    function tick() { draw((performance.now() - born) / 1000); }
    return {
      draw,
      start() { this.stop(); born = performance.now(); launched = 0; tick(); timer = setInterval(tick, 42); },
      stop() { clearInterval(timer); timer = 0; },
      // The player comes in: only the rocket cares.
      enter() { launched = (performance.now() - born) / 1000 + .05; },
      enterAt(time) { launched = time; }
    };
  }

  const api = { createNight, W, H, CX };
  if (typeof module !== "undefined") module.exports = api; else window.NightWide = api;
})();
