'use strict';
/* Electricity on screen (electricity.js): the same numbers as the server, and the page has every element it uses. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const screen = require('../electricity.js');
const engine = require('../functions/lib/engine.js');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const H = engine.HOUR_MS;

test('price, cap and exchange fee are the server\'s', () => {
  assert.equal(screen.PRICE, engine.ELECTRICITY_PRICE);
  assert.equal(screen.DEBT_CAP, engine.DEBT_CAP);
  assert.equal(screen.EXCHANGE_FEE_RATE, engine.DEBT_EXCHANGE_FEE_RATE);
});

test('summary: overdue bills count as debt before the server answers; the cap stops Blue; newest bill first', () => {
  const bill = (id, dueAt, extra = {}) => ({ id, hour: dueAt - 2 * H, kwh: 44, amount: 440, paid: 0, dueAt, status: 'unpaid', ...extra });
  const view = screen.summary({ debt: 49700, meterKwMs: 22 * H, bills: [bill('old', 10 * H, { paid: 40 }), bill('new', 12 * H)] }, 11 * H);
  assert.deepEqual([view.debt, view.unpaid, view.owed, view.stopped], [50100, 440, 50540, true]);
  assert.deepEqual([view.meterKwh, view.meterAmount], [22, 220]);
  assert.deepEqual(view.bills.map((item) => [item.id, item.status]), [['new', 'unpaid'], ['old', 'debt']]);
  assert.deepEqual(screen.summary(undefined, 0).owed, 0);
});

test('the page has every element the electricity screens use and loads the script before game.js', () => {
  const html = read('index.html');
  const source = read('electricity.js') + read('game.js');
  const ids = new Set([...source.matchAll(/\$\("((?:electricity|sellFee|farmPower)[A-Za-z]*)"\)/g)].map((match) => match[1]));
  assert.ok(ids.size >= 15, String(ids.size));
  for (const id of ids) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.match(html, /<script src="electricity\.js\?v=[^"]+" defer><\/script>[\s\S]*<script src="game\.js/);
});

test('balance: prepaid minus everything owed; green when prepaid, red when something is owed', () => {
  const bill = { id: 'b', hour: 9 * H, kwh: 44, amount: 440, paid: 0, dueAt: 11 * H, status: 'unpaid' };
  const owes = screen.summary({ bills: [bill], prepaid: 0 }, 10 * H + 9 * 60000);
  assert.deepEqual([owes.owed, owes.prepaid, owes.balance, owes.firstDue], [440, 0, -440, 11 * H]);
  assert.equal(screen.balanceCard(owes, 44).tone, 'owes');
  assert.equal(screen.balanceCard(owes, 44).barRight, 'ще 51 хв');
  const plus = screen.summary({ prepaid: 3300 }, 10 * H);
  assert.equal(plus.balance, 3300);
  const card = screen.balanceCard(plus, 220);
  assert.deepEqual([card.tone, card.barRight], ['plus', '1 год 30 хв']);
  const debt = screen.summary({ debt: 12400, bills: [bill] }, 10 * H);
  assert.deepEqual([debt.balance, screen.balanceCard(debt, 44).tone], [-12840, 'debt']);
  assert.equal(screen.balanceCard(screen.summary({}, 10 * H + 15 * 60000), 0).tone, 'zero');
  assert.equal(screen.signed(-548.11).startsWith('−'), true);
  assert.equal(screen.signed(10).startsWith('+'), true);
});

test('top-up check: at least 0,01, two decimals, no maximum except the card balance', () => {
  const view = screen.summary({ debt: 100 }, 10 * H);
  assert.equal(screen.checkTopUp(0, view, 500).ok, false);
  assert.equal(screen.checkTopUp(1.234, view, 500).ok, false);
  assert.equal(screen.checkTopUp(501, view, 500).ok, false);
  assert.equal(screen.checkTopUp(0.01, view, 500).ok, true);
  assert.match(screen.checkTopUp(50, view, 500).message, /решту ще треба сплатити/);
  assert.equal(screen.checkTopUp(500, view, 500).after, 400);
  assert.equal(screen.MIN_TOP_UP, 0.01);
});

test('summary counts today\'s kWh from today\'s bills and the running meter', () => {
  const now = Date.UTC(2026, 11, 12, 18, 30); // 20:30 in Kyiv
  const hour = Math.floor(now / H) * H;
  const view = screen.summary({ meterKwMs: 10 * H, bills: [
    { id: 'a', hour: hour - H, kwh: 44, amount: 440, paid: 440, dueAt: hour + H, status: 'paid' },
    { id: 'b', hour: hour - 30 * H, kwh: 100, amount: 1000, paid: 1000, dueAt: hour - 28 * H, status: 'paid' }
  ] }, now);
  assert.equal(view.todayKwh, 54);
});

test('the electricity button is always in the bank, and no window asks to open the UAH card', () => {
  const html = read('index.html');
  for (const id of ['electricitySwipeButton', 'electricityOpenButton']) {
    const tag = html.match(new RegExp('<button[^>]*id="' + id + '"[^>]*>'))[0];
    assert.doesNotMatch(tag, /\shidden/);
  }
  assert.doesNotMatch(html + read('game.js'), /uahCardModal/);
});
