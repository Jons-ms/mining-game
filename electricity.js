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
   */
  const PRICE = 10; // UAH per kWh
  const DEBT_CAP = 50000; // UAH
  const EXCHANGE_FEE_RATE = 0.2; // while there is debt
  const HOUR_MS = 3600000;

  const roundCash = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

  // The state of the account at `nowMs`. A bill past its due time counts as debt even before the server's next answer.
  function summary(electricity, nowMs) {
    const e = electricity || {};
    let debt = Number(e.debt) || 0;
    let unpaid = 0;
    const bills = (Array.isArray(e.bills) ? e.bills : []).map((bill) => {
      const rest = roundCash(bill.amount - (bill.paid || 0));
      let status = bill.status;
      if (status === "unpaid" && bill.dueAt <= nowMs) {
        status = "debt";
        debt += rest;
      } else if (status === "unpaid") {
        unpaid += rest;
      }
      return { ...bill, status, rest };
    }).reverse(); // newest first
    debt = roundCash(debt);
    const meterKwh = (Number(e.meterKwMs) || 0) / HOUR_MS;
    return {
      debt,
      unpaid: roundCash(unpaid),
      owed: roundCash(debt + unpaid),
      stopped: debt >= DEBT_CAP,
      autoPay: e.autoPay === true,
      meterKwh,
      meterAmount: roundCash(meterKwh * PRICE),
      nextBillAt: Math.floor(nowMs / HOUR_MS) * HOUR_MS + HOUR_MS, // bills follow clock hours (Kyiv is a whole-hour zone)
      bills
    };
  }

  // Kyiv time, like the server's hours. ("Europe/Kiev" is the name every browser knows.)
  const clock = (ms) => new Date(ms).toLocaleTimeString("uk-UA", { timeZone: "Europe/Kiev", hour: "2-digit", minute: "2-digit" });
  const day = (ms) => new Date(ms).toLocaleDateString("uk-UA", { timeZone: "Europe/Kiev", day: "2-digit", month: "2-digit" });
  const uah = (value) => Number(value).toLocaleString("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₴";
  const kwh = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 2 }) + " кВт·год";

  function billStatus(bill) {
    if (bill.status === "paid") return "Сплачено";
    if (bill.status === "debt") return "Прострочений, перейшов у борг";
    const part = bill.paid > 0 ? "залишок " + uah(bill.rest) + ", " : "";
    return "Не сплачено: " + part + "до " + clock(bill.dueAt);
  }

  // Draws the "Електроенергія" button and box of the bank page. The box stays closed until the player opens it with
  // the button (view.open). Returns a function (view) => void that skips unchanged content.
  // The money is billed once an hour, so the box shows when the next bill comes, not a counter growing every second.
  function createPanel(doc) {
    const $ = (id) => doc.getElementById(id);
    let billsKey = null;
    return function render(view) {
      const shown = view.visible && view.open;
      const toPay = view.bills.filter((bill) => bill.status === "unpaid").length + (view.debt > 0 ? 1 : 0);
      ["electricitySwipeButton", "electricityOpenButton"].forEach((id) => {
        $(id).hidden = !view.visible;
        $(id).setAttribute("aria-expanded", String(shown));
      });
      ["electricitySwipeBadge", "electricityOpenBadge"].forEach((id) => {
        $(id).hidden = toPay === 0;
        $(id).textContent = toPay ? (view.debt > 0 ? "!" : String(toPay)) : "";
      });
      $("electricityBox").hidden = !shown;
      if (!shown) return;
      $("electricityNext").textContent = "о " + clock(view.nextBillAt);
      $("electricityPower").textContent = view.powerKw > 0
        ? view.powerKw + " кВт · " + uah(view.powerKw * PRICE) + " за годину"
        : "0 кВт";
      $("electricityUnpaid").textContent = uah(view.unpaid);
      $("electricityDebt").textContent = uah(view.debt) + " з " + uah(DEBT_CAP);
      const warning = $("electricityWarning");
      warning.hidden = view.debt <= 0;
      warning.textContent = view.debt <= 0 ? "" : (view.stopped ? "Борг досяг межі: відеокарти Blue не майнять. " : "")
        + "Поки є борг: біржа утримує 20% з продажу, комісія переказу — 25%.";
      $("electricityAutoPay").checked = view.autoPay;
      $("electricityPayButton").disabled = view.owed <= 0;
      $("electricityPayAll").disabled = view.owed <= 0;
      $("electricityPayAll").textContent = view.owed > 0 ? "Сплатити все: " + uah(view.owed) : "Сплатити все";
      const key = JSON.stringify(view.bills.map((bill) => [bill.id, bill.status, bill.paid]));
      if (key === billsKey) return;
      billsKey = key;
      $("electricityBillsEmpty").hidden = view.bills.length > 0;
      $("electricityBills").replaceChildren(...view.bills.map((bill) => {
        const row = doc.createElement("li");
        const info = doc.createElement("span");
        info.textContent = day(bill.hour) + ", " + clock(bill.hour) + "–" + clock(bill.hour + HOUR_MS) + " · " + kwh(bill.kwh);
        const status = doc.createElement("small");
        status.textContent = billStatus(bill);
        info.append(status);
        const sum = doc.createElement("strong");
        sum.textContent = uah(bill.amount);
        row.append(info, sum);
        return row;
      }));
    };
  }

  return { PRICE, DEBT_CAP, EXCHANGE_FEE_RATE, HOUR_MS, summary, billStatus, createPanel };
});
