'use strict';
/* CRYP BANK transfer form (bank-transfer.js): the fee choice after «Далі». The sums come from the server's quote. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { feeOptionsView } = require('../bank-transfer.js');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'bank-transfer.js'), 'utf8');
const plain = (text) => String(text).replace(/\s/g, ' ');

function makeNode(tag = 'div') {
  return {
    tag, className: '', textContent: '', value: '', hidden: false, disabled: false, checked: false, children: [], listeners: {},
    dataset: {}, clientWidth: 300,
    addEventListener(type, callback) { (this.listeners[type] = this.listeners[type] || []).push(callback); },
    fire(type, event = {}) { (this.listeners[type] || []).forEach((callback) => callback({ preventDefault() {}, ...event })); },
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    reset() {},
    getBoundingClientRect() { return { left: 0, width: 300 }; }
  };
}

function walk(node, visit) {
  visit(node);
  (node.children || []).forEach((child) => walk(child, visit));
}

// Loads bank-transfer.js with a small fake page and a fake bankTransfer callable that answers `quote`.
function load(quote) {
  const nodes = new Map();
  const document = {
    getElementById(id) { if (!nodes.has(id)) nodes.set(id, makeNode(id)); return nodes.get(id); },
    createElement: makeNode,
    querySelector: () => makeNode('button')
  };
  const card = makeNode('div');
  card.dataset.currency = 'uah';
  document.getElementById('bankCards').children = [card];
  let accountsListener = null;
  const calls = [];
  const context = {
    document, console, setTimeout, setInterval, clearInterval, Date,
    crypto: { getRandomValues: (array) => array.fill(7) },
    CrypBank: { subscribe(listener) { accountsListener = listener; } }
  };
  context.self = context;
  vm.runInNewContext(SOURCE, context);
  const functions = {
    httpsCallable: () => async (data) => {
      calls.push(data);
      if (data.action === 'quote') return { data: quote };
      if (data.action === 'create') return { data: { id: 'x', status: 'pending', executeAt: 10000, serverNow: 0, debit: 1 } };
      return { data: { items: [], pending: null } };
    }
  };
  context.CrypTransfers.start(functions, null);
  accountsListener({ uah: { cardNumber: '4000000000000002' } }); // the bank reports the accounts after sign-in
  const $ = (id) => document.getElementById(id);
  const next = async (amount) => {
    $('transferSwipeButton').fire('click');
    $('transferCard').value = '4000 0000 0000 0010';
    $('transferAmount').value = amount;
    $('transferForm').fire('submit');
    await new Promise((resolve) => setImmediate(resolve));
  };
  const radios = () => {
    const found = [];
    walk($('transferFeeList'), (node) => { if (node.type === 'radio') found.push(node); });
    return found;
  };
  const text = (id) => { const out = []; walk($(id), (node) => { if (node.textContent) out.push(plain(node.textContent)); }); return out; };
  return { $, next, radios, text, calls, stop: () => context.CrypTransfers.stop() };
}

const QUOTE_60000 = (balance) => ({
  nickname: 'Bob', amount: 60000, fee: 3000,
  options: [
    { mode: 'top', debit: 63000, receive: 60000, available: balance >= 63000, short: Math.max(0, 63000 - balance) },
    { mode: 'deduct', debit: 60000, receive: 57000, available: true, short: 0 }
  ]
});

test('feeOptionsView: both modes with the exact sums the server sent', () => {
  const view = feeOptionsView(QUOTE_60000(100000).options, 'uah');
  assert.deepEqual(view.map((item) => [item.mode, plain(item.text), item.disabled, item.note]), [
    ['top', 'Відправник сплачує 63 000 ₴, отримувач 60 000 ₴', false, ''],
    ['deduct', 'Відправник сплачує 60 000 ₴, отримувач 57 000 ₴', false, '']
  ]);
});

test('feeOptionsView: mode A is disabled with the missing sum when the balance is short', () => {
  const [top, deduct] = feeOptionsView(QUOTE_60000(62000).options, 'uah');
  assert.equal(top.disabled, true);
  assert.equal(plain(top.note), 'Недоступно: на балансі бракує 1 000 ₴.');
  assert.equal(deduct.disabled, false);
});

test('feeOptionsView: kopecks are shown as the server rounded them', () => {
  const [top, deduct] = feeOptionsView([
    { mode: 'top', debit: 52500.11, receive: 50000.1, available: true, short: 0 },
    { mode: 'deduct', debit: 50000.1, receive: 47500.09, available: true, short: 0 }
  ], 'uah');
  assert.equal(plain(top.text), 'Відправник сплачує 52 500,11 ₴, отримувач 50 000,1 ₴');
  assert.equal(plain(deduct.text), 'Відправник сплачує 50 000,1 ₴, отримувач 47 500,09 ₴');
});

test('form: after «Далі» a fee shows two modes, none chosen, and «Підтвердити» waits for a choice', async () => {
  const page = load(QUOTE_60000(100000));
  await page.next('60000');
  assert.equal(page.$('transferConfirm').hidden, false);
  assert.equal(page.$('transferFeeModes').hidden, false);
  const [top, deduct] = page.radios();
  assert.deepEqual([top.checked, deduct.checked], [false, false]);
  assert.deepEqual([top.disabled, deduct.disabled], [false, false]);
  assert.equal(page.$('transferSubmit').disabled, true);
  assert.deepEqual([page.$('transferDebit').textContent, page.$('transferReceive').textContent], ['—', '—']);

  deduct.checked = true;
  deduct.fire('change');
  assert.equal(page.$('transferSubmit').disabled, false);
  assert.deepEqual([plain(page.$('transferDebit').textContent), plain(page.$('transferReceive').textContent)], ['60 000 ₴', '57 000 ₴']);

  page.$('transferSubmit').fire('click');
  await new Promise((resolve) => setImmediate(resolve));
  const create = page.calls.find((call) => call.action === 'create');
  assert.equal(create.feeMode, 'deduct');
  assert.equal(create.fee, 3000);
  assert.ok(!('debit' in create) && !('receive' in create) && !('options' in create), 'the browser sends no sums of its own');
  page.stop();
});

test('form: with a short balance mode A is disabled and explained; it cannot be chosen', async () => {
  const page = load(QUOTE_60000(62000));
  await page.next('60000');
  const [top] = page.radios();
  assert.equal(top.disabled, true);
  assert.ok(page.text('transferFeeList').includes('Недоступно: на балансі бракує 1 000 ₴.'));
  top.fire('change');
  assert.equal(page.$('transferSubmit').disabled, true);
  page.stop();
});

test('form: without a fee (50 000 ₴) there is no choice', async () => {
  const page = load({ nickname: 'Bob', amount: 50000, fee: 0, debit: 50000, receive: 50000 });
  await page.next('50000');
  assert.equal(page.$('transferFeeModes').hidden, true);
  assert.equal(page.$('transferSubmit').disabled, false);
  assert.deepEqual([plain(page.$('transferDebit').textContent), plain(page.$('transferReceive').textContent)], ['50 000 ₴', '50 000 ₴']);
  page.stop();
});
