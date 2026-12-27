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

test('the settings page lets the player pick one of four looks', () => {
  const html = read('index.html');
  const page = html.slice(html.indexOf('id="page-info"'), html.indexOf('id="page-info"') + 8000);
  assert.match(page, /id="homeSettings"/);
  for (const look of ['tabs', 'top', 'big', 'classic']) {
    assert.match(page, new RegExp('<input type="radio" name="homeLook" value="' + look + '">'));
  }
});

test('the look is stored on this device per account; anything unknown means the bottom panel', () => {
  const js = read('game.js');
  assert.match(js, /const HOME_VIEW_KEY = "crypHomeView:";/);
  assert.match(js, /const HOME_LOOKS = \["tabs", "top", "big", "classic"\];/);
  assert.match(js, /return HOME_LOOKS\.includes\(stored\) \? stored : "tabs";/);
  assert.match(js, /catch \(error\) \{ return "tabs"; \}/);
  // The old look shows the old cards and the old menu buttons together.
  assert.match(js, /\$\("statsClassic"\)\.hidden = look !== "classic";/);
  assert.match(js, /\$\("walletView"\)\.hidden = look === "classic";/);
  assert.match(js, /\$\("gameApp"\)\.setAttribute\("data-nav", look\);/);
  assert.match(js, /currentUserUID = user\.uid;\s+renderHomeView\(\);/);
});

test('the menu keeps every section, the old order in the old look, and leaves the laboratory banner alone', () => {
  const html = read('index.html');
  const nav = html.slice(html.indexOf('<nav class="page-nav"'), html.indexOf('</nav>'));
  for (const page of ['farm', 'exchange', 'shop', 'bank', 'podium', 'info']) assert.match(nav, new RegExp('data-page="' + page + '"'));
  assert.match(nav, /id="adminLink" href="admin\.html" hidden/);
  assert.match(nav, /id="navMore" aria-expanded="false" aria-controls="navExtras"/);
  assert.ok(!/labBanner/.test(nav));
  const css = read('style.css');
  assert.match(css, /\.app\[data-nav="classic"\] \.nav-button\[data-page="podium"\] \{ order: 4; \}/);
  assert.match(css, /\.page-nav \[hidden\] \{ display: none !important; \}/);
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

test('in the new looks the wallet and the lab banner show on the farm only; the farm sits in the middle of the bottom panel', () => {
  const js = read('game.js');
  assert.match(js, /currentPageName = pageName;\s+\$\("gameApp"\)\.setAttribute\("data-page", pageName\);/);
  assert.match(read('index.html'), /id="gameApp" data-nav="tabs" data-side="bottom" data-page="farm" hidden/);
  const css = read('style.css');
  assert.match(css, /\.app:not\(\[data-nav="classic"\]\):not\(\[data-page="farm"\]\) #walletView,\s*\.app:not\(\[data-nav="classic"\]\):not\(\[data-page="farm"\]\) #labBanner \{ display: none !important; \}/);
  assert.match(css, /\.app\[data-nav="tabs"\] \.nav-button\[data-page="farm"\] \{ order: 3; \}/);
});

test('bottom panel: Магазин before Біржа, the farm button looks like the others, the panel hides on scroll down', () => {
  const css = read('style.css');
  assert.match(css, /\.nav-button\[data-page="shop"\] \{ order: 1; \}/);
  assert.match(css, /\.nav-button\[data-page="exchange"\] \{ order: 2; \}/);
  assert.ok(!/data-page="farm"\] \.nav-icon/.test(css), 'no special round icon for the farm button');
  assert.match(css, /\.page-nav\.nav-hidden \{ transform: translateY\(100%\); \}/);
  const js = read('game.js');
  assert.match(js, /classList\.add\("nav-hidden"\)/);
  assert.match(js, /classList\.remove\("nav-hidden"\)/);
});

test('wallet: the two small blocks sit apart on a computer; the menu can stand on the left or the right', () => {
  const html = read('index.html');
  assert.match(html, /<div class="wallet-left">\s*<div class="wallet-hero">[\s\S]*?<\/div>\s*<div class="wallet-split">/);
  assert.match(html, /id="gameApp" data-nav="tabs" data-side="bottom" data-page="farm" hidden/);
  for (const side of ['bottom', 'left', 'right']) assert.match(html, new RegExp('<input type="radio" name="navSide" value="' + side + '">'));
  assert.match(html, /id="sideSettings"/);
  const js = read('game.js');
  assert.match(js, /const NAV_SIDE_KEY = "crypNavSide:";/);
  assert.match(js, /return NAV_SIDES\.includes\(stored\) \? stored : "bottom";/);
  assert.match(js, /\$\("gameApp"\)\.setAttribute\("data-side", side\);/);
  const css = read('style.css');
  assert.match(css, /@media \(min-width: 761px\) \{\s+\.wallet \{ align-items: stretch; \}\s+\.wallet-left \{ padding: 0; border: 0; background: none;/);
  assert.match(css, /\.app\[data-nav="tabs"\]\[data-side="left"\] \.page-nav \{ left:/);
  assert.match(css, /\.app\[data-nav="tabs"\]\[data-side="right"\] \.page-nav \{ right:/);
});
