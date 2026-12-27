'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const Info = require('../bank-info.js');

function makeStorage() {
  const data = new Map();
  return { data, getItem: (key) => (data.has(key) ? data.get(key) : null), setItem: (key, value) => data.set(key, String(value)) };
}
function makeNode(tag = 'div') {
  return { tag, className: '', textContent: '', dataset: {}, style: {}, children: [], append(...nodes) { this.children.push(...nodes); }, replaceChildren(...nodes) { this.children = nodes; }, setAttribute() {}, addEventListener() {} };
}
const doc = { createElement: makeNode };
function texts(node, out = []) { if (node.textContent) out.push(node.textContent); (node.children || []).forEach((child) => texts(child, out)); return out; }

const NOON = Date.parse('2026-12-28T10:00:00Z');
const DAY = 86400000;

test('records add up per day and currency and the totals split into incoming and outgoing', () => {
  const stats = Info.createStats({ storage: makeStorage(), now: () => NOON });
  stats.start('u1');
  stats.add('mined', 'cryp', 10.5);
  stats.add('mined', 'cryp', 4.5);
  stats.add('sold', 'cryp', 5);
  stats.add('proceeds', 'uah', 120.25);
  stats.add('shop', 'uah', 20);
  const summary = stats.summary(NOON);
  const cryp = summary.currencies.find((entry) => entry.currency === 'cryp');
  assert.equal(cryp.in, 15);
  assert.equal(cryp.out, 5);
  assert.equal(cryp.net, 10);
  const uah = summary.currencies.find((entry) => entry.currency === 'uah');
  assert.deepEqual(uah.rows.map((row) => [row.kind, row.amount]), [['proceeds', 120.25], ['shop', 20]]);
  assert.equal(uah.net, 100.25);
  assert.equal(summary.empty, false);
});

test('the summary has seven days, oldest first, with the incoming and outgoing sums of each', () => {
  let now = NOON - DAY;
  const stats = Info.createStats({ storage: makeStorage(), now: () => now });
  stats.start('u1');
  stats.add('mined', 'cryp', 2);
  now = NOON;
  stats.add('mined', 'cryp', 3);
  stats.add('sold', 'cryp', 1);
  const daily = stats.summary(NOON).currencies.find((entry) => entry.currency === 'cryp').daily;
  assert.equal(daily.length, 7);
  assert.deepEqual(daily.slice(5).map((day) => [day.day, day.in, day.out]), [['2026-12-27', 2, 0], ['2026-12-28', 3, 1]]);
  assert.deepEqual([daily[0].in, daily[0].out], [0, 0]);
});

test('empty, zero, negative and unknown records are ignored', () => {
  const stats = Info.createStats({ storage: makeStorage(), now: () => NOON });
  assert.equal(stats.add('mined', 'cryp', 1), false, 'nothing is kept before a player is set');
  stats.start('u1');
  assert.equal(stats.summary(NOON).empty, true);
  assert.equal(stats.add('mined', 'cryp', 0), false);
  assert.equal(stats.add('mined', 'cryp', -3), false);
  assert.equal(stats.add('mined', 'cryp', NaN), false);
  assert.equal(stats.add('gift', 'cryp', 3), false);
  assert.equal(stats.add('mined', 'eur', 3), false);
  assert.equal(stats.summary(NOON).empty, true);
});

test('only the last 7 days are counted and older days are dropped', () => {
  let now = NOON - 9 * DAY;
  const stats = Info.createStats({ storage: makeStorage(), now: () => now });
  stats.start('u1');
  stats.add('mined', 'cryp', 100, NOON - 9 * DAY);
  stats.add('mined', 'cryp', 7, NOON - 6 * DAY);
  stats.add('mined', 'cryp', 1, NOON);
  now = NOON;
  const cryp = stats.summary(NOON).currencies.find((entry) => entry.currency === 'cryp');
  assert.equal(cryp.in, 8, 'the day 6 days back is still in, the one 9 days back is not');
  const later = stats.summary(NOON + 2 * DAY).currencies.find((entry) => entry.currency === 'cryp');
  assert.equal(later.in, 1, 'two days later the day 6 days back has left the window');
});

test('the record is kept on the device, per player, and survives a restart', () => {
  const storage = makeStorage();
  const first = Info.createStats({ storage, now: () => NOON });
  first.start('u1');
  first.add('mined', 'blue', 2);
  first.flush();
  const again = Info.createStats({ storage, now: () => NOON });
  again.start('u1');
  assert.equal(again.summary(NOON).currencies.find((entry) => entry.currency === 'blue').in, 2);
  again.start('u2');
  assert.equal(again.summary(NOON).empty, true, 'another player on the same device starts empty');
  storage.setItem('cryp-stats-v1-u3', '{not json');
  again.start('u3');
  assert.equal(again.summary(NOON).empty, true, 'a broken record starts a new one');
});

test('bank history items count once, own transfers never, and nothing from before the record began', () => {
  const stats = Info.createStats({ storage: makeStorage(), now: () => NOON });
  stats.start('u1');
  const items = [
    { outgoing: true, currency: 'uah', amount: 300, at: NOON + 1000, nickname: 'Bravo' },
    { outgoing: false, currency: 'blue', amount: 4, at: NOON + 2000, nickname: 'Bravo' },
    { outgoing: true, currency: 'uah', amount: 50, at: NOON + 3000, own: true },
    { outgoing: true, currency: 'uah', amount: 999, at: NOON - 5000, nickname: 'Old' }
  ];
  stats.noteTransfers(items);
  stats.noteTransfers(items); // the history is loaded again and again: no double counting
  const by = Object.fromEntries(stats.summary(NOON).currencies.map((entry) => [entry.currency, entry]));
  assert.equal(by.uah.out, 300);
  assert.equal(by.blue.in, 4);
  assert.equal(by.uah.in, 0);
});

test('windowDays gives seven different days, newest first, also when the clocks change', () => {
  [Date.parse('2026-03-29T00:30:00Z'), Date.parse('2026-10-25T00:30:00Z'), NOON].forEach((now) => {
    const days = Info.windowDays(now);
    assert.equal(days.length, 7);
    assert.equal(new Set(days).size, 7);
    assert.equal(days[0], Info.kyivDay(now));
    for (let i = 1; i < 7; i += 1) assert.ok(days[i] < days[i - 1]);
  });
});

test('time to the new Kyiv day', () => {
  assert.equal(Info.msToKyivMidnight(Date.parse('2026-12-27T21:59:00Z')), 60000, 'one minute before 00:00 Kyiv (UTC+2 in winter)');
  assert.equal(Info.msToKyivMidnight(Date.parse('2026-12-27T22:00:00Z')), 86400000);
});

test('the limits screen shows only the open cards, the remaining amount and the rule of each currency', () => {
  const body = makeNode();
  const data = { items: [
    { currency: 'uah', limit: 50000, used: 12000, left: 38000, hard: false },
    { currency: 'cryp', limit: 10000, used: 10000, left: 0, hard: true },
    { currency: 'blue', limit: 1000, used: 0, left: 1000, hard: true },
    { currency: 'bitc', limit: 20, used: 0, left: 20, hard: true }
  ] };
  Info.renderLimits(body, data, ['uah', 'cryp', 'blue'], Date.parse('2026-12-27T21:00:00Z'), doc);
  const cards = body.children.filter((node) => node.dataset && node.dataset.currency);
  assert.deepEqual(cards.map((node) => node.dataset.currency), ['uah', 'cryp', 'blue'], 'Bitc has no open card');
  const all = texts(body).join(' | ');
  assert.match(all, /Усе понад ліміт — з комісією 5 %/);
  assert.match(all, /Вичерпано/);
  assert.match(all, /Більше за ліміт переказати не можна/);
  assert.match(all, /через 1 год 00 хв/);
  const full = cards[1].children.find((node) => node.className === 'info-bar').children[0];
  assert.equal(full.className, 'is-full');
  assert.equal(full.style.width, '100%');
  Info.renderLimits(body, data, [], Date.now(), doc);
  assert.match(texts(body).join(' '), /Немає відкритих карток/);
});

test('the statistics screen says that nothing is counted yet, and shows the rows after', () => {
  const stats = Info.createStats({ storage: makeStorage(), now: () => NOON });
  stats.start('u1');
  const body = makeNode();
  Info.renderStats(body, stats.summary(NOON), doc);
  assert.match(texts(body).join(' '), /Поки що порожньо/);
  stats.add('mined', 'cryp', 1234.5678);
  stats.add('light', 'uah', 99);
  Info.renderStats(body, stats.summary(NOON), doc);
  const all = texts(body).join(' | ');
  assert.match(all, /Намайнено/);
  assert.match(all, /На електроенергію/);
  assert.doesNotMatch(all, /Поки що порожньо/);
});

test('the page has both screens and four buttons, and loads bank-info.js before game.js', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  ['limitsScreen', 'statsScreen', 'limitsSwipeButton', 'statsSwipeButton', 'limitsOpenButton', 'statsOpenButton', 'limitsClose', 'statsClose', 'limitsBody', 'statsBody', 'limitsStatus'].forEach((id) => {
    assert.equal(html.split('id="' + id + '"').length, 2, id + ' must exist exactly once');
  });
  ['SwipeButton', 'OpenButton'].forEach((kind) => {
    assert.ok(html.indexOf('limits' + kind) < html.indexOf('electricity' + kind), 'limits stand before electricity');
  });
  assert.ok(html.indexOf('bank-info.js') > 0 && html.indexOf('bank-info.js') < html.indexOf('game.js'));
});
