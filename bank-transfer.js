(function (root) {
  "use strict";
  /*
   * CRYP BANK transfers (browser). The server (bankTransfer) checks and moves everything; this file only shows the form,
   * the recipient's nickname, the 10 s countdown and the history. Phone: swipe to a card, then "Переказати" under the
   * cards. Computer: "Переказ коштів", then choose a card.
   * A transfer may carry a comment (up to 40 characters): both sides see it in the history.
   * Paying a money request (bank-request.js) uses the same confirmation and countdown: payRequest() asks the server for
   * the quote of that request; the amount, the currency and the card come from the request on the server.
   * The laboratory's vault (Сховище, lab.js) is another bank: its cards (3001-3004) are typed or saved here like any other,
   * the player's own ones too. They are never offered by themselves: the player saves them (owner's decision).
   */
  const doc = root.document;
  const bank = root.CrypBank;
  if (!doc || !bank) return;
  const $ = (id) => doc.getElementById(id);
  const LABELS = { uah: "₴", cryp: "CRYP", blue: "Blue", bitc: "Bitc" };
  const CONTACT_LIMIT = 6; // saved recipients per card, the server checks the same limit
  const money = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 6 });

  let functions = null;
  let onState = null;
  let session = 0;
  let accounts = {};
  let selected = null; // currency of the open form
  let draft = null; // checked transfer waiting for "Підтвердити"
  let pending = null; // { id, currency, amount, deadline }
  let timer = null;
  let busy = false;
  let contacts = []; // saved recipients from the server: { cardNumber, currency, nickname, lab, own }
  let selectedContact = null; // the contact the swipe row is on; its card number fills the form
  let menu = null; // null | "add": the "new contact" menu is open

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

  // The phone layout (the same width as the CSS): there the swipe row picks the card the form works with.
  function onPhone() {
    const view = doc.defaultView;
    return !(view && view.matchMedia) || view.matchMedia("(max-width: 760px)").matches;
  }

  function show() {
    const centred = centredCurrency();
    const swipeButton = $("transferSwipeButton");
    swipeButton.hidden = !accounts[centred] || Boolean(selected) || Boolean(pending);
    $("transferSwipeLabel").textContent = "Переказати\n" + (centred === "uah" ? "гривні" : LABELS[centred] || "");
    const opened = Object.keys(LABELS).filter((currency) => accounts[currency]);
    $("transferOpenButton").hidden = !opened.length || Boolean(selected) || Boolean(pending);
    $("transferForm").hidden = !selected || Boolean(draft) || Boolean(pending);
    $("transferConfirm").hidden = !draft || Boolean(pending);
    $("transferPending").hidden = !pending;
    if (selected) $("transferTitle").textContent = "Переказ " + LABELS[selected];
    $("transferSubmit").textContent = draft && draft.requestId ? "Сплатити запит" : "Підтвердити";
    if (selected || pending) $("transferChoose").hidden = true;
    $("contactAdd").hidden = menu !== "add";
    const alreadySaved = contactsOf().some((contact) => draft && contact.cardNumber === draft.cardNumber);
    $("transferAddContact").hidden = !draft || Boolean(draft.requestId) || alreadySaved || contactsOf().length >= CONTACT_LIMIT;
  }

  function open(currency) {
    if (!accounts[currency] || pending) return;
    selected = currency;
    draft = null;
    selectedContact = null;
    $("transferForm").reset();
    say("");
    closeMenu();
    renderContacts();
    loadContacts();
    show();
  }

  function close() {
    selected = null;
    draft = null;
    selectedContact = null;
    closeMenu();
    renderContacts();
    show();
  }

  // Saved recipients (контакти) of the open card: a swipe row above the form. Swiping to a contact fills in its card
  // number, as swiping to a card does in the bank; tapping it does the same. Contacts are deleted in the bank settings.
  // Each card has contacts of its own currency only (the server refuses a card of another currency); nicknames may repeat.
  // "+" in the row adds a recipient by card number; "+" on the confirmation step adds the recipient of that transfer,
  // with the card number and nickname already filled in. The nickname can be changed in both cases.
  const formatCard = (value) => String(value || "").replace(/(\d{4})(?=\d)/g, "$1 ");
  const initial = (nickname) => (Array.from(String(nickname || "").trim())[0] || "?").toUpperCase();

  function contactsOf() {
    return contacts.filter((contact) => contact.currency === selected);
  }

  function renderContacts() {
    const row = $("transferContacts");
    if (!selected) {
      row.replaceChildren();
      return;
    }
    const chips = contactsOf().map((contact) => {
      const chip = doc.createElement("button");
      chip.type = "button";
      chip.className = contact.lab ? "contact contact-vault" : "contact";
      chip.dataset.card = contact.cardNumber;
      const avatar = doc.createElement("span");
      avatar.className = "contact-avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.textContent = initial(contact.nickname);
      const name = doc.createElement("span");
      name.className = "contact-name";
      name.textContent = contact.nickname;
      if (contact.lab) chip.setAttribute("aria-label", contact.nickname + ", картка Сховища");
      chip.append(avatar, name);
      chip.addEventListener("click", () => pickContact(contact));
      return chip;
    });
    if (contactsOf().length < CONTACT_LIMIT) {
      const add = doc.createElement("button");
      add.type = "button";
      add.className = "contact contact-add-chip";
      const plus = doc.createElement("span");
      plus.className = "contact-avatar";
      plus.setAttribute("aria-hidden", "true");
      plus.textContent = "+";
      const label = doc.createElement("span");
      label.className = "contact-name";
      label.textContent = "Додати";
      add.append(plus, label);
      add.addEventListener("click", () => openAdd("", ""));
      chips.push(add);
    }
    row.replaceChildren(...chips);
    markSelectedContact();
  }

  function markSelectedContact() {
    Array.from($("transferContacts").children).forEach((chip) => {
      chip.classList.toggle("is-selected", Boolean(selectedContact) && chip.dataset.card === selectedContact.cardNumber);
    });
  }

  // The contact in the middle of the row.
  function centredContact() {
    const row = $("transferContacts");
    const middle = row.getBoundingClientRect().left + row.clientWidth / 2;
    let best = null;
    Array.from(row.children).forEach((chip) => {
      if (!chip.dataset.card) return;
      const box = chip.getBoundingClientRect();
      const distance = Math.abs(box.left + box.width / 2 - middle);
      if (!best || distance < best.distance) best = { distance, card: chip.dataset.card };
    });
    return best ? contactsOf().find((contact) => contact.cardNumber === best.card) || null : null;
  }

  // Tapping a contact, like swiping to it, puts its card number in the form.
  function pickContact(contact) {
    selectedContact = contact;
    $("transferCard").value = formatCard(contact.cardNumber);
    say("");
    markSelectedContact();
  }

  function followContactSwipe() {
    if (!selected || draft || pending) return;
    const centred = centredContact();
    if (!centred || (selectedContact && selectedContact.cardNumber === centred.cardNumber)) return;
    selectedContact = centred;
    $("transferCard").value = formatCard(centred.cardNumber);
    say("");
    markSelectedContact();
  }

  function closeMenu() {
    menu = null;
    $("contactCard").value = "";
    $("contactName").value = "";
    contactSay("");
    show();
  }

  function contactSay(text) { $("contactMessage").textContent = text || ""; }

  function openAdd(cardNumber, nickname) {
    menu = "add";
    $("contactCard").value = formatCard(cardNumber);
    $("contactName").value = nickname || "";
    contactSay("");
    show();
  }

  // Bank settings: "Контакти для переказів" is a closed item that opens only when the player taps it. Inside, one tab per
  // card (₴ / CRYP / Blue) lists that card's contacts with nickname, card number and "Видалити". Managing contacts lives
  // here, so tapping a contact in the transfer form only fills in its card number.
  let settingsTab = "uah"; // card whose contacts the settings show
  function settingsSay(text) { $("settingsMessage").textContent = text || ""; }

  function setContactsOpen(open) {
    $("settingsContactsPanel").hidden = !open;
    $("settingsContactsButton").setAttribute("aria-expanded", String(open));
  }

  function renderSettings() {
    const total = contacts.length;
    $("settingsContactsCount").textContent = total ? "Збережено: " + total : "Немає збережених контактів";
    const counts = {};
    Object.keys(LABELS).forEach((currency) => { counts[currency] = contacts.filter((contact) => contact.currency === currency).length; });
    $("settingsContactTabs").replaceChildren(...Object.keys(LABELS).map((currency) => {
      const tab = doc.createElement("button");
      tab.type = "button";
      tab.className = "settings-tab";
      tab.setAttribute("role", "tab");
      tab.setAttribute("aria-selected", String(currency === settingsTab));
      tab.textContent = LABELS[currency] + " · " + counts[currency];
      tab.addEventListener("click", () => { settingsTab = currency; settingsSay(""); renderSettings(); });
      return tab;
    }));
    const label = LABELS[settingsTab];
    const mine = contacts.filter((contact) => contact.currency === settingsTab);
    $("settingsContactsNote").textContent = mine.length
      ? "Картка " + label + ": " + mine.length + " з " + CONTACT_LIMIT + " контактів."
      : "На картці " + label + " контактів немає. Додай їх через «+» у формі переказу " + label + ".";
    $("settingsContacts").replaceChildren(...mine.map((contact) => {
      const row = doc.createElement("li");
      const avatar = doc.createElement("span");
      avatar.className = "contact-avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.textContent = initial(contact.nickname);
      const info = doc.createElement("span");
      info.className = "settings-contact-info";
      const name = doc.createElement("strong");
      name.textContent = contact.nickname;
      const number = doc.createElement("span");
      number.className = "contact-card-number";
      number.textContent = formatCard(contact.cardNumber) + (contact.lab ? " · Сховище" : "");
      info.append(name, number);
      const remove = doc.createElement("button");
      remove.type = "button";
      remove.className = "danger-button";
      remove.textContent = "Видалити";
      remove.setAttribute("aria-label", "Видалити контакт " + contact.nickname + " " + formatCard(contact.cardNumber));
      remove.addEventListener("click", () => deleteContact(contact));
      row.append(avatar, info, remove);
      return row;
    }));
  }

  async function loadContacts() {
    if (!functions) return;
    const mine = session;
    try {
      const data = await call({ action: "contacts" });
      if (mine !== session) return;
      applyContacts(data);
    } catch (error) {
      console.warn("Контакти не завантажено:", error);
    }
  }

  function applyContacts(data) {
    contacts = (Array.isArray(data.items) ? data.items : []).filter((contact) => LABELS[contact.currency]); // the coins of the players are only in the vault
    renderContacts();
    renderSettings();
  }

  async function saveContact() {
    if (busy || !functions) return;
    const cardNumber = $("contactCard").value.replace(/\s+/g, "");
    const alias = $("contactName").value.trim();
    busy = true;
    contactSay("Зберігаємо…");
    const mine = session;
    try {
      const data = await call({ action: "addContact", cardNumber, alias, currency: selected });
      if (mine !== session) return;
      applyContacts(data);
      const saved = contacts.find((contact) => contact.cardNumber === cardNumber);
      closeMenu();
      if (saved) say("Контакт «" + saved.nickname + "» збережено.");
    } catch (error) {
      if (mine === session) contactSay(errorText(error));
    } finally {
      busy = false;
    }
  }

  async function deleteContact(target) {
    if (busy || !functions) return;
    busy = true;
    settingsSay("Видаляємо…");
    const mine = session;
    try {
      const data = await call({ action: "removeContact", cardNumber: target.cardNumber });
      if (mine !== session) return;
      if (selectedContact && selectedContact.cardNumber === target.cardNumber) selectedContact = null;
      applyContacts(data);
      settingsSay("Контакт «" + target.nickname + "» видалено.");
    } catch (error) {
      if (mine === session) settingsSay(errorText(error));
    } finally {
      busy = false;
    }
  }

  // The confirmation step. With a fee the player may pay it from the card on top of the amount (unticked by default);
  // when the card cannot hold amount + fee the box is disabled and the fee comes out of the amount, as the server does.
  function renderDraft(quoted) {
    const label = " " + LABELS[draft.currency];
    const box = $("transferFeeFromCard");
    const hasFee = quoted.fee > 0;
    const possible = hasFee && quoted.feeFromCardPossible === true;
    box.checked = false;
    box.disabled = !possible;
    $("transferFeeChoice").hidden = !hasFee;
    const note = $("transferFeeNote");
    const notes = [];
    if (hasFee && !quoted.debtFee && quoted.lab && !quoted.own) notes.push("Сховище — інший банк: понад 50 000 ₴ за день комісія 10 %.");
    if (quoted.debtFee) notes.push("Комісія 25% через борг за електроенергію. Вона зникне, щойно погасиш борг.");
    if (hasFee && !possible) notes.push("На картці не вистачає коштів, щоб сплатити комісію окремо: її буде знято з суми переказу.");
    note.hidden = !notes.length;
    note.textContent = notes.join(" ");
    $("transferRecipient").textContent = quoted.nickname + (quoted.lab ? " · Сховище" : "");
    $("transferSum").textContent = money(quoted.amount) + label;
    // As the server will keep it: without extra spaces.
    $("transferConfirmComment").textContent = quoted.comment || "";
    $("transferConfirmComment").hidden = $("transferConfirmCommentLabel").hidden = !quoted.comment;
    const update = () => {
      draft.feeFromCard = box.checked;
      $("transferFee").textContent = money(quoted.fee) + label + (box.checked ? " (з картки, спишеться " + money(Math.round((quoted.amount + quoted.fee) * 1e6) / 1e6) + label + ")" : "");
      $("transferReceive").textContent = money(box.checked ? quoted.amount : quoted.receive) + label;
    };
    box.onchange = update;
    update();
  }

  async function check(event) {
    event.preventDefault();
    if (busy || !functions) return;
    const input = {
      currency: selected,
      cardNumber: $("transferCard").value.replace(/\s+/g, ""),
      amount: Number($("transferAmount").value.replace(/\s+/g, "").replace(",", ".")),
      comment: $("transferComment").value.trim()
    };
    busy = true;
    say("Перевіряємо…");
    const mine = session;
    try {
      const quoted = await call({ action: "quote", ...input });
      if (mine !== session || input.currency !== selected) return;
      draft = { ...input, fee: quoted.fee, opId: opId(), nickname: quoted.nickname };
      renderDraft(quoted);
      say("");
    } catch (error) {
      say(errorText(error));
    } finally {
      busy = false;
      show();
    }
  }

  // "Сплатити" on a request to me: the same confirmation step as a transfer, with the request's amount and asker.
  async function payRequest(item) {
    if (busy || !functions) return;
    if (pending) {
      say("Попередній переказ ще виконується.");
      return;
    }
    if (!accounts[item.currency]) {
      say("Щоб сплатити запит, відкрий картку " + LABELS[item.currency] + ".");
      return;
    }
    busy = true;
    say("Перевіряємо…");
    const mine = session;
    try {
      const quoted = await call({ action: "quote", requestId: item.id });
      if (mine !== session) return;
      selected = item.currency;
      selectedContact = null;
      closeMenu();
      renderContacts();
      draft = { requestId: item.id, currency: item.currency, cardNumber: "", amount: quoted.amount, fee: quoted.fee, opId: opId(), nickname: quoted.nickname };
      renderDraft(quoted);
      say("");
    } catch (error) {
      if (mine === session) say(errorText(error));
    } finally {
      busy = false;
      show();
      if (draft && draft.requestId && $("transferConfirm").scrollIntoView) $("transferConfirm").scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  const refreshRequests = () => { if (root.CrypRequests) root.CrypRequests.refresh(); };

  function startCountdown(item) {
    pending = item;
    selected = null;
    draft = null;
    closeMenu();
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
    busy = true;
    say("");
    const mine = session;
    const request = draft;
    try {
      const created = await call({ action: "create", ...request });
      if (mine !== session) return;
      busy = false;
      if (created.status === "pending") {
        startCountdown({ id: created.id, currency: request.currency, amount: request.amount, deadline: Date.now() + Math.max(0, created.executeAt - created.serverNow) });
      } else {
        close();
        // Into the own vault: there is nobody to protect, so it does not wait 10 s.
        if (created.status === "done") say("Переказ виконано: гроші вже у твоєму Сховищі.");
        loadHistory();
      }
      // The balance changed since the quote: the server took the fee from the amount instead.
      if (request.feeFromCard && created.feeFromCard === false) say("На картці не вистачило коштів на комісію: її знято з суми переказу. Отримувач отримає " + money(created.receive) + " " + LABELS[request.currency] + ".");
      if (request.requestId) refreshRequests();
    } catch (error) {
      say(errorText(error));
      if (String(error.code).endsWith("aborted")) draft = null;
      if (request.requestId) refreshRequests();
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
    refreshRequests();
  }

  // The bank's operation history: transfers, plus closed deposits from bank-deposit.js (setExtraHistory), newest first.
  let transferItems = [];
  let extraItems = [];
  const historyListeners = []; // bank-info.js: told every time the history was loaded
  function renderHistory(items) {
    if (items) transferItems = items;
    const all = transferItems.concat(extraItems).sort((a, b) => b.at - a.at);
    const list = $("transferHistory");
    list.replaceChildren(...all.map((item) => {
      const row = doc.createElement("li");
      const who = doc.createElement("span");
      who.textContent = item.title || (item.own ? (item.outgoing ? "У своє Сховище" : "Зі свого Сховища") : (item.outgoing ? "Кому: " : "Від: ") + item.nickname);
      const when = doc.createElement("small");
      when.textContent = new Date(item.at).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" }) + (item.lab && !item.own ? (item.outgoing ? " · у Сховище" : " · зі Сховища") : "");
      who.append(when);
      if (item.comment) {
        const comment = doc.createElement("span");
        comment.className = "transfer-comment";
        comment.textContent = "«" + item.comment + "»";
        who.append(comment);
      }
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
      historyListeners.forEach((listener) => listener(data.items));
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
    contacts = [];
    selectedContact = null;
    closeMenu();
    renderContacts();
    renderSettings();
    settingsSay("");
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
    if (!onPhone()) { show(); return; } // computer: the form's currency is chosen with buttons, scrolling the cards keeps it
    const centred = centredCurrency();
    if (selected && !draft && !pending && centred !== selected && accounts[centred]) {
      selected = centred;
      say("");
      // The contacts row belongs to the open card: show this card's contacts, close a contact menu of the old card,
      // and clear a card number that a contact of the old card put in the form.
      if (selectedContact) $("transferCard").value = "";
      selectedContact = null;
      closeMenu();
      renderContacts();
      loadContacts();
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
  $("contactSave").addEventListener("click", saveContact);
  $("contactAddClose").addEventListener("click", closeMenu);
  $("transferAddContact").addEventListener("click", () => { if (draft) openAdd(draft.cardNumber, draft.nickname); });
  $("transferContacts").addEventListener("scroll", followContactSwipe, { passive: true });
  $("bankSettingsButton").addEventListener("click", () => {
    const panel = $("bankSettings");
    panel.hidden = !panel.hidden;
    $("bankSettingsButton").setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) {
      settingsSay("");
      setContactsOpen(false);
      renderSettings();
      loadContacts();
    }
  });
  $("settingsContactsButton").addEventListener("click", () => {
    const open = $("settingsContactsPanel").hidden;
    setContactsOpen(open);
    settingsSay("");
    if (open) {
      if (selected) settingsTab = selected; // the card whose transfer form is open
      renderSettings();
      loadContacts();
    }
  });
  $("transferFormClose").addEventListener("click", () => { say(""); close(); });
  $("transferBack").addEventListener("click", () => {
    say("");
    if (draft && draft.requestId) close(); // a request's payment has no form to go back to
    else { draft = null; show(); }
  });
  $("transferSubmit").addEventListener("click", confirm);
  $("transferCancel").addEventListener("click", () => finish("cancel"));
  $("transferNow").addEventListener("click", () => finish("complete"));
  doc.querySelector('.nav-button[data-page="bank"]').addEventListener("click", () => { show(); loadHistory(); setTimeout(show, 50); });

  root.CrypTransfers = {
    start, stop, payRequest,
    // Saved recipients for the money-request form (bank-request.js): the same contacts as in a transfer, without the cards
    // of the vault, from which money cannot be requested.
    contactsFor: (currency) => contacts.filter((contact) => contact.currency === currency && !contact.lab),
    loadContacts: () => loadContacts(),
    onHistory: (listener) => { historyListeners.push(listener); },
    setExtraHistory: (items) => { extraItems = Array.isArray(items) ? items : []; renderHistory(); }
  };
})(typeof self !== "undefined" ? self : this);
