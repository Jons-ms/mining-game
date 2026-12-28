(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypElectricity = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /*
   * Electricity (browser): what the player sees. The server counts the kWh, issues the bills and takes the money
   * (functions/lib/engine.js); this file only reads players/{uid}.electricity as the server returned it.
   * The numbers mirror the server and are checked against it in tests/electricity.test.js.
   *
   * The screen (design "concept E", project doc ELECTRICITY_SYSTEM_DRAFT.md, rules 19-27) shows one electricity balance:
   * prepaid money minus everything owed. Green (+) = prepaid, red (−) = still to pay. "Сплатити" pays what is owed,
   * "Поповнити" tops the balance up with any amount (it pays the debt and the bills first). Both go through a
   * confirmation step in a bottom sheet.
   */
  const PRICE = 10; // UAH per kWh
  const DEBT_CAP = 50000; // UAH
  const EXCHANGE_FEE_RATE = 0.2; // while there is debt
  const HOUR_MS = 3600000;
  const MIN_TOP_UP = 0.01; // UAH; there is no maximum

  const roundCash = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

  // Kyiv time, like the server's hours. ("Europe/Kiev" is the name every browser knows.)
  const clock = (ms) => new Date(ms).toLocaleTimeString("uk-UA", { timeZone: "Europe/Kiev", hour: "2-digit", minute: "2-digit" });
  const day = (ms) => new Date(ms).toLocaleDateString("uk-UA", { timeZone: "Europe/Kiev", day: "2-digit", month: "2-digit" });
  const uah = (value) => Number(value).toLocaleString("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₴";
  const signed = (value) => (value > 0 ? "+" : value < 0 ? "−" : "") + uah(Math.abs(value));
  const kwh = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 2 }) + " кВт·год";

  // Start of the current day in Kyiv (Kyiv is a whole number of hours from UTC).
  function kyivMidnight(nowMs) {
    const hour = Number(new Date(nowMs).toLocaleString("en-GB", { timeZone: "Europe/Kiev", hour: "2-digit", hour12: false })) % 24;
    return Math.floor(nowMs / HOUR_MS) * HOUR_MS - hour * HOUR_MS;
  }

  // The state of the account at `nowMs`. A bill past its due time counts as debt even before the server's next answer.
  function summary(electricity, nowMs) {
    const e = electricity || {};
    let debt = Number(e.debt) || 0;
    let unpaid = 0;
    let firstDue = null;
    const bills = (Array.isArray(e.bills) ? e.bills : []).map((bill) => {
      const rest = roundCash(bill.amount - (bill.paid || 0));
      let status = bill.status;
      if (status === "unpaid" && bill.dueAt <= nowMs) {
        status = "debt";
        debt += rest;
      } else if (status === "unpaid") {
        unpaid += rest;
        if (firstDue === null || bill.dueAt < firstDue) firstDue = bill.dueAt;
      }
      return { ...bill, status, rest };
    }).reverse(); // newest first
    debt = roundCash(debt);
    const owed = roundCash(debt + unpaid);
    const prepaid = roundCash(Number(e.prepaid) || 0);
    const meterKwh = (Number(e.meterKwMs) || 0) / HOUR_MS;
    const midnight = kyivMidnight(nowMs);
    const todayKwh = bills.reduce((sum, bill) => sum + (bill.hour >= midnight ? Number(bill.kwh) || 0 : 0), 0) + meterKwh;
    return {
      debt,
      unpaid: roundCash(unpaid),
      owed,
      prepaid,
      balance: roundCash(prepaid - owed),
      firstDue,
      stopped: debt >= DEBT_CAP,
      autoPay: e.autoPay === true,
      meterKwh,
      meterAmount: roundCash(meterKwh * PRICE),
      todayKwh,
      nextBillAt: Math.floor(nowMs / HOUR_MS) * HOUR_MS + HOUR_MS, // bills follow clock hours
      nowMs,
      bills
    };
  }

  // What a top-up of `amount` UAH would do. Returns { ok, message, after }.
  function checkTopUp(amount, view, cash) {
    if (!Number.isFinite(amount) || amount < MIN_TOP_UP) return { ok: false, message: "Мінімальна сума: 0,01 ₴", after: view.balance };
    if (Math.abs(roundCash(amount) - amount) > 1e-9) return { ok: false, message: "Не більше 2 знаків після коми", after: view.balance };
    if (amount > cash + 1e-9) return { ok: false, message: "На ₴-картці недостатньо коштів", after: view.balance };
    const after = roundCash(view.balance + amount);
    if (after < 0) return { ok: true, message: "Баланс стане " + signed(after) + " — решту ще треба сплатити", after };
    return { ok: true, message: "Баланс стане " + signed(after), after };
  }

  function billStatus(bill) {
    if (bill.status === "paid") return "Сплачено";
    if (bill.status === "debt") return bill.paid > 0 ? "Частково сплачено, решта — борг" : "Перейшов у борг";
    const part = bill.paid > 0 ? "залишок " + uah(bill.rest) + ", " : "";
    return "Не сплачено: " + part + "до " + clock(bill.dueAt);
  }

  // The balance card: colour, chip, text and the progress bar.
  function balanceCard(view, powerKw) {
    const hourly = powerKw * PRICE;
    if (view.debt > 0) {
      return {
        tone: "debt", chip: "Борг",
        sub: "Борг " + uah(view.debt) + (view.unpaid > 0 ? " + рахунок " + uah(view.unpaid) : "") + ". Поповнення спершу гасить борг.",
        barLeft: "Межа боргу " + uah(DEBT_CAP), barRight: Math.min(100, Math.round(view.debt / DEBT_CAP * 100)) + "%",
        bar: Math.min(100, view.debt / DEBT_CAP * 100)
      };
    }
    if (view.owed > 0) {
      const left = Math.max(0, (view.firstDue || view.nowMs) - view.nowMs);
      const bill = view.bills.find((item) => item.status === "unpaid");
      return {
        tone: "owes", chip: "Треба сплатити",
        sub: bill ? "Рахунок " + clock(bill.hour) + "–" + clock(bill.hour + HOUR_MS) + " (" + kwh(bill.kwh) + ") не покрито балансом." : "",
        barLeft: "Сплатити до " + clock(view.firstDue || view.nowMs), barRight: "ще " + Math.ceil(left / 60000) + " хв",
        bar: Math.min(100, left / HOUR_MS * 100)
      };
    }
    if (view.prepaid > 0) {
      if (hourly <= 0) {
        return { tone: "plus", chip: "Передоплата", sub: "Зараз карти не споживають електроенергію — баланс не витрачається.", barLeft: "Споживання", barRight: "0 кВт", bar: 100 };
      }
      const hours = view.prepaid / hourly;
      const h = Math.floor(hours);
      const m = Math.floor((hours - h) * 60);
      return {
        tone: "plus", chip: "Передоплата",
        sub: "Рахунок о " + clock(view.nextBillAt) + " спишеться з балансу автоматично.",
        barLeft: "Вистачить приблизно на", barRight: (h > 0 ? h + " год " : "") + m + " хв",
        bar: Math.min(100, hours / 6 * 100)
      };
    }
    const elapsed = view.nowMs - (view.nextBillAt - HOUR_MS);
    return {
      tone: "zero", chip: "Усе сплачено",
      sub: "Наступний рахунок о " + clock(view.nextBillAt) + ".",
      barLeft: "До наступного рахунку", barRight: Math.ceil((HOUR_MS - elapsed) / 60000) + " хв",
      bar: Math.min(100, elapsed / HOUR_MS * 100)
    };
  }

  function createElement(doc, tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /*
   * Draws the electricity screen. view: summary() plus
   *   visible (the player has the system; otherwise the buttons are dark), open (screen shown), powerKw, cards [{ label, count, kw, free }], cash,
   *   sheet { step: null|"topup"|"confirm"|"done", kind: "pay"|"topup", amount, last, input (number) }.
   * Returns a function (view) => void.
   */
  function createPanel(doc) {
    const $ = (id) => doc.getElementById(id);
    let billsKey = null;
    let cardsKey = null;
    return function render(view) {
      const shown = view.visible && view.open;
      const toPay = view.bills.filter((bill) => bill.status === "unpaid").length + (view.debt > 0 ? 1 : 0);
      ["electricitySwipeButton", "electricityOpenButton"].forEach((id) => {
        $(id).classList.toggle("is-idle", !view.visible); // dark: nothing uses electricity yet
        $(id).setAttribute("aria-expanded", String(shown));
      });
      ["electricitySwipeBadge", "electricityOpenBadge"].forEach((id) => {
        $(id).hidden = toPay === 0;
        $(id).textContent = toPay ? (view.debt > 0 ? "!" : String(toPay)) : "";
      });
      $("electricityScreen").hidden = !shown;
      if (!shown) return;

      const card = balanceCard(view, view.powerKw);
      $("electricityCard").dataset.tone = card.tone;
      $("electricityChip").textContent = card.chip;
      $("electricityBalance").textContent = signed(view.balance);
      $("electricitySub").textContent = card.sub;
      $("electricityBarLeft").textContent = card.barLeft;
      $("electricityBarRight").textContent = card.barRight;
      $("electricityBarFill").style.width = card.bar.toFixed(1) + "%";
      const warning = $("electricityWarning");
      warning.hidden = view.debt <= 0;
      warning.textContent = view.debt <= 0 ? "" : (view.stopped ? "Борг досяг межі: відеокарти Blue і Bitc не майнять. " : "")
        + "Поки є борг: біржа утримує 20% з продажу, комісія переказу — 25%. Після погашення зникають одразу.";
      const owes = view.owed > 0;
      $("electricityPayButton").hidden = !owes;
      const topUp = $("electricityTopUpButton");
      topUp.textContent = owes ? "Поповнити" : "Поповнити баланс";
      topUp.className = owes ? "secondary-button" : "primary-button";

      $("electricityAutoPay").checked = view.autoPay;
      $("electricityAutoPay").setAttribute("aria-checked", String(view.autoPay));
      $("electricityAutoHint").textContent = view.autoPay
        ? "Якщо балансу не вистачить, решта спишеться з ₴-картки, а чого не вистачить і там — стане боргом."
        : (view.prepaid > 0
          ? "Якщо балансу не вистачить, решта рахунку одразу стане боргом."
          : "Рахунок треба сплатити протягом години, інакше він стане боргом.");

      $("electricityPowerNow").textContent = view.powerKw + " кВт";
      $("electricityPowerCost").textContent = "≈ " + uah(view.powerKw * PRICE) + " за годину";
      $("electricityToday").textContent = Number(view.todayKwh).toLocaleString("uk-UA", { maximumFractionDigits: 1 });
      $("electricityTodayCost").textContent = uah(view.todayKwh * PRICE) + " за сьогодні";

      const nextCardsKey = JSON.stringify([view.cards, view.stopped]);
      if (nextCardsKey !== cardsKey) {
        cardsKey = nextCardsKey;
        $("electricityCardsEmpty").hidden = view.cards.length > 0;
        $("electricityCards").replaceChildren(...view.cards.map((item) => {
          const row = createElement(doc, "li", item.free ? "is-free" : "");
          row.append(createElement(doc, "span", "electricity-dot"));
          row.append(createElement(doc, "span", "electricity-card-name", item.label + " × " + item.count));
          row.append(createElement(doc, "small", "", item.free ? "безкоштовно" : (view.stopped ? "зупинено" : item.kw + " кВт × " + item.count)));
          row.append(createElement(doc, "strong", "", (item.free || view.stopped ? 0 : item.kw * item.count) + " кВт"));
          return row;
        }));
      }

      const key = JSON.stringify(view.bills.map((bill) => [bill.id, bill.status, bill.paid]));
      if (key !== billsKey) {
        billsKey = key;
        $("electricityBillsEmpty").hidden = view.bills.length > 0;
        $("electricityBills").replaceChildren(...view.bills.map((bill) => {
          const row = doc.createElement("li");
          const info = doc.createElement("span");
          info.textContent = day(bill.hour) + ", " + clock(bill.hour) + "–" + clock(bill.hour + HOUR_MS) + " · " + kwh(bill.kwh);
          info.append(createElement(doc, "small", "", billStatus(bill)));
          row.append(info, createElement(doc, "strong", "", uah(bill.amount)));
          return row;
        }));
      }

      // Bottom sheet: top-up amount, confirmation, done.
      const sheet = view.sheet || {};
      $("electricitySheet").hidden = !sheet.step;
      $("electricityStepTopUp").hidden = sheet.step !== "topup";
      $("electricityStepConfirm").hidden = sheet.step !== "confirm";
      $("electricityStepDone").hidden = sheet.step !== "done";
      if (sheet.step === "topup") {
        $("electricityQuick").hidden = !owes;
        $("electricityQuick").textContent = (view.debt > 0 ? "Погасити все: " : "Сплатити рахунок: ") + uah(view.owed);
        const check = checkTopUp(sheet.input, view, view.cash);
        const empty = !Number.isFinite(sheet.input);
        $("electricityTopUpNote").textContent = empty ? "Будь-яка сума від 0,01 ₴. Повернути гроші на картку не можна." : check.message;
        $("electricityTopUpNote").classList.toggle("is-error", !empty && !check.ok);
        $("electricityTopUpNext").disabled = !check.ok;
      }
      if (sheet.step === "confirm") {
        const pay = sheet.kind === "pay";
        const after = roundCash(view.balance + sheet.amount);
        $("electricityConfirmTitle").textContent = pay ? "Підтвердіть оплату" : "Підтвердіть поповнення";
        $("electricityConfirmCard").textContent = "₴-картка · " + uah(view.cash);
        $("electricityConfirmSum").textContent = uah(sheet.amount);
        $("electricityConfirmNow").textContent = signed(view.balance);
        $("electricityConfirmNow").dataset.tone = view.balance < 0 ? "minus" : (view.balance > 0 ? "plus" : "");
        $("electricityConfirmAfter").textContent = signed(after);
        $("electricityConfirmAfter").dataset.tone = after < 0 ? "minus" : (after > 0 ? "plus" : "");
        $("electricityConfirmNote").textContent = pay
          ? (sheet.amount < view.owed ? "На ₴-картці не вистачає на всю суму: решта лишиться до сплати." : "")
          : "Гроші з балансу електроенергії не повертаються на ₴-картку і не рахуються в капіталі на Подіумі.";
        $("electricityConfirmButton").textContent = (pay ? "Сплатити " : "Поповнити на ") + uah(sheet.amount);
        $("electricityConfirmButton").disabled = !(sheet.amount >= MIN_TOP_UP);
      }
      if (sheet.step === "done") {
        $("electricityDoneTitle").textContent = (sheet.kind === "pay" ? "Сплачено " : "Поповнено на ") + uah(sheet.last);
        $("electricityDoneBalance").textContent = signed(view.balance);
        $("electricityDoneBalance").dataset.tone = view.balance < 0 ? "minus" : (view.balance > 0 ? "plus" : "");
      }
    };
  }

  return { PRICE, DEBT_CAP, EXCHANGE_FEE_RATE, HOUR_MS, MIN_TOP_UP, summary, checkTopUp, balanceCard, billStatus, signed, uah, createPanel };
});
