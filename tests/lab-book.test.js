'use strict';
/* The guide of the laboratory (lab-book.js): two books, and their numbers are the numbers of the game. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const book = require('../lab-book.js');
const N = require('../lab-numbers.js');

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const { start, guide } = book.BOOKS;
const story = (n) => text(book.pageHtml('start', n));
const words = (id) => text(book.pageHtml('guide', book.pageOf(id)));
const uah = (value) => `${value.toLocaleString('uk-UA')} ₴`.replace(/\s/g, ' ');

test('the introduction: short pages with one pattern, each leads to its numbers in the other book', () => {
  assert.equal(start.pages.length, 14, 'the cover and 13 pages');
  for (let n = 1; n < start.pages.length; n += 1) {
    const { title, more, body } = start.pages[n];
    assert.ok(book.pageOf(more) > 0, `${title} -> ${more}`);
    assert.ok(story(n).startsWith(`${n} У Довіднику: ${guide.pages[book.pageOf(more)].title} › ${title}`), title);
    assert.equal(body.match(/<b>Запам’ятай<\/b>/g).length, 1, title);
    assert.ok(text(body).split(' ').length <= 70, `${title}: too long for one screen`);
  }
  assert.match(book.pageHtml('start', 13), /data-go="guide:contents"/, 'the last page opens the other book');
  const kilograms = N.RAW.reduce((sum, item) => sum + N.PRICES.raw[item], 0);
  assert.ok(story(13).includes(`(${uah(kilograms)}) і чип CRYP (${uah(N.PRICES.chips.cryp)})`));
  // One kilogram of each raw material is really enough for the first card.
  for (const item of N.RAW) assert.ok(N.MACHINES.reduce((sum, part) => sum + N.RECIPES[part][item], 0) <= 1000, item);
});

test('the reference book: every page has its own id, the contents lead to pages in their order', () => {
  const ids = guide.pages.map((page) => page.id);
  assert.equal(new Set(ids).size, ids.length);
  const targets = [...book.pageHtml('guide', 1).matchAll(/data-go="guide:(\w+)"/g)].map((match) => book.pageOf(match[1]));
  assert.equal(targets.length, 14);
  assert.ok(targets.every((n) => n > 1));
  for (let n = 2; n < ids.length; n += 1) assert.ok(text(book.pageHtml('guide', n)).startsWith(`${guide.pages[n].section} ${n} ${guide.pages[n].title}`), ids[n]);
});

test('the numbers of the book come from the game', () => {
  for (const item of N.RAW) assert.ok(words('raw').includes(`${N.RAW_NAMES[item]} ${uah(N.PRICES.raw[item])} за кг`), item);
  assert.match(words('recipes'), /Пам’ять 60 — 40 150 .*Разом 600 460 430 290/);
  assert.match(words('cost'), /Пам’ять 10 400 ₴ Охолодження 7 300 ₴ Живлення 7 650 ₴ Плата 5 450 ₴ Прошивка 5 350 ₴ .*36 150 ₴/);
  for (const chip of N.CHIP_IDS) assert.ok(words('chips').includes(`${N.CHIP_NAMES[chip]} · ${uah(N.PRICES.chips[chip])}`), chip);
  N.FULL_MINUTES.slice(1).forEach((time, i) => assert.ok(words('levels').includes(`${i + 2} ${time} хв ${uah(N.PRICES.levels[i + 1])}`), String(i)));
  assert.match(words('mem'), /4 Bitc 12 Bitc .*до \+50 %/);
  assert.match(words('board'), /3–6 год 12–24 год/);
  assert.match(words('firm'), /1 хв 60 хв/);
  assert.match(words('servers'), /1 у ціні 300 000 ₴ 2 600 000 ₴ 500 000 ₴ 3 900 000 ₴ 800 000 ₴ .*поміщається 18 карт/);
  assert.match(words('light'), /CRYP 30 45 15 22,5 Blue 60 90 30 45 Bitc 160 240 80 120 .*160 × 10 = 1 600 ₴/);
  assert.match(words('repair'), /1 30 хв 2 20 хв 3 15 хв 4 10 хв 5 5 хв .*150 000 ₴.*36 г міді, 75 г пластику, 9 г кремнію/);
  assert.match(words('melt'), /Пам’ять 18 — 12 45 .*30 % рецепта.*10, 7, 5, 3, 2 хв/);
  assert.match(words('vault'), /Зі Сховища будь-куди немає .*під час боргу 25 % .*у своє Сховище, понад 100 000 ₴ за добу 5 % з решти .*в чуже Сховище, понад 50 000 ₴ за добу 10 % з решти/);
  assert.match(words('fund'), /30 % кожної оплати за світло .*20 % вартості .*CRYP — 4 ₴, Blue — 9 ₴, Bitc — 1 000 ₴/);
  assert.match(words('coin'), /40 г міді, 20 г пластику, 300 г кремнію .*від 160 кВт/);
  assert.match(words('coins'), /резерву 3 % творцеві/);
  for (const [name, { pages }] of Object.entries(book.BOOKS)) pages.forEach((_, n) => assert.doesNotMatch(book.pageHtml(name, n), /undefined|NaN|null/, `${name} ${n}`));
});

test('every picture of the books is on the sheet', () => {
  for (const [name, { pages }] of Object.entries(book.BOOKS)) pages.forEach((_, n) => {
    for (const [, x, y, width, height] of book.pageHtml(name, n).matchAll(/viewBox="(\d+) (\d+) (\d+) (\d+)"><image/g)) {
      assert.ok(Object.values(N.SPRITES).some((sprite) => sprite.join() === [x, y, width, height].join()), `${name} ${n}`);
    }
  });
});

test('each book has its cover: closed on the shelf, short and tall', () => {
  for (const [name, { cover }] of Object.entries(book.BOOKS)) {
    const files = [...book.pageHtml(name, 0).matchAll(/src="([^"]+)"/g)].map(([, file]) => file);
    assert.deepEqual(files, [`assets/lab/book-${name}.png`, `assets/lab/book-${name}-tall.png`]);
    for (const file of [...files, `assets/lab/book-${name}-shelf.png`]) assert.ok(fs.existsSync(path.join(__dirname, '..', file)), file);
    assert.equal(cover.length, 2, 'the colours of the binding');
  }
});

test('the books never tell the formula of the sliders', () => {
  assert.match(words('sliders'), /Секрети : чим ближче до правильного місця, тим краще/);
  const all = Object.entries(book.BOOKS).map(([name, { pages }]) => pages.map((_, n) => text(book.pageHtml(name, n))).join(' ')).join(' ');
  assert.doesNotMatch(all, /формул|відстан/i);
});
