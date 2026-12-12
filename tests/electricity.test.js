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
  const ids = new Set([...source.matchAll(/\$\("((?:electricity|uahCard|sellFee|farmPower)[A-Za-z]*)"\)/g)].map((match) => match[1]));
  assert.ok(ids.size >= 15, String(ids.size));
  for (const id of ids) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.match(html, /<script src="electricity\.js\?v=[^"]+" defer><\/script>[\s\S]*<script src="game\.js/);
});
