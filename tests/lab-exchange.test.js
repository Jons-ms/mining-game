'use strict';
/* The market of coins in the browser (lab-exchange.js) on what the server really sends (functions/lib/lab-coins.js). What the Fund suggests comes true. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const N = require('../lab-numbers.js');
const C = require('../functions/lib/lab-coins.js');
const engine = require('../functions/lib/lab-engine.js');

// The module with a painter that draws nothing.
class Sheet { constructor() { this.d = []; } put() {} show() {} }
class Painter { coinSheet() { return new Sheet(); } skin() { return images.skins ? new Sheet() : null; } }
const document = { createElement: () => ({ toDataURL: () => 'data:', getContext: () => ({ drawImage() {} }) }) };
const images = []; // the pictures the module has asked for
class Image { constructor() { images.push(this); } }
const self = { CrypLabNumbers: N, CrypLabPaint: { Painter, Sheet, METALS: {}, skinHtml: (one, face) => `<i>${one.scene} ${face}</i>`, lineCss: () => 'rgb(1,2,3)' } };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'lab-exchange.js'), 'utf8'), { self, document, Image, setTimeout: (run) => { images.retry = run; } });
const { sharesFor, priceFor, returnOf } = self.CrypLabExchange;
const plain = (value) => JSON.parse(JSON.stringify(value));

// A batch at this price with this share of the Fund; what the reserve gives for one coin after 30 days.
function month({ price, n, share, fund, fundDay, taken = 0 }) {
  const b = C.newBoard();
  C.create(b, 'A', { id: 'other' }); C.create(b, 'A', { id: 'x' });
  if (taken) { C.work(b, 'other', 1); C.issue(b, 'A', { id: 'other', n: 1, price: 1, share: taken }, 0); }
  C.work(b, 'x', n);
  b.fund.A = fund;
  C.issue(b, 'A', { id: 'x', n, price, share }, 0);
  for (let day = 1; day <= 30; day += 1) C.inflow(b, 'A', fundDay, day * C.DAY_MS);
  b.cash.B = 1e12;
  C.buy(b, 'B', { id: 'x', n: 1, most: 1e12 }, 1);
  return C.returnOf(b.coins.x, 1).get;
}

test('the buyer has what the Fund has promised, and one percent less would not be enough', () => {
  const money = { fund: 438756, fundDay: 126393 };
  for (const [price, n] of [[900, 253], [150, 7800], [4630, 253], [77.7, 1200]]) for (const { gain, share, real } of sharesFor(money, { price, n })) {
    assert.ok(share > 0 && share <= 100, `${price}: ${share}`);
    const wanted = price * (1 + gain / 100), got = month({ price, n, share, ...money });
    assert.ok(got >= wanted * 0.9999, `${price} +${gain} %: ${got} of ${wanted}`);
    assert.ok(month({ price, n, share: share - 1, ...money }) < wanted);
    assert.ok(Math.abs((got / price - 1) * 100 - real) < 0.6);
  }
});

test('only the free part of the Fund is offered; the dearest good price is the one that takes all of it', () => {
  const money = { fund: 438756, fundDay: 126393 }, about = { n: 253, free: 40 }, top = Math.floor(priceFor(money, about));
  assert.deepEqual(plain(sharesFor(money, { ...about, price: top })).map((one) => one.share), [29, 35, 40]);
  assert.deepEqual(plain(sharesFor(money, { ...about, price: top * 1.1 })).map((one) => one.share), [32, 38, null]);
  assert.deepEqual(plain(sharesFor(money, { ...about, price: 1e6 })).map((one) => one.share), [null, null, null]);
  assert.ok(month({ price: top, n: 253, share: 40, taken: 60, ...money }) >= top * 1.4 * 0.9999);
});

test('an empty Fund offers nothing; money left from the last batch may be enough by itself', () => {
  const none = { fund: 0, fundDay: 0 };
  assert.deepEqual(plain(sharesFor(none, { price: 1, n: 10 })).map((one) => one.share), [null, null, null]);
  assert.deepEqual(plain(sharesFor(none, { price: 100, n: 10, have: 1300 })).map((one) => one.share), [0, 0, null]);
  assert.equal(returnOf({ left: 5, reserve: 0 }, 5).get, 0);
});

// ---- The menu on the answers of the server ----

const NOW = Date.UTC(2026, 11, 26, 12), words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
// Ann has issued 100 coins of 250, Bob and Kit have bought some.
function world() {
  let board = C.newBoard();
  const labs = Object.fromEntries(['ann', 'bob', 'kit'].map((uid) => { const lab = engine.newLab(NOW, () => 50); lab.vault.uah = 1e6; return [uid, lab]; }));
  Object.assign(labs.ann, { fund: 200000, mined: { c1: 250 } });
  C.create(board, 'ann', { drawn: 'c1', name: '<b>Сова</b>', tick: 'OWL' });
  const act = (uid, request, at = NOW) => {
    const done = C.trade({ board, lab: labs[uid], uid, nick: uid.toUpperCase() }, C.checkRequest(request), at);
    board = done.board; labs[uid] = done.lab;
    done.gifts.forEach((gift, to) => C.receive(labs[to], gift));
  };
  return { act, labs, board: () => board, seen: (uid) => ({ ...engine.publicLab(labs[uid]), coins: C.publicBoard(board, uid, NOW) }) };
}
function menu(seen, { room = 'rates', open = true, readNews = null, ...more } = {}) {
  const host = { open, kept: null, sent: [], now: NOW };
  const tag = (value, ...rest) => `<p>${[value, ...rest].join(' ')}</p>`, num = (value, digits = 0) => value.toLocaleString('uk-UA', { maximumFractionDigits: digits });
  const now = self.CrypLabExchange.create({
    kit: { uah: (value) => num(value, 2) + ' ₴', num, row: (name, value) => tag(name, value), text: (value) => tag(value), warn: (value) => tag(value), none: (value) => tag(value), digits: String, count: (n, one, few, many) => `${n} ${n === 1 ? one : n < 5 ? few : many}` },
    open: () => host.open, now: () => host.now, money: () => seen.vault.uah, debt: () => 0, busy: () => false, render() {}, design: () => ({ coins: [] }), nick: () => 'X', goto(id) { now.enter(id.slice(2)); }, toServer() {},
    lab: () => seen, cards: () => [], placed: () => [], mined: (id) => seen.mined[id] || 0, readNews: () => readNews, keepNews: (ids) => { host.kept = plain(ids); },
    toast() {}, send: async (type, payload) => { host.sent.push({ do: type, ...plain(payload) }); return null; },
    vault: () => seen.vault, rates: () => ({}), ...more
  });
  now.adopt(seen.coins, seen);
  now.enter(room);
  return Object.assign(now, { host, text: () => { const { title, sub, body, foot = '' } = now.panel(); return words([title, sub, body, foot].join(' ')); } });
}

test('the lists: own coins and bought ones, nothing typed by a player becomes a part of the page', () => {
  const w = world();
  w.act('ann', { do: 'issue', id: 'c1', n: 100, price: 500, share: 50 });
  w.act('bob', { do: 'buy', id: 'm1', n: 10, most: 5000 });
  assert.match(menu(w.seen('ann'), { room: 'issue' }).text(), /Усього у Фонді 100 000 ₴ .*власна монета 500 ₴ твоя ціна/);
  assert.match(menu(w.seen('ann')).text(), /власна монета/);
  assert.match(menu(w.seen('bob')).text(), /від ANN 500 ₴/);
  assert.match(menu(w.seen('bob'), { room: 'purse' }).text(), /куплена монета 9 700 ₴/);
  for (const uid of ['ann', 'bob']) for (const room of ['rates', 'trade', 'purse', 'issue']) { const m = menu(w.seen(uid), { room }); assert.doesNotMatch(m.panel().body + m.world(), /<b>Сова|undefined|NaN/); }
});

test('the cards of the vault: every coin the player has a number for, also when none of them is left', () => {
  const w = world();
  w.act('ann', { do: 'issue', id: 'c1', n: 100, price: 500, share: 50 });
  w.act('bob', { do: 'buy', id: 'm1', n: 10, most: 5000 });
  const m = menu(w.seen('bob')), [card] = plain(m.cards({ m1: '3005000000000000' }));
  assert.deepEqual([card.id, card.code, card.name, card.tick, card.nick, card.worth, card.cost], ['m1', '3005', '&#60;b&#62;Сова&#60;/b&#62;', 'OWL', 'ANN', 9700, 5000]);
  assert.match(card.skin, /<i>.* <\/i>/, 'the pictures of the cards have not come yet');
  images.skins = true;
  assert.match(m.cards({ m1: '1' })[0].skin, /data:/);
  images.skins = false;
  assert.equal(m.cards({}).length, 0);
  assert.equal(menu(w.seen('ann')).cards({ m1: '1', c1: '1' }).length, 0, 'the creator has no such card');
  w.act('bob', { do: 'giveBack', id: 'm1', n: 10 });
  assert.equal(menu(w.seen('bob')).cards({ m1: '1' })[0].worth, 0);
});

test('the rest of a closed batch: to the Fund, or to the vault without 15 %', async () => {
  const w = world();
  w.act('ann', { do: 'issue', id: 'c1', n: 100, price: 500, share: 50 });
  w.act('bob', { do: 'buy', id: 'm1', n: 10, most: 5000 });
  w.act('ann', { do: 'close', id: 'c1' }, NOW + 30 * C.DAY_MS);
  const m = menu(w.seen('ann'), { room: 'issue' });
  m.act('manage:c1');
  assert.match(m.text(), /Залишок резерву 90 000 ₴ .*У Фонд У Сховище, −15 %/);
  m.act('step:restVault');
  assert.match(m.text(), /Вивести у Сховище\? Залишок резерву 90 000 ₴ Комісія 15 % 13 500 ₴ Прийде у Сховище 76 500 ₴/);
  m.act('rest:vault'); await null;
  assert.deepEqual(m.host.sent, [{ do: 'takeRest', id: 'c1', to: 'vault' }]);
  w.act('ann', m.host.sent[0]);
  assert.doesNotMatch(menu(w.seen('ann'), { room: 'issue' }).text(), /Залишок/);
});

test('five coins on the market: the sixth waits, but new ones may be made; those on the market come first', () => {
  const w = world(), board = w.board();
  for (let i = 2; i <= 7; i += 1) { C.create(board, 'ann', { drawn: 'c' + i, name: 'Монета ' + i, tick: 'T' + i }); w.labs.ann.mined['c' + i] = 5; }
  for (const i of [2, 3, 4, 5]) w.act('ann', { do: 'issue', id: 'c' + i, n: 5, price: 1, share: 0 });
  const form = () => { const m = menu(w.seen('ann'), { room: 'issue' }); m.act('manage:c7'); m.input({ dataset: { exchange: 'price' }, value: '9', selectionStart: 1 }); return m; };
  assert.doesNotMatch(form().panel().foot, /disabled/);
  w.act('ann', { do: 'issue', id: 'c6', n: 5, price: 1, share: 0 });
  assert.match(form().text(), /На Ринку вже 5 твоїх монет\. Закрий партію однієї з них/);
  assert.match(form().panel().foot, /disabled/);
  const list = menu(w.seen('ann'), { room: 'issue' });
  assert.doesNotMatch(list.panel().foot, /disabled/, 'a new coin');
  assert.deepEqual([...list.panel().body.matchAll(/manage:(c\d)/g)].map((one) => one[1]), ['c2', 'c3', 'c4', 'c5', 'c6', 'c1', 'c7']);
});

test('the batch: all the mined coins until another number is typed; the server takes what the screen sends', async () => {
  const w = world(), m = menu(w.seen('ann'), { room: 'issue' }), type = (name, value) => m.input({ dataset: { exchange: name }, value, selectionStart: value.length });
  m.act('manage:c1');
  assert.match(m.text(), /250 монет .*Скільки з 250 .*Впиши ціну$/);
  type('price', '900');
  assert.match(m.text(), /Випустити 250 по 900 ₴$/);
  type('batch', '251');
  assert.match(m.text(), /Намайнено лише 250 монет/);
  type('batch', '40');
  assert.match(m.text(), /Випустити 40 по 900 ₴$/);
  m.act('step:issueSure');
  assert.match(m.text(), /Залишиться на наступну партію 210 .*Якщо куплять усі 36 000 ₴/);
  m.act('issue:');
  await null;
  const [request] = m.host.sent;
  assert.deepEqual([request.do, request.id, request.n, request.price], ['issue', 'c1', 40, 900]);
  w.act('ann', request);
  assert.deepEqual([w.board().coins.m1.left, w.labs.ann.mined.c1], [40, 210]);
});

test('the sales of one coin are told together and only once; when the market is asked for', () => {
  const w = world();
  assert.equal(menu(w.seen('ann'), { open: false }).every(), null, 'nothing on sale and the menu is closed: never');
  w.act('ann', { do: 'issue', id: 'c1', n: 100, price: 500, share: 50 });
  w.act('bob', { do: 'buy', id: 'm1', n: 10, most: 5000 });
  assert.match(menu(w.seen('ann')).text(), /Твої монети купили! BOB бере 10 OWL\. У Сховище прийшло 5 000 ₴/);
  w.act('kit', { do: 'buy', id: 'm1', n: 5, most: 2500 });
  const m = menu(w.seen('ann'));
  assert.match(m.text(), /Продано 15 OWL\. У Сховище прийшло 7 500 ₴/);
  assert.equal(m.strip()[1], 'm_purse');
  m.act('noted:' + w.labs.ann.coinNews[1].id);
  assert.deepEqual([m.strip(), m.host.kept], [null, w.labs.ann.coinNews.map((one) => one.id)]);
  assert.equal(menu(w.seen('ann'), { readNews: m.host.kept }).strip(), null, 'remembered on this device');
  assert.deepEqual([m.every(), m.rev()], [60000, 0]);
  m.host.open = false;
  assert.equal(m.every(), 120000, 'something is on sale');
  w.act('ann', { do: 'close', id: 'c1' }, NOW + 30 * C.DAY_MS);
  assert.match(menu(w.seen('bob')).text(), /Партію закрито\. За твої 10 OWL у Сховище прийшло 10 000 ₴/);
});

test('Bitc from the exchange: first in the list, for the rate + 3 %, a part of a coin too; an older server shows nothing', async () => {
  const w = world(), seen = (over = {}) => ({ ...w.seen('bob'), bitcMarket: { rate: 1000, ask: 1030, stock: 12.5, most: 20, ...over } });
  assert.doesNotMatch(menu(w.seen('bob')).text(), /Bitc/);
  const m = menu(seen()), type = (value) => m.input({ dataset: { exchange: 'n' }, value, selectionStart: value.length });
  assert.match(m.text(), /Bitc з Біржі 1 030 ₴ є 12,5 Bitc/);
  m.act('view:bitc');
  assert.match(m.text(), /Ціна 1 030 ₴ Bitc на Ринку 12,5 .*курс Біржі \(1 000 ₴\) плюс 3 %.*Макс\./);
  type('13');
  assert.match(m.text(), /На Ринку лише 12,5 Bitc/);
  assert.match(m.panel().foot, /disabled/);
  type('2,5');
  assert.match(m.text(), /Купити за 2 575 ₴$/);
  m.act('step:bitcSure');
  assert.match(m.text(), /Купити Bitc\? .*Заплатиш 2 575 ₴/);
  m.act('buyBitc:2.5'); await null;
  assert.deepEqual(m.host.sent, [{ do: 'buyBitc', n: 2.5, most: 2600.75 }]);
  assert.doesNotThrow(() => C.checkBitcRequest(m.host.sent[0]));
  const empty = menu(seen({ stock: 0 }));
  empty.act('view:bitc');
  assert.match(empty.text(), /розкуплено/);
  assert.doesNotMatch(empty.panel().body + empty.world(), /undefined|NaN/);
});

test('the exchange: the rates of everything, own coins too; CRYP, Blue and Bitc of the vault are sold', async () => {
  const w = world(), vault = { cryp: 1000.5678, blue: 0, bitc: 30 }, bitcMarket = { rate: 1000, ask: 1030, stock: 0, most: 20, sell: 20 };
  const history = async () => ({ cryp: [[NOW - C.DAY_MS / 2, 1.6], [NOW - 60000, 1.8]] });
  w.act('ann', { do: 'issue', id: 'c1', n: 100, price: 500, share: 50 });
  const open = (over = {}, seen = {}) => menu({ ...w.seen('ann'), bitcMarket, ...seen }, { room: 'trade', vault: () => vault, rates: () => ({ cryp: 2, blue: 10 }), history, ...over });
  const m = open(), type = (value) => m.input({ dataset: { exchange: 'n' }, value, selectionStart: value.length });
  m.panel(); await null; await null;
  assert.match(m.text(), /CRYP є 1 000,56 2 ₴ \+25 % Blue є 0 10 ₴ Bitc є 30 1 000 ₴ Монети гравців .*Сова.* власна монета 1 000 ₴/);
  m.act('view:x:cryp');
  assert.match(m.text(), /Курс 2 ₴ За добу \+25 % .*Скільки CRYP 25 % 50 % Усі Отримаєш — Продати$/);
  assert.match(m.panel().body, /<svg/);
  type('1001');
  assert.match(m.text(), /У Сховищі лише 1 000,56 CRYP/);
  type('100,5');
  m.act('step:exSure');
  assert.match(m.text(), /Продати CRYP\? .*Отримаєш ≈ 201 ₴/);
  m.act('stay:'); m.act('step:exSure');
  m.act('sellMoney:cryp'); await null;
  type('1000,56'); m.act('sellMoney:cryp'); await null;
  assert.deepEqual(m.host.sent, [{ do: 'sellMoney', currency: 'cryp', n: 100.5, least: 180.9 }, { do: 'sellMoney', currency: 'cryp', all: true, least: 1801.02 }]);
  m.host.sent.forEach((one) => assert.doesNotThrow(() => C.checkSaleRequest(one)));
  m.act('back:'); m.back(); m.act('view:x:blue');
  assert.match(m.text(), /У Сховищі немає Blue/);
  m.act('view:x:bitc'); type('21');
  assert.match(m.text(), /не більше 20 Bitc/);
  const poor = open({ debt: () => 5 }); poor.act('view:x:cryp'); poor.input({ dataset: { exchange: 'n' }, value: '100', selectionStart: 3 });
  assert.match(poor.text(), /−20 % 40 ₴ Отримаєш ≈ 160 ₴/);
  const old = open({ history: undefined }, { bitcMarket: null }); old.act('view:x:cryp');
  assert.match(old.text(), /щойно оновиться сервер/);
  assert.doesNotMatch(old.panel().body + old.world() + old.panel().foot, /undefined|NaN|data-arg="step:exSure/);
});

// ---- The window ----

test('the window follows the clock in Kyiv: four pictures of one size', () => {
  const { timeOf, roomOf } = self.CrypLabExchange, day = (month, hours) => hours.map((hour) => timeOf(Date.UTC(2026, month, 15, hour)));
  assert.deepEqual(day(11, [3, 4, 8, 9, 14, 15, 19, 20, 22]), ['night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night'], 'winter: UTC+2');
  assert.deepEqual(day(6, [2, 3, 7, 8, 13, 14, 18, 19, 21]), ['night', 'morning', 'morning', 'day', 'day', 'evening', 'evening', 'night', 'night'], 'summer: UTC+3');
  const files = ['morning', 'day', 'evening', 'night'].map((time) => roomOf(time).replace(/\?v=\d+$/, ''));
  assert.equal(new Set(files).size, 4);
  for (const file of files) { const png = fs.readFileSync(path.join(__dirname, '..', file)); assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [736, 4 * 116], file); }
});

test('the next time of the day comes when its picture is here; the old one fades away over it', () => {
  const m = menu(world().seen('ann')), seen = () => [...m.world().matchAll(/<div class="(gone)?" data-key="(\w+)">/g)].map((one) => one[2]);
  const minute = 60000, evening = Date.UTC(2026, 11, 26, 15);
  images.length = 0;
  m.host.now = evening - minute;
  assert.deepEqual([seen(), images.length], [['day'], 0]);
  m.host.now = evening;
  assert.deepEqual([seen(), seen(), images.map((one) => one.src)], [['day'], ['day'], ['assets/lab/market-room.png?v=2']], 'asked for once');
  images[0].onerror();
  assert.deepEqual([seen(), images.length], [['day'], 1], 'no connection: not every second');
  images.retry();
  assert.deepEqual([seen(), images.length], [['day'], 2]);
  images[1].onload();
  assert.deepEqual(seen(), ['evening', 'goneday']);
  m.host.now += 9000;
  assert.deepEqual([seen(), images.length], [['evening'], 2]);
});
