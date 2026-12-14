(function (root) {
  "use strict";
  /*
   * CRYP BANK UAH loan (browser). The server (bankLoan) checks and moves everything; this file shows the form with the
   * limit, the rules screen («Підписую» only after the whole text was scrolled; nothing about the signature is stored),
   * the player's loan with «Погасити», the overdue badge and the loan's operations in the bank's history.
   * The rates here are only for the preview: the server fixes the real ones (and refuses if the total changed).
   * Phone: «Кредит» under the cards. Computer: «Кредит» next to «Депозит». The game state from every server answer
   * (heartbeat included) comes through setState, so an overdue loan shows up without an extra request.
   */
  const doc = root.document;
  const bank = root.CrypBank;
  if (!doc || !bank) return;
  const $ = (id) => doc.getElementById(id);

  const TERMS = [
    { id: "d1", days: 1, label: "1 день", rate: 0.03 },
    { id: "w1", days: 7, label: "1 тиждень", rate: 0.15 },
    { id: "m1", days: 30, label: "1 місяць", rate: 0.6 }
  ];
  const DAY_MS = 86400000;
  const MIN_AMOUNT = 100;

  let functions = null;
  let onState = null;
  let session = 0;
  let accounts = {};
  let offset = 0; // server clock - local clock
  let data = { loan: null, history: [], limit: 0, capital: 0 };
  let open = false; // the loan screen is shown
  let draft = null; // checked loan waiting for the rules screen
  let busy = false;
  let timer = null;

  const round = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
  const money = (value) => Number(value || 0).toLocaleString("uk-UA", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " ₴";
  const percent = (rate) => (rate * 100).toLocaleString("uk-UA", { maximumFractionDigits: 1 }) + "%";
  const when = (ms) => new Date(ms).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" });
  const now = () => Date.now() + offset;
  const termOf = (id) => TERMS.find((term) => term.id === id) || TERMS[1];
  const opId = () => "ln" + Date.now().toString(36) + Array.from(root.crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("").slice(0, 30);
  const cash = () => Number((bank.balances ? bank.balances() : {}).cash) || 0;
  const overdue = () => Boolean(data.loan) && data.loan.dueAt <= now();
  const make = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function say(text) { $("loanMessage").textContent = text || ""; }

  function errorText(error) {
    const code = String((error && error.code) || "").replace("functions/", "");
    if (!code || code === "unavailable" || code === "deadline-exceeded" || code === "internal") return "Немає зв'язку із сервером. Спробуй ще раз.";
    return error.message;
  }

  async function call(request) {
    const response = await functions.httpsCallable("bankLoan")(request);
    const result = response.data;
    if (Number.isFinite(result.serverNow)) offset = result.serverNow - Date.now();
    if ("loan" in result) data = { ...data, ...result };
    if (result.state && onState) onState(result);
    return result;
  }

  // ---- what is shown ----
  function show() {
    const can = Boolean(functions && accounts.uah);
    $("loanSwipeButton").hidden = !can || open;
    $("loanOpenButton").hidden = !can || open;
    $("loanBox").hidden = !can || !open;
    $("loanForm").hidden = !open || Boolean(data.loan) || Boolean(draft);
    $("loanRules").hidden = !open || !draft;
    $("loanCurrent").hidden = !open || !data.loan;
  }

  function renderBadge() {
    bank.setBadge("loan", overdue() ? 1 : 0);
  }

  function renderHistory() {
    if (!root.CrypTransfers || !root.CrypTransfers.setExtraHistory) return;
    const items = [];
    for (const entry of data.history || []) {
      if (entry.kind === "taken") items.push({ title: "Кредит отримано", outgoing: false, currency: "uah", amount: entry.amount, at: entry.at });
      else if (entry.kind === "closed") items.push({ title: entry.collected > 0 ? "Кредит погашено (зокрема примусово)" : "Кредит погашено", outgoing: true, currency: "uah", amount: entry.paid, at: entry.at });
    }
    root.CrypTransfers.setExtraHistory(items, "loans");
  }

  function renderCurrent() {
    const loan = data.loan;
    if (!loan) return;
    const late = overdue();
    $("loanCurrent").classList.toggle("loan-overdue", late);
    $("loanOwed").textContent = money(loan.owed);
    $("loanBody").textContent = money(loan.amount) + " + " + money(loan.interest) + " (" + percent(loan.rate) + ")";
    $("loanDue").textContent = when(loan.dueAt);
    $("loanPenaltyRow").hidden = !(loan.penalty > 0);
    $("loanPenalty").textContent = money(loan.penalty);
    $("loanPaid").textContent = money(loan.paid);
    $("loanLate").hidden = !late;
    $("loanRepayAll").disabled = busy || cash() < 0.01;
    $("loanRepay").disabled = busy;
  }

  function preview() {
    const term = termOf(draft ? draft.term.id : selectedTerm());
    const amount = Number($("loanAmount").value.replace(/\s+/g, "").replace(",", "."));
    const valid = Number.isFinite(amount) && amount >= MIN_AMOUNT;
    const interest = valid ? round(amount * term.rate) : 0;
    return { term, amount, valid, interest, total: valid ? round(amount + interest) : 0, dueAt: now() + term.days * DAY_MS };
  }

  function selectedTerm() {
    const checked = doc.querySelector('input[name="loanTerm"]:checked');
    return checked ? checked.value : "w1";
  }

  function renderForm() {
    const chosen = selectedTerm();
    const legend = $("loanTerms").querySelector("legend");
    $("loanTerms").replaceChildren(legend, ...TERMS.map((term) => {
      const label = make("label", "deposit-term");
      const input = make("input");
      input.type = "radio";
      input.name = "loanTerm";
      input.value = term.id;
      input.checked = term.id === chosen;
      input.addEventListener("change", renderForm);
      label.append(input, make("span", "", term.label), make("strong", "", percent(term.rate)));
      return label;
    }));
    $("loanLimit").textContent = money(data.limit);
    const quote = preview();
    $("loanInterest").textContent = quote.valid ? money(quote.interest) : "—";
    $("loanTotal").textContent = quote.valid ? money(quote.total) : "—";
    $("loanDueAt").textContent = when(quote.dueAt);
    $("loanNext").disabled = busy || data.limit < MIN_AMOUNT;
  }

  function render() {
    renderBadge();
    renderHistory();
    if (open) {
      if (data.loan) renderCurrent(); else renderForm();
    }
    show();
  }

  function openScreen() {
    if (!functions || !accounts.uah) return;
    open = true;
    draft = null;
    $("loanAmount").value = "";
    say("");
    render();
    load();
  }

  function closeScreen() {
    open = false;
    draft = null;
    say("");
    show();
  }

  // «Далі» in the form: quick checks, then the rules screen.
  function next(event) {
    event.preventDefault();
    const quote = preview();
    if (!quote.valid) return say("Мінімальна сума кредиту: " + MIN_AMOUNT + " ₴.");
    if (Math.abs(round(quote.amount) - quote.amount) > 1e-9) return say("Не більше 2 знаків після коми.");
    if (quote.amount > data.limit + 1e-9) return say("Сума більша за доступний ліміт: " + money(data.limit) + ".");
    say("");
    draft = { ...quote, opId: opId() };
    $("loanRulesAmount").textContent = money(quote.amount);
    $("loanRulesTerm").textContent = quote.term.label + " · " + percent(quote.term.rate) + " за строк";
    $("loanRulesDue").textContent = when(quote.dueAt);
    $("loanRulesTotal").textContent = money(quote.total);
    $("loanSign").checked = false;
    $("loanSign").disabled = true;
    $("loanSignHint").hidden = false;
    $("loanSubmit").disabled = true;
    $("loanRulesText").scrollTop = 0;
    show();
    checkRead();
  }

  // «Підписую» becomes available only when the whole text of the rules has been scrolled through.
  function checkRead() {
    if (!draft) return;
    const box = $("loanRulesText");
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) {
      $("loanSign").disabled = false;
      $("loanSignHint").hidden = true;
    }
  }

  async function submit() {
    if (busy || !draft || !$("loanSign").checked) return;
    busy = true;
    $("loanSubmit").disabled = true;
    say("Оформлюємо кредит…");
    const mine = session;
    const request = draft;
    try {
      await call({ action: "take", term: request.term.id, amount: request.amount, total: request.total, opId: request.opId });
      if (mine !== session) return;
      say("Кредит отримано: " + money(request.amount) + ". Повернути " + money(request.total) + " до " + when(data.loan ? data.loan.dueAt : request.dueAt) + ".");
      draft = null;
    } catch (error) {
      if (mine !== session) return;
      say(errorText(error));
      // A lost answer may still have given the loan: the same opId is kept, so pressing again takes nothing twice.
      load();
    } finally {
      if (mine === session) {
        busy = false;
        $("loanSubmit").disabled = !$("loanSign").checked;
        render();
      }
    }
  }

  async function repay(all) {
    if (busy || !data.loan) return;
    const amount = Number($("loanRepayAmount").value.replace(/\s+/g, "").replace(",", "."));
    if (!all && !(amount >= 0.01)) return say("Введи суму погашення.");
    busy = true;
    renderCurrent();
    say("Погашаємо…");
    const mine = session;
    try {
      const result = await call(all ? { action: "repay", all: true, opId: opId() } : { action: "repay", amount, opId: opId() });
      if (mine !== session) return;
      $("loanRepayAmount").value = "";
      say(result.closed ? "Кредит повністю погашено." : "Сплачено " + money(result.paid) + ". Залишок: " + money(result.loan ? result.loan.owed : 0) + ".");
    } catch (error) {
      if (mine !== session) return;
      say(errorText(error));
      load();
    } finally {
      if (mine === session) {
        busy = false;
        render();
      }
    }
  }

  async function load() {
    if (!functions) return;
    const mine = session;
    try {
      await call({ action: "list" });
      if (mine !== session) return;
      render();
    } catch (error) {
      console.warn("Кредит не завантажено:", error);
    }
  }

  // Every server answer with the game state (heartbeat, actions, other bank parts) carries the loan.
  function setState(state) {
    if (!functions || !state || !("loan" in state)) return;
    const before = JSON.stringify(data.loan);
    data = { ...data, loan: state.loan || null, history: state.loanHistory || data.history };
    if (JSON.stringify(data.loan) !== before) render();
  }

  function start(functionsClient, applyState) {
    stop();
    functions = functionsClient;
    onState = applyState;
    show();
    load();
    // The badge follows the clock without any request: a loan is overdue from dueAt.
    timer = setInterval(() => { renderBadge(); if (open && data.loan) renderCurrent(); }, 30000);
  }

  function stop() {
    session += 1;
    clearInterval(timer);
    functions = null;
    onState = null;
    data = { loan: null, history: [], limit: 0, capital: 0 };
    open = false;
    draft = null;
    busy = false;
    say("");
    renderBadge();
    show();
  }

  bank.subscribe((next) => {
    accounts = next;
    if (!accounts.uah) open = false;
    show();
  });
  $("loanSwipeButton").addEventListener("click", openScreen);
  $("loanOpenButton").addEventListener("click", openScreen);
  $("loanForm").addEventListener("submit", next);
  $("loanAmount").addEventListener("input", renderForm);
  $("loanMax").addEventListener("click", () => { $("loanAmount").value = String(Math.floor(data.limit * 100) / 100); renderForm(); });
  $("loanFormClose").addEventListener("click", closeScreen);
  $("loanCurrentClose").addEventListener("click", closeScreen);
  $("loanRulesText").addEventListener("scroll", checkRead, { passive: true });
  $("loanSign").addEventListener("change", () => { $("loanSubmit").disabled = busy || !$("loanSign").checked; });
  $("loanSubmit").addEventListener("click", submit);
  $("loanBack").addEventListener("click", () => { draft = null; say(""); renderForm(); show(); });
  $("loanRepay").addEventListener("click", () => repay(false));
  $("loanRepayAll").addEventListener("click", () => repay(true));
  doc.querySelector('.nav-button[data-page="bank"]').addEventListener("click", () => { load(); setTimeout(() => { show(); checkRead(); }, 50); });

  root.CrypLoans = { start, stop, setState };
})(typeof self !== "undefined" ? self : this);
