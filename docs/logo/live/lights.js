/* Живе світло банера CRYP.
   Дві картинки тієї самої сцени: куби вимкнені (off) й увімкнені (on). Для кожного пікселя відомо, які куби його освітлюють,
   тому картинка on проступає поверх off рівно настільки, наскільки горить кожен куб, разом із відблиском на підлозі. */
function crypLights(canvas, opt = {}) {
  const MW = 320, L = document.createElement('canvas'), M = document.createElement('canvas');
  const g = canvas.getContext('2d'), l = L.getContext('2d'), m = M.getContext('2d');
  let on, off, cubes = [], start, idx, w8, mask, mode = 'live', speed = 1, t = 0, last = 0, run = true, raf = 0, seen = true, taps = [];
  const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  const ease = v => (v = clamp(v), v * v * (3 - 2 * v));

  // Скільки горить куб c (0..1) у мить t. Без різких спалахів усього напису: частіше ніж тричі на секунду нічого великого не блимає.
  const MODES = {
    live(c, n, t) {
      let b = .95 + .05 * Math.sin(t * (.7 + rnd(n) * .8) + rnd(n + 9) * 6.3);
      for (let k = 0; k < 2; k++) {
        const T = 1.7, s = t / T + k * .5, e = Math.floor(s), d = (s - e) * T;
        if (Math.floor(rnd(e * 2 + k + 40) * cubes.length) === n) b *= 1 - .93 * (d < .14 ? ease(d / .14) : 1 - ease((d - .3) / .9));
      }
      return b;
    },
    wave(c, n, t) { const p = (t / 3.6 % 1) * 1.7 - .35, d = (c.x - p + c.y * .12) / (c.x > p ? .1 : .26); return .36 + .64 * Math.exp(-d * d); },
    mine(c, n, t) {
      const T = 9.5, e = Math.floor(t / T), d = t - e * T, order = cubes.map((_, i) => i).sort((a, b) => rnd(a + e * 50) - rnd(b + e * 50));
      const a = d - .4 - order.indexOf(n) * .13, end = 1 - ease((d - 8.1) / .9);
      return a < 0 ? 0 : end * (a < .09 ? a / .09 : .8 + .2 * Math.cos(Math.min(a * 5, 6.283)));
    },
    neon(c, n, t) {
      const T = 11, e = Math.floor(t / T), d = t - e * T, a = d - .3 - c.i * .75, end = 1 - ease((d - 10.2) / .5);
      const st = a => a < 0 ? 0 : a < .08 ? .8 : a < .36 ? .06 : a < .44 ? .65 : a < .74 ? .1 : .9 + .1 * Math.min(1, (a - .74) * 4);
      let b = st(a); const f = d - 6.2; if (f > 0 && f < 1 && c.i === Math.floor(rnd(e + 3) * 4)) b *= st(f + .36);
      return b * end * (.975 + .025 * Math.sin(t * 9 + c.i));
    },
    pulse(c, n, t) { return .3 + .7 * (.5 - .5 * Math.cos(t * 6.283 / 3.4)); },
    still() { return 1; }
  };

  function prepare() {
    const ratio = on.naturalHeight / on.naturalWidth; M.width = MW; M.height = Math.round(MW * ratio);
    const s = [], I = [], W = []; mask = m.createImageData(M.width, M.height);
    for (let y = 0; y < M.height; y++) for (let x = 0; x < MW; x++) {
      s.push(I.length); let min = 9, sum = 0, j = I.length;
      const d = cubes.map(c => { const v = Math.hypot((x + .5) / MW - c.x, (y + .5) / MW - c.y); if (v < min) min = v; return v; });
      const p = cubes[0].p, e = Math.max(0, min - .55 * p), q = .12 * p * p + 1.5 * e * p + .3 * e * e;
      d.forEach((v, n) => { const w = Math.exp((min * min - v * v) / q); if (w > .02) { I.push(n); W.push(w); sum += w; } });
      for (; j < W.length; j++) W[j] /= sum;
    }
    s.push(I.length); start = Uint32Array.from(s); idx = Uint8Array.from(I); w8 = Float32Array.from(W);
  }

  function draw() {
    if (!on) return;
    const w = Math.min(on.naturalWidth, Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2))) || 800, h = Math.round(w * on.naturalHeight / on.naturalWidth);
    if (canvas.width !== w) { canvas.width = L.width = w; canvas.height = L.height = h; }
    taps = taps.filter(a => t - a.t < 3);
    const lit = cubes.map((c, n) => {
      let b = clamp((MODES[mode] || MODES.still)(c, n, t));
      for (const a of taps) { const d = t - a.t - Math.hypot(c.x - a.x, c.y - a.y) / .75; if (d > 0) { const k = d < .1 ? d / .1 : Math.exp((.1 - d) / .28); b = b > .5 ? b * (1 - .92 * k) : b + (1 - b) * k; } }
      return b * 255;
    });
    for (let p = 0, a = mask.data; p < start.length - 1; p++) { let v = 0; for (let j = start[p]; j < start[p + 1]; j++) v += lit[idx[j]] * w8[j]; a[p * 4 + 3] = v; }
    m.putImageData(mask, 0, 0);
    l.globalCompositeOperation = 'copy'; l.imageSmoothingQuality = 'high'; l.drawImage(M, 0, 0, w, h);
    l.globalCompositeOperation = 'source-in'; l.drawImage(on, 0, 0, w, h);
    g.drawImage(off, 0, 0, w, h); g.drawImage(L, 0, 0);
    if (opt.frame) opt.frame(canvas);
  }
  function tick(now) { raf = 0; const d = Math.min(.1, (now - last) / 1000); if (d > .026) { last = now; t += d * speed; draw(); } go(); }
  function go() { if (run && seen && !raf && !document.hidden) raf = requestAnimationFrame(tick); }
  document.addEventListener('visibilitychange', go);
  if (window.IntersectionObserver) new IntersectionObserver(e => { seen = opt.always || e[e.length - 1].isIntersecting; go(); }).observe(canvas);
  new ResizeObserver(draw).observe(canvas);
  canvas.addEventListener('pointerdown', e => { const r = canvas.getBoundingClientRect(); taps.push({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.width, t }); });

  const pic = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  return {
    async scene(offSrc, onSrc, list) {
      const [a, b] = await Promise.all([pic(offSrc), pic(onSrc)]); off = a; on = b;
      const k = on.naturalHeight / on.naturalWidth; cubes = list.map(([i, q, r, x, y, p]) => ({ i, q, r, x, y: y * k, p })); prepare(); draw(); go();
    },
    mode(v) { mode = v; t = 0; taps = []; draw(); go(); },
    speed(v) { speed = v; },
    play(v) { run = v; go(); },
    at(v) { t = v; draw(); }
  };
}
