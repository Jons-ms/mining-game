'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

// Just enough of a page for bank-deposit.js: every element it asks for exists and remembers what was put in it.
function page(items, centred = 'uah') {
  const nodes = new Map();
  const node = () => { const made = blank(); made.classList = { add: (name) => made.classes.add(name), remove: (name) => made.classes.delete(name), toggle: (name, on) => made.classes[on ? 'add' : 'delete'](name) }; return made; };
  const blank = () => ({
    hidden: false, value: '', textContent: '', children: [], attributes: {},
    classes: new Set(), classList: null, listeners: {},
    addEventListener(type, run) { this.listeners[type] = run; }, append() {}, replaceChildren() {}, querySelector: () => node(), setAttribute(name, value) { this.attributes[name] = value; },
    getBoundingClientRect: () => ({ left: 0, width: 0 })
  });
  const byId = (id) => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  byId('bankCards').children = [{ ...node(), dataset: { currency: centred } }];
  const menu = {}, ticks = [];
  const root = {
    document: { getElementById: byId, createElement: node, querySelector: node },
    CrypBank: { subscribe: (listener) => listener({ uah: { cardNumber: '1' }, bitc: { cardNumber: '2' } }), setBadge: (kind, count) => { menu[kind] = count; } }
  };
  let time = 1000;
  vm.runInNewContext(read('bank-deposit.js'), { self: root, console, setTimeout, clearTimeout, setInterval: (run) => ticks.push(run), clearInterval() {}, Date: class extends Date { static now() { return time; } } });
  const functions = { httpsCallable: () => async () => ({ data: { items, history: [], limit: 8, serverNow: time } }) };
  return {
    byId, menu, start: async () => { root.CrypDeposits.start(functions, () => {}); await new Promise(setImmediate); },
    stop: () => root.CrypDeposits.stop(), at: (ms) => { time = ms; ticks.forEach((run) => run()); }
  };
}
const BADGES = ['depositSwipeBadge', 'depositOpenBadge', 'depositListBadge'];

test('a finished deposit is marked on every step of the way to it, not only in the menu', async () => {
  const deposit = (id, maturesAt) => ({ id, currency: 'uah', term: 'd1', days: 1, rate: 0.008, amount: 100, interest: 0.8, payout: 100.8, maturesAt });
  const bank = page([deposit('a', 5000), deposit('b', 9000)]);
  const shown = () => BADGES.map((id) => (bank.byId(id).hidden ? '' : bank.byId(id).textContent));
  await bank.start();
  assert.deepEqual([bank.menu.deposits, ...shown()], [0, '', '', ''], 'both still run');
  bank.at(5000);
  assert.deepEqual([bank.menu.deposits, ...shown()], [1, '1', '1', '1'], 'no request is needed: the clock is enough');
  bank.at(9000);
  assert.deepEqual([bank.menu.deposits, ...shown()], [2, '2', '2', '2']);
  bank.stop();
  assert.deepEqual([bank.menu.deposits, ...shown()], [0, '', '', '']);
});

test('the badges stand in the buttons of the phone and of the computer, and in the way to the list', () => {
  const html = read('index.html');
  for (const [button, badge] of [['depositSwipeButton', BADGES[0]], ['depositOpenButton', BADGES[1]], ['depositShowList', BADGES[2]]]) {
    assert.match(html, new RegExp(`id="${button}"(?:(?!</button>)[\\s\\S])*id="${badge}" hidden`), button);
  }
});

test('on a Bitc card the deposit button is shown dark and explains itself instead of opening the form', async () => {
  const bitc = page([], 'bitc');
  await bitc.start();
  const button = bitc.byId('depositSwipeButton');
  assert.equal(button.hidden, false);
  assert.ok(button.classes.has('is-idle'));
  button.listeners.click();
  assert.equal(bitc.byId('depositForm').hidden, true);
  assert.match(bitc.byId('toast').textContent, /Депозитів у Bitc немає/);
  const uah = page([]);
  await uah.start();
  assert.equal(uah.byId('depositSwipeButton').hidden, false);
  assert.ok(!uah.byId('depositSwipeButton').classes.has('is-idle'));
});
