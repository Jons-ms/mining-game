'use strict';
/* The browser's copy of the laboratory numbers (lab-numbers.js) is the server's (functions/lib/lab-rules.js, lab-engine.js). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const numbers = require('../lab-numbers.js');
const rules = require('../functions/lib/lab-rules.js');
const lab = require('../functions/lib/lab-engine.js');
const transfers = require('../functions/lib/transfers.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('every number the browser has is the server\'s', () => {
  const shared = Object.keys(numbers).filter((key) => typeof numbers[key] !== 'function' && key in rules);
  assert.ok(shared.length >= 24, String(shared.length));
  for (const key of shared) assert.deepEqual(numbers[key], rules[key], key);
  const own = Object.keys(numbers).filter((key) => typeof numbers[key] !== 'function' && !(key in rules));
  assert.deepEqual(own.sort(), ['CHIP_NAMES', 'COMMENT_MAX', 'CONTACTS_KEPT', 'MIN_TRANSFER', 'OTHER_BANK_FEE_RATE', 'OTHER_BANK_FREE', 'RAW_NAMES', 'SPRITES', 'VAULT_BITC_DAY'],
    'only names, pictures and the bank\'s limits are not in the laboratory\'s rules');
  assert.deepEqual([numbers.MIN_TRANSFER, numbers.CONTACTS_KEPT, numbers.COMMENT_MAX, numbers.OTHER_BANK_FEE_RATE, numbers.OTHER_BANK_FREE, numbers.VAULT_BITC_DAY],
    [transfers.MIN_AMOUNT, transfers.MAX_CONTACTS_PER_CARD, transfers.COMMENT_MAX, transfers.OTHER_BANK_FEE_RATE, transfers.RULES.uah.dailyLimit, transfers.RULES.bitc.vaultLimit]);
});

test('the browser counts a card, a job and a top-up like the server', () => {
  for (const chip of rules.CHIP_IDS) {
    for (const parts of [[0, 0, 0, 0, 0], [400, 400, 400, 400, 400], [352, 296, 248, 204, 360], [320, 300, 280, 240, 280], [1, 399, 57, 3, 250]]) {
      const { throttled, ...stats } = numbers.cardStats(chip, parts);
      const { throttled: serverThrottled, ...server } = rules.cardStats(chip, parts);
      assert.deepEqual(Object.keys(stats), Object.keys(server));
      for (const key of Object.keys(server)) assert.ok(Math.abs(stats[key] - server[key]) < 1e-8, `${chip} ${parts}: ${key}`);
      assert.equal(throttled, serverThrottled);
    }
    assert.equal(numbers.speedPerMs(chip, 3), rules.speedPerMs(chip, 3));
  }
  for (const level of [1, 2, 3, 4, 5]) for (const time of [10, 37, 100]) assert.equal(numbers.improveMs(level, time), rules.improveMs(level, time));
  for (const part of rules.MACHINES) assert.deepEqual(numbers.meltReturn(part), rules.meltReturn(part));
  for (const chip of ['bitc', 'own:c1']) assert.deepEqual(numbers.meltReturn('card', chip), rules.meltReturn('card', chip));
  for (const [amount, used] of [[0.01, 0], [20000, 90000], [10000, 110000], [333.33, 99999.99], [500000, 0]]) assert.deepEqual(numbers.topUpPrice(amount, used), lab.topUpPrice(amount, used));
});

test('while parts are missing, only what is already certain is shown', () => {
  const stats = numbers.cardStats('bitc', [352, undefined, undefined, undefined, 400]);
  assert.deepEqual([stats.rating, stats.speed, stats.kw, stats.offlineMin, stats.throttled], [null, null, null, 60, false]);
  assert.deepEqual([numbers.cardStats(undefined, [0, 0, 0, 0, 0]).speed, numbers.cardStats(undefined, [0, 0, 0, 0, 0]).rating], [null, 0]);
});

test('the coordinates of the pictures are those of assets/lab/layout.json', () => {
  assert.deepEqual(numbers.SPRITES, JSON.parse(read('assets/lab/layout.json')).sprites.map);
});

test('the page loads the numbers before game.js', () => {
  assert.match(read('index.html'), /<script src="lab-numbers\.js\?v=[^"]+" defer><\/script>[\s\S]*<script src="game\.js/);
});
