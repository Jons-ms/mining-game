/* Логотип на екрані входу: стоїть готовий і горить, згодом куби по одному гаснуть, а тоді по одному складають його знову.
   Дві картинки однієї сцени, куби вимкнені й увімкнені: друга проступає поверх першої там, де куб уже горить, разом із відблиском на підлозі. */
(() => {
  const box = document.getElementById('authLogo');
  if (!box || !window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const FIRST = 7, REST = 14;                       // секунди спокою: перший раз і між повторами
  const OUT = .11, FALL = .5;                       // згасання: крок між кубами, скільки гасне один куб
  const DARK = .6, STEP = .16, RISE = .45;          // темрява, крок між кубами, скільки розгоряється один куб
  const PITCH = 0.0439, MASK = 240;
  // Середини кубів на картинці, у частках її ширини.
  const CUBES = [[0.1683,0.1431],[0.2122,0.1431],[0.2561,0.1431],[0.1215,0.183],[0.1186,0.2235],[0.1606,0.2647],[0.2055,0.2647],[0.2505,0.2647],[0.3308,0.1431],[0.3748,0.1431],[0.4187,0.1431],[0.3296,0.183],[0.4624,0.183],[0.3282,0.2235],[0.3729,0.2235],[0.4175,0.2235],[0.3269,0.2647],[0.4618,0.2647],[0.5374,0.1431],[0.6692,0.1431],[0.5376,0.183],[0.6704,0.183],[0.5825,0.2235],[0.6271,0.2235],[0.5832,0.2647],[0.6281,0.2647],[0.7439,0.1431],[0.7878,0.1431],[0.8317,0.1431],[0.7457,0.183],[0.8785,0.183],[0.7476,0.2235],[0.7922,0.2235],[0.8368,0.2235],[0.7495,0.2647]];
  const FADE = (CUBES.length - 1) * OUT + FALL, END = FADE + DARK + (CUBES.length - 1) * STEP + RISE;

  const lit = box.querySelector('img'), canvas = document.createElement('canvas'), layer = document.createElement('canvas'), mask = document.createElement('canvas');
  const g = canvas.getContext('2d'), l = layer.getContext('2d'), m = mask.getContext('2d');
  let dim, start, cube, part, data, visible = false, timer = 0, frame = 0, last = 0, t = 0, rise = [], fall = [];
  const ease = v => (v = Math.min(1, Math.max(0, v)), v * v * (3 - 2 * v));

  // Для кожної точки маски: які куби її освітлюють і якою мірою. Далі від кубів світло сусідів змішується м'якше.
  function prepare() {
    const s = [], c = [], w = [], p = PITCH;
    mask.width = MASK; mask.height = Math.round(MASK * lit.naturalHeight / lit.naturalWidth); data = m.createImageData(mask.width, mask.height);
    for (let y = 0; y < mask.height; y++) for (let x = 0; x < MASK; x++) {
      s.push(c.length); let j = c.length, sum = 0;
      const d = CUBES.map(([a, b]) => Math.hypot((x + .5) / MASK - a, (y + .5) / MASK - b)), near = Math.min(...d);
      const far = Math.max(0, near - .55 * p), soft = .12 * p * p + 1.5 * far * p + .3 * far * far;
      d.forEach((v, n) => { const k = Math.exp((near * near - v * v) / soft); if (k > .02) { c.push(n); w.push(k); sum += k; } });
      for (; j < w.length; j++) w[j] /= sum;
    }
    s.push(c.length); start = Uint32Array.from(s); cube = Uint8Array.from(c); part = Float32Array.from(w);
  }

  function draw() {
    const w = Math.min(lit.naturalWidth, Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2))) || 950, h = Math.round(w * lit.naturalHeight / lit.naturalWidth);
    if (canvas.width !== w) { canvas.width = layer.width = w; canvas.height = layer.height = h; }
    const power = CUBES.map((_, n) => 255 * Math.max(1 - ease((t - fall[n] * OUT) / FALL), ease((t - FADE - DARK - rise[n] * STEP) / RISE)));
    for (let p = 0; p < start.length - 1; p++) { let v = 0; for (let j = start[p]; j < start[p + 1]; j++) v += power[cube[j]] * part[j]; data.data[p * 4 + 3] = v; }
    m.putImageData(data, 0, 0);
    l.globalCompositeOperation = 'copy'; l.imageSmoothingQuality = 'high'; l.drawImage(mask, 0, 0, w, h);
    l.globalCompositeOperation = 'source-in'; l.drawImage(lit, 0, 0, w, h);
    g.clearRect(0, 0, w, h); g.drawImage(dim, 0, 0, w, h); g.drawImage(layer, 0, 0);
  }

  function rest(seconds) { clearTimeout(timer); timer = visible ? setTimeout(begin, seconds * 1000) : 0; }
  // Поки людина вводить дані або триває вхід, логотип просто горить і не відволікає.
  const busy = () => document.hidden || document.querySelector('.auth-card input:focus, .auth-submit:disabled');
  // Черга кубів у випадковому порядку: місце кожного куба від 0 до останнього.
  const shuffle = () => { const place = []; CUBES.map((_, n) => [Math.random(), n]).sort((a, b) => a[0] - b[0]).forEach(([, n], k) => { place[n] = k; }); return place; };
  function begin() {
    if (!visible) return;
    if (busy()) return rest(3);
    if (!start) prepare();
    fall = shuffle(); rise = shuffle();
    t = 0; last = 0; draw(); box.classList.add('is-live'); frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    frame = 0;
    const d = last ? (now - last) / 1000 : 0;
    if (!last || d > .03) { last = now; t += Math.min(d, .1); if (t >= END) return finish(); draw(); }
    frame = requestAnimationFrame(tick);
  }
  function finish() { cancelAnimationFrame(frame); frame = 0; box.classList.remove('is-live'); rest(REST); }

  canvas.width = 240; canvas.height = Math.round(240 * lit.getAttribute('height') / lit.getAttribute('width')); // ті самі пропорції, щоб форма не зсувалася
  box.append(canvas);
  new IntersectionObserver(list => {
    const now = list[list.length - 1].isIntersecting; if (now === visible) return; visible = now;
    if (!now) return finish();
    if (dim) return rest(FIRST);
    const image = new Image();
    image.onload = () => { const ready = () => { dim = image; rest(FIRST); }; lit.complete && lit.naturalWidth ? ready() : lit.addEventListener('load', ready, { once: true }); };
    image.src = 'assets/login/cubes-off.webp';
  }).observe(box);
})();
