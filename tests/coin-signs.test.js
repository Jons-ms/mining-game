"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("each currency has its own sign, used in the wallet, the shop and the bank", () => {
  const css = read("style.css"), html = read("index.html"), game = read("game.js");
  for (const currency of ["cryp", "blue", "bitc"]) {
    const url = css.match(new RegExp(`\\.coin-sign-${currency} \\{ --sign: url\\("([^"?]+)\\?v=`));
    assert.ok(url, currency + " has a style");
    assert.match(read(url[1]), /^<svg /);
    assert.ok(html.includes(`<span class="coin-sign coin-sign-${currency}"></span>`), currency + " in the wallet");
    assert.ok(game.includes(`shopShelf("shelf-${currency}", "${currency}"`), currency + " in the shop");
  }
  assert.ok(!/₿/.test(html + game + read("bank-info.js")), "the real bitcoin letter is no longer used");
});
