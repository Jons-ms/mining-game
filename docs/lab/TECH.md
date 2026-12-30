# Лабораторія: технічне завдання

Основа — `main`, коміт 7dca662. Технічний план затверджено власником 2026-12-22.

## 1. Файли

| Файл | Що там |
|---|---|
| `functions/lib/lab-rules.js` | числа, рецепти, рівні, формули карти. Без Firebase |
| `functions/lib/lab-engine.js` | увесь стан лабораторії: дорахунок часу, роботи станків, дії гравця, рахунки. Чисті функції, без Firebase |
| `functions/lib/market-store.js` | читання спільних курсів CRYP і Blue (`market/rates`) |
| `functions/lib/lab-service.js` | читання й запис Firestore у транзакціях |
| `functions/index.js` | одна нова функція `labAction` і зміни з розділу 7 |
| `functions/test/lab-*.test.js` | тести |
| `lab.js`, `lab-book.js`, `lab.css` | лабораторія у браузері. Завантажуються лише під час входу в неї |
| `functions/lib/lab-design.js` | поверх «Дизайн»: ціни шаблонів і перевірка всього, що надсилає браузер. Без Firebase |
| `functions/lib/lab-coins.js` | власні монети й Ринок: партії, резерви, торгівля. Без Firebase |
| `lab-exchange.js` | поверх «Ринок монет» у браузері: зала, меню, підказка Фонду (`sharesFor`) |
| `lab-cat.js` | котик. Сервер про нього не знає: де він живе, пам'ятає браузер (`crypLabCat:{uid}` у localStorage) |
| `lab-studio.js`, `lab-paint.js` | поверх «Дизайн» у браузері: меню і малювання. Список шаблонів звіряє `tests/lab-design.test.js` |
| `lab-numbers.js` | копія чисел для браузера; тест звіряє її з `lab-rules.js` (як `electricity.js` і `tests/electricity.test.js`) |
| `tests/lab-*.test.js` | клієнтські тести |

Банер на Фермі й розділ у Магазині — у `game.js` та `index.html`. Картинки лабораторії на Фермі не завантажуємо, крім `banner.png`. До файлів із `?v=` додавай нову версію.

## 2. Дані

### `labs/{uid}` — закрито для браузера

У документі є таємниці (правильні місця повзунків, момент поломки), тому браузер отримує лише те, що віддала функція.

```js
{
  schema: 1,
  openedAt, settledAt,                 // ms; settledAt: up to when the field has been counted
  machines: { mem: { level: 1, job: null }, cool, power, board, firm },
  multi: null,                         // or { level, job }
  servers: [{ columns: 1, slots: [null × 6] }, null, null],
  raw: { cu, al, pl, si },             // grams, integers
  chips: { cryp, blue, bitc },
  parts: { mem: { "0": 2, "352": 1 }, cool: {}, power: {}, board: {}, firm: {} },
  tries: { mem: [{ q, sliders: [time, a, b, c] }], ... }, // the last 10 attempts, the newest first; the browser gets [q, time, a, b, c]
  field: { [cardId]: Card },           // cards that stand on a server
  vault: { uah, cryp, blue, bitc },
  fund,
  electricity: { meterHour, meterKwMs, autoPay: false, bills: [], debt: 0, prepaid: 0 },
  dRate,                               // Bitc per hour this lab has in D right now
  coinCards: {},                       // { m1: "3005…" }: the cards of the coins of other players this one has ever bought
  numbers: null,                       // or { uah: "3001…", cryp: "3002…", blue: "3003…", bitc: "3004…" }: the cards of the vault
  sentBitc: { day, bitc },             // Bitc sent out of the vault today (Kyiv day), 20 at most; a cancelled transfer gives it back
  topUp: { day, uah },                 // ₴ from the ordinary bank into the own vault today (Kyiv day)
  days: { "2026-12-23": { cryp, blue, bitc, light, fund } }, // mined, ₴ paid for the light, ₴ that came into the Fund; the last 14 days, no zeros
  parts.chip,                          // { "360": 1 }: chips of an own coin that are not bound yet
  bound: { c1: { "360": 1 } },         // bound chips by coin (the id of the coin in the design)
  mined: { c1: 917.4 },                // mined own coins that wait for a batch
  feeds: { c1: { share: 40, due: 512.3 } }, fedAt, // coins on the market: % of the Fund, and what is not in their reserves yet
  coinNews: [],                        // the last 20: { id, at, kind: "sold" | "closed", coin, tick, n, sum, nick? }
  bookOpened: false,
  secret: { mem: [a, b, c], ... },     // 0–100, never leaves the server
  ops: []                              // the last 30 operation ids
}
```

- **Відсоток зберігаємо цілим числом чвертей** `q = відсоток × 4` (0–400), бо крок вдалості 0,25 %. Ключ у `parts` — `q`, значення — кількість. Так документ не росте разом зі складом.
- `job`: `{ kind: "make" | "improve" | "repair" | "melt", startedAt, endsAt, ... }`; для `improve` — `sliders`, для `repair` — `cardId`, для `melt` — `part`, `q`, а для цілої карти `part: "card"` і `chip` (самої карти вже немає).

### `labs/{uid}/cards/{cardId}` — карти на складі й у ремонті

```js
Card = { id, chip, parts: [q mem, cool, power, board, firm], limitMs, workedMs, worn, madeAt }
```

Під час встановлення карта переходить із підколекції в `field`, під час зняття — назад, в одній транзакції. Список карт складу браузер просить лише тоді, коли відкрито склад, сервер або мультистанок.

### `labs/{uid}/design/main` — поверх «Дизайн»

```js
{
  schema: 1,
  own: { "paint:gold": true },          // bought templates, "list:id"
  order: ["view", ..., "show"],          // the machines from left to right
  exhibit: { kind: "card" | "coin" | "bank", card, coin }, // "coins" is only in documents of 2026-12-25; the browser reads it as "coin"
  coins: [{ id: "c1", name, tick, tape, form, shape, metal, edge, ..., mix: [hue, light], sign, motto, scene, sky, frame, ink, gleam, issued? }], // up to 20
  paints: { own1: "#5ad85a" }, metals: { metal1: [5 colours] }, drawings: { my1: ["r..", ".r."] },
  looks: [look],                        // «Мої вигляди»: looks kept for other cards
  gone: ["my1", "own2"]                 // deleted by the player, kept while a card or a coin is still made of them
}
```

Таємниць тут немає, але браузер отримує документ лише через `labAction`. Його читають тільки `state`, `buy` і дії `design*`; у відповідях інших дій поля `lab.design` немає.

Вигляд карти — поле `look` у самій карті (на складі, на сервері, в ремонті): `{ paint, pattern, fan, c1, c2, glow, mix?, stickers: [{ id, x, y, side }], texts: [{ v, style, size, color, x, y, side, turn }] }`. Свої кольори й малюнки (`own1`, `my1`) карта називає за ключем із документа дизайну. У нового власника їх немає, тому під час продажу `packLook()` (`lab-design.js`) вписує їх у саму карту: поле `came: { own: ["sticker:dragon"], paints: { x1: "#5ad85a" }, drawings: { x2: ["r..", ".r."] } }`, а в `look` стоять уже `x1`, `x2`. `own` — платні шаблони, які є на карті. `checkLook(design, look, came)` дозволяє все це лише на цій карті; `came` щоразу збирається наново з того, що є на карті, тож не росте від власника до власника. Коли річ повертається продавцеві, карта та сама, що була.

### `labMarket/main` — Аукціон

Увесь ринок в одному документі, тож глянути на нього — одне читання.

```js
{
  schema: 1, rev: 41,                    // grows with every change
  lots: [{ id, mode: "bid" | "lot", uid, nick, item, start | price, startedAt, endsAt?, n: 3, bidders: [uid],
           bids: [{ uid, nick, amount, at }] }],   // the last 4 bids; n: how many there were
  orders: [{ id, uid, nick, want: { type: "card", chip, min } | { type: "part", part, min }, price, at }]
}
// item: { type: "part", part, q } | { type: "card", card: the whole card with limitMs and workedMs, pack: { look, came } | null }
```

- Чисті правила — `functions/lib/lab-market.js`, робота з Firestore — `lab-service.js` (`trade`, `look`, `openBoard`, `leaveBoard`).
- Річ на продажу є лише тут, на складі продавця її вже немає. Гроші провідної ставки й замовлень теж лежать тут.
- Гроші й речі рухаються **однією транзакцією** між ринком і лабораторіями. Лабораторію того, хто діє, дораховуємо; чужу — ні: у неї лише додаються ₴, деталь, карта й новина (`merge`), як у переказах. Якщо чужої лабораторії вже немає, її частину пропускаємо.
- **Планувальника немає.** Закінчені торги закриває перший, хто гляне на ринок після `endsAt`: `openBoard()` на вході в лабораторію й під час `marketLook`, `trade()` перед кожною дією.
- Браузер отримує лише `publicBoard()`: без `uid`, `limitMs` і точних `workedMs` (є `workedH`, цілі години). Поле `mine` — своє, `was` — чи ставив гравець на цю річ.
- `labs/{uid}.news` — останні 20 новин `{ id, at, kind: "won" | "sold" | "unsold" | "outbid" | "brought" | "removed", item, ... }`. Що вже прочитано, пам'ятає пристрій (`localStorage`, `crypLabNews:<uid>`).

### `labCoins/main` — Ринок монет

Усі монети всіх гравців в одному документі: `{ schema: 1, rev, data, updatedAt }`, де `data` — рядок JSON. Рядок тому, що всередині є списки у списках (графік), яких Firestore не бере, і тисячі полів, які він індексував би.

```js
{
  ids, codes: 3005,                       // the last first-four-digits given to a coin
  names: { [uid]: nick },
  coins: { m1: { id: "m1", uid, code: "3005", drawn: "c1", name, tick, design, batch, openedAt, start, issued, left, reserve, share, rest, last, earned,
                 flow: { first, days }, hist: [[at, price]] } },   // up to 64 points
  offers: [{ id, uid, coin: "m1", n, price, cost }],
  hold: { [uid]: { m1: { n, cost } } },
  sent: [{ id, from, to, coin: "m1", n, fee, cost }]   // on the way from card to card; id: the transfer in transfers/
}
```

- У монети дві назви: `m1` на Ринку і `c1` (`drawn`) у дизайні творця. Творець бачить і надсилає `c1`, інші — `m1`. `publicBoard()` не віддає `uid`; `share`, `rest`, `earned`, `closing` бачить лише творець.
- `design` — вигляд монети разом зі своїми кольорами й малюнком творця (`packCoin`, поле `made`), бо в інших гравців їх немає.
- Монету створює перша прив'язка чипа (`bind`), в одній транзакції з лабораторією й дизайном. Скільки монет у гравця, не рахуємо: до 5 відкритих партій перевіряє `issue`, а місце в документі — `create` (`ROOM`, 600 КБ). Графік закритої партії не зберігаємо.
- `code` — перші чотири цифри карток монети. Монети, створені до карток, отримують їх під час читання (`newBoard`) за порядком появи; зберігаються з першим записом документа.
- **Картка купленої монети:** `exchange()` після купівлі, а для куплених раніше `lateCards()` на вході (`state`). Номер лежить у `labs/{uid}.coinCards` і в `cardNumbers/{номер} = { uid, currency: "coin:m1", bank: "lab" }`. `deleteAccount` їх видаляє.
- **Фонд → резерви.** `toFund()` ділить кожне надходження одразу, але частки монет збираються в `labs/{uid}.feeds.due`, щоб не писати спільний документ із кожним heartbeat. У резерв їх переносить `feed()`: перед кожною дією творця на Ринку, а інакше раз на годину гри (`pourDue` в `enter()` і `act()`). Тож ціна резерву може відставати щонайбільше на годину гри творця.
- `perDay` (прогноз) — середнє надходження Фонду за останні 7 днів × частка. Творець перестав грати — за тиждень прогноз падає до нуля.
- Гроші іншим гравцям (продаж, 3 %, закриття) додаються до їхніх `vault.uah` і `coinNews` тією ж транзакцією, без дорахунку часу, як на Аукціоні.

### Картки Сховища й перекази

- Номери роздає перша дія `labAction` після оновлення (`state` теж) або `buy`: `labs/{uid}.numbers` і `cardNumbers/{номер} = { uid, currency, bank: "lab", createdAt }` в одній транзакції. `deleteAccount` їх видаляє.
- `transfers/{id}` має `fromBank` і `toBank: "lab"`, коли гроші йдуть зі Сховища чи в нього. Немає поля — звичайний Банк.
- Гроші в Сховище гравця, якого немає в грі, лише додаються до `vault`; дорахунок часу при цьому не запускається.

### `labConfig/access` — хто бачить лабораторію

```js
{ open: false, testers: ["uid"], hidden: ["uid"] }
```

- `open: false` — лабораторію бачать лише `testers`. `open: true` — усі. Документа немає — ніхто.
- `hidden` — акаунти, яких не показуємо на Подіумі й не рахуємо в S і D курсу Bitc (адмін-акаунт власника).
- Документ створює власник у консолі Firebase. UID не можна записувати в код: репозиторій публічний. Читати з кешем на 60 с.
- Закрито для браузера. `initPlayer` повертає `labOpen: true | false`; без нього банера й розділу в Магазині немає. `labAction` перевіряє доступ сама.

### `players/{uid}` — два нові поля

- `hasLab` — чи є лабораторія (щоб не читати `labs` для інших гравців).
- `seenAt` — час сервера, коли гравець востаннє був у грі.

Обидва треба додати в `newState` і `normalizeState` в `engine.js`. **Зараз `normalizeState` відкидає невідомі поля, а документ записується повністю, тому інакше перше ж збереження їх зітре.**

### Правила Firestore

Явна заборона `read, write` для `labs/{uid}`, `labs/{uid}/cards/{cardId}`, `labs/{uid}/design/{docId}`, `labConfig/{docId}`, `labMarket/{docId}`, `labCoins/{docId}`.

## 3. Дорахунок часу — найважливіше місце

Одна чиста функція `settleLab(lab, { seenAt, nowMs })`. Усе рахується від часу сервера.

**Онлайн чи ні.** Якщо `nowMs − seenAt ≤ 90 с`, увесь час від `settledAt` до `nowMs` гравець був у грі. Інакше він був у грі до `seenAt`, а далі його не було: кожна карта працює ще `min(відсутність, її час без гравця)`, відлік від `seenAt`.

**Хто дораховує.** Гравець може повернутися через будь-яке з шести місць, що дораховують майнінг ферми: `initPlayer`, `heartbeat`, `gameAction`, `openBankAccount`, переказ (`transfer-service.create`), депозит (`deposit-service.open`). Якщо після перерви першою прийде дія, а не heartbeat, і вона просто оновить `seenAt`, лабораторія зарахує години відсутності як гру. Тому:

- усі шість місць і `labAction` викликають **одну спільну функцію**: прочитати гравця; якщо є `hasLab` і перерва довша за 90 с, у тій самій транзакції дорахувати й записати лабораторію; лише потім поставити `seenAt = nowMs`;
- якщо перерви немає, лабораторію не чіпаємо, ставимо лише `seenAt`.

**Коли heartbeat записує лабораторію.** Для гравця з `hasLab` він читає `labs/{uid}` (одне читання на хвилину) і записує лише тоді, коли: перерва > 90 с; минуло 10 хв від `settledAt`; почалася нова година; якась карта вже відпрацювала свій ресурс; прострочено рахунок. Інакше — жодного запису лабораторії.

**Порожня ферма.** Зараз heartbeat гравця без карт на фермі нічого не записує. Якщо є `hasLab`, `seenAt` треба записувати й тоді.

**Як рахувати.** Іти від події до події: межа години, строк рахунку, поломка карти, кінець роботи без гравця, момент виходу `seenAt`, `nowMs`. На кожному відрізку:

- якщо є борг, ніхто не майнить, не бере світла і не зношується;
- інакше для кожної незношеної карти, чий час ще не вийшов: монети `+= швидкість × час`, `workedMs += час`, лічильник `+= кВт × час` (ціле число кВт·мс, як на фермі);
- `workedMs ≥ limitMs` → `worn: true` рівно в цю мить.

Монети округлювати один раз наприкінці (`roundCoin`), ₴ — `roundCash`.

## 4. Рахунки

- Година закрилась → рахунок `кВт·год × 10`. Нуль — без рахунку. Зберігаємо останні 24, але неоплачені не викидаємо.
- **Строк:** рахунок, що з'явився, коли гравець був у грі, — ще година. Рахунок, що з'явився за його відсутності, — до найближчої межі години після `nowMs`. Під час відсутності такий рахунок боргом не стає.
- Рахунок, виставлений до виходу й не сплачений, стає боргом у свій строк, і з цієї миті поле стоїть.
- У мить виставлення рахунок бере гроші з `prepaid`, далі, якщо ввімкнена автооплата, з `vault.uah`. Чого не вистачило, одразу борг. Якщо `prepaid` порожній і автооплата вимкнена, рахунок чекає свій строк.
- Кожна оплата рахунку чи боргу додає `roundCash(сума × 0,3)` у `fund`; внесок у `prepaid` — ні, доки з нього не спишеться рахунок. Спершу гаситься борг, потім рахунки від найстарішого.
- Не використовуй електрику ферми (`players.electricity`): це окрема система.

## 5. Функція `labAction`

`onCall`, як `gameAction`. Вхід `{ type, payload, opId }`. Повторний `opId` нічого не робить двічі й повертає поточний стан. Відповідь: `{ lab, state?, result?, bitcRate?, serverNow }`, де `state` — гравець (`publicState`), якщо змінився баланс.

| `type` | `payload` | Перевірки й дія |
|---|---|---|
| `state` | | дорахувати й віддати |
| `buy` | | `hasThirdField`, 500 000 ₴, ще немає. Створити документ і випадкові місця повзунків (`crypto.randomInt(0, 101)`) |
| `buyRaw` | `{ item, kg }` | ціле 1–100 кг |
| `buyChip` | `{ chip }` | |
| `make` | `{ machine }` | станок вільний, вистачає сировини |
| `improve` | `{ machine, sliders: [час, a, b, c] }` | станок вільний, є деталь 0 %, цілі числа в межах |
| `take` | `{ machine }` або `{ machine: "multi" }` | робота закінчилась. Результат рахуємо тут |
| `upgrade` | `{ machine }` або `{ machine: "multi" }` | рівень < 5 |
| `buyMulti` | | |
| `assemble` | `{ chip, parts: { mem: q, ... } }` | усе є на складі. Обрати `limitMs` |
| `cards` | | карти складу |
| `install` / `remove` | `{ cardId, server, slot }` / `{ server, slot }` | слот відкритий і вільний |
| `buyServer` / `buyColumn` | `{ server }` | |
| `repair` | `{ cardId }` | мультистанок вільний, карта на складі, `worn`, вистачає сировини |
| `melt` | `{ part, q }` або `{ cardId }` | мультистанок вільний, деталь є; карта на складі й не в ремонті. Карту видаляємо одразу, сировина приходить із `take` |
| `pay` | `{ amount }` або `{ all: true }` | ₴ зі Сховища, не більше за борг і рахунки. `result` — для надрукованого чека: `{ amount, parts: [{ hour, amount, debt }], owed, prepaid }` |
| `prepay` | `{ amount }` | ₴ зі Сховища, мінімум 0,01, до 2 знаків. Спершу борг, потім рахунки, решта в `prepaid`. `result` — як у `pay` |
| `autoPay` | `{ on }` | |
| `designBuy` | `{ group, id }` | шаблон платний і ще не куплений, вистачає ₴ у Сховищі |
| `designSave` | `{ design }` | усе, крім покупок і виглядів карт. Кожне поле збирається наново; невідоме, некуплене чи поза межами — помилка. Монети з `issued` лишаються такими, як на сервері |
| `designCard` | `{ cardId, look }` | карта лежить на складі (не на сервері й не в ремонті); `look: null` знімає фарбу. `result: { card }` |
| `market` | `{ do: "bid", id, amount }`, `"buy"`, `"drop"`, `"undo"` з `{ id }`, `"sell"` з `{ mode, price, hours?, cardId }` або `{ mode, price, hours?, part, q }`, `"order"` з `{ want, price }`, `"give"` з `{ id, cardId }` або `{ id, part, q }` | Аукціон (RULES.md, розділ 13). `result: { saved: [карти, що прийшли на склад], dropped: [id карт, що пішли], item? }` |
| `marketLook` | `{ rev }` | лише подивитись, без записів. Якщо `rev` той самий, відповідь — `{ result: { same: true } }` |
| `bind` | `{ q, coin }` | мультистанок куплено й вільний, чип покращено, монета має назву й вільне коротке ім'я |
| `coins` | `{ do: "issue", id, n, price, share }`, `"reprice"` з `{ id, price }`, `"promise"` з `{ id, share }`, `"offer"` з `{ id, n, price }`, `"take"` з `{ offer }`, `"buy"` з `{ id, n, most }`, `"giveBack"` з `{ id, n }`, `"close"` з `{ id }`, `"takeRest"` з `{ id, to: "fund" | "vault" }` (залишок резерву між партіями; у Сховище −15 %) | Ринок монет (RULES.md, розділ 14). `most` — скільки гравець погодився заплатити: якщо ціна зросла, дія відхиляється |
| `coins` | `{ do: "buyBitc", n, most }` | Bitc, продані на Біржі (`docs/BITC.md`): окрема транзакція `buyBitc()`, `labCoins/main` не чіпає. `result: { n, sum }` |
| `coins` | `{ do: "sellMoney", currency, n або all: true, least }` | продаж CRYP, Blue, Bitc зі Сховища за спільним курсом: окрема транзакція `sellMoney()`, `labCoins/main` не чіпає. `result: { n, sum, fee }` |
| `coinsLook` | `{ rev }` | як `marketLook`, для Ринку монет. У відповіді завжди є `lab.bitcMarket: { rate, ask, stock, most, sell }`, навіть коли `rev` той самий |
| `bookOpened` | | |
| `bringTries` | `{ tries: { mem: [[q, час, a, b, c], ...] } }` | спроби, які пристрій зберігав до 24.12.2026, стають у кінець списку. Їх лише показують, тому не перевіряємо |

- Кожна дія: прочитати все потрібне → дорахувати час → перевірити → змінити → записати, в одній транзакції. Усі читання до першого запису. Ключ шуму Bitc (`bitc().key()`) завантажити до транзакції, як у `gameAction`.
- Гроші й лабораторія змінюються разом або не змінюється нічого.
- Помилки — `GameError` з текстом українською.
- **`publicLab(lab)` не віддає** `secret`, `ops`, `dRate`, `limitMs`, `workedMs`. Для карти — чип, відсотки, пораховані характеристики, `worn` і проміжок «До ремонту». Не віддавай жодного поля, з якого видно момент поломки, і не пиши його в журнал сервера. Наявність цих полів у відповіді перевірити тестом.

**Сховище як банк — дії функції `bankTransfer`** (`transfer-service.js`, правила в `transfers.js`):

| Дія | Дані | Відповідь |
|---|---|---|
| `labFind` | `{ cardNumber, currency }` | `{ nickname, lab?, own? }`: чия картка, чи вона у Сховищі, чи вона своя. Не більше 20 пошуків за хвилину разом зі звичайними |
| `labCreate` | `{ currency, amount, cardNumber, fee, all?, comment?, opId }` | `{ id, status: "pending" або "done", executeAt, amount, receive, lab, state? }`. Комісію рахує й браузер; не збіглась — `aborted`. `all: true` — суму визначає сервер, бо монети далі майняться |
| `labHistory` | | `{ items, pending }` |
| `complete` / `cancel` | `{ id }` | спільні з Банком |

**Куплені монети** (`currency: "coin:m1"`) ідуть тими самими діями, але своїм шляхом: `createCoins()` і `finishCoins()`. Монети лежать у `labCoins/main`, тож лабораторії гравців не змінюються; на 10 секунд вони переходять у `sent`, а `land()` віддає їх отримувачу або повертає. Що каже `sent`, те й діє: немає там запису — переказ скасовано (партію закрито, акаунт видалено). Ціна: пошук 3 читання й 1 запис, переказ 8 і 4, завершення 5 і 3 (`functions/test/lab-coin-cards.test.js`).

Назви окремі, щоб старий сервер відмовив, а не зняв гроші зі звичайного Банку. `quote` і `create` звичайного Банку самі бачать, що картка належить Сховищу.

## 6. Курс Bitc

- `dRate` = сума швидкостей (Bitc за годину, з тротлінгом) карт, які зараз можуть працювати: стоять, не зношені, боргу немає. Після кожної зміни лабораторії порахувати заново; якщо число змінилось, у тій самій транзакції додати різницю до `market/bitc.rate` і зберегти новий `dRate`. Від присутності гравця не залежить, як і на фермі.
- `recountHeld`: до S додати `vault.bitc` усіх лабораторій.
- Акаунти з `labConfig.hidden` не враховувати ні в S, ні в D (`dRate` тримати 0; їхні карти Bitc на фермі теж).

## 7. Зміни в наявному коді

- `engine.js`: поля `hasLab`, `seenAt`; heartbeat записує стан, якщо є `hasLab`.
- `index.js`, `transfer-service.js`, `deposit-service.js`: виклик спільної функції з розділу 3.
- `initPlayer`: `labOpen`. `heartbeat`: якщо лабораторію дораховано, повернути `lab`.
- `deleteAccount`: видалити всі `labs/{uid}/cards/*` і `labs/{uid}`, відняти `dRate` від D разом із картами ферми.
- `bitc-store.recountHeld` — лише з розділу 6 і `hidden`.
- `podium.js`: крім `hidden`, читає `labs` (`openedAt`, Сховище, станки й сервери), `labMarket/main` і `labCoins/main` — лабораторія входить у капітал (`RULES.md`, розділ 11). `hourlyPodium` читає `labs` **один раз** і передає знімок і в `recountHeld`, і в `buildPodiumSnapshot`: обидва потребують тієї самої колекції.
- **`.github/workflows/deploy-firebase.yml`: додати `functions:labAction` у `DEPLOY_ONLY`.** Інакше `deploy-functions` зупиниться з помилкою. Оновити кількість і список функцій у `docs/DEPLOY.md`.
- `functions/test/handlers.test.js`: імітація Firestore поки не знає підколекцій (`snapshot.id` бере другий шматок шляху) — розширити.

## 8. Браузер

- Між відповідями сервера баланси Сховища й таймери рухаємо локально від `serverNow`, як на фермі. Останнє слово за сервером.
- Коли таймер станка дійшов до нуля, лише показати «Готово»; результат — після `take`.
- Кнопка блокується, поки дія виконується. Подвійне натискання не купує двічі.
- Останні спроби — з сервера (`lab.tries`). Старий список пристрою (`localStorage`, ключ з `uid`) переїжджає на сервер один раз, під час входу (`bringTries`).
- Дизайн зберігається у фоні: поки гравець малює, не частіше ніж раз на 30 с, а також коли він закриває меню, виходить, ховає гру, ставить карту на сервер або віддає в ремонт (`designSave`, потім `designCard` для кожної зміненої карти). Ці дві дії не блокують інших. Незбережене через збій лишається в браузері й іде з наступною зміною.
- Ціна Аукціону у Firestore (рахує `functions/test/lab-market.test.js`): вхід у лабораторію +1 читання; ставка, купівля, продаж, замовлення — 3–5 читань і 3–6 записів. Поки меню Аукціону відкрите, гра питає ринок раз на 10 с: 1 читання, якщо нічого не змінилось, 2 — якщо змінилось, записів немає. Поки меню закрите, але в гравця є свої речі, ставки чи замовлення, — раз на хвилину; інакше й коли вкладка прихована — ніколи.
- Ціна Ринку монет у Firestore (рахує `functions/test/lab-exchange.test.js`): вхід у лабораторію +2 читання (монети й `market/bitc`); прив'язка, випуск, купівля, продаж — 3–4 читання й 3–4 записи (перша купівля монети ще по одному: номер картки); монета в продажу коштує творцеві ще 1 читання й 1 запис на годину гри. Поки меню Ринку відкрите — 2 читання на хвилину: монети й `market/bitc` (3, якщо щось змінилось), без записів (рішення власника 2026-12-26); закрите, але в гравця щось продається, — раз на 2 хвилини; інакше ніколи.
- Ціна дизайну у Firestore: вхід у лабораторію +1 читання; якщо у вітрині карта зі складу, перший приїзд на поверх читає список складу (раз за вхід); `designSave` і `designBuy` — 3 читання й 3 записи; `designCard` — 4 читання й 3 записи. Без змін запитів немає: heartbeat документ дизайну не читає, слухачів немає.
- Вкладка прихована → heartbeat зупиняється, як зараз; для лабораторії це «гравець вийшов».

## 9. Розгортання (робить власник)

`backup` → злиття PR → `deploy-functions` → `deploy-rules`, усе з SHA злиття, за `docs/DEPLOY.md`. Потім власник створює `labConfig/access` зі своїм адмін-акаунтом. Сайт після злиття публікується сам, але без `labOpen` від сервера лабораторії ніхто не бачить, тож порядок безпечний.
