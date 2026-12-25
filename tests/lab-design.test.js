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
  assert.deepEqual([paid.length, paid.reduce((sum, price) => sum + price, 0)], [58, 2070000], 'the prices the owner has approved');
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
  assert.match(read('game.js'), /lab-paint\.js\?v=" \+ LAB_VERSION \}\)\.then\(\(\) => add\("script", \{ src: "lab-studio\.js/);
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
