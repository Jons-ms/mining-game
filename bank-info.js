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

    // The totals of the last 7 days: [{ currency, in, out, net, rows: [{ kind, text, side, amount }], daily: [{ day, in, out }] oldest first }]; `empty`: nothing was recorded.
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
        const daily = days.map((day) => {
          const slot = (record && record.days[day] && record.days[day][currency]) || {};
          const sum = (side) => round(Object.keys(slot).reduce((all, kind) => (KINDS[kind] && KINDS[kind].side === side ? all + slot[kind] : all), 0), 6);
          return { day, in: sum("in"), out: sum("out") };
        }).reverse();
        return { currency, in: incoming, out: outgoing, net: round(incoming - outgoing, 6), rows, daily };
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

  const WEEKDAYS = ["нд", "пн", "вт", "ср", "чт", "пт", "сб"];
  const weekday = (day) => WEEKDAYS[new Date(day + "T12:00:00Z").getUTCDay()];
  const shortDate = (day) => day.split("-").reverse().slice(0, 2).join(".");
  const money = (currency, value) => number(currency, value) + " " + LABEL[currency];

  // The coin badge with the name of the currency and a line under it.
  function heading(make, currency, title, note) {
    const box = make("div", "info-coin-head");
    const coin = make("span", "info-coin", currency === "uah" ? "₴" : undefined);
    if (currency !== "uah") coin.append(make("span", "coin-sign coin-sign-" + currency));
    coin.setAttribute("aria-hidden", "true");
    const text = make("div");
    text.append(make("strong", "", title), make("small", "", note));
    box.append(coin, text);
    return box;
  }

  function hero(make, label, value, note) {
    const box = make("section", "info-hero");
    box.append(make("span", "info-hero-label", label), make("strong", "info-hero-value", value), make("p", "info-sub", note));
    return box;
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
      const spent = !(item.left > 0);
      const card = make("section", "info-row info-limit");
      card.dataset.currency = currency;
      const head = make("div", "info-limit-head");
      // Rounded down: 100 % is shown only when nothing is left.
      const percent = spent ? 100 : Math.min(99, Math.floor(share * 100));
      head.append(heading(make, currency, "Картка " + LABEL[currency], "Денний ліміт"),
        make("span", "info-chip" + (spent ? " is-minus" : ""), spent ? "Вичерпано" : percent + " %"));
      const left = make("div", "info-left");
      left.append(make("small", "", "Можна ще переказати"), make("strong", "", money(currency, item.left)));
      const bar = make("div", "info-bar");
      const fill = make("div", share >= 1 ? "is-full" : "");
      fill.style.width = Math.round(share * 100) + "%";
      bar.append(fill);
      bar.setAttribute("aria-hidden", "true");
      const sum = make("div", "info-ends");
      sum.append(make("span", "", "Переказано " + number(currency, item.used)), make("span", "", "з " + money(currency, item.limit)));
      const rule = make("p", "info-rule", item.hard
        ? "Більше за ліміт переказати не можна."
        : (spent ? "Далі діє комісія 5 %." : "Усе понад ліміт — з комісією 5 %."));
      card.append(head, left, bar, sum, rule);
      cards.push(card);
    });
    if (!cards.length) cards.push(make("p", "info-empty", "Немає відкритих карток."));
    container.replaceChildren(hero(make, "Ліміти оновляться", "через " + duration(msToKyivMidnight(nowMs)), "Щодня о 00:00 за київським часом."), ...cards);
  }

  // Seven days of one currency: what came in grows up from the line, what went out grows down. A tap on a day shows its numbers.
  function dayChart(make, entry) {
    const { currency, daily } = entry;
    const box = make("div", "info-chart");
    const top = Math.max(...daily.map((day) => Math.max(day.in, day.out)));
    const height = (value) => (value > 0 ? Math.max(4, Math.round((value / top) * 100)) : 0) + "%";
    const plot = make("div", "info-days");
    const readout = make("p", "info-readout");
    readout.setAttribute("aria-live", "polite");
    const buttons = [];
    const describe = (day) => shortDate(day.day) + ": +" + number(currency, day.in) + " / −" + number(currency, day.out) + " " + LABEL[currency];
    const select = (index) => {
      buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
      readout.textContent = describe(daily[index]);
    };
    daily.forEach((day, index) => {
      const button = make("button", "info-day");
      button.type = "button";
      button.title = describe(day);
      button.setAttribute("aria-label", describe(day));
      const up = make("span", "info-up"), down = make("span", "info-down");
      const upBar = make("i"), downBar = make("i");
      upBar.style.height = height(day.in);
      downBar.style.height = height(day.out);
      up.append(upBar);
      down.append(downBar);
      button.append(up, down, make("small", "", weekday(day.day)));
      button.addEventListener("click", () => select(index));
      buttons.push(button);
      plot.append(button);
    });
    select(daily.length - 1);
    box.append(plot, readout);
    return box;
  }

  function renderStats(container, summary, doc) {
    const make = maker(doc);
    const first = summary.days[summary.days.length - 1];
    const nodes = [hero(make, "Останні 7 днів", shortDate(first) + " — " + shortDate(summary.days[0]), "Облік ведеться лише на цьому пристрої.")];
    if (summary.empty) nodes.push(make("p", "info-empty", "Поки що порожньо: облік почався на цьому пристрої після оновлення, старих даних тут немає."));
    summary.currencies.filter((entry) => entry.rows.length).forEach((entry) => {
      const { currency } = entry;
      const card = make("section", "info-row info-stat");
      card.dataset.currency = currency;
      const head = make("div", "info-limit-head");
      const sign = entry.net > 0 ? "+" : entry.net < 0 ? "−" : "";
      head.append(heading(make, currency, NAME[currency], "За тиждень"),
        make("span", "info-chip" + (entry.net > 0 ? " is-plus" : entry.net < 0 ? " is-minus" : ""), sign + money(currency, Math.abs(entry.net))));
      const totals = make("div", "info-totals");
      const incoming = make("div", "is-in"), outgoing = make("div", "is-out");
      incoming.append(make("small", "", "Надійшло"), make("strong", "", money(currency, entry.in)));
      outgoing.append(make("small", "", "Витрачено"), make("strong", "", money(currency, entry.out)));
      totals.append(incoming, outgoing);
      const list = make("ul", "info-rows");
      entry.rows.forEach((row) => {
        const item = make("li", row.side === "in" ? "is-in" : "is-out");
        item.append(make("span", "", row.text), make("strong", "", (row.side === "in" ? "+" : "−") + number(currency, row.amount)));
        list.append(item);
      });
      card.append(head, totals, dayChart(make, entry), list);
      nodes.push(card);
    });
    // Currencies without a single record share one line instead of a card of zeros each.
    const idle = summary.currencies.filter((entry) => !entry.rows.length).map((entry) => NAME[entry.currency]);
    if (idle.length && !summary.empty) nodes.push(make("p", "info-empty", "Без руху за тиждень: " + idle.join(", ") + "."));
    container.replaceChildren(...nodes);
  }

  return { CURRENCIES, KINDS, DAYS, kyivDay, windowDays, msToKyivMidnight, createStats, renderLimits, renderStats, number };
});
