/* Логотип на екрані входу: стоїть готовий і горить, згодом усе слово плавно гасне разом, а тоді куби по одному складають його знову.
   Дві картинки однієї сцени, куби вимкнені й увімкнені: друга проступає поверх першої там, де куб уже горить, разом із відблиском на підлозі. */
(() => {
  const box = document.getElementById('authLogo');
  if (!box || !window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const FIRST = 7, REST = 14;                       // секунди спокою: перший раз і між повторами
  const FADE = 2, DARK = .6;                        // усе слово гасне разом, потім коротка темрява
  const STEP = .16, RISE = .45;                     // крок між кубами, скільки розгоряється один куб
  // Слово на картинці: ряди від дальнього до ближнього, 1 — куб світиться, 0 — темний. Камера й розміри кубів ті самі, що в docs/logo/banner.py (level … 66 26).
  // Усі міри — у частках ширини картинки. WORD — висота смуги зі словом; картинка для комп'ютера вища, а смуга в ній посередині.
  const WORD = 510 / 1200, PITCH = .0439, ROWS = ['0111111010011110', '1000100110011001', '1000111001101110', '0111100101101000'];
  const SIN = Math.sin(66 * Math.PI / 180), COS = Math.cos(66 * Math.PI / 180);
  const see = (x, y, z) => { const b = y + 26 * COS, c = z - .2 - 26 * SIN, k = 85 / 36 / (b * COS - c * SIN); return [.5 + x * k, WORD / 2 - (b * SIN + c * COS) * k]; };
  // Обрис куба на картинці: сторони опуклого многокутника [nx, ny, c]; точка всередині, коли nx·x + ny·y ≤ c для кожної. round — радіус закруглених ребер.
  function outline(x, y, half, top, round) {
    const p = [], sides = [];
    for (const a of [round - half, half - round]) for (const b of [round - half, half - round]) for (const z of [.05 + round, top - round]) p.push(see(x + a, y + b, z));
    for (const a of p) for (const b of p) {
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!n) continue;
      const nx = (b[1] - a[1]) / n, ny = (a[0] - b[0]) / n, c = nx * a[0] + ny * a[1];
      if (p.every(q => nx * q[0] + ny * q[1] < c + 1e-9)) sides.push([nx, ny, c + round * 85 / 36 / 26]);
    }
    return sides;
  }
  // Ближчі до камери куби йдуть пізніше: вони закривають попередні. n — номер світного куба, у темного -1.
  let count = 0;
  const CUBES = ROWS.flatMap((row, r) => [...row].map((v, i) => ({ x: ((i >> 2) - 1.5) * 2.28 + (i % 4 - 1.5) * .485, on: v === '1' })).sort((a, b) => Math.abs(b.x) - Math.abs(a.x))
    .map(({ x, on }) => ({ n: on ? count++ : -1, sides: outline(x, (1.5 - r) * .485, on ? .229 : .22, on ? .52 : .41, on ? .065 : .045) })));
  const LIGHTS = Array.from({ length: count }, (_, n) => n);
  const END = FADE + DARK + (count - 1) * STEP + RISE;

  const lit = box.querySelector('img'), canvas = document.createElement('canvas'), layer = document.createElement('canvas'), mask = document.createElement('canvas');
  const g = canvas.getContext('2d'), l = layer.getContext('2d'), m = mask.getContext('2d');
  let dim, start, cube, part, data, visible = false, timer = 0, frame = 0, last = 0, t = 0, rise = [];
  const ease = v => (v = Math.min(1, Math.max(0, v)), v * v * (3 - 2 * v));

  // Для кожної точки маски: які куби її освітлюють і якою мірою. Сам куб світить лише собою; навколо світло сусідів змішується, що далі, то м'якше.
  function prepare() {
    const s = [], c = [], w = [], d = new Float64Array(count), p = PITCH, edge = 4 / lit.naturalWidth;
    mask.width = Math.round(lit.naturalWidth / 5); mask.height = Math.round(mask.width * WORD); data = m.createImageData(mask.width, mask.height);
    for (let y = .5; y < mask.height; y++) for (let x = .5; x < mask.width; x++) {
      const px = x / mask.width, py = y / mask.width, from = c.length; let near = 1, sum = 0, free = 1;   // free — частка точки, не закрита світними кубами
      s.push(from);
      for (const { n, sides } of CUBES) {
        let v = -1; for (const e of sides) { const k = e[0] * px + e[1] * py - e[2]; if (k > v) { v = k; if (n < 0 && v > edge) break; } }
        if (n >= 0) { d[n] = Math.max(0, v); if (d[n] < near) near = d[n]; }
        if (v >= edge) continue;
        const over = Math.min(1, .5 - v / edge / 2);                         // край куба згладжений на ширину точки маски
        for (let j = from; j < w.length; j++) w[j] *= 1 - over;
        free *= 1 - over; if (n < 0) free += over; else { c.push(n); w.push(over); }
      }
      if (free < .01) continue;
      const soft = .02 * p * p + 1.5 * near * p + .3 * near * near, mix = c.length;
      for (let n = 0; n < count; n++) { const k = Math.exp((near * near - d[n] * d[n]) / soft); if (k > .02) { c.push(n); w.push(k); sum += k; } }
      for (let j = mix; j < w.length; j++) w[j] *= free / sum;
    }
    s.push(c.length); start = Uint32Array.from(s); cube = Uint8Array.from(c); part = Float32Array.from(w);
  }

  function draw() {
    if (!lit.naturalWidth) return;                  // вікно щойно змінили, інша картинка ще вантажиться
    const w = Math.min(lit.naturalWidth, Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2))) || 950, h = Math.round(w * lit.naturalHeight / lit.naturalWidth);
    if (canvas.width !== w) { canvas.width = layer.width = w; canvas.height = layer.height = h; }
    const left = 1 - ease(t / FADE), power = LIGHTS.map(n => 255 * Math.max(left, ease((t - FADE - DARK - rise[n] * STEP) / RISE)));
    for (let p = 0; p < start.length - 1; p++) { let v = 0; for (let j = start[p]; j < start[p + 1]; j++) v += power[cube[j]] * part[j]; data.data[p * 4 + 3] = v; }
    m.putImageData(data, 0, 0);
    // Смуга зі словом; над і під нею, де лишилося саме м'яке світло, крайні рядки маски розтягнуті до країв картинки.
    const a = Math.round((h - w * WORD) / 2), b = h - 2 * a, W = mask.width, H = mask.height;
    l.globalCompositeOperation = 'source-over'; l.clearRect(0, 0, w, h); l.imageSmoothingQuality = 'high'; l.drawImage(mask, 0, a, w, b);
    if (a > 0) { l.drawImage(mask, 0, 0, W, 1, 0, 0, w, a); l.drawImage(mask, 0, H - 1, W, 1, 0, a + b, w, a); }
    l.globalCompositeOperation = 'source-in'; l.drawImage(lit, 0, 0, w, h);
    g.clearRect(0, 0, w, h); g.drawImage(dim, 0, 0, w, h); g.drawImage(layer, 0, 0);
  }

  function rest(seconds) { clearTimeout(timer); timer = visible && dim ? setTimeout(begin, seconds * 1000) : 0; }
  // Поки людина вводить дані або триває вхід, логотип просто горить і не відволікає.
  const busy = () => document.hidden || document.querySelector('.auth-card input:focus, .auth-submit:disabled');
  // Черга кубів у випадковому порядку: місце кожного куба від 0 до останнього.
  const shuffle = () => { const place = []; LIGHTS.map(n => [Math.random(), n]).sort((a, b) => a[0] - b[0]).forEach(([, n], k) => { place[n] = k; }); return place; };
  function begin() {
    if (!visible || !dim) return;
    if (busy()) return rest(3);
    if (!start) prepare();
    rise = shuffle();
    t = 0; last = 0; draw(); box.classList.add('is-live'); frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    const d = last ? (now - last) / 1000 : 0;
    if (!last || d > .03) { last = now; t += Math.min(d, .1); if (t >= END) return finish(); draw(); }
    frame = requestAnimationFrame(tick);
  }
  function finish() { cancelAnimationFrame(frame); frame = 0; box.classList.remove('is-live'); rest(REST); }

  // Вимкнена пара до картинки, яку браузер вибрав для цього екрана. Коли вікно змінили й картинка стала іншою, усе готується заново.
  function pair() {
    const image = new Image(), src = lit.currentSrc.replace('-on.', '-off.');
    dim = start = null; finish();
    image.onload = () => { if (src !== lit.currentSrc.replace('-on.', '-off.')) return; dim = image; rest(FIRST); };
    image.src = src;
  }

  canvas.width = 240; canvas.height = Math.round(240 * lit.getAttribute('height') / lit.getAttribute('width')); // ті самі пропорції, щоб форма не зсувалася
  box.append(canvas);
  lit.addEventListener('load', pair);
  if (lit.complete && lit.naturalWidth) pair();
  new IntersectionObserver(list => {
    const now = list[list.length - 1].isIntersecting; if (now === visible) return; visible = now;
    if (!now) finish(); else if (dim) rest(FIRST);
  }).observe(box);
})();
