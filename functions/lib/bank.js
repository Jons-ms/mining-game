"use strict";
/*
 * CRYP BANK card numbers. The server gives the first one; the player may later pay for a number of their own
 * (lib/card-number-service.js), so any 16 digits can be a card: only the registry cardNumbers says which ones are.
 */
const crypto = require("node:crypto");

const CURRENCIES = { uah: "9001", cryp: "9002", blue: "9003", bitc: "9004" };
// The cards of the vault, the bank of the laboratory (lib/lab-service.js gives them out). The players' own coins go on from
// 3005: every coin has four digits of its own (lib/lab-coins.js, code).
const LAB_CURRENCIES = { uah: "3001", cryp: "3002", blue: "3003", bitc: "3004" };

// A new player has only the UAH card. The CRYP, Blue and Bitc cards are bought: the price is taken from the player's own
// balance in that currency, in the same transaction that opens the account (openBankAccount).
const CARD_PRICES = {
  cryp: { balanceKey: "cryp", amount: 10000 },
  blue: { balanceKey: "blue", amount: 1000 },
  bitc: { balanceKey: "bitc", amount: 20 } // these 20 Bitc leave the game (S -= 20 in market/bitc)
};

// The player's own number: the first four digits stay, every other digit that changes costs this much.
const DIGIT_PRICE = 50000; // UAH
const changedDigits = (from, to) => [...to].filter((digit, index) => digit !== from[index]).length;

// The last digit of a number given by the server. Nothing checks it since players choose numbers of their own.
function luhnCheckDigit(payload) {
  let sum = 0;
  for (let index = 0; index < payload.length; index += 1) {
    let digit = Number(payload[payload.length - 1 - index]);
    if (index % 2 === 0) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return String((10 - (sum % 10)) % 10);
}

function isValidCardNumber(value) {
  return typeof value === "string" && /^[0-9]{16}$/.test(value);
}

// randomDigit(): integer 0-9; defaults to a cryptographic generator.
function generateCardNumber(currency, randomDigit = () => crypto.randomInt(10), prefixes = CURRENCIES) {
  const prefix = prefixes[currency];
  if (!prefix) return null;
  let payload = prefix;
  while (payload.length < 15) payload += String(randomDigit());
  return payload + luhnCheckDigit(payload);
}

const generateLabCardNumber = (currency, randomDigit) => generateCardNumber(currency, randomDigit, LAB_CURRENCIES);
const generateCoinCardNumber = (code, randomDigit) => generateCardNumber("coin", randomDigit, { coin: code });

const accountId = (uid, currency) => uid + "_" + currency;

module.exports = { CURRENCIES, LAB_CURRENCIES, CARD_PRICES, DIGIT_PRICE, changedDigits, luhnCheckDigit, isValidCardNumber, generateCardNumber, generateLabCardNumber, generateCoinCardNumber, accountId };
