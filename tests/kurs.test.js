'use strict';
/* The rate screen (kurs/kurs.js): numbers, the chart line, the login. */
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('fs');
const path = require('path');
const Kurs = require('../kurs/kurs.js');

const DAY = 86400000;
const now = 10 * DAY;

test('the login is the same as in the game', () => {
  const game = fs.readFileSync(path.join(__dirname, '../game.js'), 'utf8');
  const source = game.slice(game.indexOf('  const NICK_ALPHABET'), game.indexOf('  function loginToNickname'));
  const theirs = new Function(source + 'return nicknameToLogin;')();
  for (const nick of ['Admin2', 'a_b-9', 'Їжак', " Зв’язок ", 'Ґанокxyz']) assert.equal(Kurs.nicknameToLogin(nick), theirs(nick));
  assert.equal(Kurs.nicknameToLogin('ы!'), null);
  assert.equal(Kurs.nicknameToLogin(' '), null);
});

test('money and percent', () => {
  assert.equal(Kurs.money(1.9607), '1,96\u00a0₴');
  assert.equal(Kurs.money(1234567.5), '1\u00a0234\u00a0567,50\u00a0₴');
  assert.equal(Kurs.percent(3.14), '+3,1%');
  assert.equal(Kurs.percent(-0.5), '−0,5%');
  assert.equal(Kurs.percent(-0.01), '0,0%');
});

test('24 hours: old points are left out, the live rate closes the line', () => {
  const points = new Map([[now - 1000, 3], [now - DAY - 1, 9], [now - DAY / 2, 2]]);
  const series = Kurs.lastDay(points, { price: 4, at: now }, now);
  assert.deepEqual(series.map((point) => point.v), [2, 3, 4]);
  assert.equal(Kurs.change(series), 100);
  assert.equal(Kurs.linePath(series, now), 'M50.00 96.00L100.00 50.00L100.00 4.00L100 4.00');
  assert.equal(Kurs.change(Kurs.lastDay(new Map(), { price: 4, at: now }, now)), null);
  assert.equal(Kurs.linePath([], now), '');
});

test("players' coins: only open batches, the price is the reserve per coin", () => {
  assert.deepEqual(Kurs.coinList({ coins: [
    { tick: 'AAA', left: 10, reserve: 50 }, { tick: 'OLD', left: 0, reserve: 0, last: 7 }, { tick: 'BBB', left: 2, reserve: 30 }
  ] }), [{ name: 'BBB', price: 15 }, { name: 'AAA', price: 5 }]);
  assert.deepEqual(Kurs.coinList(null), []);
});
