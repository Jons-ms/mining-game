'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const Numbers = require('../card-number.js');
const server = require('../functions/lib/bank.js');

const BASE = '9001123412341234';
const PRICE = server.DIGIT_PRICE;

test('the panel: nothing changed, the sum, the word for the count, taken, not enough money', () => {
  const offer = (draft, extra = {}) => Numbers.offerFor({ base: BASE, draft, price: PRICE, cash: 1e6, status: 'free', ...extra });
  assert.equal(offer(BASE).action, null);
  assert.match(offer(BASE).where, /^50\s000\s₴ за цифру$/);
  const one = offer('9001123412341235');
  assert.equal(one.action, 'number');
  assert.match(one.button, /^Змінити номер за 50\s000\s₴$/);
  assert.match(one.where, /^1 цифра × /);
  assert.match(offer('9001123412341277').where, /^2 цифри × /);
  assert.match(offer('9001567856785678').where, /^12 цифр × /);
  assert.match(offer('9001567856785678').title, /^600\s000\s₴$/);
  assert.deepEqual([offer('9001123412341235', { status: 'taken' }).action, offer('9001123412341235', { status: 'taken' }).button], [null, 'Обери інший номер']);
  assert.equal(offer('9001123412341235', { status: 'wait' }).action, null, 'the answer of the server is awaited');
  assert.equal(offer('9001123412341235', { status: 'unknown' }).action, 'number', 'no answer: the server checks it during the change');
  assert.deepEqual([offer('9001123412341235', { cash: 49999 }).action, offer('9001123412341235', { cash: 49999 }).button.replace(/\s/g, ' ')], [null, 'Бракує 1 ₴']);
  for (const draft of [BASE, '9001123412341235', '9001567856785678']) assert.equal(Numbers.changedDigits(BASE, draft), server.changedDigits(BASE, draft));
});

function makeNode(tag) {
  return {
    tag, className: '', textContent: '', disabled: false, attributes: {}, children: [], listeners: {},
    setAttribute(name, value) { this.attributes[name] = String(value); },
    addEventListener(type, callback) { this.listeners[type] = callback; },
    append(...nodes) { this.children.push(...nodes); },
    focus() { this.focused = true; }
  };
}
function makeEditor(check) {
  const root = makeNode('div'), nodes = [];
  const doc = { activeElement: null, createElement: makeNode };
  const seen = { edits: 0 };
  let base = BASE, currency = 'uah';
  const editor = Numbers.createEditor(doc, root, { check, onChange: (edited) => { if (edited) seen.edits += 1; editor.show(currency, base); } });
  const walk = (node) => { nodes.push(node); node.children.forEach(walk); };
  walk(root);
  const buttons = nodes.filter((node) => node.tag === 'button');
  const click = (text) => { const node = buttons.find((item) => item.className === 'number-key' && item.textContent === text); if (!node.disabled) node.listeners.click(); };
  editor.show(currency, base);
  return { editor, seen, click, cells: buttons.slice(0, 16), use: (id, number) => { currency = id; base = number; editor.show(id, number); } };
}

test('the first four digits are locked; a press changes the marked digit and goes on to the next', () => {
  const { editor, click, cells } = makeEditor(async () => ({ free: true }));
  assert.deepEqual(cells.map((cell) => cell.disabled), Array.from({ length: 16 }, (_, index) => index < 4));
  click('7'); click('7');
  assert.equal(editor.draft(), '9001773412341234');
  assert.deepEqual([cells[4].className, cells[6].className], ['number-cell is-new', 'number-cell']);
  assert.equal(cells[6].attributes['aria-pressed'], 'true');
  cells[15].listeners.click();
  click('9'); click('8');
  assert.equal(editor.draft(), '9001773412341238', 'the last digit is written over, never past the end');
  click('Повернути цифру'); click('Повернути цифру');
  assert.equal(editor.draft(), '9001723412341234', 'the last changed digits come back one by one');
  click('Скинути все');
  assert.equal(editor.draft(), BASE);
  click('Повернути цифру');
  assert.equal(editor.draft(), BASE);
  editor.reset();
});

test('the keyboard: digits, arrows and Backspace; the mark never reaches the locked digits', () => {
  const { editor, cells } = makeEditor(async () => ({ free: true }));
  assert.equal(editor.key('ArrowLeft'), true);
  assert.equal(cells[4].attributes['aria-pressed'], 'true');
  editor.key('5');
  assert.equal(editor.draft(), '9001523412341234');
  editor.key('Backspace');
  assert.equal(editor.draft(), BASE);
  for (const other of ['Tab', 'Escape', 'Enter', 'a', '12']) assert.equal(editor.key(other), false, other);
  editor.reset();
});

test('the server is asked once, after a pause, about the number that is left; every card keeps its draft', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const asked = [];
  const answers = { '9001789412341234': { free: false }, '9002511111111111': { free: true, own: true } };
  const { editor, click, seen, use } = makeEditor(async (currency, number) => { asked.push([currency, number]); if (!answers[number]) throw new Error('offline'); return answers[number]; });
  const settle = async () => { t.mock.timers.tick(600); await new Promise((resolve) => setImmediate(resolve)); };
  click('7'); click('8'); click('9');
  t.mock.timers.tick(500);
  assert.deepEqual([asked.length, editor.status()], [0, 'wait']);
  await settle();
  assert.deepEqual(asked, [['uah', '9001789412341234']]);
  assert.equal(editor.status(), 'taken');
  assert.equal(seen.edits, 3, 'the answer is not an edit: what the screen said stays');

  use('cryp', '9002111111111111');
  click('5');
  await settle();
  assert.equal(editor.status(), 'own');
  use('uah', BASE);
  assert.equal(editor.draft(), '9001789412341234', 'the draft of the other card is kept');
  await settle();
  assert.equal(asked.length, 2, 'a known number is not asked about again');
  click('1');
  await settle();
  assert.equal(editor.status(), 'unknown');

  use('uah', editor.draft());
  assert.equal(editor.draft(), '9001789112341234', 'bought: the new number starts a new draft');
  await settle();
  assert.equal(asked.length, 3, 'the number on the card needs no question');
});
