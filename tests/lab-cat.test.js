'use strict';
/* The cat of the laboratory (lab-cat.js) with a page that only remembers what it was told, and a clock moved by hand. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test, mock, beforeEach, afterEach } = require('node:test');
const { create, homeOf, menuOf, carryOf, offerOf, HOME, SOFA, ROWS, CELL, SPOTS } = require('../lab-cat.js');
const { THINGS } = require('../lab.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const TOPS = [160, 392, 624, 856, 1088, 1336];
const element = () => ({ style: {}, dataset: {}, className: '', hidden: false, kids: [], offsetWidth: 0, setAttribute() {}, classList: { toggle() {} }, append(...nodes) { this.kids.push(...nodes); }, remove() { this.removed = true; } });

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout', 'Date'] }); mock.method(Math, 'random', () => 0.5); global.document = { createElement: element }; });
afterEach(() => { mock.timers.reset(); mock.restoreAll(); delete global.document; });
// Time goes on, and the screen is drawn again once a second, like in lab.js.
async function pass(cat, ms) {
  for (let i = 0; i < ms; i += 50) { mock.timers.tick(50); for (let n = 0; n < 6; n += 1) await null; if (i % 1000 === 0) cat.update(); }
}
function home(saved, over = {}) {
  const h = { saved, view: { floor: 4, riding: false, from: 1216, to: 1508, open: false, mine: false }, calm: false, sofa: true, night: false, gone: [], moved: 0, drawn: 0, place: element(), cabin: element(), ...over };
  h.cat = create({ place: h.place, cabin: h.cabin, tops: TOPS, read: () => h.saved, keep: (value) => { h.saved = value; }, calm: () => h.calm, hasSofa: () => h.sofa, isNight: () => h.night, view: () => h.view, changed: () => { h.drawn += 1; },
    thing: (id) => (THINGS[id] && !h.gone.includes(id) ? [THINGS[id][1] + h.moved, THINGS[id][2]] : null) });
  [h.bed, h.node] = h.place.kids;
  [h.rider] = h.cabin.kids;
  h.pose = () => h.node.className.split(' ')[1];
  // Carried by hand: to (x, y) of the building, where its paws are.
  h.carry = (x, y) => { assert.equal(h.cat.lift(), true); const words = h.cat.over(x, y); h.cat.drop(); return words; };
  return h;
}

test('what the device remembers may be anything: only a possible home is taken', () => {
  for (const bad of [null, undefined, 5, 'cat', {}, { way: 'fly', floor: 1, x: 5 }, { way: 'stay', floor: 9, x: 5 }, { way: 'stay', floor: 1.5, x: 5 }, { way: 'stay', floor: 1, x: 'a' }]) assert.deepEqual(homeOf(bad), HOME);
  assert.deepEqual(homeOf({ way: 'stay', floor: 2, x: 99999, met: 1, more: 1 }), { way: 'stay', floor: 2, x: 1470, met: true });
});

test('the first visit: it sits in the workshop near the lift and calls until it is met', async () => {
  const h = home(null);
  await pass(h.cat, 60000);
  assert.deepEqual([h.cat.spot().slice(0, 2), h.node.className], [[HOME.x, 4], 'lab-cat sit new']);
  h.cat.look(); h.cat.meet();
  assert.equal(h.node.className, 'lab-cat sit');
  assert.deepEqual(h.saved, { ...HOME, met: true });
});

test('taken along, it rides the lift and comes to what the player sees; left, it stays there', async () => {
  const h = home({ way: 'stay', floor: 4, x: 1300, met: true });
  h.cat.wish('with');
  h.view.riding = true; h.cat.update();
  assert.deepEqual([h.node.hidden, h.rider.hidden, h.cat.isSeen()], [true, false, false], 'in the cabin');
  h.view = { ...h.view, floor: 2, riding: false, from: 300, to: 690 }; h.cat.update();
  await pass(h.cat, 1000);
  assert.deepEqual([h.node.hidden, h.rider.hidden, h.cat.spot()[1], h.node.className], [false, true, 2, 'lab-cat walk fast']);
  await pass(h.cat, 6000);
  const [x] = h.cat.spot();
  assert.ok(x > 300 && x < 690, String(x));
  // The player looks at another part of the floor.
  h.view = { ...h.view, from: 1000, to: 1390 };
  await pass(h.cat, 6000);
  assert.ok(h.cat.spot()[0] > 1000 && h.cat.spot()[0] < 1390);
  h.cat.wish('stay');
  h.view = { ...h.view, floor: 5 };
  await pass(h.cat, 60000);
  assert.deepEqual([h.saved.way, h.saved.floor, h.cat.spot()[1]], ['stay', 2, 2]);
  assert.ok(Math.abs(h.cat.spot()[0] - h.saved.x) <= 170, 'it walks only near its place');
});

test('the lift that comes back to the same floor lets it out again', async () => {
  const h = home({ way: 'with', floor: 4, x: 1300, met: true });
  await pass(h.cat, 4000);
  for (let i = 0; i < 2; i += 1) {
    h.view.riding = true; h.cat.update(); await pass(h.cat, 700);
    assert.equal(h.cat.isSeen(), false);
    h.view.riding = false; h.cat.update(); await pass(h.cat, 4000);
    assert.deepEqual([h.cat.isSeen(), h.cat.spot()[1]], [true, 4]);
  }
});

test('the sofa: it goes there by the lift, sits on its cushion and stays whatever the player does; at night it sleeps', async () => {
  const h = home({ way: 'stay', floor: 5, x: 700, met: true });
  assert.equal(h.bed.hidden, false, 'the empty cushion');
  h.cat.wish('sofa');
  await pass(h.cat, 2000);
  assert.deepEqual([h.cat.spot()[1], h.node.className], [5, 'lab-cat walk right fast']);
  await pass(h.cat, 8000);
  assert.deepEqual([h.cat.spot(), h.pose(), h.bed.hidden, h.saved.way], [[SOFA.x, 0, SOFA.y + 26], 'watch', true, 'sofa']);
  h.night = true; h.view = { ...h.view, floor: 1 };
  await pass(h.cat, 50000);
  assert.deepEqual([h.cat.spot()[1], h.pose()], [0, 'nap']);
  h.cat.wish('stroke');
  assert.equal(h.node.kids.length, 4, 'hearts');
  h.cat.wish('with');
  await pass(h.cat, 6000);
  assert.deepEqual([h.cat.spot()[1], h.bed.hidden, h.saved.way], [1, false, 'with']);
});

test('a new wish on the way: only the last one counts', async () => {
  const h = home({ way: 'stay', floor: 3, x: 300, met: true });
  h.cat.wish('sofa'); await pass(h.cat, 1000);
  h.cat.look(); h.cat.wish('stay'); await pass(h.cat, 20000);
  assert.deepEqual([h.saved.way, h.cat.spot()[1]], ['stay', 3]);
  assert.ok(h.saved.x > 300 && h.saved.x < 700, 'where it was stopped');
});

test('without animations it is simply there', async () => {
  const h = home({ way: 'with', floor: 4, x: 1300, met: true }, { calm: true, view: { floor: 5, riding: false, from: 0, to: 390, open: false, mine: false } });
  await pass(h.cat, 50);
  assert.deepEqual([h.cat.isSeen(), h.cat.spot()[1], h.pose()], [true, 5, 'sit']);
  assert.ok(h.cat.spot()[0] < 390);
  h.cat.wish('with'); h.cat.wish('sofa'); // the second at once: the first must not move it any more
  await pass(h.cat, 50);
  assert.deepEqual([h.cat.spot()[0], h.cat.spot()[1], h.pose()], [SOFA.x, 0, 'watch']);
});

test('no market of coins: no sofa in the menu, and a cat that lives there waits in the workshop', () => {
  const h = home({ way: 'sofa', floor: 0, x: 500, met: true }, { sofa: false });
  assert.deepEqual([h.cat.spot()[1], h.bed.hidden, h.saved.way], [HOME.floor, true, 'sofa']);
  const kit = { button: (label, act, { arg }) => `[${label}|${act}:${arg}]`, text: () => '', where: 'Майстерня' }, wishes = (way, hasSofa) => menuOf(way, { ...kit, hasSofa }).body.match(/cat:\w+/g).map((one) => one.slice(4));
  assert.deepEqual([wishes('stay', false), wishes('stay', true), wishes('with', true), wishes('sofa', true)], [['stroke', 'with'], ['stroke', 'with', 'sofa'], ['stroke', 'stay', 'sofa'], ['stroke', 'with']]);
});

const surface = (id) => { const [dx, y, , floor] = SPOTS[id]; return floor === undefined ? [THINGS[id][1] + dx, TOPS[THINGS[id][2]] + y] : [dx, TOPS[floor] + y]; };
test('carried by hand onto a machine: it asks, stays exactly there and falls asleep after a while', async () => {
  const h = home({ way: 'with', floor: 4, x: 1300, met: true });
  await pass(h.cat, 4000);
  const [x, y] = surface('table');
  assert.equal(h.carry(x - 40, y - 20), 'на столі збирання', 'near is enough');
  assert.deepEqual([h.cat.offer(), h.cat.spot(), h.saved.way, h.drawn], ['на столі збирання', [x, 4, y - TOPS[4] - 24], 'with', 1], 'nothing is kept before the answer');
  await pass(h.cat, 20000);
  assert.equal(h.cat.offer(), 'на столі збирання', 'it waits');
  h.cat.wish('settle');
  assert.deepEqual([h.cat.offer(), h.saved], [null, { way: 'stay', floor: 4, x, met: true, on: 'table' }]);
  await pass(h.cat, 20000);
  assert.ok(['sit', 'wash'].includes(h.pose()), h.pose());
  await pass(h.cat, 40000);
  assert.equal(h.pose(), 'sleep');
  h.view = { ...h.view, floor: 1 };
  await pass(h.cat, 30000);
  assert.deepEqual([h.cat.spot()[0], h.cat.spot()[1], h.pose()], [x, 4, 'sleep'], 'the player may go');
  h.cat.wish('stroke');
  await pass(h.cat, 8000);
  assert.notEqual(h.pose(), 'sleep', 'stroked, it wakes up');
  // The next visit: it is still there, already asleep.
  const next = home(h.saved);
  assert.deepEqual([next.cat.spot(), next.pose()], [h.cat.spot(), 'sleep']);
});

test('put on the bare floor: it stays where it was put and does not walk', async () => {
  const h = home({ way: 'stay', floor: 4, x: 1300, met: true });
  assert.equal(h.carry(520, TOPS[5] + 100), '');
  assert.deepEqual([h.cat.offer(), h.cat.spot()], ['', [520, 5, 216]]);
  h.cat.wish('settle');
  Math.random.mock.mockImplementation(() => 0.1);
  await pass(h.cat, 30000);
  assert.deepEqual([h.saved.on, h.cat.spot()[0]], ['here', 520]);
});

test('no answer: it goes back to what it did', async () => {
  const h = home({ way: 'stay', floor: 4, x: 1300, met: true });
  h.carry(...surface('gold'));
  h.cat.wish('back');
  await pass(h.cat, 12000);
  assert.deepEqual([h.cat.offer(), h.cat.spot().slice(0, 2), h.saved.floor], [null, [1300, 4], 4], 'home by the lift');
  // The player rides away: the same.
  h.cat.wish('with'); await pass(h.cat, 3000);
  h.carry(...surface('gold'));
  h.view = { ...h.view, floor: 1, from: 0, to: 390 };
  await pass(h.cat, 12000);
  assert.deepEqual([h.cat.offer(), h.cat.spot()[1]], [null, 1]);
  // The phone took the finger away: it was never put anywhere.
  h.cat.lift(); h.cat.over(100, 1700); h.cat.cancel();
  await pass(h.cat, 6000);
  assert.deepEqual([h.cat.offer(), h.cat.spot()[1], h.cat.isSeen()], [null, 1, true]);
});

test('by hand onto its cushion: it lives on the sofa again', async () => {
  const h = home({ way: 'stay', floor: 4, x: 1300, met: true, on: 'chip' });
  h.carry(SOFA.x + 10, TOPS[0] + SOFA.y + 40);
  h.cat.wish('settle');
  await pass(h.cat, 1000);
  assert.deepEqual([h.saved, h.pose(), h.bed.hidden], [{ way: 'sofa', floor: 0, x: SOFA.x, met: true }, 'watch', true]);
});

test('its machine was moved or is not there any more', async () => {
  const h = home({ way: 'stay', floor: 4, x: 1112, met: true, on: 'chip' });
  assert.equal(h.cat.spot()[0], THINGS.chip[1] + SPOTS.chip[0]);
  h.moved = -184;
  await pass(h.cat, 1000);
  assert.equal(h.cat.spot()[0], THINGS.chip[1] + SPOTS.chip[0] - 184);
  h.gone = ['chip'];
  await pass(h.cat, 1000);
  assert.deepEqual(h.cat.spot(), [1112, 4, 202], 'on the floor under it');
  assert.deepEqual([homeOf({ way: 'stay', floor: 4, x: 5, on: 'moon' }).on, homeOf({ way: 'with', floor: 4, x: 5, on: 'chip' }).on], [undefined, undefined]);
});

test('every place is on a floor, on a thing that exists, and has its words', () => {
  const self = { CrypLabNumbers: require('../lab-numbers.js'), CrypLabPaint: { ...require('../lab-paint.js').CrypLabPaint } };
  for (const file of ['lab-studio.js', 'lab-auction.js', 'lab-exchange.js']) vm.runInNewContext(read(file), { self, document: { createElement: () => ({ getContext: () => null }) }, Image: function () {}, setTimeout });
  const { CrypLabStudio, CrypLabAuction, CrypLabExchange } = self;
  const all = { ...THINGS, ...CrypLabStudio.things(), ...CrypLabAuction.things(), ...CrypLabExchange.things(), d_view: ['', CrypLabStudio.middleOf('view'), 2] };
  for (const [id, [dx, y, words, floor]] of Object.entries(SPOTS)) {
    assert.ok(floor !== undefined || all[id], id);
    const x = dx + (floor === undefined ? all[id][1] : 0), level = floor ?? all[id][2];
    assert.ok(x > 40 && x < 1480 && y >= 46 && y <= (level === 5 ? 240 : 226), id);
    assert.match(words, /^(на|у|біля|між) /, id);
    assert.ok(carryOf(words).includes(words) && offerOf(words, { button: (label, act, { arg }) => `[${label}|${act}:${arg}]`, icon: () => '' }).includes('[Залишити тут|cat:settle]'), id);
  }
});

test('the picture has a row for every pose, the page loads the file, leaving takes the cat away', () => {
  assert.equal(ROWS.length, 10);
  const png = fs.readFileSync(path.join(root, 'assets/lab/cat.png')), css = read('lab.css');
  assert.deepEqual([png.readUInt32BE(16) * 2, png.readUInt32BE(20) * 2], [CELL[0] * 4, CELL[1] * ROWS.length]);
  ROWS.forEach((pose, i) => assert.ok(!i || !pose || css.includes(`.lab-cat.${pose} > i { background-position-y: -${i * CELL[1]}px;`), pose));
  assert.match(read('game.js'), /src: "lab-cat\.js\?v=" \+ LAB_VERSION/);
  assert.ok(css.includes('url(assets/lab/cat.png)') && /"card-fans", "cat"\]\)/.test(read('lab.js')), 'loaded beforehand at the address it is shown from');
  const h = home(null);
  h.cat.stop();
  assert.ok(h.node.removed && h.bed.removed && h.rider.removed);
});
