"use strict";
/*
 * Draws the pictures of the card skins: node docs/card-skins/render.js [skin id ...]   (all of them without ids)
 * Writes assets/skins/<id>.webp (1020 x 643, the card) and <id>-s.webp (360 x 227, the list of skins). Needs playwright.
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const OUT = path.join(__dirname, "..", "..", "assets", "skins");
const DRAWINGS = { // skin id -> the name of its drawing in scenes*.js
  banknote: "bill", dawn: "car", liberty: "torch", zone: "zone", gasmask: "mask", team: "team", flight: "flight", web: "web",
  storm: "storm", kyiv: "kyiv", maidan: "square", voxel: "cubeland", carpathians: "karpat", fox: "fox",
  blackhole: "blackhole", dragon: "dragon", neon: "neon", gate: "gate", lava: "lava", aurora: "aurora", jelly: "jelly",
  crystal: "crystal", mercury: "mercury"
};

(async () => {
  const ids = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(DRAWINGS);
  const unknown = ids.filter((id) => !DRAWINGS[id]);
  if (unknown.length) throw new Error("Unknown skin: " + unknown.join(", "));
  const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  page.setDefaultTimeout(0);
  await page.goto("file://" + path.join(__dirname, "art.html"));
  for (const id of ids) {
    const [full, small] = await page.evaluate(async (name) => {
      const picture = new Image();
      picture.src = await window.make(name);
      await picture.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 360;
      canvas.height = 227;
      const context = canvas.getContext("2d");
      context.imageSmoothingQuality = "high";
      context.drawImage(picture, 0, 0, 360, 227);
      return [picture.src, canvas.toDataURL("image/webp", 0.8)];
    }, DRAWINGS[id]);
    for (const [file, data] of [[id + ".webp", full], [id + "-s.webp", small]]) {
      const bytes = Buffer.from(data.split(",")[1], "base64");
      fs.writeFileSync(path.join(OUT, file), bytes);
      console.log(file, bytes.length);
    }
  }
  await browser.close();
})().catch((error) => { console.error(error.message); process.exit(1); });
