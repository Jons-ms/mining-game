(function (root) {
  "use strict";
  /*
   * CRYP BANK money requests (browser). The server (bankTransfer, request* actions; functions/lib/request-service.js)
   * checks everything; this file shows:
   *  - "Попросити ₴/CRYP/Blue" under the cards (phone: the card in the middle; computer: "Запит коштів", then a card):
   *    a form by card number, saved contact or nickname, with an amount and an optional comment (up to 40 characters);
   *  - "Запити до мене" at the top of the bank: Сплатити (the transfer confirmation and its 10 s, bank-transfer.js),
   *    Відхилити, Заблокувати;
   *  - "Мої запити": active requests (Скасувати) and notices about declined or expired ones (a request lives 24 h);
   *  - "Заблоковані гравці" in the bank settings, with "Розблокувати".
   * The heartbeat (game.js) passes bankInboxAt: the lists are asked for again only when something changed.
   */
  const doc = root.document;
  const bank = root.CrypBank;
  if (!doc || !bank) return;
  const $ = (id) => doc.getElementById(id);
  const LABELS = { uah: "₴", cryp: "CRYP", blue: "Blue" };
  const money = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 6 });
  const sum = (item) => money(item.amount) + " " + LABELS[item.currency];
  const formatCard = (value) => String(value || "").replace(/(\d{4})(?=\d)/g, "$1 ");
  const initial = (nickname) => (Array.from(String(nickname || "").trim())[0] || "?").toUpperCase();
  const when = (ms) => new Date(ms).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" });
  const opId = () => "rq" + Date.now().toString(36) + Array.from(root.crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("").slice(0, 30);

  let functions = null;
  let onState = null;
  let session = 0;
  let accounts = {};
  let data = { incoming: [], outgoing: [], notices: [], limits: { total: 6 } };
  let loaded = false; // the first list of this session: its incoming requests are not announced with a toast
  let inboxAt = 0; // bankInboxAt of the last list
  let announced = new Set(); // request ids already announced with a toast in this session
  let form = null; // currency of the open request form
  let mode = "card"; // "card" (typed or from a contact) | "name"
  let draft = null; // checked request waiting for "Надіслати запит"
  let busy = false;
  let blockArmed = null; // id of the request whose "Заблокувати" waits for a second tap
  let blockTimer = null;
  let blocks = [];

  function make(tag, className, text) {
    const element = doc.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function button(className, text, onClick) {
    const element = make("button", className, text);
    element.type = "button";
    element.disabled = busy;
    element.addEventListener("click", onClick);
    return element;
  }

  function errorText(error) {
    const code = String((error && error.code) || "").replace("functions/", "");
    if (!code || code === "unavailable" || code === "deadline-exceeded" || code === "internal") return "Немає зв'язку із сервером. Спробуй ще раз.";
    return error.message;
  }

  let toastTimer = null;
  function toast(text) {
    const element = $("toast");
    if (!element) return;
    element.textContent = text;
    element.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => element.classList.remove("show"), 4000);
  }

  async function call(payload) {
    const response = await functions.httpsCallable("bankTransfer")(payload);
    if (response.data.state && onState) onState(response.data);
    return response.data;
  }

  function left(expiresAt) {
    const ms = expiresAt - Date.now();
    if (ms <= 0) return "термін минає";
    const hours = Math.floor(ms / 3600000);
    return hours >= 1 ? "ще " + hours + " год" : "ще " + Math.max(1, Math.ceil(ms / 60000)) + " хв";
  }

  // ---- the lists ----
  function apply(next) {
    data = {
      incoming: Array.isArray(next.incoming) ? next.incoming : [],
      outgoing: Array.isArray(next.outgoing) ? next.outgoing : [],
      notices: Array.isArray(next.notices) ? next.notices : [],
      limits: next.limits || data.limits
    };
    if (Number(next.inboxAt) > inboxAt) inboxAt = Number(next.inboxAt);
    for (const item of data.notices) {
      if (announced.has("n" + item.id)) continue;
      announced.add("n" + item.id);
      toast(item.status === "expired"
        ? "Термін дії запиту до " + item.nickname + " на " + sum(item) + " минув."
        : "Запит до " + item.nickname + " на " + sum(item) + " відхилено.");
    }
    for (const item of data.incoming) {
      if (announced.has("i" + item.id)) continue;
      announced.add("i" + item.id);
      if (loaded && item.status === "open") toast(item.nickname + " просить " + sum(item) + ".");
    }
    loaded = true;
    render();
  }

  async function refresh() {
    if (!functions) return;
    const mine = session;
    try {
      const next = await call({ action: "requests" });
      if (mine === session) apply(next);
    } catch (error) {
      console.warn("Запити не завантажено:", error);
    }
  }

  function listSay(text) { $("requestListMessage").textContent = text || ""; }

  function renderBadge() {
    const count = data.incoming.filter((item) => item.status === "open").length + data.notices.length;
    const badge = $("bankBadge");
    badge.dataset.requests = String(count);
    const deposits = Number(badge.dataset.deposits) || 0;
    const total = count + deposits;
    badge.hidden = total === 0;
    badge.textContent = total ? String(total) : "";
    const parts = [];
    if (deposits) parts.push("Завершених депозитів: " + deposits);
    if (count) parts.push("Нових запитів і сповіщень: " + count);
    badge.setAttribute("aria-label", parts.join(". "));
  }

  function requestCard(item, title) {
    const row = make("li", "request-item");
    const head = make("div", "request-head");
    head.append(make("strong", "", title), make("span", "request-sum", sum(item)));
    row.append(head);
    if (item.comment) row.append(make("p", "request-comment", "«" + item.comment + "»"));
    return row;
  }

  function armBlock(item) {
    clearTimeout(blockTimer);
    blockArmed = item.id;
    blockTimer = setTimeout(() => { blockArmed = null; render(); }, 4000);
    render();
  }

  function render() {
    const incoming = data.incoming.slice().sort((a, b) => b.createdAt - a.createdAt);
    $("requestIncoming").replaceChildren(...incoming.map((item) => {
      const row = requestCard(item, item.nickname + " просить");
      if (item.status === "paying") {
        row.append(make("span", "request-meta", "Оплачується…"));
        return row;
      }
      row.append(make("span", "request-meta", when(item.createdAt) + " · " + left(item.expiresAt)));
      const actions = make("div", "request-actions");
      const armed = blockArmed === item.id;
      actions.append(
        button("primary-button", "Сплатити", () => pay(item)),
        button("secondary-button", "Відхилити", () => act("requestDecline", item, "Запит відхилено.")),
        button("danger-button", armed ? "Точно заблокувати?" : "Заблокувати", () => {
          if (armed) act("requestBlock", item, item.nickname + " заблоковано. Розблокувати можна в налаштуваннях банку.");
          else armBlock(item);
        })
      );
      actions.lastChild.setAttribute("aria-label", "Заблокувати гравця " + item.nickname);
      row.append(actions);
      return row;
    }));
    $("requestIncomingBox").hidden = !functions || incoming.length === 0;

    $("requestNotices").replaceChildren(...data.notices.map((item) => {
      const row = requestCard(item, item.status === "expired" ? "Термін дії запиту минув" : "Запит відхилено");
      row.classList.add("request-notice");
      row.append(make("span", "request-meta", "Кому: " + item.nickname + " · " + when(item.createdAt)));
      const actions = make("div", "request-actions");
      actions.append(button("secondary-button", "Зрозуміло", () => act("requestSeen", item, "")));
      row.append(actions);
      return row;
    }));
    const outgoing = data.outgoing.slice().sort((a, b) => b.createdAt - a.createdAt);
    $("requestOutgoing").replaceChildren(...outgoing.map((item) => {
      const row = requestCard(item, "Кому: " + item.nickname);
      row.append(make("span", "request-meta", item.status === "paying" ? "Оплачується…" : "Очікує · " + left(item.expiresAt)));
      if (item.status === "open") {
        const actions = make("div", "request-actions");
        actions.append(button("secondary-button", "Скасувати запит", () => act("requestCancel", item, "Запит скасовано.")));
        row.append(actions);
      }
      return row;
    }));
    $("requestOutgoingCount").textContent = outgoing.length ? "Активних: " + outgoing.length + " з " + (data.limits.total || 6) : "";
    $("requestOutgoingBox").hidden = !functions || outgoing.length + data.notices.length === 0;
    renderBadge();
  }

  async function act(action, item, done) {
    if (busy || !functions) return;
    busy = true;
    blockArmed = null;
    listSay("");
    render();
    const mine = session;
    try {
      const next = await call({ action, id: item.id });
      if (mine !== session) return;
      apply(next);
      if (done) listSay(done);
      if (action === "requestBlock") loadBlocks();
    } catch (error) {
      if (mine === session) listSay(errorText(error));
      refresh();
    } finally {
      busy = false;
      if (mine === session) render();
    }
  }

  function pay(item) {
    listSay("");
    if (root.CrypTransfers) root.CrypTransfers.payRequest(item);
  }

  // ---- the request form ----
  function say(text) { $("requestMessage").textContent = text || ""; }

  // The card in the middle of the swipe row (the same rule as the transfer button).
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
    const opened = Object.keys(LABELS).filter((currency) => accounts[currency]);
    $("requestSwipeButton").hidden = !functions || !accounts[centred] || Boolean(form);
    $("requestSwipeLabel").textContent = "Попросити " + (centred === "uah" ? "гривні" : LABELS[centred] || "");
    $("requestOpenButton").hidden = !functions || !opened.length || Boolean(form);
    if (form) $("requestChoose").hidden = true;
    $("requestForm").hidden = !form || Boolean(draft);
    $("requestConfirm").hidden = !draft;
    if (form) $("requestTitle").textContent = "Запит коштів · " + LABELS[form];
    $("requestByCard").classList.toggle("active", mode === "card");
    $("requestByName").classList.toggle("active", mode === "name");
    $("requestByCard").setAttribute("aria-checked", String(mode === "card"));
    $("requestByName").setAttribute("aria-checked", String(mode === "name"));
    $("requestCardLabel").hidden = mode !== "card";
    $("requestNameLabel").hidden = mode !== "name";
    $("requestContacts").hidden = mode !== "card" || !form || !contactsOf().length;
  }

  function contactsOf() {
    return form && root.CrypTransfers ? root.CrypTransfers.contactsFor(form) : [];
  }

  // Saved contacts of the open card, as in a transfer: tapping one puts its card number in the form.
  function renderContacts() {
    const number = $("requestCard").value.replace(/\s+/g, "");
    $("requestContacts").replaceChildren(...contactsOf().map((contact) => {
      const chip = make("button", "contact" + (contact.cardNumber === number ? " is-selected" : ""));
      chip.type = "button";
      const avatar = make("span", "contact-avatar", initial(contact.nickname));
      avatar.setAttribute("aria-hidden", "true");
      chip.append(avatar, make("span", "contact-name", contact.nickname));
      chip.setAttribute("aria-label", "Попросити в " + contact.nickname);
      chip.addEventListener("click", () => {
        $("requestCard").value = formatCard(contact.cardNumber);
        say("");
        renderContacts();
      });
      return chip;
    }));
    show();
  }

  function open(currency) {
    if (!accounts[currency]) return;
    form = currency;
    draft = null;
    $("requestForm").reset();
    say("");
    renderContacts();
    if (root.CrypTransfers) root.CrypTransfers.loadContacts().then(() => { if (form === currency) renderContacts(); });
    show();
  }

  function close() {
    form = null;
    draft = null;
    say("");
    $("requestConfirmMessage").textContent = "";
    show();
  }

  function setMode(next) {
    mode = next;
    say("");
    show();
    $(mode === "card" ? "requestCard" : "requestName").focus();
  }

  async function check(event) {
    event.preventDefault();
    if (busy || !functions || !form) return;
    const input = {
      currency: form,
      amount: Number($("requestAmount").value.replace(/\s+/g, "").replace(",", ".")),
      comment: $("requestComment").value.trim()
    };
    if (mode === "name") {
      input.nickname = $("requestName").value.trim();
      if (!input.nickname) return say("Введи нікнейм гравця.");
    } else {
      input.cardNumber = $("requestCard").value.replace(/\s+/g, "");
    }
    busy = true;
    say("Перевіряємо…");
    const mine = session;
    try {
      const checked = await call({ action: "requestCheck", ...input });
      if (mine !== session || input.currency !== form) return;
      draft = { ...input, opId: opId() };
      $("requestConfirmName").textContent = checked.nickname;
      $("requestConfirmSum").textContent = money(checked.amount) + " " + LABELS[checked.currency];
      $("requestConfirmComment").textContent = checked.comment || "—";
      $("requestConfirmMessage").textContent = "";
      say("");
    } catch (error) {
      if (mine === session) say(errorText(error));
    } finally {
      busy = false;
      show();
    }
  }

  async function submit() {
    if (busy || !draft) return;
    busy = true;
    $("requestConfirmMessage").textContent = "Надсилаємо…";
    const mine = session;
    const request = draft;
    try {
      const next = await call({ action: "requestCreate", ...request });
      if (mine !== session) return;
      apply(next);
      const name = $("requestConfirmName").textContent;
      close();
      listSay("Запит надіслано гравцю " + name + ". Він діє 24 години.");
    } catch (error) {
      // The same opId is kept, so pressing again after a lost answer never makes a second request.
      if (mine === session) $("requestConfirmMessage").textContent = errorText(error);
    } finally {
      busy = false;
      show();
      render(); // the list buttons were drawn while this request was being sent
    }
  }

  // ---- blocked players (bank settings) ----
  function settingsSay(text) { $("settingsMessage").textContent = text || ""; }

  function renderBlocks() {
    $("settingsBlocksCount").textContent = blocks.length ? "Заблоковано: " + blocks.length : "Немає заблокованих";
    $("settingsBlocks").replaceChildren(...blocks.map((item) => {
      const row = make("li");
      const avatar = make("span", "contact-avatar", initial(item.nickname));
      avatar.setAttribute("aria-hidden", "true");
      const info = make("span", "settings-contact-info");
      info.append(make("strong", "", item.nickname), make("span", "contact-card-number", "Заблоковано " + when(item.at)));
      const remove = button("secondary-button", "Розблокувати", () => unblock(item));
      remove.setAttribute("aria-label", "Розблокувати " + item.nickname);
      row.append(avatar, info, remove);
      return row;
    }));
  }

  async function loadBlocks() {
    if (!functions) return;
    const mine = session;
    try {
      const next = await call({ action: "blocks" });
      if (mine !== session) return;
      blocks = Array.isArray(next.items) ? next.items : [];
      renderBlocks();
    } catch (error) {
      console.warn("Список блокувань не завантажено:", error);
    }
  }

  async function unblock(item) {
    if (busy || !functions) return;
    busy = true;
    settingsSay("Розблоковуємо…");
    const mine = session;
    try {
      const next = await call({ action: "unblock", key: item.key });
      if (mine !== session) return;
      blocks = Array.isArray(next.items) ? next.items : [];
      settingsSay(item.nickname + " розблоковано.");
    } catch (error) {
      if (mine === session) settingsSay(errorText(error));
    } finally {
      busy = false;
      renderBlocks();
    }
  }

  function setBlocksOpen(isOpen) {
    $("settingsBlocksPanel").hidden = !isOpen;
    $("settingsBlocksButton").setAttribute("aria-expanded", String(isOpen));
  }

  // ---- session ----
  function start(functionsClient, applyState) {
    stop();
    functions = functionsClient;
    onState = applyState;
    refresh();
    loadBlocks();
  }

  function stop() {
    session += 1;
    functions = null;
    onState = null;
    accounts = {};
    data = { incoming: [], outgoing: [], notices: [], limits: { total: 6 } };
    loaded = false;
    inboxAt = 0;
    announced = new Set();
    blocks = [];
    busy = false;
    blockArmed = null;
    close();
    listSay("");
    setBlocksOpen(false);
    renderBlocks();
    render();
  }

  // The heartbeat's bankInboxAt: something changed for this player (a new request, a declined or expired one).
  function noteInbox(at) {
    if (functions && Number(at) > inboxAt) {
      inboxAt = Number(at);
      refresh();
    }
  }

  bank.subscribe((next) => {
    accounts = next;
    show();
  });
  // Phone: swiping to another card while the form is open switches the request to that card's currency.
  $("bankCards").addEventListener("scroll", () => {
    const centred = centredCurrency();
    if (form && !draft && centred !== form && accounts[centred]) {
      form = centred;
      $("requestCard").value = "";
      say("");
      renderContacts();
    }
    show();
  }, { passive: true });
  $("requestSwipeButton").addEventListener("click", () => open(centredCurrency()));
  $("requestOpenButton").addEventListener("click", () => {
    const choose = $("requestChoose");
    choose.hidden = !choose.hidden;
    choose.replaceChildren(...Object.keys(LABELS).filter((currency) => accounts[currency]).map((currency) => {
      const element = button("secondary-button", "Попросити на картку " + LABELS[currency] + " •• " + accounts[currency].cardNumber.slice(-4), () => open(currency));
      element.disabled = false;
      return element;
    }));
  });
  $("requestByCard").addEventListener("click", () => setMode("card"));
  $("requestByName").addEventListener("click", () => setMode("name"));
  $("requestCard").addEventListener("input", () => renderContacts());
  $("requestForm").addEventListener("submit", check);
  $("requestFormClose").addEventListener("click", close);
  $("requestBack").addEventListener("click", () => { draft = null; $("requestConfirmMessage").textContent = ""; show(); });
  $("requestSubmit").addEventListener("click", submit);
  $("settingsBlocksButton").addEventListener("click", () => {
    const isOpen = $("settingsBlocksPanel").hidden;
    setBlocksOpen(isOpen);
    settingsSay("");
    if (isOpen) loadBlocks();
  });
  $("bankSettingsButton").addEventListener("click", () => setBlocksOpen(false));
  doc.querySelector('.nav-button[data-page="bank"]').addEventListener("click", () => { show(); refresh(); setTimeout(show, 50); });
  // The "ще N год" texts and requests that ran out while the page stays open.
  setInterval(() => { if (functions && (data.incoming.length || data.outgoing.length)) render(); }, 60000);

  root.CrypRequests = { start, stop, refresh, noteInbox };
})(typeof self !== "undefined" ? self : this);
