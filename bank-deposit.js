(function (root) {
  "use strict";
  /*
   * CRYP BANK deposits (browser). The server (bankDeposit) checks and moves everything; this file shows the form, the
   * rules screen («Підписую» only after the whole text was scrolled; nothing about the signature is stored), the
   * player's deposits with «Зняти достроково» / «Забрати», the badges with matured deposits and the closed deposits in
   * the bank's operation history. The rates here are only for the preview: the server fixes the real ones.
   * Phone: swipe to a card, then «Депозит» under the cards. Computer: «Депозит» next to «Переказ коштів».
   */
  const doc = root.document;
  const bank = root.CrypBank;
  if (!doc || !bank) return;
  const $ = (id) => doc.getElementById(id);

  const CURRENCIES = {
    uah: { label: "₴", digits: 2, balanceKey: "cash" },
    cryp: { label: "CRYP", digits: 6, balanceKey: "cryp" },
    blue: { label: "Blue", digits: 6, balanceKey: "blue" }
  };
  const TERMS = [
    { id: "d1", days: 1, label: "1 день", rates: { uah: 0.008, cryp: 0.005, blue: 0.006 } },
    { id: "d4", days: 4, label: "4 дні", rates: { uah: 0.032, cryp: 0.02, blue: 0.025 } },
    { id: "w1", days: 7, label: "1 тиждень", rates: { uah: 0.065, cryp: 0.04, blue: 0.05 } },
    { id: "m1", days: 30, label: "1 місяць", rates: { uah: 0.35, cryp: 0.22, blue: 0.3 } }
  ];
  const DAY_MS = 86400000;
  const LIMIT = 8;

  let functions = null;
  let onState = null;
  let session = 0;
  let accounts = {};
  let others = {}; // open cards of the currencies without deposits (Bitc): there the button is dark and only explains itself
  let offset = 0; // server clock - local clock
  let data = { items: [], history: [], activeCount: 0, limit: LIMIT };
  let form = null; // { currency, term } while the form is open
  let draft = null; // checked deposit waiting for the rules screen
  let withdrawing = null; // deposit waiting for the early-withdrawal confirmation
  let listing = null; // «Наявні депозити» is open: { currency } of the form it was opened from
  let busy = false;
  let badgeTimer = null;

  const round = (value, digits) => Math.round((value + Number.EPSILON) * Math.pow(10, digits)) / Math.pow(10, digits);
  const floor = (value, digits) => Math.floor(value * Math.pow(10, digits) + 1e-7) / Math.pow(10, digits);
  const money = (value, currency) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: CURRENCIES[currency].digits }) + " " + CURRENCIES[currency].label;
  const percent = (rate) => (rate * 100).toLocaleString("uk-UA", { maximumFractionDigits: 1 }) + "%";
  const when = (ms) => new Date(ms).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" });
  const now = () => Date.now() + offset;
  const termOf = (id) => TERMS.find((term) => term.id === id) || null;
  const opId = () => "dp" + Date.now().toString(36) + Array.from(root.crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("").slice(0, 30);
  const balanceOf = (currency) => Number((bank.balances ? bank.balances() : {})[CURRENCIES[currency].balanceKey]) || 0;
  const make = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function say(text) { $("depositMessage").textContent = text || ""; }

  function errorText(error) {
    const code = String((error && error.code) || "").replace("functions/", "");
    if (!code || code === "unavailable" || code === "deadline-exceeded" || code === "internal") return "Немає зв'язку із сервером. Спробуй ще раз.";
    return error.message;
  }

  async function call(request) {
    const response = await functions.httpsCallable("bankDeposit")(request);
    const result = response.data;
    if (Number.isFinite(result.serverNow)) offset = result.serverNow - Date.now();
    if (Array.isArray(result.items)) data = result;
    if (result.state && onState) onState(result);
    return result;
  }

  let toastTimer = null;
  function toast(text) {
    const node = $("toast");
    node.textContent = text;
    node.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove("show"), 2600);
  }

  // ---- what is shown ----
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
    const opened = Object.keys(CURRENCIES).filter((currency) => accounts[currency]);
    const busyScreen = Boolean(form || draft || withdrawing || listing);
    const centred = centredCurrency();
    const idle = Boolean(others[centred]);
    $("depositSwipeButton").hidden = !functions || !(accounts[centred] || idle) || busyScreen;
    $("depositSwipeButton").classList.toggle("is-idle", idle);
    $("depositOpenButton").hidden = !functions || !opened.length || busyScreen;
    $("depositForm").hidden = !form || Boolean(draft);
    $("depositRules").hidden = !draft;
    $("depositWithdraw").hidden = !withdrawing;
    $("depositListBox").hidden = !functions || !listing;
  }

  function renderBadge() {
    const matured = data.items.filter((item) => item.maturesAt <= now()).length;
    bank.setBadge("deposits", matured);
    // The way to «Забрати»: the menu "Банк" -> «Депозит» -> «Наявні депозити». Each step shows the same number.
    ["depositSwipeBadge", "depositOpenBadge", "depositListBadge"].forEach((id) => {
      $(id).hidden = matured === 0;
      $(id).textContent = matured ? String(matured) : "";
      $(id).setAttribute("aria-label", "Завершених депозитів: " + matured);
    });
  }

  function renderList() {
    const items = data.items.slice().sort((a, b) => a.maturesAt - b.maturesAt);
    $("depositListCount").textContent = "Активних: " + items.length + " з " + (data.limit || LIMIT);
    $("depositListEmpty").hidden = items.length > 0;
    $("depositList").replaceChildren(...items.map((item) => {
      const matured = item.maturesAt <= now();
      const row = make("li", matured ? "deposit-item deposit-matured" : "deposit-item");
      const info = make("div", "deposit-info");
      info.append(
        make("strong", "", money(item.amount, item.currency)),
        make("small", "", percent(item.rate) + " · " + ((termOf(item.term) || {}).label || item.days + " дн.") + " · до " + when(item.maturesAt)),
        make("small", "", "Відсотки: " + money(item.interest, item.currency) + " · на кінці: " + money(item.payout, item.currency))
      );
      const action = make("div", "deposit-item-action");
      if (matured) {
        const button = make("button", "primary-button", "Забрати");
        button.type = "button";
        button.disabled = busy;
        button.addEventListener("click", () => claim(item));
        action.append(make("span", "deposit-done", "Депозит завершено"), button);
      } else {
        const button = make("button", "secondary-button", "Зняти достроково");
        button.type = "button";
        button.disabled = busy;
        button.addEventListener("click", () => askWithdraw(item));
        action.append(button);
      }
      row.append(info, action);
      return row;
    }));
    renderBadge();
    // Closed deposits go to the bank's operation history (owner's decision): credited money, newest first.
    if (root.CrypTransfers && root.CrypTransfers.setExtraHistory) {
      root.CrypTransfers.setExtraHistory((data.history || []).map((entry) => ({
        title: entry.kind === "claimed" ? "Депозит завершено" : "Депозит знято достроково",
        outgoing: false, currency: entry.currency, amount: entry.paid, at: entry.at
      })));
    }
  }

  // ---- form ----
  function amountValue() {
    return Number($("depositAmount").value.replace(/\s+/g, "").replace(",", "."));
  }

  function preview() {
    if (!form) return null;
    const term = termOf(form.term);
    const amount = amountValue();
    const { digits } = CURRENCIES[form.currency];
    const valid = Number.isFinite(amount) && amount >= 0.01;
    const interest = valid ? round(amount * term.rates[form.currency], digits) : 0;
    return { currency: form.currency, term, amount, valid, interest, payout: valid ? round(amount + interest, digits) : 0, endsAt: now() + term.days * DAY_MS };
  }

  function renderForm() {
    if (!form) return;
    $("depositCurrencies").replaceChildren(...Object.keys(CURRENCIES).map((currency) => {
      const button = make("button", currency === form.currency ? "deposit-chip active" : "deposit-chip", CURRENCIES[currency].label);
      button.type = "button";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(currency === form.currency));
      button.disabled = !accounts[currency];
      if (!accounts[currency]) button.title = "Спершу відкрий рахунок " + CURRENCIES[currency].label;
      button.addEventListener("click", () => { form.currency = currency; say(""); renderForm(); });
      return button;
    }));
    $("depositAvailable").textContent = money(balanceOf(form.currency), form.currency);
    const legend = $("depositTerms").querySelector("legend");
    $("depositTerms").replaceChildren(legend, ...TERMS.map((term) => {
      const label = make("label", "deposit-term");
      const input = make("input");
      input.type = "radio";
      input.name = "depositTerm";
      input.value = term.id;
      input.checked = term.id === form.term;
      input.addEventListener("change", () => { form.term = term.id; renderForm(); });
      label.append(input, make("span", "", term.label), make("strong", "", percent(term.rates[form.currency])));
      return label;
    }));
    const quote = preview();
    $("depositEnds").textContent = when(quote.endsAt);
    $("depositInterest").textContent = quote.valid ? money(quote.interest, form.currency) : "—";
    $("depositPayout").textContent = quote.valid ? money(quote.payout, form.currency) : "—";
    $("depositCount").textContent = "Активних: " + data.items.length + " з " + (data.limit || LIMIT);
    $("depositNext").disabled = busy || data.items.length >= (data.limit || LIMIT);
  }

  function openForm(currency) {
    if (!functions || !accounts[currency]) return;
    form = { currency, term: form ? form.term : "w1" };
    draft = null;
    withdrawing = null;
    listing = null;
    $("depositAmount").value = "";
    say(data.items.length >= (data.limit || LIMIT) ? "Уже відкрито " + LIMIT + " депозитів. Забери або зніми один із них." : "");
    renderForm();
    show();
    load(); // fresh counter and balances check
  }

  function openList() {
    if (!functions) return;
    listing = { currency: form && form.currency };
    form = draft = withdrawing = null;
    say("");
    renderList();
    show();
    load();
  }

  function closeAll() {
    form = draft = withdrawing = null;
    listing = null;
    show();
  }

  // «Відкрити депозит» in the form: quick checks, then the rules screen.
  function next(event) {
    event.preventDefault();
    const quote = preview();
    if (!quote) return;
    const { digits } = CURRENCIES[quote.currency];
    if (!quote.valid) return say("Мінімальна сума депозиту: 0,01.");
    if (Math.abs(round(quote.amount, digits) - quote.amount) > 1e-9) return say("Не більше " + digits + " знаків після коми.");
    if (quote.amount > balanceOf(quote.currency) + 1e-9) return say("Недостатньо коштів.");
    if (data.items.length >= (data.limit || LIMIT)) return say("Не більше " + LIMIT + " депозитів одночасно.");
    say("");
    draft = { ...quote, opId: opId() };
    $("depositRulesCurrency").textContent = CURRENCIES[quote.currency].label;
    $("depositRulesAmount").textContent = money(quote.amount, quote.currency);
    $("depositRulesTerm").textContent = quote.term.label;
    $("depositRulesRate").textContent = percent(quote.term.rates[quote.currency]) + " за строк";
    $("depositRulesEnds").textContent = when(quote.endsAt);
    $("depositRulesPayout").textContent = money(quote.payout, quote.currency);
    $("depositSign").checked = false;
    $("depositSign").disabled = true;
    $("depositSignHint").hidden = false;
    $("depositSubmit").disabled = true;
    $("depositRulesText").scrollTop = 0;
    show();
    checkRead();
  }

  // «Підписую» becomes available only when the whole text of the rules has been scrolled through.
  function checkRead() {
    if (!draft) return;
    const box = $("depositRulesText");
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) {
      $("depositSign").disabled = false;
      $("depositSignHint").hidden = true;
    }
  }

  async function submit() {
    if (busy || !draft || !$("depositSign").checked) return;
    busy = true;
    $("depositSubmit").disabled = true;
    say("Відкриваємо депозит…");
    const mine = session;
    const request = draft;
    try {
      const result = await call({ action: "open", currency: request.currency, term: request.term.id, amount: request.amount, opId: request.opId });
      if (mine !== session) return;
      const opened = result.items.find((item) => item.id === result.id);
      say(opened ? "Депозит відкрито: " + money(opened.amount, opened.currency) + " до " + when(opened.maturesAt) + "." : "Депозит відкрито.");
      form = draft = null;
    } catch (error) {
      if (mine !== session) return;
      say(errorText(error));
      // A lost answer may still have opened the deposit: the same opId is kept, so pressing again opens nothing twice.
      load();
    } finally {
      if (mine === session) {
        busy = false;
        $("depositSubmit").disabled = !$("depositSign").checked;
        renderList();
        show();
      }
    }
  }

  // ---- my deposits ----
  function askWithdraw(item) {
    if (busy) return;
    withdrawing = item;
    form = draft = null;
    $("depositWithdrawReturn").textContent = money(item.amount, item.currency);
    $("depositWithdrawLost").textContent = money(item.interest, item.currency);
    say("");
    show();
    $("depositWithdraw").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function settle(action, item) {
    if (busy) return;
    busy = true;
    renderList();
    say(action === "claim" ? "Забираємо депозит…" : "Знімаємо депозит…");
    const mine = session;
    try {
      const result = await call({ action, id: item.id });
      if (mine !== session) return;
      say((result.kind === "claimed" ? "Зараховано " : "Повернуто ") + money(result.paid, item.currency) + ".");
    } catch (error) {
      if (mine !== session) return;
      say(errorText(error));
      load();
    } finally {
      if (mine === session) {
        busy = false;
        withdrawing = null;
        renderList();
        show();
      }
    }
  }

  const claim = (item) => settle("claim", item);

  async function load() {
    if (!functions) return;
    const mine = session;
    try {
      await call({ action: "list" });
      if (mine !== session) return;
      renderList();
      renderForm();
      show();
    } catch (error) {
      console.warn("Депозити не завантажено:", error);
    }
  }

  function start(functionsClient, applyState) {
    stop();
    functions = functionsClient;
    onState = applyState;
    show();
    load();
    // The badge follows the clock without any request: a deposit becomes "matured" at maturesAt.
    badgeTimer = setInterval(() => { renderBadge(); if (data.items.some((item) => item.maturesAt <= now())) renderList(); }, 30000);
  }

  function stop() {
    session += 1;
    clearInterval(badgeTimer);
    functions = null;
    onState = null;
    data = { items: [], history: [], activeCount: 0, limit: LIMIT };
    form = draft = withdrawing = null;
    listing = null;
    busy = false;
    say("");
    $("depositList").replaceChildren();
    renderBadge();
    show();
  }

  // Deposits exist only in the currencies above (no Bitc deposits): on a Bitc card the button is dark.
  bank.subscribe((next) => {
    accounts = Object.fromEntries(Object.entries(next).filter(([currency]) => CURRENCIES[currency]));
    others = Object.fromEntries(Object.entries(next).filter(([currency]) => !CURRENCIES[currency]));
    if (form && !accounts[form.currency]) form = null;
    renderForm();
    show();
  });
  $("bankCards").addEventListener("scroll", show, { passive: true });
  $("depositSwipeButton").addEventListener("click", () => {
    const centred = centredCurrency();
    if (others[centred]) toast("Депозитів у Bitc немає. Вибери картку ₴, CRYP або Blue.");
    else openForm(centred);
  });
  $("depositOpenButton").addEventListener("click", () => openForm(Object.keys(CURRENCIES).find((currency) => accounts[currency])));
  $("depositShowList").addEventListener("click", openList);
  $("depositListClose").addEventListener("click", () => {
    const back = listing && listing.currency;
    if (back && accounts[back]) openForm(back); else closeAll();
  });
  $("depositForm").addEventListener("submit", next);
  $("depositAmount").addEventListener("input", renderForm);
  $("depositMax").addEventListener("click", () => {
    if (!form) return;
    $("depositAmount").value = String(floor(balanceOf(form.currency), CURRENCIES[form.currency].digits));
    renderForm();
  });
  $("depositFormClose").addEventListener("click", () => { say(""); closeAll(); });
  $("depositRulesText").addEventListener("scroll", checkRead, { passive: true });
  $("depositSign").addEventListener("change", () => { $("depositSubmit").disabled = busy || !$("depositSign").checked; });
  $("depositSubmit").addEventListener("click", submit);
  $("depositBack").addEventListener("click", () => { draft = null; say(""); renderForm(); show(); });
  $("depositWithdrawConfirm").addEventListener("click", () => { if (withdrawing) settle("withdraw", withdrawing); });
  $("depositWithdrawCancel").addEventListener("click", () => { withdrawing = null; show(); });
  doc.querySelector('.nav-button[data-page="bank"]').addEventListener("click", () => { load(); setTimeout(() => { show(); checkRead(); }, 50); });

  root.CrypDeposits = { start, stop };
})(typeof self !== "undefined" ? self : this);
