(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypBankInfo = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /*
   * CRYP BANK: the "Ліміти" and "Статистика" screens (browser only).
   *
   * Limits: the server counts what the player sent today (functions/lib/transfer-service.js, action "limits"); this file only
   * shows it for every open card of the ordinary bank.
   *
   * Statistics: kept ONLY on the player's device (localStorage, one record per player), for the last 7 days (today and the 6 before,
   * Kyiv days). The record starts when the feature first runs on the device: nothing from before is added. It counts what this
   * device saw: mining while the game is open (the 60 s of background mining are not in it), sales on the exchange, purchases,
   * money put into electricity, and the transfers the bank history showed. It never changes a balance and never goes to the server.
   */

  const CURRENCIES = ["uah", "cryp", "blue", "bitc"];
  const LABEL = { uah: "₴", cryp: "CRYP", blue: "Blue", bitc: "Bitc" };
  const NAME = { uah: "Гривня", cryp: "CRYP", blue: "Blue", bitc: "Bitc" };
  const DIGITS = { uah: 2, cryp: 3, blue: 4, bitc: 4 };
  const DAYS = 7;
  const STORAGE_PREFIX = "cryp-stats-v1-";

  // What each kind of record means, per side. "in" adds to "Надійшло", "out" to "Витрачено".
  const KINDS = {
    mined: { side: "in", text: "Намайнено" },
    received: { side: "in", text: "Отримано переказами" },
    proceeds: { side: "in", text: "Від продажу на біржі" },
    cardSale: { side: "in", text: "Від продажу карт" },
    sold: { side: "out", text: "Продано на біржі" },
    sent: { side: "out", text: "Переказано" },
    shop: { side: "out", text: "Покупки в магазині" },
    light: { side: "out", text: "На електроенергію" }
  };
  const KIND_ORDER = ["mined", "received", "proceeds", "cardSale", "sold", "sent", "shop", "light"];

  const kyivDay = (ms) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "Europe/Kiev", year: "numeric", month: "2-digit", day: "2-digit" });

  // Days left until 00:00 Kyiv (when the daily limits start again), in ms.
  function msToKyivMidnight(nowMs) {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Kiev", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(new Date(nowMs));
    const at = (type) => Number((parts.find((part) => part.type === type) || { value: 0 }).value);
    return 86400000 - ((at("hour") % 24) * 3600 + at("minute") * 60 + at("second")) * 1000; // some engines write midnight as 24
  }

  // The seven day keys of the window, newest first. Steps of 23 h can repeat a day (kept once) but never skip one, also when the clocks change.
  function windowDays(nowMs) {
    const keys = [];
    for (let i = 0; keys.length < DAYS && i < 20; i += 1) {
      const day = kyivDay(nowMs - i * 23 * 3600000);
      if (!keys.includes(day)) keys.push(day);
    }
    return keys;
  }

  const round = (value, digits) => Math.round((value + Number.EPSILON) * 10 ** digits) / 10 ** digits;

  function number(currency, value) {
    return Number(value).toLocaleString("uk-UA", { minimumFractionDigits: 0, maximumFractionDigits: DIGITS[currency] });
  }

  function emptyRecord(nowMs) {
    return { since: nowMs, days: {}, seen: {} };
  }

  // The statistics of one player on this device. `storage` has getItem/setItem (localStorage); without it nothing is kept.
  function createStats(options = {}) {
    const storage = options.storage || null;
    const clock = options.now || Date.now;
    let key = null;
    let record = null;
    let saveTimer = null;

    function load(nowMs) {
      try {
        const parsed = JSON.parse(storage.getItem(key));
        if (parsed && typeof parsed === "object" && Number.isFinite(parsed.since) && parsed.days && typeof parsed.days === "object") {
          return { since: parsed.since, days: parsed.days, seen: parsed.seen && typeof parsed.seen === "object" ? parsed.seen : {} };
        }
      } catch (error) { /* a missing or broken record starts a new one */ }
      return emptyRecord(nowMs);
    }

    function prune(nowMs) {
      const keep = new Set(windowDays(nowMs));
      Object.keys(record.days).forEach((day) => { if (!keep.has(day)) delete record.days[day]; });
      const oldest = nowMs - (DAYS + 1) * 86400000;
      Object.keys(record.seen).forEach((id) => { if (record.seen[id] < oldest) delete record.seen[id]; });
    }

    function save() {
      if (!storage || !key) return;
      clearTimeout(saveTimer);
      saveTimer = null;
      try { storage.setItem(key, JSON.stringify(record)); } catch (error) { /* a full or blocked storage: the numbers stay in memory */ }
    }

    // Mining is recorded every few seconds; the record is written at most once a second.
    function saveSoon() {
      if (!storage || saveTimer) return;
      saveTimer = setTimeout(save, 1000);
    }

    function start(uid) {
      stop();
      if (!uid) return;
      key = STORAGE_PREFIX + uid;
      record = storage ? load(clock()) : emptyRecord(clock());
      prune(clock());
      save();
    }

    function stop() {
      if (record && saveTimer) save();
      clearTimeout(saveTimer);
      saveTimer = null;
      key = record = null;
    }

    // kind: a key of KINDS; amount > 0 in units of the currency.
    function add(kind, currency, amount, atMs = clock()) {
      if (!record || !KINDS[kind] || !CURRENCIES.includes(currency)) return false;
      const value = Number(amount);
      if (!Number.isFinite(value) || value <= 0) return false;
      const day = kyivDay(atMs);
      const slot = ((record.days[day] = record.days[day] || {})[currency] = record.days[day][currency] || {});
      slot[kind] = round((slot[kind] || 0) + value, 6);
      saveSoon();
      return true;
    }

    // The bank history (bank-transfer.js): every item is counted once, and only if it happened after the record began.
    function noteTransfers(items) {
      if (!record || !Array.isArray(items)) return;
      let changed = false;
      items.forEach((item) => {
        if (!item || item.own || !CURRENCIES.includes(item.currency) || !(Number(item.at) >= record.since)) return;
        const id = [item.at, item.currency, item.amount, item.outgoing ? "o" : "i"].join("|");
        if (record.seen[id]) return;
        record.seen[id] = Number(item.at);
        add(item.outgoing ? "sent" : "received", item.currency, item.amount, Number(item.at));
        changed = true;
      });
      if (changed) { prune(clock()); saveSoon(); }
    }

    // The totals of the last 7 days: [{ currency, in, out, net, rows: [{ kind, text, side, amount }] }]; `empty`: nothing was recorded.
    function summary(nowMs = clock()) {
      const days = windowDays(nowMs);
      const result = CURRENCIES.map((currency) => {
        const sums = {};
        days.forEach((day) => {
          const slot = record && record.days[day] && record.days[day][currency];
          if (slot) Object.keys(slot).forEach((kind) => { if (KINDS[kind]) sums[kind] = (sums[kind] || 0) + slot[kind]; });
        });
        const rows = KIND_ORDER.filter((kind) => sums[kind] > 0).map((kind) => ({ kind, text: KINDS[kind].text, side: KINDS[kind].side, amount: sums[kind] }));
        const total = (side) => round(rows.filter((row) => row.side === side).reduce((all, row) => all + row.amount, 0), 6);
        const incoming = total("in");
        const outgoing = total("out");
        return { currency, in: incoming, out: outgoing, net: round(incoming - outgoing, 6), rows };
      });
      return { since: record ? record.since : nowMs, days: windowDays(nowMs), currencies: result, empty: result.every((entry) => entry.rows.length === 0) };
    }

    return { start, stop, add, noteTransfers, summary, flush: save, active: () => Boolean(record) };
  }

  // ---- screens ----

  function maker(doc) {
    return (tag, className, text) => {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
  }

  function duration(ms) {
    const minutes = Math.max(1, Math.ceil(ms / 60000));
    const hours = Math.floor(minutes / 60);
    return hours > 0 ? hours + " год " + String(minutes % 60).padStart(2, "0") + " хв" : minutes + " хв";
  }

  // `data`: the server's answer { items: [{ currency, limit, used, left, hard }] }; `open`: currencies with an open card.
  function renderLimits(container, data, open, nowMs, doc) {
    const make = maker(doc);
    const byCurrency = {};
    ((data && data.items) || []).forEach((item) => { byCurrency[item.currency] = item; });
    const cards = [];
    CURRENCIES.filter((currency) => open.includes(currency) && byCurrency[currency]).forEach((currency) => {
      const item = byCurrency[currency];
      const share = item.limit > 0 ? Math.min(1, item.used / item.limit) : 0;
      const card = make("section", "info-row info-limit");
      card.dataset.currency = currency;
      const head = make("div", "info-limit-head");
      head.append(make("strong", "", "Картка " + LABEL[currency]), make("span", "info-chip", item.left > 0 ? "Залишилось " + number(currency, item.left) + " " + LABEL[currency] : "Ліміт вичерпано"));
      const bar = make("div", "info-bar");
      const fill = make("div", share >= 1 ? "is-full" : "");
      fill.style.width = Math.round(share * 100) + "%";
      bar.append(fill);
      bar.setAttribute("aria-hidden", "true");
      const sum = make("p", "info-sub", "Сьогодні переказано " + number(currency, item.used) + " з " + number(currency, item.limit) + " " + LABEL[currency] + ".");
      const rule = make("p", "info-sub", item.hard
        ? "Більше за ліміт переказати не можна."
        : (item.left > 0 ? "Усе понад ліміт — з комісією 5 %." : "Далі діє комісія 5 %."));
      card.append(head, bar, sum, rule);
      cards.push(card);
    });
    const reset = make("p", "small-note", "Ліміти оновляться о 00:00 за київським часом, через " + duration(msToKyivMidnight(nowMs)) + ".");
    if (!cards.length) cards.push(make("p", "small-note", "Немає відкритих карток."));
    container.replaceChildren(...cards, reset);
  }

  function renderStats(container, summary, doc) {
    const make = maker(doc);
    const first = summary.days[summary.days.length - 1];
    const nodes = [make("p", "small-note", "Останні 7 днів (з " + first.split("-").reverse().slice(0, 2).join(".") + "). Дані лічать цей пристрій і ніде більше не зберігаються.")];
    if (summary.empty) nodes.push(make("p", "small-note", "Поки що порожньо: облік почався на цьому пристрої після оновлення, старих даних тут немає."));
    summary.currencies.forEach((entry) => {
      const card = make("section", "info-row info-stat");
      card.dataset.currency = entry.currency;
      const head = make("div", "info-limit-head");
      head.append(make("strong", "", NAME[entry.currency]));
      const net = make("span", "info-chip" + (entry.net > 0 ? " is-plus" : entry.net < 0 ? " is-minus" : ""), (entry.net > 0 ? "+" : entry.net < 0 ? "−" : "") + number(entry.currency, Math.abs(entry.net)) + " " + LABEL[entry.currency]);
      head.append(net);
      const totals = make("div", "info-totals");
      const incoming = make("div"), outgoing = make("div");
      incoming.append(make("small", "", "Надійшло"), make("strong", "transfer-in", number(entry.currency, entry.in) + " " + LABEL[entry.currency]));
      outgoing.append(make("small", "", "Витрачено"), make("strong", "transfer-out", number(entry.currency, entry.out) + " " + LABEL[entry.currency]));
      totals.append(incoming, outgoing);
      card.append(head, totals);
      if (entry.rows.length) {
        const list = make("ul", "info-rows");
        entry.rows.forEach((row) => {
          const item = make("li");
          item.append(make("span", "", row.text), make("strong", row.side === "in" ? "transfer-in" : "transfer-out", (row.side === "in" ? "+" : "−") + number(entry.currency, row.amount)));
          list.append(item);
        });
        card.append(list);
      }
      nodes.push(card);
    });
    container.replaceChildren(...nodes);
  }

  return { CURRENCIES, KINDS, DAYS, kyivDay, windowDays, msToKyivMidnight, createStats, renderLimits, renderStats, number };
});
