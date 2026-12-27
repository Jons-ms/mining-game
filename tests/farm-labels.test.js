'use strict';
/* The farm labels (card name and mining speed) are hidden by default and come back only with the switch. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the settings page has the switch for the labels on the farm', () => {
  const html = read('index.html');
  const page = html.slice(html.indexOf('id="page-info"'), html.indexOf('id="page-info"') + 6000);
  assert.match(page, /id="farmSettings"/);
  assert.match(page, /<input type="checkbox" role="switch" id="farmLabelsSwitch">/);
});

test('labels stay hidden unless this device stored "on"', () => {
  const js = read('game.js');
  assert.match(js, /const FARM_LABELS_KEY = "crypFarmLabels:";/);
  // Anything but the stored "on" (no choice yet, blocked storage, nobody logged in) means hidden.
  assert.match(js, /getItem\(FARM_LABELS_KEY \+ currentUserUID\) !== "on"/);
  assert.match(js, /catch \(error\) \{ return true; \}/);
  assert.match(js, /if \(!farmLabelsHidden\(\)\) \{\s+const slotName/);
});

test('the switch is checked when the labels are hidden, and redraws the farm', () => {
  const js = read('game.js');
  const handler = js.slice(js.indexOf('$("farmLabelsSwitch").addEventListener'));
  assert.match(handler.slice(0, 400), /event\.target\.checked \? "off" : "on"/);
  assert.match(handler.slice(0, 400), /renderFarm\(\);/);
  assert.match(js, /\$\("farmLabelsSwitch"\)\.checked = hidden;/);
});
