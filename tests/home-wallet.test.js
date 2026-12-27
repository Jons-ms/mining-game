'use strict';
/* The home screen shows the new balance look ("Гаманець") by default; the old cards come back with a switch. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('both looks are on the page, the old cards hidden at first', () => {
  const html = read('index.html');
  assert.match(html, /<section class="wallet" id="walletView" aria-label="Гаманець">/);
  assert.match(html, /<section class="stats" id="statsClassic" aria-label="Статистика" hidden>/);
  // The old element ids stay, so everything that fills the old cards keeps working.
  for (const id of ['cashValue', 'crypValue', 'rateValue', 'blueValue', 'bitcValue', 'priceValue', 'bluePriceValue', 'bitcPriceValue']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  // Bitc is shown only when the server offers it, like in the old look.
  assert.match(html, /class="wallet-row wallet-bitc bitc-only" hidden/);
});

test('the settings page has the switch for the old look', () => {
  const html = read('index.html');
  const page = html.slice(html.indexOf('id="page-info"'), html.indexOf('id="page-info"') + 6000);
  assert.match(page, /id="homeSettings"/);
  assert.match(page, /<input type="checkbox" role="switch" id="homeClassicSwitch">/);
});

test('the old look shows only when this device stored "classic" for this account', () => {
  const js = read('game.js');
  assert.match(js, /const HOME_VIEW_KEY = "crypHomeView:";/);
  assert.match(js, /getItem\(HOME_VIEW_KEY \+ currentUserUID\) === "classic"/);
  assert.match(js, /catch \(error\) \{ return false; \}/);
  assert.match(js, /\$\("statsClassic"\)\.hidden = !classic;/);
  assert.match(js, /\$\("walletView"\)\.hidden = classic;/);
  assert.match(js, /currentUserUID = user\.uid;\s+renderHomeView\(\);/);
});

test('the wallet is filled together with the old cards and counts coins at the current rate', () => {
  const js = read('game.js');
  assert.match(js, /els\.price\.textContent = [^\n]+\n\s+renderWallet\(availableSlots\);/);
  const fn = js.slice(js.indexOf('function renderWallet('), js.indexOf('function renderPodiumMessage('));
  assert.match(fn, /marketReady \? state\.cryp \* marketState\.price : 0/);
  assert.match(fn, /blueMarketReady \? state\.blue \* blueMarketState\.price : 0/);
  assert.match(fn, /bitcMarketReady \? state\.bitc \* bitcMarketState\.price : 0/);
  assert.match(fn, /set\("walletTotal", money\(state\.cash \+ cryptoWorth\)\)/);
});
