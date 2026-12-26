'use strict';
/* The design floor in the browser (lab-paint.js, lab-studio.js) and on the server (functions/lib/lab-design.js) agree. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const paint = require('../lab-paint.js').CrypLabPaint;
const server = require('../functions/lib/lab-design.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('every template and its price are the server\'s', () => {
  const lists = {};
  for (const [name, list] of Object.entries(paint.LISTS)) {
    const family = paint.FAMILY[name] || name;
    if (family === 'sticker' && name !== 'sticker') continue; // the icons of a coin are the stickers and its letter
    const prices = Object.fromEntries(Object.entries(list).map(([id, item]) => [id, item[1]]));
    if (lists[family]) assert.deepEqual(prices, lists[family], name);
    lists[family] = prices;
  }
  assert.deepEqual(lists, server.PRICES);
  assert.equal(lists.form.holo, 100000);
  const paid = Object.values(server.PRICES).flatMap((list) => Object.values(list)).filter(Boolean);
  assert.deepEqual([paid.length, paid.reduce((sum, price) => sum + price, 0)], [94, 3905000], 'docs/lab/RULES.md names these two numbers');
  for (const id of ['star', 'heart', 'bolt', 'skull', 'flame', 'cat']) assert.equal(lists.sticker[id], 0, id);
});

test('every picture of a sticker is a whole one, in known colours', () => {
  for (const [id, [, , ...pictures]] of Object.entries(paint.LISTS.sticker)) for (const picture of pictures) {
    const rows = picture.split('|');
    assert.ok(rows.length <= 20 && rows.every((row) => row.length === rows[0].length && row.length <= 25), id);
    assert.deepEqual([...new Set(picture)].filter((ink) => !'.|'.includes(ink) && !paint.PAL[ink]), [], id);
  }
});

test('a coin has the same fields in the browser and on the server', () => {
  const text = read('lab-studio.js'), found = /const COIN = (\{.+\});/.exec(text)[1];
  assert.deepEqual(new Function('return ' + found)(), server.COIN);
  assert.match(read('lab.css'), new RegExp(`design-skins\\.png\\?v=\\d+\\) 0 0/100% ${Object.keys(paint.LISTS.scene).length}00%`), 'the plain picture is cut out of a sheet with one row for each');
});

test('the browser stops at the limits of the server', () => {
  const text = read('lab-studio.js');
  const number = (name) => Number(new RegExp(`${name} = (\\d+)`).exec(text)[1]);
  assert.deepEqual([number('TEXTS_MAX'), number('STICKERS_MAX'), number('COINS_MAX'), number('LOOKS_MAX'), number('MADE_MAX'), number('DRAWINGS_MAX')],
    [server.MAX.texts, server.MAX.stickers, server.MAX.coins, server.MAX.looks, server.MAX.paints, server.MAX.drawings]);
  assert.equal(server.MAX.metals, server.MAX.paints);
  for (const room of server.ROOMS) assert.match(text, new RegExp(`\\b${room}: \\["`), room);
});

test('the lab loads the drawing before the floor, and all its pictures are there', () => {
  assert.match(read('game.js'), /lab-paint\.js\?v=" \+ LAB_VERSION \}\)\.then\(\(\) => Promise\.all\(\["lab-studio\.js", "lab-auction\.js", "lab-exchange\.js"\]/);
  const css = read('lab.css');
  for (const name of ['room', 'body', 'light', 'glow', 'skins']) {
    assert.ok(fs.existsSync(path.join(root, `assets/lab/design-${name}.png`)), name);
    assert.ok(css.includes(`assets/lab/design-${name}.png`), name);
  }
});

test('without the design from the server the floor stays dark', () => {
  const lab = require('../lab.js');
  assert.ok(lab.THINGS.soon2, 'the floor has its sign');
  assert.ok(!Object.keys(lab.THINGS).some((id) => id.startsWith('d_')));
});
