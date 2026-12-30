"use strict";
/*
 * Казна гри (treasury/main): куди потрапляє кожна гривня (і кожна монета), яка ВИХОДИТЬ з гри.
 * Чисті функції, без Firebase; сторона Firestore — lib/treasury-store.js.
 *
 * Навіщо: у грі гроші весь час народжуються (майнінг, продаж карт назад, нарахування адміна) і зникають
 * (комісії, світло, штрафи, покупки в Магазині). Куди саме вони зникали, ніде не було видно. Казна — це один
 * документ-лічильник: скільки всього вийшло з гри, за якими статтями й скільки разів. Вона нічого не повертає
 * в гру й нічим не керує: її бачать лише адміністратори в консолі (admin.html), гравцеві вона не доступна
 * (firestore.rules закриває документ повністю).
 *
 * Як це працює в коді: кожна дія, яка забирає гроші, кладе суму в «раковину» (sink) — звичайний обʼєкт у памʼяті,
 * який живе рівно одну транзакцію. Наприкінці транзакції lib/treasury-store.js перетворює його на один запис
 * з FieldValue.increment(...), тож казна не потребує жодного читання й додає рівно один запис на дію.
 * Раковину ЗАВЖДИ створюють усередині транзакції: Firestore може повторити транзакцію, і лічильники подвоїлися б.
 */

// Статті казни. `group` лише для консолі: світло, комісії, штрафи, покупки.
const SOURCES = {
  light: { label: "Електроенергія ферми", group: "light" },
  labLight: { label: "Світло лабораторії", group: "light" },
  transferFee: { label: "Комісія переказів Банку", group: "fee" },
  topUpFee: { label: "Комісія поповнення Сховища", group: "fee" },
  auctionFee: { label: "Комісія Аукціону", group: "fee" },
  coinRestFee: { label: "Комісія за залишок резерву монети", group: "fee" },
  debtFee: { label: "Штраф за борг за світло", group: "penalty" },
  bitcMarket: { label: "Купівля Bitc на Ринку монет", group: "shop" },
  shop: { label: "Магазин ферми", group: "shop" },
  labShop: { label: "Закупівлі лабораторії", group: "shop" },
  cardNumber: { label: "Власний номер картки", group: "shop" },
  cardOpen: { label: "Відкриття банківських карток", group: "shop" }
};
const GROUPS = {
  light: { label: "Електроенергія" },
  fee: { label: "Комісії" },
  penalty: { label: "Штрафи" },
  shop: { label: "Покупки в грі" }
};
// Валюти, які казна рахує окремо. Монети гравців (coin:...) сюди не йдуть: їхня комісія згоряє в самій партії.
const CURRENCIES = ["uah", "cryp", "blue", "bitc"];
const DIGITS = { uah: 2, cryp: 6, blue: 6, bitc: 6 };

const SOURCE_IDS = Object.keys(SOURCES);
const isSource = (id) => Object.prototype.hasOwnProperty.call(SOURCES, id);
const isCurrency = (id) => CURRENCIES.includes(id);
const round = (value, digits) => {
  const factor = Math.pow(10, digits);
  return Math.round((value + Number.EPSILON) * factor) / factor;
};
const amountOf = (value, currency) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? round(number, DIGITS[currency]) : 0;
};

// Нова раковина однієї транзакції: { items: { <стаття>: { <валюта>: сума, n: скільки разів } }, last }.
const newSink = () => ({ items: {}, last: null });

/*
 * Записати в раковину те, що вийшло з гри. Нуль, відʼємне число й невідома стаття просто нічого не роблять:
 * казна ніколи не має ламати дію гравця через власну помилку обліку.
 */
function add(sink, source, currency, value) {
  if (!sink || !isSource(source) || !isCurrency(currency)) return sink;
  const amount = amountOf(value, currency);
  if (amount <= 0) return sink;
  const item = sink.items[source] || (sink.items[source] = { n: 0 });
  item[currency] = round((item[currency] || 0) + amount, DIGITS[currency]);
  item.n += 1;
  sink.last = { source, currency, amount };
  return sink;
}
// Те саме для гривень: майже всі статті — гривневі.
const uah = (sink, source, value) => add(sink, source, "uah", value);
const isEmpty = (sink) => !sink || Object.keys(sink.items).length === 0;

// Скільки всього (по валютах) у цій раковині: для тестів і для відповіді гравцеві/адміну.
function sumOf(sink) {
  const totals = {};
  if (sink) {
    Object.values(sink.items).forEach((item) => {
      CURRENCIES.forEach((currency) => {
        if (item[currency] > 0) totals[currency] = round((totals[currency] || 0) + item[currency], DIGITS[currency]);
      });
    });
  }
  return totals;
}

// ---- Документ казни ----

function normalize(stored) {
  const data = stored && typeof stored === "object" ? stored : {};
  const source = data.sources && typeof data.sources === "object" ? data.sources : {};
  const totals = {};
  const sources = {};
  SOURCE_IDS.forEach((id) => {
    const item = source[id] && typeof source[id] === "object" ? source[id] : {};
    const one = { n: Math.max(0, Math.floor(Number(item.n)) || 0) };
    CURRENCIES.forEach((currency) => {
      const value = amountOf(item[currency], currency);
      one[currency] = value;
      if (value > 0) totals[currency] = round((totals[currency] || 0) + value, DIGITS[currency]);
    });
    sources[id] = one;
  });
  CURRENCIES.forEach((currency) => { if (!(totals[currency] > 0)) totals[currency] = 0; });
  const last = data.last && typeof data.last === "object" ? data.last : null;
  return {
    totals,
    sources,
    operations: SOURCE_IDS.reduce((sum, id) => sum + sources[id].n, 0),
    last: last && isSource(last.source) && isCurrency(last.currency)
      ? { at: Math.max(0, Math.floor(Number(last.at)) || 0), source: last.source, currency: last.currency, amount: amountOf(last.amount, last.currency) }
      : null,
    updatedAt: Math.max(0, Math.floor(Number(data.updatedAt)) || 0)
  };
}

/*
 * Казна для консолі: підсумки, рядки по статтях (найбільша зверху) і підсумки по групах.
 * `capital`: скільки грошей зараз у гравців (гривневий капітал з lib/admin.js), щоб консоль показала,
 * яку частину від грошей у грі казна вже забрала. Без нього — null.
 */
function publicTreasury(stored, { capital = null } = {}) {
  const value = normalize(stored);
  const rows = SOURCE_IDS
    .map((id) => ({ id, label: SOURCES[id].label, group: SOURCES[id].group, ...value.sources[id] }))
    .filter((row) => row.n > 0 || CURRENCIES.some((currency) => row[currency] > 0))
    .sort((a, b) => b.uah - a.uah || b.n - a.n);
  const groups = Object.keys(GROUPS).map((id) => ({
    id,
    label: GROUPS[id].label,
    uah: round(rows.filter((row) => row.group === id).reduce((sum, row) => sum + row.uah, 0), 2),
    n: rows.filter((row) => row.group === id).reduce((sum, row) => sum + row.n, 0)
  })).filter((group) => group.n > 0 || group.uah > 0);
  const inGame = capital === null ? null : round(Math.max(0, Number(capital) || 0), 2);
  return {
    totals: value.totals,
    operations: value.operations,
    rows,
    groups,
    last: value.last,
    updatedAt: value.updatedAt,
    ...(inGame === null ? {} : { inGame, share: inGame + value.totals.uah > 0 ? round(100 * value.totals.uah / (inGame + value.totals.uah), 1) : 0 })
  };
}

module.exports = {
  SOURCES, SOURCE_IDS, GROUPS, CURRENCIES, DIGITS, COLLECTION: "treasury", DOC: "main",
  newSink, add, uah, isEmpty, sumOf, normalize, publicTreasury, isSource, isCurrency
};
