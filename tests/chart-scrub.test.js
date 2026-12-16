'use strict';
/* The rate slider of the Exchange charts (chart-scrub.js) and its readout on the Bitc chart. */
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('fs');
const path = require('path');
const Scrub = require('../chart-scrub.js');
const Bitc = require('../bitc-chart.js');

function node() {
  const listeners = {};
  return {
    listeners,
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 100, width: 200 }),
    contains: (other) => other === 'inside',
    fire(type, event) { (listeners[type] || []).forEach((fn) => fn(event)); }
  };
}

test('mouse: the slider follows the pointer in SVG units and goes away when it leaves', () => {
  const target = node();
  const seen = [];
  Scrub.attach(target, { width: () => 400, onChange: (x) => seen.push(x) });
  target.fire('pointermove', { pointerType: 'mouse', clientX: 150 });
  target.fire('pointerleave', { pointerType: 'mouse' });
  assert.deepEqual(seen, [100, null]);
});

test('finger: a sideways drag moves the slider and keeps the carousel still; an up-or-down drag scrolls', () => {
  const target = node();
  const doc = node();
  const seen = [];
  Scrub.attach(target, { document: doc, width: () => 200, onChange: (x) => seen.push(x) });
  let prevented = 0;
  const touches = (x, y) => ({ touches: [{ clientX: x, clientY: y }], cancelable: true, preventDefault: () => { prevented += 1; } });

  target.fire('touchstart', touches(150, 50));
  target.fire('touchmove', touches(170, 52));
  target.fire('touchmove', touches(190, 60));
  target.fire('touchend', {});
  assert.deepEqual(seen, [50, 70, 90]);
  assert.equal(prevented, 2, 'sideways moves are cancelled, so the carousel does not scroll');
  doc.fire('touchstart', { target: 'inside' });
  assert.equal(seen.length, 3, 'the value stays after the finger lifts');
  doc.fire('touchstart', { target: 'outside' });
  assert.equal(seen[seen.length - 1], null, 'a touch elsewhere hides it');

  seen.length = 0;
  prevented = 0;
  target.fire('touchstart', touches(150, 50));
  target.fire('touchmove', touches(151, 80));
  target.fire('touchmove', touches(152, 120));
  assert.deepEqual(seen, [50, null]);
  assert.equal(prevented, 0, 'the page scrolls');
});

test('both charts have a slider readout and load chart-scrub.js first', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.match(html, /id="chartReadout"/);
  assert.match(html, /id="bitcChartReadout"/);
  const scrubAt = html.indexOf('chart-scrub.js');
  assert.ok(scrubAt > 0 && scrubAt < html.indexOf('market-chart.js') && scrubAt < html.indexOf('bitc-chart.js'));
});

test('Bitc readout: the value at the slider position, in ₴ or in % with ₴', () => {
  const now = Date.now();
  const byId = new Map();
  const make = (tag) => ({
    tag, attrs: {}, children: [], textContent: '', listeners: {}, clientWidth: 400,
    setAttribute(k, v) { this.attrs[k] = String(v); },
    replaceChildren(...n) { this.children = n; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
    getBoundingClientRect: () => ({ left: 0, width: 400 }),
    classList: { toggle() {} }
  });
  ['bitcChartCanvas', 'bitcChartReadout', 'chartBitcRate', 'chartBitcChange', 'bitcChartStatus'].forEach((id) => byId.set(id, make('div')));
  const doc = { getElementById: (id) => byId.get(id), querySelectorAll: () => [], createElementNS: (_ns, tag) => make(tag) };
  const chart = Bitc.create({ document: doc, getDb: () => null });
  chart._maps.fine.set(Math.floor((now - 50 * 60000) / 60000) * 60000, 1000);
  chart.setLiveRate(1100, now);
  chart.setVisible(true);
  const canvas = byId.get('bitcChartCanvas');
  canvas.listeners.pointermove({ pointerType: 'mouse', clientX: 200 });
  chart.render();
  assert.match(byId.get('bitcChartReadout').textContent, /^\d\d:\d\d · Bitc 1000,00 ₴$/);
  const svg = canvas.children[0];
  assert.ok(svg.children.some((n) => n.tag === 'line' && n.attrs.class === 'chart-cursor'));
  canvas.listeners.pointerleave({ pointerType: 'mouse' });
  chart.render();
  assert.equal(byId.get('bitcChartReadout').textContent, '');
  assert.equal(canvas.children[0], svg, 'the same SVG stays in the page');
  chart.stop();
});
