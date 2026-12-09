(function (root) {
  "use strict";
  /*
   * CRYP BANK transfers (browser). The server (bankTransfer) checks and moves everything; this file only shows the form,
   * the recipient's nickname, the 10 s countdown and the history. Phone: swipe to a card, then "Переказати" under the
   * cards. Computer: "Переказ коштів", then choose a card.
   */
  const LABELS = { uah: "₴", cryp: "CRYP", blue: "Blue" };
  const money = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 6 });
  const TITLES = { top: "Комісія поверх суми", deduct: "Комісія із суми переказу" };

  // Texts of the fee choice, from the server's quote.options as they are (the browser computes no sums).
  function feeOptionsView(options, currency) {
    const label = " " + LABELS[currency];
    return (options || []).map((option) => ({
      mode: option.mode,
      title: TITLES[option.mode] || option.mode,
      text: "Відправник сплачує " + money(option.debit) + label + ", отримувач " + money(option.receive) + label,
      disabled: !option.available,
      note: option.available ? "" : "Недоступно: на балансі бракує " + money(option.short) + label + "."
    }));
  }
  if (typeof module !== "undefined" && module.exports) module.exports = { feeOptionsView };

  const doc = root.document;
  const bank = root.CrypBank;
  if (!doc || !bank) return;
  const $ = (id) => doc.getElementById(id);

  let functions = null;
  let onState = null;
  let session = 0;
  let accounts = {};
  let selected = null; // currency of the open form
  let draft = null; // checked transfer waiting for "Підтвердити"; with a fee also { options, feeMode } (no default mode)
  let pending = null; // { id, currency, amount, deadline }
  let timer = null;
  let busy = false;

  const opId = () => "tr" + Date.now().toString(36) + Array.from(root.crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("").slice(0, 30);

  async function call(data) {
    const response = await functions.httpsCallable("bankTransfer")(data);
    if (response.data.state && onState) onState(response.data);
    return response.data;
  }

  function say(text) { $("transferMessage").textContent = text || ""; }

  function errorText(error) {
    const code = String((error && error.code) || "").replace("functions/", "");
    if (!code || code === "unavailable" || code === "deadline-exceeded" || code === "internal") return "Немає зв'язку із сервером. Спробуй ще раз.";
    return error.message;
  }

  // The card in the middle of the swipe row.
  function centredCurrency() {
    const list = $("bankCards");
    const middle = list.getBoundingClientRect().left + list.clientWidth / 2;
    let best = null;
    Array.from(list.children).forEach((card) => {
      const box = card.getBoundingClientRect();
      const distance = Math.abs(box.left + box.width / 2 - middle);
      if (!best || distance < best.distance) best = { distance, currency: card.dataset.currency };
    });
    return best && best.currency;
  }

  function show() {
    const centred = centredCurrency();
    const swipeButton = $("transferSwipeButton");
    swipeButton.hidden = !accounts[centred] || Boolean(selected) || Boolean(pending);
    $("transferSwipeLabel").textContent = "Переказати " + (LABELS[centred] || "");
    const opened = Object.keys(LABELS).filter((currency) => accounts[currency]);
    $("transferOpenButton").hidden = !opened.length || Boolean(selected) || Boolean(pending);
    $("transferForm").hidden = !selected || Boolean(draft) || Boolean(pending);
    $("transferConfirm").hidden = !draft || Boolean(pending);
    $("transferPending").hidden = !pending;
    $("transferSubmit").disabled = Boolean(draft && draft.options && !draft.feeMode);
    if (selected) $("transferTitle").textContent = "Переказ " + LABELS[selected];
    if (selected || pending) $("transferChoose").hidden = true;
  }

  function open(currency) {
    if (!accounts[currency] || pending) return;
    selected = currency;
    draft = null;
    $("transferForm").reset();
    say("");
    show();
  }

  function close() {
    selected = null;
    draft = null;
    show();
  }

  async function check(event) {
    event.preventDefault();
    if (busy || !functions) return;
    const input = {
      currency: selected,
      cardNumber: $("transferCard").value.replace(/\s+/g, ""),
      amount: Number($("transferAmount").value.replace(/\s+/g, "").replace(",", "."))
    };
    busy = true;
    say("Перевіряємо…");
    const mine = session;
    try {
      const quoted = await call({ action: "quote", ...input });
      if (mine !== session || input.currency !== selected) return;
      draft = { ...input, fee: quoted.fee, opId: opId(), options: quoted.options || null, feeMode: null, quoted };
      $("transferRecipient").textContent = quoted.nickname;
      $("transferSum").textContent = money(quoted.amount) + " " + LABELS[input.currency];
      $("transferFee").textContent = money(quoted.fee) + " " + LABELS[input.currency] + (quoted.fee > 0 ? " (5%)" : "");
      renderFeeModes();
      say("");
    } catch (error) {
      say(errorText(error));
    } finally {
      busy = false;
      show();
    }
  }

  // A server deployed before fee modes answered without debit: then it is the amount.
  const debitOf = (sums) => (Number.isFinite(sums.debit) ? sums.debit : sums.amount);

  // The confirmation sums. With a fee, "Спишеться" and "Отримає" stay empty until a mode is chosen.
  function renderFeeModes() {
    const label = " " + LABELS[draft.currency];
    const chosen = draft.options ? draft.options.find((option) => option.mode === draft.feeMode) : draft.quoted;
    $("transferDebit").textContent = chosen ? money(debitOf(chosen)) + label : "—";
    $("transferReceive").textContent = chosen ? money(chosen.receive) + label : "—";
    $("transferFeeModes").hidden = !draft.options;
    $("transferFeeList").replaceChildren(...feeOptionsView(draft.options, draft.currency).map((view) => {
      const row = doc.createElement("label");
      row.className = "deposit-term transfer-fee-mode" + (view.disabled ? " is-disabled" : "");
      const radio = doc.createElement("input");
      radio.type = "radio";
      radio.name = "transferFeeMode";
      radio.value = view.mode;
      radio.disabled = view.disabled;
      radio.checked = draft.feeMode === view.mode;
      radio.addEventListener("change", () => {
        if (!draft || view.disabled) return;
        draft.feeMode = view.mode;
        renderFeeModes();
        show();
      });
      const text = doc.createElement("span");
      text.textContent = view.title;
      const detail = doc.createElement("small");
      detail.textContent = view.text;
      text.append(detail);
      if (view.note) {
        const note = doc.createElement("small");
        note.className = "transfer-fee-short";
        note.textContent = view.note;
        text.append(note);
      }
      row.append(radio, text);
      return row;
    }));
  }

  function startCountdown(item) {
    pending = item;
    selected = null;
    draft = null;
    clearInterval(timer);
    const tick = () => {
      const left = Math.max(0, Math.ceil((pending.deadline - Date.now()) / 1000));
      $("transferCountdown").textContent = money(pending.amount) + " " + LABELS[pending.currency] + " — залишилось " + left + " с";
      $("transferCancel").disabled = busy || left === 0;
      if (left === 0 && !busy) finish("complete");
    };
    timer = setInterval(tick, 250);
    tick();
    show();
  }

  async function confirm() {
    if (busy || !draft) return;
    if (draft.options && !draft.feeMode) { say("Обери, як сплатити комісію."); return; }
    busy = true;
    say("");
    const mine = session;
    const { currency, cardNumber, amount, fee, opId: id, feeMode, options, quoted } = draft;
    const request = { currency, cardNumber, amount, fee, opId: id, ...(feeMode ? { feeMode } : {}) };
    const shown = debitOf(options ? options.find((option) => option.mode === feeMode) : quoted);
    try {
      const created = await call({ action: "create", ...request });
      if (mine !== session) return;
      busy = false;
      if (created.status === "pending") {
        startCountdown({ id: created.id, currency, amount: Number.isFinite(created.debit) ? created.debit : shown, deadline: Date.now() + Math.max(0, created.executeAt - created.serverNow) });
      } else {
        close();
      }
    } catch (error) {
      say(errorText(error));
      if (String(error.code).endsWith("aborted")) draft = null;
      // The answer was lost, but the server may have created the transfer (money already left): show its countdown.
      if (mine === session) loadHistory();
    } finally {
      busy = false;
      show();
    }
  }

  async function finish(action) {
    if (busy || !pending) return;
    busy = true;
    clearInterval(timer);
    const mine = session;
    try {
      const result = await call({ action, id: pending.id });
      if (mine !== session) return;
      say(result.status === "done" ? "Переказ виконано." : "Переказ скасовано, кошти повернуто.");
    } catch (error) {
      if (mine !== session) return;
      say(errorText(error) + " Незавершений переказ сервер виконає приблизно за хвилину.");
    } finally {
      busy = false;
    }
    pending = null;
    show();
    loadHistory();
  }

  // The bank's operation history: transfers, plus closed deposits from bank-deposit.js (setExtraHistory), newest first.
  let transferItems = [];
  let extraItems = [];
  function renderHistory(items) {
    if (items) transferItems = items;
    const all = transferItems.concat(extraItems).sort((a, b) => b.at - a.at);
    const list = $("transferHistory");
    list.replaceChildren(...all.map((item) => {
      const row = doc.createElement("li");
      const who = doc.createElement("span");
      who.textContent = item.title || ((item.outgoing ? "Кому: " : "Від: ") + item.nickname);
      const when = doc.createElement("small");
      when.textContent = new Date(item.at).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" });
      who.append(when);
      const sum = doc.createElement("strong");
      sum.className = item.outgoing ? "transfer-out" : "transfer-in";
      sum.textContent = (item.outgoing ? "−" : "+") + money(item.amount) + " " + LABELS[item.currency];
      row.append(who, sum);
      return row;
    }));
    $("transferHistoryEmpty").hidden = all.length > 0;
  }

  async function loadHistory() {
    if (!functions) return;
    const mine = session;
    try {
      const data = await call({ action: "history" });
      if (mine !== session) return;
      renderHistory(data.items);
      if (data.pending && !pending && !busy) {
        startCountdown({ ...data.pending, deadline: Date.now() + Math.max(0, data.pending.executeAt - data.serverNow) });
      }
    } catch (error) {
      console.warn("Історію переказів не завантажено:", error);
    }
  }

  function start(functionsClient, applyState) {
    stop();
    functions = functionsClient;
    onState = applyState;
  }

  function stop() {
    session += 1;
    clearInterval(timer);
    functions = null;
    accounts = {};
    selected = draft = pending = null;
    busy = false;
    say("");
    extraItems = [];
    renderHistory([]);
    show();
  }

  bank.subscribe((next) => {
    accounts = next;
    show();
  });
  // Phone: swiping to another card while the form is open switches the form to that card's currency
  // (owner's decision). The confirmation step and the countdown are not changed by a swipe.
  function followSwipe() {
    const centred = centredCurrency();
    if (selected && !draft && !pending && centred !== selected && accounts[centred]) {
      selected = centred;
      say("");
    }
    show();
  }
  $("bankCards").addEventListener("scroll", followSwipe, { passive: true });
  $("transferSwipeButton").addEventListener("click", () => open(centredCurrency()));
  $("transferOpenButton").addEventListener("click", () => {
    const choose = $("transferChoose");
    choose.hidden = !choose.hidden;
    choose.replaceChildren(...Object.keys(LABELS).filter((currency) => accounts[currency]).map((currency) => {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "secondary-button";
      button.textContent = "Картка " + LABELS[currency] + " •• " + accounts[currency].cardNumber.slice(-4);
      button.addEventListener("click", () => open(currency));
      return button;
    }));
  });
  $("transferForm").addEventListener("submit", check);
  $("transferFormClose").addEventListener("click", () => { say(""); close(); });
  $("transferBack").addEventListener("click", () => { draft = null; say(""); show(); });
  $("transferSubmit").addEventListener("click", confirm);
  $("transferCancel").addEventListener("click", () => finish("cancel"));
  $("transferNow").addEventListener("click", () => finish("complete"));
  doc.querySelector('.nav-button[data-page="bank"]').addEventListener("click", () => { show(); loadHistory(); setTimeout(show, 50); });

  root.CrypTransfers = {
    start, stop,
    setExtraHistory: (items) => { extraItems = Array.isArray(items) ? items : []; renderHistory(); }
  };
})(typeof self !== "undefined" ? self : this);
