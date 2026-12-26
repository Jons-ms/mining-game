"use strict";
/*
 * Skins of the CRYP BANK cards (owner's rules): a skin changes only how a card looks. The player buys it once, for UAH,
 * and it stays theirs; it stands on one card at a time, and moving it or taking it off is free.
 *
 * Kept in the player's save: `cardSkins: { owned: [skin ids], on: { currency: skin id } }`. The browser shows the same
 * list from card-skins.js (a test compares the two), but the price is always taken from here.
 * A skin that players may have bought must stay in this list: normalize() drops the ids it does not know. `retired: true`
 * takes a skin off sale: nobody can buy it, those who have it go on using it.
 */
const { CURRENCIES } = require("./bank.js");

const PRICE = 60000; // UAH
const SKINS = [
  { id: "blackhole", name: "Чорна діра", price: PRICE },
  { id: "dragon", name: "Дракон", price: PRICE },
  { id: "neon", name: "Неон", price: PRICE },
  { id: "gate", name: "Брама", price: PRICE },
  { id: "lava", name: "Лава", price: PRICE },
  { id: "aurora", name: "Сяйво", price: PRICE },
  { id: "jelly", name: "Медуза", price: PRICE },
  { id: "crystal", name: "Аметист", price: PRICE },
  { id: "mercury", name: "Ртуть", price: PRICE },
  { id: "banknote", name: "Купюра CRYP", price: PRICE },
  { id: "dawn", name: "Світанок", price: PRICE },
  { id: "liberty", name: "Свобода", price: PRICE },
  { id: "zone", name: "Зона", price: PRICE },
  { id: "gasmask", name: "Протигаз", price: PRICE },
  { id: "flight", name: "Політ", price: PRICE },
  { id: "web", name: "Павутина", price: PRICE },
  { id: "storm", name: "Гроза", price: PRICE },
  { id: "kyiv", name: "Київ", price: PRICE },
  { id: "carpathians", name: "Карпати", price: PRICE },
  // not sold any more; those who bought one keep it
  { id: "team", name: "Команда", price: PRICE, retired: true },
  { id: "maidan", name: "Майдан", price: PRICE, retired: true },
  { id: "voxel", name: "Кубосвіт", price: PRICE, retired: true },
  { id: "fox", name: "Лис", price: PRICE, retired: true }
];

const skinById = (id) => SKINS.find((skin) => skin.id === id) || null;
const isCard = (currency) => typeof currency === "string" && Object.prototype.hasOwnProperty.call(CURRENCIES, currency);

function normalize(source) {
  const saved = source && typeof source === "object" ? source : {};
  const owned = SKINS.map((skin) => skin.id).filter((id) => Array.isArray(saved.owned) && saved.owned.includes(id));
  const on = {};
  for (const currency of Object.keys(CURRENCIES)) {
    const id = saved.on && typeof saved.on === "object" ? saved.on[currency] : null;
    if (owned.includes(id) && !Object.values(on).includes(id)) on[currency] = id;
  }
  return { owned, on };
}

// Puts an owned skin on a card (it leaves the card it stood on), or takes the skin off that card (`id` null).
function put(skins, currency, id) {
  const on = {};
  for (const card of Object.keys(CURRENCIES)) {
    const next = card === currency ? id : skins.on[card];
    if (next && (card === currency || next !== id)) on[card] = next;
  }
  return { owned: skins.owned, on };
}

module.exports = { SKINS, skinById, isCard, normalize, put };
