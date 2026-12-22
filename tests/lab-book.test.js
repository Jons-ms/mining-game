'use strict';
/* The guide of the laboratory (lab-book.js): 25 pages, and its numbers are the numbers of the game. */
const assert = require('node:assert/strict');
const test = require('node:test');
const book = require('../lab-book.js');
const N = require('../lab-numbers.js');

const words = (n) => book.pageHtml(n).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

test('a cover, the contents and 23 numbered pages', () => {
  assert.equal(book.COUNT, 25);
  assert.match(words(0), /^ПОСІБНИК ЛАБОРАНТА Як працює лабораторія: від сировини до монет Гортай пальцем →$/);
  for (let n = 2; n < book.COUNT; n += 1) assert.ok(words(n).startsWith(`${book.PAGES[n].section} ${n} ${book.PAGES[n].title}`), String(n));
  // The contents lead to pages that exist, in order, and every section is reachable.
  const targets = [...book.pageHtml(1).matchAll(/data-page="(\d+)"/g)].map((match) => Number(match[1]));
  assert.deepEqual(targets, book.CONTENTS.map(([, page]) => page));
  assert.deepEqual(targets, [...targets].sort((a, b) => a - b));
  assert.equal(targets[0], 2);
  assert.equal(targets.at(-1), 24);
});

test('the numbers of the book come from the game', () => {
  const uah = (value) => `${value.toLocaleString('uk-UA')} ₴`.replace(/\s/g, ' ');
  for (const item of N.RAW) assert.ok(words(4).includes(`${N.RAW_NAMES[item]} ${uah(N.PRICES.raw[item])} за кг`), item);
  assert.match(words(5), /Пам’ять 60 — 40 150 .*Разом 600 460 430 290 Сировина на 5 деталей коштує приблизно 36 150 ₴/);
  for (const chip of N.CHIP_IDS) assert.ok(words(6).includes(`${N.CHIP_NAMES[chip]} · ${uah(N.PRICES.chips[chip])}`), chip);
  assert.match(words(8), /до \+50 %/);
  assert.match(words(11), /0 % від 3 до 6 годин 100 % від 12 до 24 годин/);
  assert.match(words(12), /0 % 1 хвилина 100 % 60 хвилин/);
  N.FULL_MINUTES.slice(1).forEach((time, i) => assert.ok(words(14).includes(`${i + 2} ${time} хв ${uah(N.PRICES.levels[i + 1])}`), String(i)));
  assert.match(words(17), /1 у ціні 300 000 ₴ 2 600 000 ₴ 500 000 ₴ 3 900 000 ₴ 800 000 ₴ .*поміщається 18 карт/);
  assert.match(words(18), /150 000 ₴.*36 г міді, 75 г пластику і 9 г кремнію.*Ремонт, хв 30 20 15 10 5 Переплавка, хв 10 7 5 3 2/);
  assert.match(words(19), /CRYP 30 45 15 22,5 Blue 60 90 30 45 Bitc 160 240 80 120 .*160 × 10 = 1 600 ₴/);
  assert.match(words(22), /до 100 000 немає понад 100 000 5 % із перевищення/);
  assert.match(words(23), /30 % цієї суми/);
  for (let n = 0; n < book.COUNT; n += 1) assert.doesNotMatch(book.pageHtml(n), /undefined|NaN|null/, String(n));
});

test('the book never tells the formula of the sliders', () => {
  assert.match(words(13), /Три секретні мають приховане правильне місце/);
  const all = Array.from({ length: book.COUNT }, (_, n) => words(n)).join(' ');
  assert.doesNotMatch(all, /формул/i);
});
