'use strict';
/* The separate Bitc chart (bitc-chart.js): it reads the history the server writes (functions/lib/bitc-market.js). */
const assert = require('node:assert/strict');
const test = require('node:test');
const Chart = require('../bitc-chart.js');
const server = require('../functions/lib/bitc-market.js');

test('reads the documents the server writes: one point per minute (1 h), one per 5 minutes (24 h)', () => {
  const now = 2_000 * 3600000 + 30 * 60000;
  const stored = server.storedMarket({ ...server.newMarket(now - 20 * 60000), historyAt: now - 20 * 60000 });
  const { writes } = server.historyWrites(stored, now, Buffer.from('k'));
  const fine = new Map();
  const coarse = new Map();
  writes.forEach((write) => {
    const kind = write.id.startsWith('hb-') ? 'fine' : 'coarse';
    assert.equal(write.id, Chart.docId(kind, Chart.bucketIndex(kind, write.data.start)), 'same document ids on both sides');
    Chart.parseDocument(kind, write.data).forEach((point) => (kind === 'fine' ? fine : coarse).set(point.t, point.v));
  });
  assert.equal(fine.size, 20);
  assert.equal(coarse.size, 4);
  [...fine.keys()].forEach((time) => assert.equal(time % 60000, 0));
  [...coarse.keys()].forEach((time) => assert.equal(time % 300000, 0));
});

test('the series covers the period and ends at the live rate', () => {
  const now = 10 * 3600000;
  const map = new Map([[now - 2 * 3600000, 900], [now - 30 * 60000, 1000], [now - 60000, 1010]]);
  const series = Chart.buildSeries(map, { price: 1020, at: now }, '1h', now);
  assert.deepEqual(series.map((point) => point.v), [1000, 1010, 1020]);
  assert.ok(Math.abs(Chart.changePercent(series) - 2) < 1e-9);
  assert.deepEqual(Chart.parseDocument('fine', { start: 0, cryp: { t1: 5 } }), [], 'only Bitc points');
});

test('the Bitc chart has its own scale: it is not part of the CRYP/Blue chart', () => {
  const marketChart = require('fs').readFileSync(require('path').join(__dirname, '..', 'market-chart.js'), 'utf8');
  assert.match(marketChart, /const CURRENCIES = \["cryp", "blue"\];/);
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="bitcChartCanvas"/);
  assert.ok(html.indexOf('bitc-chart.js') < html.indexOf('game.js'), 'bitc-chart.js loads before game.js');
});

test('the Bitc chart has ₴/% buttons and shares period/mode buttons with the CRYP/Blue chart', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  const bitc = html.slice(html.indexOf('id="bitcChart"'), html.indexOf('id="bitcChartCanvas"'));
  assert.match(bitc, /data-chart-period="1h"/);
  assert.match(bitc, /data-chart-period="24h"/);
  assert.match(bitc, /data-chart-mode="price"/);
  assert.match(bitc, /data-chart-mode="percent"/);
  assert.doesNotMatch(html, /data-bitc-chart-period/);
  assert.deepEqual(Chart.toPercent([{ t: 1, v: 1000 }, { t: 2, v: 1020 }]).map((p) => p.v), [0, 2]);
});
