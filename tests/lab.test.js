'use strict';
/* The screens of the laboratory (lab.js): state of the real server engine in, HTML out. No browser is needed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const lab = require('../lab.js');
const N = require('../lab-numbers.js');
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
  lab: value, cards: [], wait: false, now: NOW, player: { cash: 1000000 }, accounts: { uah: {}, cryp: {} },
  ui: { floor: 4, ride: null, sel: null, tab: 'make', step: null, filter: 'all', ...ui }, ...more
});
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('the camera: the cabin moves the whole height of the building, the nearest floor is found', () => {
  const height = 844;
  assert.equal(lab.scrollUp(lab.cabinAt(0), height), 0);
  assert.equal(lab.scrollUp(lab.cabinAt(5), height), lab.WORLD.height - height);
  assert.equal(lab.scrollUp(lab.cabinAt(5), 3000), 0, 'a screen higher than the building does not move it');
  for (let floor = 0; floor < 6; floor += 1) assert.equal(lab.nearestFloor(lab.cabinAt(floor) + 60), floor);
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
  for (const layer of ['mem', 'multi', 'store', 'fund', 'meter', 'vault', 'rack']) assert.ok(!empty.includes(`assets/lab/${layer}.png`), layer);
  const rich = publicLab((value) => {
    value.raw.cu = 1000; value.multi = { level: 1, job: null }; value.fund = 10; value.parts.mem = { 0: 1 }; value.vault.cryp = 1; value.servers[1] = { columns: 1, slots: Array(6).fill(null) };
  }, [card('a')]);
  const html = lab.art(context(rich));
  for (const layer of ['mem', 'multi', 'store', 'fund', 'meter', 'vault', 'rack']) assert.ok(html.includes(`assets/lab/${layer}.png`), layer);
  assert.ok(lab.art(context(publicLab(), {}, { cards: [card('b')] })).includes('assets/lab/store.png'), 'only cards in the storage');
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

test('the Farm loads none of the laboratory but its banner; the files come on the first visit', () => {
  const page = read('index.html');
  assert.doesNotMatch(page, /lab\.js|lab\.css|lab-book\.js/);
  assert.match(page, /<button class="lab-banner" id="labBanner" type="button" hidden>/, 'hidden until the server lets the player in');
  const game = read('game.js');
  assert.match(game, /if \(labOpen && labNumbers\) els\.shop\.appendChild\(labShopGroup\(\)\)/);
  assert.match(game, /banner\.hidden = !labOpen/);
  assert.match(game, /setLabOpen\(Boolean\(init\.data && init\.data\.labOpen\)\)/);
  // The big pictures belong to the files that load later.
  assert.deepEqual([...new Set(read('style.css').match(/assets\/lab\/[\w./-]+/g))], ['assets/lab/banner.png']);
});

test('animations stop for a player who asked for less motion; no unsafe HTML', () => {
  assert.match(read('lab.css'), /prefers-reduced-motion: reduce[\s\S]*animation: none !important; transition: none !important/);
  for (const text of [read('lab.js'), read('lab.css')]) assert.doesNotMatch(text, /https?:\/\//);
});
