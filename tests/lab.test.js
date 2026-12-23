'use strict';
/* The screens of the laboratory (lab.js): state of the real server engine in, HTML out. No browser is needed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const lab = require('../lab.js');
const N = require('../lab-numbers.js');
const city = require('../lab-night.js');
const engine = require('../functions/lib/lab-engine.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const NOW = Date.UTC(2026, 11, 22, 12, 0, 0);
const H = N.HOUR_MS;
const card = (id, over = {}) => ({ id, chip: 'cryp', parts: [0, 0, 0, 0, 400], limitMs: 1000 * H, workedMs: 0, worn: false, madeAt: NOW, ...over });
// What the server sends about a laboratory; `onServer`: cards on the first server.
function publicLab(change = () => {}, onServer = []) {
  const stored = engine.newLab(NOW, () => 50);
  onServer.forEach((item, slot) => { stored.field[item.id] = item; stored.servers[0].slots[slot] = item.id; });
  change(stored);
  return JSON.parse(JSON.stringify(engine.publicLab(stored)));
}
const context = (value, ui = {}, more = {}) => ({
  lab: value, cards: [], wait: false, now: NOW, player: { cash: 1000000 }, accounts: { uah: {}, cryp: {} }, tries: () => [],
  ui: { floor: 4, ride: null, sel: null, tab: 'make', step: null, result: null, filter: 'all', sliders: {}, table: {}, amount: '', typed: false, ...ui }, ...more
});
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('the camera: the cabin moves the whole height of the building, the nearest floor is found', () => {
  const height = 844;
  assert.equal(lab.scrollUp(lab.cabinAt(0), height), 0);
  assert.equal(lab.scrollUp(lab.cabinAt(5), height), lab.WORLD.height - height);
  assert.equal(lab.scrollUp(lab.cabinAt(5), 3000), 0, 'a screen higher than the building does not move it');
  for (let floor = 0; floor < 6; floor += 1) assert.equal(lab.nearestFloor(lab.cabinAt(floor) + 60), floor);
});

test('a phone on its side is no computer: the building keeps its size there', () => {
  assert.equal(lab.isFlat(844, 390), true, 'iPhone on its side');
  assert.equal(lab.isFlat(667, 375), true);
  assert.equal(lab.isFlat(390, 844), false, 'upright');
  assert.equal(lab.isFlat(1440, 900), false, 'a computer');
  assert.equal(lab.fitOf(844, 390), 1);
  assert.equal(lab.fitOf(932, 430), 1);
  assert.ok(lab.fitOf(1440, 900) < 1 && lab.fitOf(1440, 900) > 0.8, 'a computer shows every floor whole');
});

test('everything pressable stands where assets/lab/layout.json puts it', () => {
  const world = JSON.stringify(JSON.parse(read('assets/lab/layout.json')).world);
  assert.match(world, /1606/);
  for (const id of Object.keys(lab.THINGS)) {
    const [, x, floor, , box] = lab.THINGS[id];
    if (!box) continue;
    assert.ok(box[0] < x && box[0] + box[2] > x, id);
    assert.equal(box[1], lab.WORLD.tops[floor] + 16, id);
  }
});

test('an empty laboratory shows no layers; what the player has lights up', () => {
  const empty = lab.art(context(publicLab()));
  for (const layer of ['mem', 'multi', 'store', 'fund', 'meter', 'vault', 'server-2', 'server-3']) assert.ok(!empty.includes(`assets/lab/${layer}.png`), layer);
  const rich = publicLab((value) => {
    value.raw.cu = 1000; value.multi = { level: 1, job: null }; value.fund = 10; value.parts.mem = { 0: 1 }; value.vault.cryp = 1; value.servers[1] = { columns: 1, slots: Array(6).fill(null) };
  }, [card('a')]);
  const html = lab.art(context(rich));
  for (const layer of ['mem', 'multi', 'store', 'fund', 'meter', 'vault', 'server-1', 'server-2']) assert.ok(html.includes(`assets/lab/${layer}.png`), layer);
  assert.ok(lab.art(context(publicLab(), {}, { cards: [card('b')] })).includes('assets/lab/store.png'), 'only cards in the storage');
});

test('every server has its own look; only cards that mine turn', () => {
  const field = [card('a'), card('b', { chip: 'bitc' }), card('w', { worn: true })];
  const value = (change = () => {}) => publicLab((stored) => { stored.servers[1] = { columns: 2, slots: Array(6).fill(null) }; stored.servers[2] = { columns: 1, slots: Array(6).fill(null) }; change(stored); }, field);
  // The pictures of the slots on a sheet: [server, kind, step], the rack itself (the first 94 rows) left out. Step 4: the light of a card.
  const kinds = ['shut', '', 'worn', 'cryp', 'blue', 'bitc'];
  const slots = (html) => [...html.matchAll(/server-(\d)\.png\) (-?\d+)px (-?\d+)px/g)].filter((found) => -found[3] >= 188)
    .map(([, server, x]) => { const column = -x / 124; return column > 17 ? [Number(server), 'sparks', column - 17] : [Number(server), kinds[column < 6 ? column : 3 + column % 3], column < 6 ? 0 : column / 3 - 1 | 0]; });
  const still = (list, server) => list.filter((item) => item[0] === server && item[2] === 0).map((item) => item[1]);
  const shown = slots(lab.art(context(value())));
  assert.deepEqual(still(shown, 1), ['worn', 'shut', 'shut', 'shut', 'cryp', 'bitc']);
  assert.deepEqual(still(shown, 2), ['', '', '', '', '', '']);
  assert.deepEqual(still(shown, 3), ['', '', '', 'shut', 'shut', 'shut']);
  assert.deepEqual(shown.filter((item) => item[2] > 0), [1, 2, 3, 4].flatMap((step) => [[1, 'cryp', step], [1, 'bitc', step]]).concat([1, 2, 3].map((step) => [1, 'sparks', step])));
  // The light of a server runs only over the shelves with cards that mine.
  assert.deepEqual([(lab.art(context(value())).match(/lab-run1/g) || []).length, /lab-run[23]/.test(lab.art(context(value())))], [2, false]);
  const debt = slots(lab.art(context(value((stored) => { stored.electricity.debt = 100; }))));
  assert.equal(debt.filter((item) => item[2] > 0).length, 0, 'nothing turns during a debt');
  assert.equal(debt.length, 18);
  // The lamp of a worn card in the cabinet blinks, but not during a debt.
  const lamps = (sum) => (lab.art(context(value((stored) => { stored.servers[1].slots[0] = 'w'; stored.servers[0].slots[2] = null; stored.electricity.debt = sum; }))).match(/class="lab-alarm"[^>]*width:6px;height:4px/g) || []).length;
  assert.deepEqual([lamps(0), lamps(100)], [1, 0]);
  // The sheets hold everything lab.js asks for.
  for (const n of [1, 2, 3]) {
    const png = fs.readFileSync(path.join(root, `assets/lab/server-${n}.png`));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1302, 364]);
  }
});

test('the panel of a server shows every card as it stands in the rack; the fans turn only while it mines', () => {
  const view = (server, change = () => {}) => {
    const html = lab.panel(context(publicLab((stored) => {
      stored.servers[server] = { columns: 2, slots: [null, 'a', null, null, 'w', null] };
      if (server) stored.servers[0].slots.fill(null);
      change(stored);
    }, [card('a', { chip: 'blue' }), card('w', { worn: true })]), { sel: 's' + (server + 1) }));
    return [...html.matchAll(/server-(\d)\.png\) -(\d+)px -(\d+)px/g)].map(([, sheet, x, y]) => [Number(sheet), Math.floor(x / 124), Math.floor((y - 188) / 90)]);
  };
  // [sheet, column, slot]: Blue at rest and in its 3 steps, the worn card stands still.
  for (const server of [0, 1, 2]) assert.deepEqual(view(server), [[4, 1], [7, 1], [10, 1], [13, 1], [2, 4]].map((place) => [server + 1, ...place]));
  assert.deepEqual(view(0, (stored) => { stored.electricity.debt = 100; }), [[1, 4, 1], [1, 2, 4]]);
});

test('the panel of a card: its fans turn only while it mines', () => {
  const view = (item, change) => lab.panel(context(publicLab(change, [item]), { sel: 's1', step: 'card', view: 'a' }));
  assert.equal((view(card('a')).match(/card-fans\.png/g) || []).length, 3);
  assert.doesNotMatch(view(card('a', { worn: true })), /card-fans/);
  assert.doesNotMatch(view(card('a'), (stored) => { stored.electricity.debt = 100; }), /card-fans/);
});

test('between two answers the wallets, the meter and the bills move like on the server', () => {
  const stored = engine.newLab(NOW, () => 50);
  const item = card('a', { chip: 'bitc', parts: [400, 400, 0, 0, 400] });
  stored.field.a = item;
  stored.servers[0].slots[0] = 'a';
  const before = JSON.parse(JSON.stringify(engine.publicLab(stored)));
  const now = NOW + 30 * N.MINUTE_MS;
  const shown = lab.live(before, now);
  const settled = engine.settleLab(stored, { seenAt: now, nowMs: now });
  assert.ok(Math.abs(shown.vault.bitc - settled.vault.bitc) < 1e-6);
  assert.ok(Math.abs(shown.meterKwh - settled.electricity.meterKwMs / H) < 1e-6);
  // A bill is a debt from its last minute on, and then nothing mines.
  const billed = publicLab((value) => { value.electricity.bills = [{ hour: NOW - H, amount: 100, kwh: 10, dueAt: NOW + H, paid: 0, status: 'unpaid' }]; }, [item]);
  assert.deepEqual([lab.live(billed, NOW).unpaid, lab.live(billed, NOW).debt, lab.live(billed, NOW).working.length], [100, 0, 1]);
  assert.deepEqual([lab.live(billed, NOW + H).unpaid, lab.live(billed, NOW + H).debt, lab.live(billed, NOW + H).working.length], [0, 100, 0]);
  assert.deepEqual([lab.live(billed, NOW).owed, lab.live(billed, NOW).dueAt], [100, NOW + H]);
});

test('signs: buy, time left, ready, soon', () => {
  const value = publicLab((stored) => { stored.machines.mem.job = { kind: 'make', startedAt: NOW, endsAt: NOW + 12 * N.MINUTE_MS }; stored.machines.cool.job = { kind: 'make', startedAt: NOW, endsAt: NOW }; });
  const c = context(value);
  assert.deepEqual(['multi', 's1', 's2', 'mem', 'cool', 'power', 'soon1', 'meter'].map((id) => (lab.tagOf(id, c) || [null])[0]), ['купити', null, 'купити', '12 хв', 'Готово', null, 'скоро', null]);
  const html = lab.plates(c);
  assert.equal((html.match(/Аукціон/g) || []).length, 4, 'every room of a dark floor has its sign');
  assert.equal((lab.minimap(c).match(/<i class="(busy|done)"/g) || []).length, 2);
});

test('buying: what is missing is said in hryvnias, the confirmation shows what is left', () => {
  const poor = words(lab.nightPanel({ step: 'buy' }, { cash: 312000, hasThirdField: false }, false));
  assert.match(poor, /Поле Bitc ще не куплено 500\s000 ₴ бракує 188\s000 ₴ Купити поле Bitc у Магазині →/);
  assert.match(lab.nightPanel({ step: 'buy' }, { cash: 312000, hasThirdField: true }, false), /data-do="ask"[^>]* disabled/);
  assert.match(words(lab.nightPanel({ step: 'ask' }, { cash: 612400, hasThirdField: true }, false)), /Спишеться з твого банку 500\s000 ₴ Залишиться 112\s400 ₴ Назад Відкрити/);
});

test('the storage: raw materials, piles of equal parts, the filter', () => {
  const value = publicLab((stored) => { stored.raw = { cu: 1200, al: 0, pl: 5, si: 0 }; stored.parts.mem = { 352: 2, 0: 1 }; stored.parts.firm = { 200: 1 }; stored.chips.bitc = 3; });
  assert.match(words(lab.panel(context(value, { sel: 'store', tab: 'raw' }))), /Мідь 1\s200 г Алюміній 0 г Пластик 5 г Кремній 0 г Купити в Магазині/);
  const all = words(lab.panel(context(value, { sel: 'store', tab: 'parts' })));
  assert.match(all, /Чип Bitc від 4 до 12 за годину × 3 Пам’ять приріст швидкості 88 % 88 % × 2 Пам’ять найменша швидкість 0 % × 1 Прошивка без тебе 31 хв 50 % × 1/);
  assert.doesNotMatch(words(lab.panel(context(value, { sel: 'store', tab: 'parts', filter: 'firm' }))), /приріст/);
  assert.match(words(lab.panel(context(publicLab(), { sel: 'store', tab: 'parts' }))), /Тут лежатимуть чипи з Магазину й деталі/);
});

test('a machine: the recipe, what is missing and where to buy it', () => {
  const recipe = (change) => words(lab.panel(context(publicLab(change), { sel: 'board' })));
  assert.match(recipe(), /Станок: плата Рівень 1 · вільний .*Мідь 120 г є 0 г Пластик 250 г є 0 г Кремній 30 г є 0 г Час 60 хв Вийде проста деталь, 0 % Сировини ще немає\. .*Купити сировину в Магазині/);
  assert.match(recipe((value) => { value.raw = { cu: 120, al: 0, pl: 249, si: 30 }; }), /Сировини не вистачає/);
  const ready = recipe((value) => { value.raw = { cu: 120, al: 0, pl: 250, si: 30 }; value.machines.board.level = 4; });
  assert.match(ready, /Час 20 хв .*Виготовити деталь$/);
});

test('sliders: the time is that of the level, the hidden ones never say more than their place', () => {
  const value = publicLab((stored) => { stored.machines.cool.level = 3; stored.parts.cool = { 0: 2, 300: 1 }; });
  const html = lab.panel(context(value, { sel: 'cool', tab: 'up', sliders: { cool: [37, 1, 2, 3] } }));
  assert.match(words(html), /Час 11,1 хв В’язкість пасти 1 Кут лопатей 2 Щільність радіатора 3 Деталь зі складу проста, 0 % × 2 Почати покращення$/);
  assert.deepEqual(html.match(/min="\d+" max="\d+" step="1"/g), ['min="10" max="100" step="1"', ...Array(3).fill('min="0" max="100" step="1"')]);
  assert.match(words(lab.panel(context(publicLab(), { sel: 'cool', tab: 'up' }))), /немає простих деталей .*Спершу виготов деталь/);
});

// The newest first, as they are kept: [q, time, a, b, c].
const TRIES = [[324, 60, 10, 75, 40], [332, 60, 30, 75, 40], [312, 40, 30, 75, 40], [262, 40, 30, 90, 50], [399, 40, 30, 70, 50]];
const attempts = (ui = {}, tries = TRIES) => lab.panel(context(publicLab((value) => { value.parts.cool = { 0: 1 }; }), { sel: 'cool', tab: 'up', ...ui }, { tries: () => tries }));

test('the last attempts: a bar for each, the oldest on the left, the best and the present one are marked', () => {
  const html = attempts();
  const bars = [...html.matchAll(/<button type="button" class="(\w*)" data-do="again" data-arg="(\d)" aria-pressed="(\w+)" aria-label="([^"]+)"><b>(\d+)<\/b>/g)].map((match) => match.slice(1));
  assert.deepEqual(bars.map(([, arg]) => arg), ['4', '3', '2', '1', '0']);
  assert.deepEqual(bars.map((bar) => bar[4]), ['99', '65', '78', '83', '81'], 'rounded down: 99,75 % is not 100');
  assert.deepEqual(bars.map(([best]) => best), ['best', '', '', '', '']);
  assert.deepEqual(bars.map(([, , pressed]) => pressed), ['false', 'false', 'false', 'false', 'true'], 'before the first touch the sliders stand as in the last attempt');
  assert.equal(bars[0][3], 'Спроба 1 з 5: 99,75 %, найкраща');
  assert.equal(html.match(/<span><\/span>/g).length, 5, 'free places up to 10');
  assert.deepEqual([...html.matchAll(/value="(\d+)" data-slide/g)].map((match) => Number(match[1])), [60, 10, 75, 40]);
});

test('the last attempts: what was changed and what came of it', () => {
  const note = (ui, tries) => words(attempts(ui, tries).match(/<div class="note"[^>]*>(.*?)<\/div>/)[1]);
  const at = (index) => ({ tried: index, sliders: { cool: TRIES[index].slice(1) } });
  assert.equal(note(), 'Спроба 5 з 5: 81 % В’язкість пасти 30 → 10: гірше на 2 %');
  assert.equal(note(at(1)), 'Спроба 4 з 5: 83 % Час 24 хв → 36 хв: краще на 5 %');
  assert.equal(note(at(2)), 'Спроба 3 з 5: 78 % Кут лопатей 90 → 75, Щільність радіатора 50 → 40: краще на 12,5 %');
  assert.equal(note(at(4)), 'Спроба 1 з 5: 99,75 % Найдавніша спроба у списку.');
  assert.equal(note({ sliders: { cool: [60, 11, 75, 40] } }), 'Нова комбінація Такої у списку ще немає.');
  assert.equal(note({}, [TRIES[0]]), 'Спроба 1 з 1: 81 % Поки що єдина спроба у списку.');
  const twice = [TRIES[0], TRIES[0], TRIES[1]];
  assert.equal(note({}, twice), 'Спроба 3 з 3: 81 % Повзунки стояли так само: результат той самий');
  assert.match(note({ tried: 1, sliders: { cool: TRIES[0].slice(1) } }, twice), /^Спроба 2 з 3/, 'of two equal attempts the pressed one is shown');
});

test('the last attempts: marks under the sliders show the best one; without attempts there is only a hint', () => {
  const marks = [...attempts().matchAll(/<i class="lab-best" aria-hidden="true" style="left:calc\(([\d.]+)% \+ (-?[\d.]+)px\)/g)].map((match) => [Number(match[1]), Number(match[2])]);
  assert.deepEqual(marks, [[33.3, -3], [30, -2.4], [70, -9.6], [50, -6]], 'the time slider starts at 10');
  const empty = attempts({}, []);
  assert.match(words(empty), /Твої спроби Тут з’являться результати .* лише на цьому пристрої\. Час 30 хв В’язкість пасти 50/);
  assert.doesNotMatch(empty, /lab-best|data-do="again"/);
  assert.match(attempts(), /<\/div><div class="lab-foot"><button[^>]*>Почати покращення<\/button><\/div>$/, 'the button does not scroll away');
});

test('a machine that works, that is ready, and the result', () => {
  const job = { kind: 'improve', startedAt: NOW, endsAt: NOW + 10 * N.MINUTE_MS, sliders: [50, 50, 50, 50] };
  const value = publicLab((stored) => { stored.machines.power.job = job; });
  const at = (minutes, ui = {}) => lab.panel(context(value, { sel: 'power', ...ui }, { now: NOW + minutes * N.MINUTE_MS }));
  assert.match(words(at(4)), /Рівень 1 · працює Покращення живлення 6 хв Станок зайнятий/);
  assert.match(at(4), /width:40\.0%/);
  assert.doesNotMatch(at(4), /data-do="take"/);
  assert.match(words(at(10)), /Рівень 1 · готово Покращення живлення завершено .*Забрати/);
  assert.match(words(lab.panel(context(publicLab(), { sel: 'power', result: { kind: 'improve', q: 248 } }))), /Вдалість деталі 62 % Споживання карти −31 % Деталь уже на складі\. Відсоток лишається назавжди/);
  assert.match(words(lab.panel(context(publicLab(), { sel: 'power', result: { kind: 'make', q: 0 } }))), /Вдалість деталі 0 % Проста деталь/);
});

test('levels: the price, too little money, the last level', () => {
  const level = (n, cash = 1000000, step = null) => words(lab.panel(context(publicLab((value) => { value.machines.mem.level = n; }), { sel: 'mem', tab: 'level', step }, { player: { cash } })));
  assert.match(level(1), /60 хв → 45 хв .*Покращити станок · 40\s000 ₴/);
  assert.match(level(4, 100000), /На рахунку 100\s000 ₴, бракує 250\s000 ₴/);
  assert.match(level(5), /Повний час роботи 10 хв .*Найвищий рівень$/);
  assert.match(level(2, 100000, 'level'), /до рівня 3\? Спишеться з твого банку 90\s000 ₴ Залишиться 10\s000 ₴ Назад Покращити/);
});

const strong = card('b', { chip: 'bitc', parts: [352, 296, 248, 204, 360] });

test('the table counts what is certain and lets only a full set be assembled', () => {
  const value = publicLab((stored) => { stored.chips.bitc = 1; stored.parts = { mem: { 352: 1 }, cool: { 296: 1 }, power: { 248: 1 }, board: { 204: 1 }, firm: { 360: 1 } }; });
  const at = (table, ui = {}) => lab.panel(context(value, { sel: 'table', table, ...ui }));
  assert.match(words(at({})), /Рейтинг — % Швидкість — монет Світло — кВт Без тебе — хв .*Обери 6 деталей$/);
  assert.match(words(at({ chip: 'bitc', mem: 352 })), /Швидкість — Bitc\/год .*Ще 4 деталі$/);
  const all = { chip: 'bitc', mem: 352, cool: 296, power: 248, board: 204, firm: 360 };
  assert.match(words(at(all)), /Рейтинг 73 % Швидкість 9,9 Bitc\/год Світло 159 кВт Без тебе 54 хв Тротлінг: пам’ять 88 % працює як 74 %, бо охолодження слабше\. Зібрати карту$/);
  assert.match(words(at(all, { step: 'sure' })), /Зібрати карту\? .*Розібрати карту не можна: усі 6 деталей залишаться в ній назавжди\. Назад Зібрати$/);
  // A part that has gone from the storage (used in another window) leaves the table too.
  assert.match(words(at({ ...all, firm: 100 }, { step: 'sure' })), /Ще 1 деталь$/);
  assert.match(words(at({ chip: 'bitc' }, { step: 'pick', pick: 'mem' })), /Обери пам’ять .*до 11 Bitc\/год 88 % × 1/);
  const missing = (pick) => words(lab.panel(context(publicLab(), { sel: 'table', table: {}, step: 'pick', pick })));
  assert.match(missing('chip'), /На складі немає чипів.*Купити чип у Магазині/);
  assert.match(missing('board'), /Її роблять на станку «Плата»\. До станка/);
});

test('a server: cards, free and closed places, a card in hand', () => {
  const value = publicLab(undefined, [card('a'), strong]);
  const server = (ui = {}, more = {}) => words(lab.panel(context(value, { sel: 's1', ...ui }, more)));
  assert.match(server(), /Сервер 1 2 карти, 1 вільний слот CRYP 20 % 0,02\/с закрито Bitc 73 % 9,9\/год закрито \+ Поставити закрито .*Другий стовпчик · 300\s000 ₴/);
  const stored = [{ ...engine.publicCard(card('z')) }];
  assert.match(server({ hand: 'z' }, { cards: stored }), /Куди поставити\? Карта: CRYP, 20 % .*Сюди .*Натисни на порожній слот\.$/);
  assert.match(server({ step: 'choose', slot: 2 }, { cards: stored }), /Обери карту Стане у слот 3 CRYP 0,02 CRYP\/с 30 кВт 20 %/);
  assert.match(server({ step: 'choose', slot: 2 }), /На складі немає вільних карт.*До столу збирання/);
  assert.match(server({ step: 'card', view: 'b' }), /Карта Bitc Стоїть на сервері 1 Рейтинг 73 % .*До ремонту 8–15 год Пам’ять 88 % .*Зняти на склад/);
  assert.match(words(lab.panel(context(value, { sel: 's3' }, { player: { cash: 1000 } }))), /Сервер 3 Ще не куплено Слоти одразу 3 .*бракує 899\s000 ₴\. Купити сервер · 900\s000 ₴/);
});

test('the vault: the fee of a top-up, the missing bank card, the fee during a debt', () => {
  const value = publicLab((stored) => { stored.vault = { uah: 1000, cryp: 2140.5, blue: 0, bitc: 6.4 }; stored.topUp = { day: '2026-12-22', uah: 90000 }; });
  const vault = (ui, source = value) => lab.panel(context(source, { sel: 'vault', currency: 'uah', amount: '', ...ui }));
  assert.match(words(vault({ step: 'topUp', amount: '20 000' })), /Сьогодні без комісії ще 10\s000 ₴ Комісія 500 ₴ Надійде у Сховище 19\s500 ₴ Поповнити/);
  for (const amount of ['', 'x', '-5', '1000001', '1,2,3']) assert.match(vault({ step: 'topUp', amount }), /data-do="topUp"[^>]* disabled/, amount);
  assert.match(words(vault({ step: 'withdraw', currency: 'bitc' })), /У Сховищі 6,4 Bitc Щоб забрати Bitc, відкрий картку Bitc у Банку\. Вона коштує 20 Bitc\. Відкрити Банк/);
  assert.match(words(vault({ step: 'withdraw', currency: 'cryp', all: true })), /Комісія немає Надійде у твій банк 2\s140,5 CRYP/);
  const debt = publicLab((stored) => { stored.vault.uah = 1000; stored.electricity.debt = 50; });
  assert.match(words(vault({ step: 'withdraw', amount: '100,5' }, debt)), /Комісія 25 % · 25,13 ₴ Надійде у твій банк 75,37 ₴/);
});

test('the meter: no bills, a bill, too little in the vault', () => {
  const meter = (change, cards = []) => words(lab.panel(context(publicLab(change, cards), { sel: 'meter' })));
  assert.match(meter(), /Рахунків ще немає 0 ₴ Автооплата зі Сховища вимкнена Рахунки почнуть приходити щогодини, коли на сервері запрацює перша карта/);
  const bill = { id: '1', hour: NOW - H, kwh: 124, amount: 1240, paid: 0, dueAt: NOW + H, status: 'unpaid' };
  assert.match(meter((value) => { value.electricity.bills = [bill]; value.vault.uah = 5000; }), /Рахунок за годину 1\s240 ₴ Спожито 124 кВт·год × 10 ₴ Сплатити до 15:00 .*Сплатити 1\s240 ₴$/);
  assert.match(meter((value) => { value.electricity.bills = [bill]; value.vault.uah = 240; }), /бракує 1\s000 ₴\. Поповнити Сховище$/);
  assert.match(meter((value) => { value.electricity.bills = [{ ...bill, paid: 1240, status: 'paid' }]; }, [card('a')]), /Неоплачених рахунків немає Карти споживають зараз 30 кВт/);
});

test('worn cards: the note on the entry, the card, the way to the multi-machine', () => {
  const worn = card('a', { worn: true });
  const value = publicLab((stored) => { stored.raw = { cu: 36, al: 0, pl: 75, si: 9 }; }, [worn, strong]);
  const note = (source, on = true) => words(lab.alerts(context(source, {}), on));
  assert.match(note(value), /^Карта CRYP зупинилась Їй потрібен ремонт на мультистанку\. Купити мультистанок · 150\s000 ₴$/);
  assert.equal(note(value, false), '');
  const machine = (stored) => { stored.multi = { level: 1, job: null }; };
  assert.match(note(publicLab(machine, [worn, card('c', { worn: true }), card('d', { worn: true })])), /^Зупинились 3 карти Їм потрібен ремонт на мультистанку\. До мультистанка$/);
  assert.match(words(lab.panel(context(value, { sel: 's1' }))), /CRYP 20 % Ремонт/);
  assert.match(words(lab.panel(context(value, { sel: 's1', step: 'card', view: 'a' }))), /До ремонту 0 год .*Карта зупинилась: плата зношена\. Після ремонту рейтинг не зміниться\. Відремонтувати Зняти на склад$/);

  const multi = (ui, change = () => {}, more = { cards: [] }) => words(lab.panel(context(publicLab((stored) => { machine(stored); stored.raw = { cu: 36, al: 0, pl: 75, si: 9 }; change(stored); }, [strong]), { sel: 'multi', tab: 'repair', ...ui }, more)));
  assert.match(words(lab.panel(context(value, { sel: 'multi', tab: 'repair' }))), /Мультистанок Ще не куплено .*повертає 30 % матеріалів\. Одночасно одна робота Ремонт карти 30 хв Купити · 150\s000 ₴$/);
  assert.match(multi({}), /Сировина 36 г міді · 75 г пластику · 9 г кремнію Час 30 хв Обрати карту$/);
  assert.match(multi({}, (stored) => { stored.raw.cu = 35; }), /Купити сировину в Магазині Обрати карту$/);
  const cards = [engine.publicCard(worn), engine.publicCard(card('z'))];
  assert.match(multi({ step: 'worn' }, undefined, { cards }), /Обери карту .*CRYP На складі 20 %$/);
  assert.match(multi({ step: 'worn' }), /Жодна карта не потребує ремонту/);
  assert.match(multi({ step: 'repair', view: 'a' }, undefined, { cards }), /Відремонтувати карту\? .*Триватиме 30 хв .*Запущену роботу скасувати не можна\. Назад Запустити$/);
  assert.match(multi({ tab: 'melt', step: 'melt', view: 'mem:248' }), /Переплавити деталь\? Пам’ять 62 % Повернеться 18 г міді · 12 г пластику · 45 г кремнію Триватиме 10 хв/);
  assert.match(multi({ tab: 'level' }), /Ремонт карти 30 хв → 20 хв Переплавка 10 хв → 7 хв .*Покращити мультистанок · 40\s000 ₴$/);
  // A card in repair lies in the storage list, but nothing can be done with it.
  const busy = publicLab((stored) => { stored.multi = { level: 1, job: { kind: 'repair', cardId: 'a', startedAt: NOW, endsAt: NOW + 30 * 60000 } }; });
  assert.match(words(lab.panel(context(busy, { sel: 'store', tab: 'cards' }, { cards }))), /CRYP У ремонті 20 %/);
  assert.match(words(lab.panel(context(busy, { sel: 'store', tab: 'cards', step: 'card', view: 'a' }, { cards }))), /У ремонті на мультистанку .*Прошивка 100 %$/);
});

test('a debt: the strip, what can be paid, paying in parts', () => {
  const bill = { id: '1', hour: NOW - 2 * H, kwh: 124, amount: 1240, paid: 0, dueAt: NOW - H, status: 'debt' };
  const debt = (uah) => publicLab((stored) => { stored.electricity.bills = [bill]; stored.electricity.debt = 1240; stored.vault.uah = uah; }, [card('a')]);
  assert.match(words(lab.alerts(context(debt(0), {}), true)), /^Борг 1\s240 ₴ Сплатити →$/);
  const meter = (uah, ui = {}) => lab.panel(context(debt(uah), { sel: 'meter', ...ui }));
  assert.match(meter(5000), /data-amount="1"[^>]* value="1\s240"/);
  assert.match(words(meter(5000)), /Борг 1\s240 ₴ Поле стоїть, доки борг не сплачено повністю\. Майстерня працює\. За перекази зі Сховища — комісія 25 %\. ₴ у Сховищі 5\s000 ₴ Сума оплати, ₴ Усе Сплатити Автооплата зі Сховища вимкнена$/);
  assert.match(meter(300), /value="300"/);
  assert.match(words(meter(300)), /Сплатити Поповнити Сховище/);
  assert.match(words(meter(0)), /₴ у Сховищі 0 ₴ Поповнити Сховище Автооплата/);
  assert.doesNotMatch(meter(5000, { typed: true, amount: '240,5' }), /data-do="pay"[^>]* disabled/);
  assert.match(meter(5000, { typed: true, amount: '1240,01' }), /data-do="pay"[^>]* disabled/);
});

test('the Farm loads none of the laboratory but its banner; the files come on the first visit', () => {
  const page = read('index.html');
  assert.doesNotMatch(page, /lab\.js|lab\.css|lab-book\.js|lab-night\.js/);
  assert.match(page, /<button class="lab-banner" id="labBanner" type="button" hidden>/, 'hidden until the server lets the player in');
  const game = read('game.js');
  assert.match(game, /if \(labOpen && labNumbers\) els\.shop\.appendChild\(labShopGroup\(\)\)/);
  assert.match(game, /banner\.hidden = !labOpen/);
  assert.match(game, /setLabOpen\(Boolean\(init\.data && init\.data\.labOpen\)\)/);
  // The big pictures belong to the files that load later.
  assert.deepEqual([...new Set(read('style.css').match(/assets\/lab\/[\w./-]+/g))], ['assets/lab/banner.png']);
});

test('the night outside: the old picture on a phone, the city behind the cut-out building on a computer', () => {
  const size = (file) => { const data = fs.readFileSync(path.join(root, file)); return [data.readUInt32BE(16), data.readUInt32BE(20)]; };
  const shown = (html) => [...html.matchAll(/src="(assets\/lab\/[^"]+)" style="opacity:(\d)"/g)].map(([, file, on]) => [file, Number(on)]);
  const phone = lab.nightScene({ step: 'buy', stage: 2, lit: false, sale: true }), computer = lab.nightScene({ step: 'buy', stage: 2, lit: false, sale: true }, true);
  for (const html of [phone, computer]) {
    assert.deepEqual(shown(html).map(([, on]) => on), [1, 1, 1, 0, 0, 0], 'the lit floors and the sign');
    shown(html).forEach(([file]) => assert.deepEqual(size(file), [195, 422], file));
    assert.match(html, /ПРОДАЄТЬСЯ/);
  }
  assert.doesNotMatch(phone, /canvas|night-wide/);
  assert.match(computer, new RegExp(`<canvas class="lab-city" width="${city.W}" height="${city.H}"`));
  assert.deepEqual(size('assets/lab/night-wide.png'), [city.W, city.H]);
  assert.equal(city.WAVE.length, city.H - city.WATER, 'every row of the water has its reflection');
  for (const [x, y] of [...city.WINDOWS, ...city.STARS]) assert.ok(x >= 0 && x < city.W && y >= 0 && y < city.GROUND, `${x}, ${y}`);
  assert.match(read('game.js'), /src: "lab-night\.js\?v=" \+ LAB_VERSION/);
});

test('animations stop for a player who asked for less motion; no unsafe HTML', () => {
  assert.match(read('lab.css'), /prefers-reduced-motion: reduce[\s\S]*animation: none !important; transition: none !important/);
  for (const text of [read('lab.js'), read('lab-night.js'), read('lab.css')]) assert.doesNotMatch(text, /https?:\/\//);
});
