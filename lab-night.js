/*
 * The night city around the laboratory on a wide screen (lab.js, `nightScene`): a canvas of 1195 x 422 art pixels behind the building.
 * On it: the still picture (assets/lab/night-wide.png), what moves in the city, and the same upside down in the water.
 * The picture and the lists below come from docs/lab/mockups/night-wide/scenes.py.
 */
(function (root) {
  "use strict";
  const W = 1195, H = 422, GROUND = 228, WATER = 233;
  const LEFT = 500; // where the old picture of the building begins
  const PINK = "#FF4FA8", CYAN = "#3FE0FF";
  const FRAME = 42; // ms

  // Pairs x, y: windows that go on and off, stars that twinkle.
  const pairs = (list) => Array.from({ length: list.length / 2 }, (_, i) => [list[i * 2], list[i * 2 + 1]]);
  const WINDOWS = pairs([9,185,21,107,21,152,29,102,45,117,53,189,69,136,73,131,77,101,89,171,175,168,183,123,183,138,187,158,191,88,199,88,199,103,199,133,229,135,237,110,249,170,271,95,271,100,271,135,279,60,283,60,295,105,299,75,299,85,299,165,300,190,331,141,331,161,335,126,339,126,347,146,355,126,383,102,387,87,387,97,391,112,391,127,395,157,435,127,435,167,439,197,458,206,482,185,493,212,498,197,734,179,753,124,761,144,761,149,765,129,785,196,791,94,832,183,839,152,847,112,855,107,855,147,887,139,887,149,899,104,899,159,899,164,899,169,911,69,911,84,911,109,915,59,919,164,967,164,971,89,1007,142,1015,122,1047,165,1067,135,1075,115,1075,185,1088,207,1107,110,1107,175,1111,185,1115,155,1119,155,1127,160,1173,106,1177,166]);
  const STARS = pairs([377,75,488,71,436,65,34,48,819,15,946,57,1019,23,1108,54,438,40,179,5,930,74,46,7,1057,60,271,2,1128,40,1040,12,90,2,765,58,94,65,758,71,72,49,160,41,88,28,449,31,975,8,365,20,1035,37,47,26,1070,57,435,8,948,8,300,28,931,41,878,0,701,24,296,4,19,38,389,29,1168,40,730,11,1047,46,323,70,392,3,819,50,1081,53,1029,48,855,27,741,53,805,5,486,37,198,48,807,1,895,9,1058,12,448,14,469,5,107,12,1171,21,1005,3,1041,25,920,20,1099,68,160,72,332,8,29,35,479,6,104,70,967,77,996,40,274,25]);
  const MASTS = [[186, 20], [287, 0], [802, 26], [904, 0], [395, 38], [1009, 38], [81, 40]];
  const LAMPS = [10, 182, -58, -150, -242, -334, -426, 276, 368, 460, 552, 644].map((x) => LEFT + x);
  // How far every row of the water is moved aside; the first row is right under the embankment.
  const WAVE = [1,2,2,2,1,1,1,0,0,2,2,1,1,2,1,0,-2,-2,-3,-4,-3,-3,-1,-1,0,1,1,2,2,0,1,0,1,1,2,2,3,2,1,1,-1,-1,-3,-3,-3,-3,-2,-2,-1,0,0,1,0,1,0,1,1,1,3,3,3,3,2,1,0,-1,-2,-3,-2,-3,-2,-1,-1,0,0,0,0,-1,0,-1,1,2,2,3,3,4,2,2,0,0,-1,-1,-1,-2,-1,-2,-1,-1,-1,-2,-1,-1,-2,-1,-1,1,2,2,4,3,3,2,1,0,0,0,0,-1,-1,0,0,-1,-1,-2,-2,-2,-2,-2,-1,-1,0,1,2,2,2,2,2,2,0,0,0,0,1,1,0,0,-1,-1,-3,-2,-3,-2,-2,-1,0,0,1,2,2,2,1,1,1,1,1,1,1,1,1,0,-1,-1,-3,-2,-3,-2,-3,-2,-1,0,0,1,2,1,1,1,0,1,2];
  const depth = (row) => (.58 * Math.pow(1 - row / WAVE.length, 1.15) + .05) * .9;

  // Numbers that look random but are the same every time.
  const hash = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

  // Everything that moves, `t` seconds after the start. `c` is the layer above the embankment.
  function city(c, t) {
    const box = (x, y, w, h, colour, alpha = 1) => { c.globalAlpha = alpha; c.fillStyle = colour; c.fillRect(Math.round(x), Math.round(y), w, h); };
    const halo = (x, y, r, colour, alpha) => {
      const light = c.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, colour);
      light.addColorStop(1, colour + "00");
      c.globalAlpha = alpha;
      c.fillStyle = light;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    };

    WINDOWS.forEach(([x, y], i) => {
      const turn = Math.floor(t / (3 + hash(i) * 9) + hash(i + 50) * 7);
      if (hash(turn * 13 + i) < .4) box(x, y, 2, 2, "#19123F", .9);
    });
    STARS.forEach(([x, y], i) => {
      const v = Math.sin(t * (1.4 + hash(i) * 2.4) + i * 2.1);
      if (v > .55) { box(x - 1, y, 3, 1, "#FFFFFF", .5); box(x, y - 1, 1, 3, "#FFFFFF", .5); box(x, y, 1, 1, "#FFFFFF"); }
      else if (v < -.5) box(x, y, 1, 1, "#1B1040", .75);
    });
    MASTS.forEach(([x, y], i) => { if ((t * .9 + i * .37) % 1 < .5) { box(x, y, 2, 2, "#FF4860"); halo(x + 1, y + 1, 9, "#FF4860", .6); } });

    // Flying cars between the towers.
    for (let i = 0; i < 9; i += 1) {
      const right = i % 2 === 0, way = right ? 1 : -1, y = 62 + Math.floor(hash(i + 4) * 60);
      const gone = (way * (38 + hash(i) * 40) * t + hash(i + 8) * (W + 60)) % (W + 60), x = (gone < 0 ? gone + W + 60 : gone) - 30;
      for (let j = 1; j < 9; j += 1) box(x - way * j, y, 1, 1, right ? CYAN : PINK, .6 * (1 - j / 9));
      box(x, y, 2, 1, "#FFFFFF");
      box(x - way, y + 1, 3, 1, right ? "#2A6ACB" : "#A82A6A");
    }

    // The sign of CRYP trembles, a light runs over the coin.
    if (hash(Math.floor(t * 9)) < .16 && t % 4 < 1.2) box(412, 116, 15, 48, "#0A0722", .62);
    for (let y = -13; y <= 13; y += 1) { const x = (t * 26) % 90 - 30 - y * .6; if (x * x + y * y < 150) box(853 + x, 72 + y, 2, 1, "#FFFFFF", .7); }

    // Two trains, far from each other.
    [[330, CYAN], [1100, PINK]].forEach(([from, colour]) => {
      const x = (from + 92 * t) % (W + 344) - 172;
      for (let i = 0; i < 5; i += 1) {
        const car = x + i * 34;
        box(car, 189, 33, 10, "#CFC8FF");
        box(car, 189, 33, 1, "#FFFFFF");
        box(car, 196, 33, 2, colour);
        box(car, 198, 33, 1, "#3A2F86");
        for (let j = 0; j < 5; j += 1) box(car + 3 + j * 6, 191, 4, 4, "#FFE9A8");
      }
      box(x + 169, 190, 3, 8, "#CFC8FF");
      halo(x + 176, 195, 24, "#FFF3CF", .75);
    });

    // The houses next to the laboratory and the street lamps stand in front of all this.
    c.globalAlpha = 1;
    c.fillStyle = "#000";
    c.globalCompositeOperation = "destination-out";
    [[-14, 163, 28, 65], [12, 137, 14, 91], [150, 167, 31, 61], [176, 186, 32, 42], [181, 148, 26, 80]].forEach(([x, y, w, h]) => c.fillRect(LEFT + x, y, w, h));
    LAMPS.forEach((x) => { c.fillRect(x, 177, 2, 51); c.fillRect(x - 4, 174, 10, 4); });
    c.globalCompositeOperation = "source-over";
  }

  // Paints the city on `canvas` (W x H) until stop(). `src`: the still picture; `still`: one frame without movement.
  // cover(paint): from now on `paint(context, LEFT)` puts the building over every frame (the flight into the lift, lab.js).
  function start(canvas, src, still) {
    const out = canvas.getContext("2d"), over = document.createElement("canvas"), picture = new Image();
    over.width = W;
    over.height = GROUND;
    const layer = over.getContext("2d"), born = performance.now();
    let timer = null, stopped = false, building = null, last = 0;

    function draw(t) {
      last = t;
      layer.clearRect(0, 0, W, GROUND);
      city(layer, t);
      out.globalAlpha = 1;
      out.drawImage(picture, 0, 0);
      out.drawImage(over, 0, 0);
      WAVE.forEach((aside, row) => {
        out.globalAlpha = depth(row);
        out.drawImage(over, 0, GROUND - 1 - row, W, 1, -aside, WATER + row, W, 1);
      });
      if (building) building(out, LEFT);
    }
    picture.onload = () => {
      if (stopped) return;
      if (still) { draw(1.2); return; }
      const tick = () => { if (!document.hidden) draw((performance.now() - born) / 1000); };
      tick();
      timer = setInterval(tick, FRAME);
    };
    picture.src = src;
    return { stop() { stopped = true; clearInterval(timer); }, cover(paint) { building = paint; if (last) draw(last); } };
  }

  const api = { start, WINDOWS, STARS, LAMPS, WAVE, W, H, GROUND, WATER };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CrypLabNight = api;
})(typeof window === "undefined" ? globalThis : window);
