'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const Skins = require('../card-skins.js');
const server = require('../functions/lib/card-skins.js');
const serverBank = require('../functions/lib/bank.js');

const file = (name) => path.join(__dirname, '..', name);
const read = (name) => fs.readFileSync(file(name), 'utf8');

test('the list of skins is the same in the browser and on the server', () => {
  assert.deepEqual(Skins.SKINS, server.SKINS);
  assert.equal(new Set(Skins.SKINS.map((skin) => skin.id)).size, Skins.SKINS.length);
  assert.deepEqual(Object.keys(Skins.CARDS), Object.keys(serverBank.CURRENCIES));
});

test('every skin has its look in style.css and both pictures', () => {
  const css = read('style.css');
  for (const { id } of Skins.SKINS) {
    assert.ok(css.includes(`.skin-${id} { --skin: url("assets/skins/${id}.webp"); --skin-small: url("assets/skins/${id}-s.webp");`), id);
    assert.ok(fs.existsSync(file(`assets/skins/${id}.webp`)), id);
    assert.ok(fs.existsSync(file(`assets/skins/${id}-s.webp`)), id);
  }
  assert.equal(fs.readdirSync(file('assets/skins')).length, Skins.SKINS.length * 2, 'no picture is left without a skin');
});

test('the panel: try, buy, not enough money, on this card, on another card, free', () => {
  const skins = { owned: ['fox', 'kyiv', 'web'], on: { uah: 'fox', cryp: 'kyiv' } };
  const offer = (id, cash = 60000) => Skins.offerFor(id, 'uah', skins, cash);
  assert.equal(offer(null).action, null);
  assert.equal(offer(null).button, '', 'nothing to press on a card without a skin');
  assert.equal(offer('dawn').action, 'buy');
  assert.match(offer('dawn').button, /^Купити й поставити за 60\s000\s₴$/);
  assert.equal(offer('dawn', 59999.5).action, null);
  assert.match(offer('dawn', 59999.5).button, /^Бракує 0,5\s₴$/);
  assert.equal(offer('fox', 0).action, 'off');
  assert.equal(offer('kyiv', 0).action, 'move');
  assert.equal(offer('kyiv', 0).button, 'Переставити з картки CRYP');
  assert.equal(offer('web', 0).button, 'Поставити на картку', 'an owned skin costs nothing');
  assert.match(Skins.offerLine(false), /^19 скінів по 60\s000\s₴$/);
  assert.match(Skins.offerLine(true), /^19 скінів по 60\s000\s₴ і власний номер$/);
});

test('a skin taken off sale is listed only for a player who has it', () => {
  const ids = (owned) => Skins.listFor(owned).map((skin) => skin.id);
  assert.equal(ids([]).length, 19);
  for (const id of ['team', 'maidan', 'voxel', 'fox']) assert.ok(!ids([]).includes(id), id);
  assert.deepEqual(ids(['fox', 'web']).filter((id) => !ids([]).includes(id)), ['fox']);
});

test('the page has every element of the screen, and the script is loaded before game.js', () => {
  const html = read('index.html');
  const ids = [...new Set([...read('card-skins.js').matchAll(/\$\("([A-Za-z]+)"\)/g)].map((match) => match[1]))];
  assert.ok(ids.length > 8);
  for (const id of ids.concat('skinsClose', 'skinsBanner', 'skinsBannerLine', 'settingsSkinsButton')) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.indexOf('<script src="card-number.js?v=') > 0);
  assert.ok(html.indexOf('<script src="card-skins.js?v=') > 0);
  assert.ok(html.indexOf('<script src="card-skins.js?v=') < html.indexOf('<script src="game.js'));
  assert.match(html, /id="skinsTabs"[^>]* hidden/, 'the number waits for a server that sells it');
  assert.match(html, /id="skinsBanner" hidden/, 'the banner waits for a server that knows skins');
  assert.match(html, /id="settingsSkinsButton" hidden/, 'and so does the item in the bank settings');
});
