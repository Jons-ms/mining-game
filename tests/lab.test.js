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
const bankRules = require('../functions/lib/bank.js');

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
  const { world, layers } = JSON.parse(read('assets/lab/layout.json'));
  assert.equal(world.scrollW, lab.WORLD.width);
  for (const id of Object.keys(lab.THINGS)) {
    const [, x, floor, , box] = lab.THINGS[id];
    if (!box) continue;
    assert.ok(box[0] < x && box[0] + box[2] > x, id);
    assert.equal(box[1], lab.WORLD.tops[floor] + 16, id);
    assert.deepEqual([world.center[id], world.hotspots[id]], [x, box], id);
  }
  const full = lab.art(context(publicLab((value) => { value.raw.cu = 1; value.multi = { level: 1, job: null }; value.fund = 1; value.parts.mem = { 0: 1 }; value.vault.cryp = 1; }, [card('a')])));
  for (const [name, { x, y, w, h }] of Object.entries(layers)) {
    assert.ok(full.includes(`left:${x * 2}px;top:${y * 2}px;width:${w * 2}px;height:${h * 2}px;"><i class="" style="background:url(assets/lab/${name}.png`), name);
  }
});

test('the order of the owner: the chip machine before the multi-machine, the storage in the basement at the lift', () => {
  const floor = (n) => Object.keys(lab.THINGS).filter((id) => lab.THINGS[id][2] === n && lab.THINGS[id][1]).sort((a, b) => lab.THINGS[a][1] - lab.THINGS[b][1]);
  assert.deepEqual(floor(4), ['mem', 'cool', 'power', 'board', 'firm', 'chip', 'multi', 'table']);
  assert.deepEqual(floor(5), ['fund', 'meter', 'vault', 'store']);
});

test('the chip machine waits for the coins of the players: it is switched off and leads to the shop', () => {
  const c = context(publicLab(), { sel: 'chip' });
  assert.deepEqual(lab.tagOf('chip', c), ['скоро', 'soon']);
  assert.match(lab.plates(c), /<button type="button" class="soon" data-do="open" data-arg="chip"/);
  assert.match(words(lab.panel(c)), /^Станок: чип Ще не працює .*власні монети гравців\. .*Купити чип у Магазині$/);
  assert.ok(!N.MACHINES.includes('chip'), 'the server knows no such machine');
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
  const slots = (html) => [...html.matchAll(/server-(\d)\.png\?v=\d+\) (-?\d+)px (-?\d+)px/g)].filter((found) => -found[3] >= 188)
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
    return [...html.matchAll(/server-(\d)\.png\?v=\d+\) -(\d+)px -(\d+)px/g)].map(([, sheet, x, y]) => [Number(sheet), Math.floor(x / 124), Math.floor((y - 188) / 90)]);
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
  assert.match(words(empty), /Твої спроби Тут з’являться результати .* однаковий на всіх твоїх пристроях\. Час 30 хв В’язкість пасти 50/);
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
  const level = (n, cash = 1000000, step = null) => words(lab.panel(context(publicLab((value) => { value.machines.mem.level = n; value.vault.uah = cash; }), { sel: 'mem', tab: 'level', step }, { player: { cash: 0 } })));
  assert.match(level(1), /60 хв → 45 хв .*Покращити станок · 40\s000 ₴/);
  assert.match(level(4, 100000), /У Сховищі 100\s000 ₴\. Бракує 250\s000 ₴\. Перекажи ₴ зі звичайного Банку на картку Сховища\. Відкрити Банк/);
  assert.match(level(5), /Повний час роботи 10 хв .*Найвищий рівень$/);
  assert.match(level(2, 100000, 'level'), /до рівня 3\? Спишеться зі Сховища 90\s000 ₴ Залишиться у Сховищі 10\s000 ₴ Назад Покращити/);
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
  assert.match(words(lab.panel(context({ ...value, vault: { ...value.vault, uah: 1000 } }, { sel: 's3' }))), /Сервер 3 Ще не куплено Слоти одразу 3 .*Бракує 899\s000 ₴\. .*Купити сервер · 900\s000 ₴/);
});

// The vault: four cards with numbers, as after the first visit; `change` the stored laboratory.
const digit = (number) => { for (let last = 0; last < 10; last += 1) if (bankRules.isValidCardNumber(number + last)) return number + last; return null; };
const cardNo = (start) => digit((start + '40718263529').slice(0, 15));
const NUMBERS = { uah: cardNo('3001'), cryp: cardNo('3002'), blue: cardNo('3003'), bitc: cardNo('3004') };
const OWN = { uah: { cardNumber: cardNo('9001') }, cryp: { cardNumber: cardNo('9002') } };
const KIRA = { nickname: 'Kira_27', lab: true };
const vaultOf = (ui = {}, { change = () => {}, bank = { items: [], contacts: [], pending: null }, onServer = [], ...more } = {}) => lab.panel(context(
  publicLab((stored) => { stored.numbers = NUMBERS; stored.vault = { uah: 12350, cryp: 2140.5, blue: 0, bitc: 6.4 }; change(stored); }, onServer),
  { sel: 'vault', currency: 'uah', to: '', who: null, sent: null, logOf: 'all', ...ui }, { accounts: OWN, bank, ...more }));

test('the vault: a card for every currency with its balance and number, what came and went today', () => {
  const home = vaultOf({}, { change: (value) => { value.days = { '2026-12-22': { light: 1240, cryp: 300 } }; } });
  for (const [currency, number] of Object.entries(NUMBERS)) assert.ok(words(home).includes(number.replace(/(\d{4})(?=\d)/g, '$1 ')), currency);
  assert.match(words(home), /₴ Баланс 12\s350 ₴ 3001 .*CRYP Баланс 2\s140,5 CRYP 3002 .*Blue Баланс 0 Blue 3003 .*Bitc Баланс 6,4 Bitc 3004/);
  assert.match(words(home), /Переказати Номер Світло за сьогодні −1\s240 ₴ Надійшло сьогодні 0 ₴ Історія картки Уся Світло за день чеки в Щитовій −1\s240 ₴$/);
  assert.match(home, /translateX\(0px\)/);
  const cryp = vaultOf({ currency: 'cryp' }, { change: (value) => { value.days = { '2026-12-22': { light: 1240, cryp: 300 } }; }, onServer: [card('a')], now: NOW + H });
  assert.match(words(cryp), /Намайнено сьогодні \+372 Майнить зараз 72 \/ год/, 'the hour since the answer of the server is in it');
  assert.match(cryp, /translateX\(-332px\)/);
  assert.doesNotMatch(home, /Поповнити/, 'money comes from the ordinary bank by a transfer');
});

test('the vault of a server that gives no numbers yet: the balances are there, transfers wait', () => {
  const html = vaultOf({}, { change: (value) => { value.numbers = null; }, bank: null });
  assert.match(words(html), /•••• •••• •••• ••••.*Картки отримають номери/);
  assert.match(html, /data-do="toSend"[^>]* disabled/);
  assert.match(html, /data-do="copy"[^>]* disabled/);
});

test('a transfer: the number itself tells the bank and the currency, the server the nickname', () => {
  const who = (to, ui = {}) => words(vaultOf({ step: 'send', currency: 'cryp', to, ...ui }));
  assert.match(who(''), /Введи номер, і банк одразу покаже, чия це картка/);
  assert.match(who('3002'), /Картка Сховища, CRYP\. Ще 12 цифр/);
  assert.match(who('900261350927418'), /Картка звичайного Банку, CRYP\. Ще 1 цифра/);
  assert.match(who('3003'), /Це картка Blue, а ти переказуєш CRYP/);
  for (const wrong of ['1234', '3005', '9009']) assert.match(who(wrong), /Такого номера немає/, wrong);
  const kira = cardNo('300272904416'), broken = kira.slice(0, 15) + ((Number(kira[15]) + 1) % 10);
  assert.match(who(broken), /Шукаю отримувача/, 'the last digit may be any: players choose numbers of their own');
  assert.match(who(NUMBERS.cryp), /та сама картка/);
  assert.match(who(kira), /Шукаю отримувача/);
  assert.match(who(kira, { who: { error: 'Картку з таким номером не знайдено.' } }), /Картку з таким номером не знайдено/);
  assert.match(who(kira, { who: KIRA }), /Kira_27 Сховище Той самий банк лабораторії/);
  assert.match(who(OWN.cryp.cardNumber, { who: { nickname: 'Maks_GG' } }), /Maks_GG Звичайний Банк Це переказ в інший банк/);
  assert.match(who(OWN.cryp.cardNumber, { who: { nickname: 'Гравець 1', own: true } }), /Гравець 1 Звичайний Банк Твоя картка в іншому банку/);
  // The coins of the players: every one has four digits of its own, known from the market.
  const market = { coins: [{ id: 'm1', code: '3005', tick: 'OWL' }, { id: 'm7', code: '3012', tick: '<b>' }] }, mine = { ...NUMBERS, 'coin:m1': cardNo('3005') };
  const hint = (to, currency = 'cryp') => { const found = lab.hintOf(to, currency, mine, market); return found && found.text; };
  assert.equal(hint('3005'), 'Це картка OWL, а ти переказуєш CRYP.');
  assert.equal(hint('3012'), 'Це картка &#60;b&#62;, а ти переказуєш CRYP.');
  assert.match(hint('3006'), /Такого номера немає/);
  assert.match(vaultOf({ step: 'send', currency: 'cryp', to: kira, who: { ...KIRA, nickname: '<img src=x>' } }), /&#60;img src=x&#62;/, 'a nickname is never a part of the page');
});

test('a transfer: no fee, 25 % during a debt; what cannot be sent', () => {
  const to = cardNo('300172904416');
  const send = (amount, more = {}, ui = {}) => vaultOf({ step: 'send', to, who: KIRA, amount, ...ui }, more);
  assert.match(words(send('1 000,50')), /Комісія немає Отримає 1\s000,50 ₴ Переказати 1\s000,50 ₴$/);
  assert.doesNotMatch(send('1000'), /data-do="sendMoney"[^>]* disabled/);
  assert.match(words(send('100,5', { change: (value) => { value.electricity.debt = 50; } })), /Комісія 25 % · 25,13 ₴ Отримає 75,37 ₴ Переказати 100,50 ₴$/);
  assert.match(words(send('12351')), /На картці стільки немає$/);
  for (const amount of ['', '0', '-5', '0,001', '1,2,3', '12351']) assert.match(send(amount), /data-do="sendMoney"[^>]* disabled/, amount);
  assert.match(send('100', {}, { who: null }), /data-do="sendMoney"[^>]* disabled/, 'nobody found yet');
  assert.match(send('100', {}, { to: to.slice(0, 15) }), /data-do="sendMoney"[^>]* disabled/, 'the number has been changed since');
  assert.match(words(send('', {}, { all: true })), /Переказати 12\s350 ₴$/);
  // Bitc: 20 a day out of the vault, the same count as the server's.
  const bitc = (amount, sent, ui = {}) => { const value = publicLab((stored) => { stored.vault.bitc = 50; stored.sentBitc = sent; stored.numbers = { uah: '3001', cryp: '3002', blue: '3003', bitc: '3004000000000000' }; }); return words(lab.panel(context(value, { sel: 'vault', step: 'send', currency: 'bitc', to: '3004123412341234', who: { nickname: 'Kira', lab: true }, amount, ...ui }))); };
  assert.match(bitc('8', { day: '2026-12-22', bitc: 12 }), /Без комісій .*сьогодні ще 8 Bitc .*Переказати 8 Bitc$/);
  assert.match(bitc('9', { day: '2026-12-22', bitc: 12 }), /Більше за денний ліміт$/);
  assert.match(bitc('9', { day: '2026-12-21', bitc: 20 }), /ще 20 Bitc .*Переказати 9 Bitc$/, 'a new day');
  assert.match(bitc('', { day: '2026-12-22', bitc: 12 }, { all: true }), /Переказати 8 Bitc$/);
  assert.match(bitc('1', { day: '2026-12-22', bitc: 20 }), /Денний ліміт вичерпано$/);
  assert.match(words(vaultOf({ step: 'send', currency: 'bitc' })), /Щоб переказати собі, відкрий картку Bitc у Банку\. Вона коштує 20 Bitc\./);
  const saved = { items: [], pending: null, contacts: [{ ...KIRA, currency: 'uah', cardNumber: to }, { nickname: 'Other', currency: 'cryp', cardNumber: '1' }] };
  assert.match(words(send('', { bank: saved })), /Мій Банк Kira_27 Kira_27 Сховище/);
  assert.doesNotMatch(send('', { bank: saved }), /data-do="keep"/, 'saved already');
  assert.match(send(''), /data-do="keep"/);
  const mine = { nickname: 'Моє Сховище', lab: true, own: true, currency: 'uah', cardNumber: NUMBERS.uah };
  assert.doesNotMatch(words(send('', { bank: { ...saved, contacts: [mine] } })), /Моє Сховище/, 'saved for the ordinary bank: the vault does not send to itself');
  assert.doesNotMatch(send('', { bank: { ...saved, contacts: [mine, ...Array.from({ length: 5 }, (_, i) => ({ nickname: 'P' + i, currency: 'uah', cardNumber: String(i) }))] } }), /data-do="keep"/, 'but it takes one of the six places');
});

test('the comment of a transfer: a field of the form and a line of the history, never a part of the page', () => {
  const form = vaultOf({ step: 'send', comment: 'за "обід" <img src=x>' });
  assert.match(form, /data-comment="1" maxlength="40"[^>]* value="за &#34;обід&#34; &#60;img src=x&#62;"/);
  assert.match(vaultOf({ step: 'send' }), /data-comment="1"[^>]* value=""/);
  const item = { currency: 'uah', amount: 5, at: NOW - H, nickname: 'Kira_27', outgoing: true };
  const log = (items) => vaultOf({ step: 'log' }, { bank: { items, contacts: [], pending: null } });
  assert.match(log([{ ...item, comment: 'за <b>обід</b>' }]), /<em>«за &#60;b&#62;обід&#60;\/b&#62;»<\/em>/);
  assert.doesNotMatch(log([item]), /<em>/);
});

test('the 10 seconds of a transfer, and what is shown after it', () => {
  const pending = { id: 't', currency: 'cryp', amount: 1000, receive: 1000, executeAt: NOW + 6500, nickname: 'Kira_27', lab: true };
  const wait = (left) => vaultOf({ step: 'wait' }, { bank: { items: [], contacts: [], pending: { ...pending, executeAt: NOW + left } } });
  assert.match(words(wait(6500)), /Ще можна скасувати 1\s000 CRYP Отримувач: Kira_27 Сховище Надійде через 7 с Надіслати зараз Скасувати$/);
  assert.equal((wait(6500).match(/<i class="on">/g) || []).length, 7);
  assert.match(wait(0), /data-do="sendStop"[^>]* disabled/);
  assert.match(words(vaultOf({ step: 'done', currency: 'cryp', sent: { ...pending, own: true, lab: false, receive: 750 } })), /Гроші вже на твоїй картці 1\s000 CRYP Отримувач: Kira_27 Звичайний Банк Отримано після комісії 750 CRYP Лишилось на картці 2\s140,5 CRYP Гаразд$/);
});

test('the history: transfers and the totals of a day, the newest day first', () => {
  const at = Date.UTC(2026, 11, 22, 10, 42);
  const bank = { contacts: [], pending: null, items: [
    { outgoing: true, currency: 'cryp', amount: 1000, nickname: 'Kira_27', at, lab: true }, { outgoing: false, currency: 'cryp', amount: 300.123456, nickname: 'Maks_GG', at: at - H },
    { outgoing: false, currency: 'uah', amount: 20000, nickname: 'Я', at: at - 24 * H, own: true }, { outgoing: true, currency: 'uah', amount: 5, nickname: 'Я', at: at - 48 * H, own: true }] };
  const change = (value) => { value.days = { '2026-12-22': { cryp: 1620 }, '2026-12-21': { light: 13860, bitc: 0.0004 } }; };
  const log = words(vaultOf({ step: 'log' }, { bank, change }));
  assert.match(log, /Усі ₴ CRYP Blue Bitc Сьогодні Кому: Kira_27 12:42 · у Сховище −1\s000 CRYP Від: Maks_GG 11:42 · зі звичайного Банку \+300,123456 CRYP Намайнено за день карти на серверах \+1\s620 CRYP Вчора Від себе 12:42 · зі звичайного Банку \+20\s000 ₴ Світло за день чеки в Щитовій −13\s860 ₴ 20 грудня Собі 12:42 · у звичайний Банк −5 ₴$/);
  assert.match(words(vaultOf({ step: 'log', logOf: 'blue' }, { bank, change })), /Операцій ще немає\.$/);
  assert.match(words(vaultOf({ step: 'log' }, { bank: null })), /Завантажую історію…$/);
  assert.match(words(vaultOf({ step: 'log' }, { bank: { items: null, contacts: null, pending: null } })), /Історію не завантажено/);
  assert.match(words(vaultOf({ currency: 'uah' }, { bank, change })), /Історія картки Уся Від себе вчора, 12:42 .* Світло за день вчора, .* Собі 20 грудня, 12:42/);
});

// The switchboard: `change` the stored laboratory, `ui`, the cards on the first server; HTML, and the sum on its display.
const meterOf = (change, ui = {}, onServer = [], more = {}) => lab.panel(context(publicLab(change, onServer), { sel: 'meter', tab: 'bill', ...ui }, more));
const shown = (html) => html.match(/class="lab-num" role="img" aria-label="([^"]+)"/)[1].replace(/\s/g, ' ');
const lightBill = { id: '1', hour: NOW - H, kwh: 124, amount: 1240, paid: 0, dueAt: NOW + H, status: 'unpaid' };

test('the switchboard: no bills, a bill, too little in the vault, everything paid', () => {
  const empty = meterOf();
  assert.equal(shown(empty), '0 ₴');
  assert.match(words(empty), /Рахунків ще немає ₴ Рахунки почнуть приходити щогодини, коли на сервері запрацює перша карта\. Передоплата 0 ₴ не внесено ₴ у Сховищі 0 ₴ Внести передоплату Автооплата/);
  assert.match(empty, /data-arg="prepay"[^>]* disabled/, 'nothing in the vault to prepay with');

  const one = (uah) => meterOf((value) => { value.electricity.bills = [lightBill]; value.vault.uah = uah; });
  assert.equal(shown(one(5000)), '1 240 ₴');
  assert.match(words(one(5000)), /До сплати Треба сплатити ₴ Сплатити до 15:00 ще 60 хв Рахунок 13:00–14:00, 124 кВт·год Сплатити 1\s240 ₴ Передоплата/);
  assert.match(words(one(240)), /124 кВт·год Сплатити Передоплата .*₴ у Сховищі 240 ₴ бракує 1\s000 ₴ Внести передоплату Автооплата/);
  assert.doesNotMatch(words(one(240)), /Відкрити Банк/, 'the way to the bank is shown while paying');

  const paid = (value) => { value.electricity.bills = [{ ...lightBill, paid: 1240, status: 'paid' }]; };
  assert.match(words(meterOf(paid)), /Усе сплачено ₴ Поле зараз не бере світла\. Останній чек, 22\.12, 13:00–14:00/);
  const running = meterOf(paid, {}, [card('a')], { now: NOW + H / 2 });
  assert.equal(shown(running), '150 ₴');
  assert.match(words(running), /Набігло за цю годину Усе сплачено ₴ Рахунок прийде о 15:00 ще 30 хв Ця година, 15 кВт·год/);
  assert.match(words(meterOf(undefined, {}, [card('a')])), /Рахунок прийде о 15:00 ще 60 хв Передоплата/, 'a card that has just started');
});

test('the display: every digit is drawn, a long sum gets narrower ones', () => {
  const sum = (amount) => meterOf((value) => { value.electricity.bills = [{ ...lightBill, amount }]; });
  const drawn = (html) => html.match(/class="lab-num".*?<b>₴<\/b>/)[0];
  for (const [amount, digits] of [[7, 1], [1240, 4], [1234567890, 10], [6160.45, 6]]) {
    const html = drawn(sum(amount));
    assert.equal((html.match(/<svg/g) || []).length, digits, amount);
    assert.doesNotMatch(html, /undefined|NaN/);
  }
  const width = (html) => Number(html.match(/--w:(\d+)px/)[1]);
  assert.equal(width(sum(1240)), 27);
  assert.ok(width(sum(1234567890)) < 27);
});

test('the switchboard: who takes the light, and what a day has cost', () => {
  const html = words(meterOf((value) => { value.electricity.bills = [lightBill, { ...lightBill, id: '0', hour: NOW - 24 * H }]; }, { tab: 'use' }, [card('a'), card('b', { worn: true })]));
  assert.match(html, /Зараз 30 кВт 300 ₴ за годину Сьогодні 124 кВт·год 1\s240 ₴ Хто споживає Сервер 1 30 кВт CRYP · 20 % 30 кВт CRYP · 20 % на ремонт$/);
  assert.match(words(meterOf(undefined, { tab: 'use' })), /На серверах ще немає карт\.$/);
  assert.match(words(meterOf((value) => { value.electricity.debt = 50; }, { tab: 'use' }, [card('a')])), /Зараз 0 кВт .*CRYP · 20 % стоїть$/);
});

test('the receipts: first the one to pay, then any other; the running hour is the last', () => {
  const bills = (value) => { value.electricity.bills = [{ ...lightBill, id: '0', hour: NOW - 2 * H, kwh: 62, amount: 620, paid: 620, dueAt: NOW, status: 'paid' }, { ...lightBill, paid: 240 }]; };
  const log = (bill) => meterOf(bills, { tab: 'log', bill }, [card('a')], { now: NOW + H / 2 });
  assert.match(words(log()), /Рахунок за світло 22 грудня, 13:00–14:00 Спожито 124 кВт·год Тариф 10 ₴ за кВт·год Сума 1\s240 ₴ Уже сплачено 240 ₴ До сплати 1\s000 ₴ Сплатити до 15:00 Чек 2 з 3$/);
  assert.match(words(log('0')), /22 грудня, 12:00–13:00 Спожито 62 кВт·год .*Сума 620 ₴ Сплачено Чек 1 з 3$/);
  assert.match(log('0'), /aria-label="Попередній чек" disabled/);
  assert.match(words(log('now')), /Ця година ще триває 22 грудня, 14:00–15:00 Спожито 15 кВт·год .*Набігло 150 ₴ Рахунок о 15:00, ще 30 хв Чек 3 з 3$/);
  assert.equal((log().match(/data-do="receipt" data-arg="[^"]+" aria-pressed/g) || []).length, 3, 'a bar for every receipt');
  assert.match(words(meterOf(undefined, { tab: 'log' })), /Чеків ще немає\. Тут з’являться 24 останні\.$/);
});

test('paying for the light: all or a part, only from the vault', () => {
  const pay = (uah, ui = {}) => meterOf((value) => { value.electricity.bills = [lightBill]; value.vault.uah = uah; }, { step: 'pay', ...ui });
  assert.match(pay(5000), /data-amount="1"[^>]* value="1\s240"/);
  assert.match(words(pay(5000)), /Треба сплатити 1\s240 ₴ ₴ у Сховищі 5\s000 ₴ Сума оплати, ₴ Усе Лишиться сплатити 0 ₴ Сплатити 1\s240 ₴$/);
  assert.match(words(pay(240)), /Лишиться сплатити 1\s000 ₴ Сплатити 240 ₴ Бракує 1\s000 ₴\. Перекажи ₴ зі звичайного Банку на картку Сховища\. Відкрити Банк$/);
  assert.match(words(pay(0)), /₴ у Сховищі 0 ₴ Бракує 1\s240 ₴\. .* Відкрити Банк$/);
  assert.doesNotMatch(pay(5000, { typed: true, amount: '240,5' }), /data-do="pay"[^>]* disabled/);
  assert.match(pay(5000, { typed: true, amount: '1240,01' }), /data-do="pay"[^>]* disabled/);
});

test('prepayment: from the vault, the bills first; how long it lasts', () => {
  const prepay = (amount, change = () => {}) => meterOf((value) => { value.vault.uah = 5000; change(value); }, { step: 'prepay', amount }, [card('a')]);
  assert.match(words(prepay('3000')), /Внести передоплату .*Передоплата стане 3\s000 ₴ Вистачить ≈ 10 год 0 хв світла Рахунки самі спишуться з передоплати\. Повернути її у Сховище не можна\. Внести 3\s000 ₴$/);
  assert.match(words(prepay('3000', (value) => { value.electricity.bills = [lightBill]; })), /Спершу закриє рахунок 1\s240 ₴ Передоплата стане 1\s760 ₴/);
  assert.match(prepay('5000,01'), /data-do="prepay"[^>]* disabled/);
  assert.match(prepay(''), /data-do="prepay"[^>]* disabled/);

  const half = { now: NOW + H / 2 }, some = (value) => { value.electricity.prepaid = 1000; value.vault.uah = 700; };
  // 30 kW cost 300 UAH an hour; 150 UAH have run up already.
  assert.match(words(meterOf(some, {}, [card('a')], half)), /Передоплата 1\s000 ₴ ≈ 2 год 50 хв світла ₴ у Сховищі 700 ₴ ≈ 2 год 20 хв світла Внести передоплату .*Якщо її не вистачить, решта одразу стане боргом/);
  // A laboratory from a server that knows no prepayment yet.
  const old = publicLab((value) => { value.vault.uah = 5000; });
  const open = () => lab.panel(context(old, { sel: 'meter', tab: 'bill' }));
  assert.doesNotMatch(open(), /data-arg="prepay"[^>]* disabled/);
  delete old.electricity.prepaid;
  assert.match(words(open()), /Передоплата 0 ₴ не внесено/);
  assert.match(open(), /data-arg="prepay"[^>]* disabled/);
});

test('the printed receipt: what has been paid, the Fund, what is left', () => {
  const printed = (paid) => words(meterOf(undefined, { paid: { at: NOW, ...paid } }));
  const parts = [{ hour: NOW - H, amount: 1240, debt: true }];
  assert.match(printed({ kind: 'pay', amount: 1240, parts, owed: 0, before: 1240, freed: true }), /Оплата світла 22 грудня, 14:00 Борг 13:00–14:00 1\s240 ₴ У Фонд, 30 % оплати 372 ₴ Сплачено 1\s240 ₴ Сплачено Борг погашено, поле знову працює Готово$/);
  assert.match(printed({ kind: 'pay', amount: 500, parts: [{ hour: NOW - H, amount: 500, debt: false }], owed: 740, before: 1240 }), /Рахунок 13:00–14:00 500 ₴ У Фонд, 30 % оплати 150 ₴ Сплачено 500 ₴ Лишилось 740 ₴ Частина Готово$/);
  assert.match(printed({ kind: 'prepay', amount: 1500, parts, owed: 0, prepaid: 260, before: 1240 }), /Борг 13:00–14:00 1\s240 ₴ Наперед 260 ₴ Передоплата тепер 260 ₴ У Фонд, 30 % оплати 372 ₴ Сплачено 1\s500 ₴/);
  assert.match(printed({ kind: 'prepay', amount: 500, parts: [], owed: 0, prepaid: 500, before: 0 }), /^Щитова Оплата пройшла Передоплата 22 грудня, 14:00 Наперед 500 ₴ Передоплата тепер 500 ₴ Внесено 500 ₴ Внесено Готово$/);
  assert.match(printed({ kind: 'pay', amount: 500, owed: 0, before: 500 }), /За світло 500 ₴ У Фонд, 30 % оплати 150 ₴ Сплачено 500 ₴/, 'an answer without parts');
});

test('the advice to turn the phone waits for the note about the worn cards', () => {
  const told = (cards, note, turn) => words(lab.alerts(context(publicLab(() => {}, cards), {}), note, turn));
  assert.match(told([], true, true), /^Поверни телефон Горизонтально /);
  assert.equal(told([], true, false), '');
  assert.match(told([card('a', { worn: true })], true, true), /^Карта CRYP зупинилась(?!.*Поверни)/);
  assert.match(told([card('a', { worn: true })], false, true), /^Поверни телефон/);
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
  assert.match(words(lab.panel(context(value, { sel: 'multi', tab: 'repair' }))), /Мультистанок Ще не куплено .*повертає 30 % матеріалів\. Одночасно одна робота Ремонт карти 30 хв У Сховищі 0 ₴\. Бракує 150\s000 ₴\. .*Купити · 150\s000 ₴$/);
  assert.match(multi({}), /Сировина 36 г міді · 75 г пластику · 9 г кремнію Час 30 хв Обрати карту$/);
  assert.match(multi({}, (stored) => { stored.raw.cu = 35; }), /Купити сировину в Магазині Обрати карту$/);
  const cards = [engine.publicCard(worn), engine.publicCard(card('z'))];
  assert.match(multi({ step: 'worn' }, undefined, { cards }), /Обери карту .*CRYP На складі 20 %$/);
  assert.match(multi({ step: 'worn' }), /Жодна карта не потребує ремонту/);
  assert.match(multi({ step: 'repair', view: 'a' }, undefined, { cards }), /Відремонтувати карту\? .*Триватиме 30 хв .*Запущену роботу скасувати не можна\. Назад Запустити$/);
  assert.match(multi({ tab: 'melt', step: 'melt', view: 'mem:248' }), /Переплавити деталь\? Пам’ять 62 % Повернеться 18 г міді · 12 г пластику · 45 г кремнію Триватиме 10 хв/);
  assert.match(multi({ tab: 'level' }), /Ремонт або переплавка карти 30 хв → 20 хв Переплавка деталі 10 хв → 7 хв .*Покращити мультистанок · 40\s000 ₴$/);
  // A whole card: the weakest first, worn ones too; a card that is being repaired cannot be chosen.
  const bitc = engine.publicCard(card('m', { chip: 'bitc', parts: [400, 400, 400, 400, 400] })), melt = (ui, more = { cards: [bitc, ...cards] }, change) => multi({ tab: 'melt', ...ui }, change, more);
  assert.match(melt({}), /Деталь 10 хв Карта 30 хв Обрати карту Обрати деталь$/);
  assert.match(melt({ step: 'meltCards' }), /Обери карту .*CRYP .*20 % .*Bitc 12 Bitc\/год .* 100 % Карту із сервера спершу зніми на склад\.$/);
  assert.match(melt({ step: 'meltCards' }, { cards: [] }), /На складі немає карт/);
  assert.match(melt({ step: 'meltCard', view: 'm' }), /Переплавити карту\? .*Повернеться 180 г міді · 138 г алюмінію · 129 г пластику · 87 г кремнію Триватиме 30 хв Карта зникне назавжди, разом із її дизайном\. Чип із Магазину сировини не дає\. Назад Переплавити$/);
  const melting = (over) => (stored) => { stored.multi.job = { kind: 'melt', part: 'card', chip: 'bitc', startedAt: NOW, endsAt: NOW + 30 * 60000, ...over }; };
  assert.match(melt({}, undefined, melting({})), /Переплавка карти 30 хв/);
  assert.match(melt({}, undefined, melting({ endsAt: NOW })), /Переплавка карти завершено Сировина чекає в мультистанку/);
  assert.match(melt({ result: { kind: 'melt', part: 'card', chip: 'own:c1' } }), /Карту переплавлено Мідь \+ 192 г Алюміній \+ 138 г Пластик \+ 135 г Кремній \+ 177 г/);
  // A card in repair lies in the storage list, but nothing can be done with it.
  const busy = publicLab((stored) => { stored.multi = { level: 1, job: { kind: 'repair', cardId: 'a', startedAt: NOW, endsAt: NOW + 30 * 60000 } }; });
  assert.match(words(lab.panel(context(busy, { sel: 'store', tab: 'cards' }, { cards }))), /CRYP У ремонті 20 %/);
  assert.match(words(lab.panel(context(busy, { sel: 'store', tab: 'cards', step: 'card', view: 'a' }, { cards }))), /У ремонті на мультистанку .*Прошивка 100 %$/);
});

test('a debt: the strip, what can be paid, paying in parts', () => {
  const bill = { id: '1', hour: NOW - 2 * H, kwh: 124, amount: 1240, paid: 0, dueAt: NOW - H, status: 'debt' };
  const debt = (uah) => publicLab((stored) => { stored.electricity.bills = [bill]; stored.electricity.debt = 1240; stored.vault.uah = uah; }, [card('a')]);
  assert.match(words(lab.alerts(context(debt(0), {}), true)), /^Борг 1\s240 ₴ Сплатити →$/);
  const meter = (uah, ui = {}) => lab.panel(context(debt(uah), { sel: 'meter', tab: 'bill', ...ui }));
  assert.equal(shown(meter(5000)), '1 240 ₴');
  assert.match(words(meter(5000)), /До сплати Борг ₴ Борг 1\s240 ₴ Поле стоїть, доки не сплатиш увесь борг\. Перекази зі Сховища — з комісією 25 %\. Сплатити 1\s240 ₴/);
  assert.match(words(meter(300)), /₴ у Сховищі 300 ₴ бракує 940 ₴ Внести передоплату/);
  assert.match(meter(300, { step: 'pay' }), /value="300"/);
  assert.match(words(meter(0, { tab: 'log' })), /До сплати 1\s240 ₴ Перейшов у борг Борг Чек 1 з 1$/);
});

test('the game loads none of the laboratory but its banner; the files come on the first visit', () => {
  const page = read('index.html');
  assert.doesNotMatch(page, /lab\.js|lab\.css|lab-book\.js|lab-night\.js/);
  assert.match(page, /<button class="lab-banner" id="labBanner" type="button" hidden>/, 'hidden until the server lets the player in');
  const banner = page.indexOf('id="labBanner"');
  assert.ok(banner > page.indexOf('</nav>') && banner < page.indexOf('class="page-section"'), 'under the menu and outside the pages: every page shows it');
  const game = read('game.js');
  assert.match(game, /if \(shopTab === "lab"\) els\.shop\.append\(labShop\(\)\)/);
  assert.match(game, /const hasLabTab = Boolean\(labNumbers\)/);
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
    assert.deepEqual(shown(html).map(([, on]) => on), [1, 1, 1, 0, 0, 0, 0, 0, 0], 'the lit floors and the sign');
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

test('the way in is light: the lift comes nearer without scale(), the city paints the building over itself, nothing else moves', () => {
  // The same picture as with scale(size) after translate(x, y), but the browser draws no layer bigger than it is.
  const [first, ...rest] = lab.zoom(24, -82, 60, (t) => t), last = rest.pop().transform;
  assert.equal(first.transform, 'perspective(1000px) translate3d(0.000px,0.000px,0.000px)');
  const [, eye, x, y, z] = last.match(/^perspective\((\d+)px\) translate3d\(([-\d.]+)px,([-\d.]+)px,([-\d.]+)px\)$/).map(Number), size = eye / (eye - z);
  assert.ok(Math.abs(size - 24) < 0.01 && Math.abs(x * size + 82) < 0.1 && Math.abs(y * size - 60) < 0.1, last);
  assert.equal(lab.zoom(12, 5, 5, (t) => t, true).pop().transform, 'translate(0.00px,0.00px) scale(1.0000)', 'out of the lift: it ends as it stands');
  assert.match(read('lab.css'), /\.lab-root\.still \.lab :not\(\.lab-pet \*\)[^{]*\{ animation: none !important; \}/);

  const log = [], context = () => new Proxy({}, { get: (own, name) => (name in own ? own[name] : name === 'createRadialGradient' ? () => ({ addColorStop() {} }) : (...args) => { if (name === 'drawImage') log.push(args[0].name); }), set: (own, name, value) => { own[name] = value; return true; } });
  const old = { document: global.document, Image: global.Image }, pictures = [];
  global.document = { hidden: false, createElement: () => ({ name: 'moving', getContext: context }) };
  global.Image = class { constructor() { this.name = 'city'; pictures.push(this); } };
  try {
    const night = city.start({ getContext: context }, 'city.png', true);
    let from = null;
    night.cover((g, left) => { from = left; log.push('building'); });
    assert.deepEqual(log, [], 'the picture is not here yet');
    pictures[0].onload();
    assert.deepEqual([log[0], log.at(-1), from], ['city', 'building', 500]);
    log.length = 0;
    night.cover(() => log.push('again'));
    assert.deepEqual([log[0], log.at(-1)], ['city', 'again'], 'the frame on the screen is painted anew at once');
    night.stop();
  } finally { Object.assign(global, old); }
});

test('the wall behind the lift is a strip of the picture, not the whole building once more', () => {
  const strip = lab.art(context(publicLab())).split('<div style="left:1574px;width:92px">')[1];
  assert.equal((strip.match(/<img/g) || []).length, 4);
  assert.equal((strip.match(new RegExp(`style="left:0;width:92px;object-fit:cover;object-position:-${lab.WORLD.lift}px 0"`, 'g')) || []).length, 4);
});

test('animations stop for a player who asked for less motion; no unsafe HTML', () => {
  assert.match(read('lab.css'), /prefers-reduced-motion: reduce[\s\S]*animation: none !important; transition: none !important/);
  for (const text of [read('lab.js'), read('lab-night.js'), read('lab.css')]) assert.doesNotMatch(text, /https?:\/\//);
});

test('the shop has two tabs, the farm and the laboratory; every player sees both, with or without a laboratory', () => {
  const game = read('game.js');
  assert.match(game, /\[\["farm", "Ферма"\], \["lab", "Лабораторія"\]\]/);
  assert.match(game, /if \(labOpen\) closed\.append\(shopButton\("shop-buy", "До лабораторії", openLab\)\)/);
  // The laboratory sends for the Bitc field first (it stands on the farm tab), then for its own goods.
  assert.match(game, /toShop: \(\) => \{ openShopTab\(state\.hasThirdField \? "lab" : "farm"\); showPage\("shop"\); \}/);
});
