'use strict';
/* The auction in the browser (lab-auction.js) on what the server really sends (functions/lib/lab-market.js). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const N = require('../lab-numbers.js');
const lab = require('../lab.js');
const market = require('../functions/lib/lab-market.js');
const engine = require('../functions/lib/lab-engine.js');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0), H = N.HOUR_MS;
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// The module with a painter that draws nothing.
class Sheet { put() {} show() {} }
class Painter { reset() {} card() { return { d: [] }; } mini() { return new Sheet(); } }
const self = { CrypLabNumbers: N, CrypLabPaint: { Painter, Sheet, LOOK: { stickers: [], texts: [] } }, document: { createElement: () => ({ toDataURL: () => 'data:' }) } };
vm.runInNewContext(read('lab-auction.js'), { self, document: self.document });
const auction = self.CrypLabAuction;

const card = (id, over = {}) => ({ id, chip: 'bitc', parts: [320, 320, 320, 320, 320], limitMs: 900 * H, workedMs: 0, worn: false, madeAt: NOW, ...over });
let made = 0;
// Every action goes through the server's own rules.
function play(board, uid, request, { cards = {}, parts = {}, nowMs = NOW } = {}) {
  const value = engine.newLab(NOW, () => 50);
  value.vault.uah = 1000000;
  Object.assign(value.parts, parts);
  return market.trade({ board: market.normalizeBoard(board), lab: value, uid, nick: uid }, market.checkRequest(request), { nowMs, newId: () => 'id' + (made += 1), card: request.cardId ? cards[request.cardId] : null, design: null });
}
function hall({ board, uid = 'ann', news = [], own = {}, now = NOW, open = 'a_bid', readNews = null }) {
  const host = { now, open, kept: null, sent: [], went: [] };
  const tag = (name) => (value, ...rest) => `<${name}>${value} ${rest.filter((item) => typeof item === 'string').join(' ')}</${name}>`;
  const num = (value, digits = 0) => value.toLocaleString('uk-UA', { maximumFractionDigits: digits });
  const hallNow = auction.create({
    kit: { uah: (value) => num(value, 2) + ' ₴', num, row: tag('p'), text: tag('p'), warn: tag('p'), none: tag('p'), sprite: (name) => `<i>${''}</i>`, digits: (value) => `<b>${value}</b>`, timeLeft: (ms) => Math.ceil(ms / 1000) + ' с', count: (n, one, few, many) => `${n} ${n === 1 ? one : n < 5 ? few : many}`, effectOf: () => '', statCells: () => '', speedCells: () => [] },
    open: () => host.open, now: () => host.now, money: () => own.money ?? 500000, debt: () => own.debt ?? 0, busy: () => false, render() {}, nick: () => uid, loaded: () => true, readNews: () => readNews, keepNews: (ids) => { host.kept = ids; },
    cards: () => (own.cards || []).map((item) => engine.publicCard(engine.normalizeCard(item))), parts: () => ({ mem: {}, cool: {}, power: {}, board: {}, firm: {}, ...own.parts }), design: () => ({}), goto: (id) => { host.went.push(id); }, toServer() {},
    send: async (type, payload) => { host.sent.push([type, JSON.parse(JSON.stringify(payload))]); return null; }
  });
  hallNow.adopt(market.publicBoard(market.normalizeBoard(board), uid), news);
  return Object.assign(hallNow, { host });
}
const shows = (view) => words([view.title, view.sub || '', view.top || '', view.body, view.foot || ''].join(' '));

test('the browser counts the fee and the next bid like the server', () => {
  for (const price of [1, 999, 50000, 50001, 215000, 999999999]) assert.equal(auction.feeOf(price), market.feeOf(price), String(price));
  for (const lot of [{ start: 100, bids: [] }, { start: 100, bids: [{ amount: 100 }] }, { start: 1, bids: [{ amount: 1 }] }, { start: 5, bids: [{ amount: 176000 }] }]) assert.equal(auction.leastOf(lot), market.leastOf(lot));
  for (const min of [0, 80, 81]) for (const worn of [false, true]) {
    const want = { type: 'card', chip: 'bitc', min }, item = { type: 'card', card: card('c', { worn }) };
    assert.equal(auction.suits(want, item), market.suits(want, item), `${min} ${worn}`);
  }
});

test('the hall: dark without the market, four places with it', () => {
  const value = { lab: engine.publicLab(engine.newLab(NOW, () => 50)), now: NOW, ui: { floor: 1 }, studio: null };
  assert.equal((lab.plates(value).match(/Аукціон/g) || []).length, 4);
  assert.deepEqual(Object.keys(auction.things()), ['a_bid', 'a_lot', 'a_order', 'a_mine']);
  const [, shown] = read('lab.css').match(/assets\/lab\/auction-room(\.png\?v=\d+)\)/), [, loaded] = read('lab.js').match(/pictures\(\["auction-room"\], \(name\) => ART \+ name \+ "([^"]+)"\)/);
  assert.equal(loaded, shown, 'lab.js loads the picture beforehand at the address lab.css shows it from');
  assert.ok(fs.existsSync(path.join(root, 'assets/lab/auction-room.png')));
});

test('every room shows what the server sends; a nickname is never HTML', () => {
  let board = null;
  board = play(board, '<b>eve</b>', { do: 'sell', mode: 'bid', price: 1000, hours: 6, cardId: 'c1' }, { cards: { c1: card('c1', { workedMs: 3.5 * H }) } }).board;
  board = play(board, 'bob', { do: 'sell', mode: 'lot', price: 34000, part: 'board', q: 400 }, { parts: { board: { 400: 1 } } }).board;
  board = play(board, 'bob', { do: 'order', want: { type: 'part', part: 'mem', min: 75 }, price: 24500 }).board;
  board = play(board, 'bob', { do: 'bid', id: board.lots[0].id, amount: 5000 }).board;
  const now = hall({ board, own: { parts: { mem: { 396: 1, 320: 1 } } } });
  now.enter('bid');
  assert.match(shows(now.panel()), /Карта Bitc 80 % ще 6 год 5\s000 ₴ 1 ставка/);
  assert.ok(now.world().includes('5\u00a0000 ₴'));
  now.act('view:' + board.lots[0].id);
  const view = now.panel();
  assert.ok(!view.sub.includes('<b>') && view.sub.includes('&#60;b&#62;eve'), view.sub);
  assert.match(shows(view), /Відпрацювала після ремонту 3 з .*Поставити 5\s250 ₴/);
  now.enter('lot');
  assert.match(shows(now.panel()), /Плата 100 % bob 34\s000 ₴/);
  now.enter('order');
  assert.match(shows(now.panel()), /Є на складі/);
  now.act('view:' + board.orders[0].id);
  assert.match(shows(now.panel()), /На твоєму складі Пам’ять 80 % Пам’ять 99 % .*Комісія −1\s225 ₴ Прийде у Сховище 23\s275 ₴/, 'the least good thing that suits comes first');
  now.act('step:sure');
  now.act(/data-arg="(give:[^"]+)"/.exec(now.panel().foot || now.panel().body)[1]);
  assert.deepEqual(now.host.sent, [['give', { id: board.orders[0].id, part: 'mem', q: 320 }]]);
});

test('during a debt only selling is possible', () => {
  const { board } = play(null, 'bob', { do: 'sell', mode: 'lot', price: 100, part: 'mem', q: 400 }, { parts: { mem: { 400: 1 } } });
  const now = hall({ board, own: { debt: 10, parts: { mem: { 0: 1 } } } });
  now.act('view:' + board.lots[0].id);
  assert.match(shows(now.panel()), /Продавати можна/);
  assert.match(now.panel().foot, / disabled/);
  now.enter('mine');
  now.act('create:order');
  assert.match(now.panel().foot, / disabled/);
  now.enter('mine');
  now.act('create:lot');
  assert.doesNotMatch(now.panel().body, / disabled/);
});

test('news: told once, remembered on the device, old ones not on a new device', () => {
  const item = { type: 'part', part: 'mem', q: 400 };
  const news = [{ id: 'old', at: NOW - 72 * H, kind: 'sold', item, nick: 'bob', price: 10 }, { id: 'n1', at: NOW, kind: 'sold', item, nick: 'bob', price: 1000 }, { id: 'n2', at: NOW, kind: 'won', item, amount: 500 }];
  const first = hall({ board: null, news });
  assert.deepEqual([...first.strip()], ['Продано!', 'a_mine']);
  assert.match(words(first.wonScreen()), /ПРОДАНО! Твоє за 500 ₴/);
  first.closeWon();
  assert.equal(first.isWon(), false);
  assert.match(shows(first.panel()), /У Сховище прийшло 950 ₴/);
  first.enter('mine');
  assert.equal(first.strip(), null, 'what stood in the menu is read');
  assert.deepEqual([...first.host.kept].sort(), ['n1', 'n2', 'old']);
  const again = hall({ board: null, news, readNews: ['n1', 'n2'] });
  assert.equal(again.isWon(), false);
  assert.equal(again.adopt(null, news.concat({ id: 'n3', at: NOW, kind: 'unsold', item })), true, 'something is in the storage again');
  assert.equal(again.adopt(null, news), false);
  // Everything the server can tell has its words.
  const kinds = [...read('functions/lib/lab-market.js').matchAll(/kind: "(\w+)"/g)].map(([, kind]) => kind);
  for (const kind of new Set(kinds)) if (kind !== 'won') assert.match(shows(hall({ board: null, news: [{ id: 'k', at: NOW, kind, item, nick: 'bob', price: 1, amount: 1, back: 1 }] }).panel()), /Пам’ять|₴/, kind);
});

test('the auction is asked again only while it matters', () => {
  const { board } = play(null, 'bob', { do: 'sell', mode: 'bid', price: 100, hours: 6, part: 'mem', q: 400 }, { parts: { mem: { 400: 1 } } });
  const bid = play(board, 'ann', { do: 'bid', id: board.lots[0].id, amount: 100 }).board;
  assert.equal(hall({ board, open: null }).every(), null, 'nothing of the player is there');
  assert.equal(hall({ board }).every(), 10000);
  assert.equal(hall({ board: bid, open: null }).every(), 60000);
  assert.equal(hall({ board: bid, open: null, now: NOW + 6 * H + 2000 }).every(), 3000, 'the hammer has fallen');
  assert.equal(hall({ board: bid, uid: 'kit', open: null, now: NOW + 6 * H + 2000 }).every(), null);
});
