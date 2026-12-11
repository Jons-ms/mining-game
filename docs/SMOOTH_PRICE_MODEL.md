# Плавна модель курсу (для майбутньої нової криптовалюти)

З 08.12 по 11.12.2026 так рухався курс CRYP. Власнику ця модель сподобалась, але для CRYP вона виявилась
надто спокійною: новачкам важко заробити на коливаннях. Тому 11.12.2026 CRYP повернули на старі «хвилі».
Модель збережено тут, щоб згодом дати її **новій криптовалюті**.

## Як вона поводиться

Ціна змінюється в логарифмі, і кожна частина моделі масштабується часом між кроками. Тому крок раз на 10 с,
раз на 5 хв і раз на годину описують той самий ринок, лише з різною деталізацією:

- **Шум:** випадковий рух ≈0,65 % за 10 с, росте як √часу (≈5 % за 5 хв, ≈22 % за годину).
- **Інерція (`momentum`):** повільний дрейф, тому рухи складаються в тренди випадкової довжини й сили.
  Інерцію треба **зберігати в документі курсу** разом із ціною.
- **Тяжіння до центру** (для CRYP ≈4,1 ₴), повільне: піврозпад відхилення ≈3 години.
- **М'які стіни** біля меж діапазону: ціна від них відштовхується, не б'ючись об межу.
- **Рідкісні стрибки («новини»)** на 5–14 % вгору чи вниз, у середньому ≈2,4 на годину.

Симуляція з діапазоном CRYP 0,25–7 ₴ і кроком 10 с, порівняно з «хвилями»:

| | Хвилі (CRYP зараз) | Плавна модель |
|---|---|---|
| Типовий розмах за годину | ≈126 % | ≈28 % |
| Час вище 6 ₴ | ≈12 % | ≈5 % |
| 5 / 50 / 95 перцентиль | 1,60 / 4,03 / 6,56 | 2,11 / 4,15 / 6,00 |

Висновок: модель реалістична й не малює правильних «парабол», але вона спокійна і рідко доходить до стелі.
Для нової монети центр і стіни треба рахувати від її власного діапазону (`center` = ln(середньої ціни)).

## Параметри та код (як були в `functions/lib/market.js`, комміт `465c200`)

Повна версія файлу: `git show 465c200:functions/lib/market.js`.

```js
// CRYP (new model, owner's request 2026-12-08: the old fixed 4–10-step waves drew near-regular parabolas). Works on the
// logarithm of the price; every part scales with the time since the previous step, so a 10 s step, a 5 min step and a
// 1 h step all describe the same market at a different resolution:
//  - noise: a random move with standard deviation SIGMA per 10 s, growing with √time;
//  - momentum: a slowly changing drift (stored as `momentum`), so moves cluster into trends of random length and strength;
//  - pull to the middle (≈4 UAH, the old algorithm's average) and soft walls near 0.25 and 7 UAH, so it stays in range
//    without hard bounces;
//  - rare jumps of 5–14% up or down ("news").
// Typical moves: ≈0.7% per 10 s, ≈5% per 5 min, ≈22% per hour; the price spends most of the time between 2.5 and 5.7 UAH.
const CRYP_MODEL = {
  unitMs: 10000,        // the noise and momentum below are per 10 s
  maxUnits: 360,        // a step never covers more than 1 h (a longer break moves like 1 h)
  subUnits: 6,          // long steps are computed in 1-minute parts, so the pulls never overshoot
  sigma: 0.0065,        // noise per 10 s (log units)
  rho: 0.98,            // momentum kept per 10 s
  momentumSd: 0.00025,  // momentum change per 10 s
  center: 1.42,         // ln(≈4.1 UAH)
  kappa: 0.0006,        // pull to the center per 10 s
  wallLow: 0.35,        // the soft wall starts this far (log) above 0.25 UAH …
  wallHigh: 0.15,       // … and this far below 7 UAH
  wallPull: 0.02,       // strength of the walls per 10 s at the limit
  jumpRate: 1 / 1500,   // chance of a jump per 10 s (≈2.4 per hour)
  jumpMin: 0.05,
  jumpMax: 0.14
};

function gaussian(random) {
  let u = 0;
  while (u <= 1e-12) u = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

function crypPart(x, momentum, units, random) {
  const p = CRYP_MODEL;
  const lo = Math.log(RATES.cryp.min);
  const hi = Math.log(RATES.cryp.max);
  const kept = Math.pow(p.rho, units);
  const drift = momentum * (1 - kept) / (1 - p.rho);
  let m = momentum * kept + p.momentumSd * Math.sqrt((1 - kept * kept) / (1 - p.rho * p.rho)) * gaussian(random);
  let pull = -p.kappa * (x - p.center) * units;
  if (x - lo < p.wallLow) pull += p.wallPull * units * (1 - (x - lo) / p.wallLow);
  if (hi - x < p.wallHigh) pull -= p.wallPull * units * (1 - (hi - x) / p.wallHigh);
  let dx = drift + pull + p.sigma * Math.sqrt(units) * gaussian(random);
  if (random() < 1 - Math.pow(1 - p.jumpRate, units)) {
    dx += (random() < 0.5 ? -1 : 1) * (p.jumpMin + random() * (p.jumpMax - p.jumpMin));
  }
  let next = x + dx;
  if (next <= lo || next >= hi) {
    next = Math.max(lo, Math.min(hi, next));
    m = -0.5 * m; // turned back at a limit
  }
  return { x: next, momentum: m };
}

function nextCrypPrice(previous, random, elapsedMs = CRYP_MODEL.unitMs) {
  const p = CRYP_MODEL;
  let units = Math.max(1, Math.min(p.maxUnits, Number(elapsedMs) / p.unitMs || 1));
  let state = { x: Math.log(RATES.cryp.clamp(previous.price)), momentum: Number(previous.momentum) || 0 };
  while (units > 1e-9) {
    const part = Math.min(p.subUnits, units);
    units -= part;
    state = crypPart(state.x, state.momentum, part, random);
  }
  const momentum = Number(state.momentum.toFixed(6));
  return {
    price: Number(RATES.cryp.clamp(Math.exp(state.x)).toFixed(4)),
    trendDirection: momentum > 0 ? 1 : momentum < 0 ? -1 : 0,
    trendTicksLeft: 0,
    momentum
  };
}
```

Що ще мінялося разом із моделлю (потрібно й для нової монети):

- `normalizeRate`: читає `momentum` (обмежено −0,05…0,05), за замовчуванням 0;
- `initialRate`: стартовий документ містить `momentum: 0`;
- `combinedRates`: записує `momentum` у `market/rates`, якщо він є;
- `tickMarket` передає в `next(previous, random, nowMs - previous.lastPriceAt)` час від попереднього кроку.

## Промт для створення нової криптовалюти з цією моделлю

> Додай у гру нову криптовалюту **«<НАЗВА>»** (поруч із CRYP і Blue) з діапазоном курсу **<MIN>–<MAX> ₴**
> і стартовою ціною **<START> ₴**. Курс має рухатися «плавною моделлю» з `docs/SMOOTH_PRICE_MODEL.md`
> (код — `git show 465c200:functions/lib/market.js`): винеси її в окрему функцію з параметрами діапазону,
> центр постав на ln(<СЕРЕДНЯ ЦІНА>), стіни рахуй від меж нової монети, зберігай `momentum` у
> `market/rates`. Перед тим як писати код, прожени симуляцію і покажи мені розподіл ціни та розмах
> за годину. Також додай монету в обмін, банк/картки, графік «Біржі», подіум (капітал) і тести —
> так само, як зроблено для Blue (див. `tests/blue-integration.test.js`).
