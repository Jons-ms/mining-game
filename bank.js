(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypBank = api.create();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /*
   * CRYP BANK (beta): the "Банк" page shows one card per currency with the player's balance.
   *
   * Scope: view balances and open accounts; transfers and history live in bank-transfer.js. There is no EURO.
   *
   * The card shows the balance that already exists in the game (players/{uid}: cash, cryp, blue). Opening an
   * account only creates a card; it never creates money, moves money or touches the player's save, the
   * rates, mining or the Podium.
   *
   * A skin (card-skins.js) changes only how a card looks. It is part of the player's save, so game.js hands it over with the
   * balances; the brush on a card opens the screen where skins and a number of the player's own (card-number.js) are bought.
   *
   * Storage (Cloud Firestore), written ONLY by the Cloud Functions openBankAccount and bankTransfer (numberChange):
   *  - bankAccounts/{uid}_{currency}: { uid, currency, cardNumber, openedAt, oldNumbers? } — the player's own account.
   *    The id is fixed per player and currency, so a player holds at most one account per currency.
   *  - cardNumbers/{cardNumber}: { uid, currency, createdAt } — closed reservation that keeps numbers unique.
   * The browser only reads its own accounts and asks the server to open one.
   */

  const COLLECTION_ACCOUNTS = "bankAccounts";
  const COLLECTION_CARD_NUMBERS = "cardNumbers";

  // The card number starts with a bank prefix per currency; the other 12 digits come from the server or from the player.
  // `price`: a new player has only the UAH card; the CRYP and Blue cards are bought for that many coins of their own
  // currency. The server (openBankAccount) takes the price and checks the balance; the browser only shows it.
  // `needsExtraField`: the card is locked until the player buys the extra farm field.
  // `needsBitc`: the card is shown only when the server offers Bitc, and locked until Bitc is open for the player (every
  // cell of the second field open and the third field bought). Its 20 Bitc leave the game.
  const CURRENCIES = [
    { id: "uah", code: "UAH", name: "Українська гривня", symbol: "₴", digits: 2, prefix: "9001", balanceKey: "cash" },
    { id: "cryp", code: "CRYP", name: "Криптовалюта CRYP", symbol: "CRYP", digits: 3, prefix: "9002", balanceKey: "cryp", price: 10000 },
    { id: "blue", code: "Blue", name: "Криптовалюта Blue", symbol: "Blue", digits: 4, prefix: "9003", balanceKey: "blue", price: 1000, needsExtraField: true },
    { id: "bitc", code: "Bitc", name: "Криптовалюта Bitc", symbol: "Bitc", digits: 4, prefix: "9004", balanceKey: "bitc", price: 20, needsBitc: true }
  ];

  function currencyById(id) {
    return CURRENCIES.find((currency) => currency.id === id) || null;
  }

  function accountDocId(uid, currencyId) {
    return uid + "_" + currencyId;
  }

  function isValidCardNumber(value) {
    return typeof value === "string" && /^[0-9]{16}$/.test(value);
  }

  function formatCardNumber(value) {
    return String(value || "").replace(/(\d{4})(?=\d)/g, "$1 ");
  }

  function formatBalance(currencyId, value) {
    const currency = currencyById(currencyId);
    const amount = Math.max(0, Number(value) || 0);
    const text = amount.toLocaleString("uk-UA", { minimumFractionDigits: currency.digits, maximumFractionDigits: currency.digits });
    return text + " " + currency.symbol;
  }

  // A price, not a balance: whole numbers without the zero decimals ("20 Bitc", not "20,0000 Bitc").
  function formatPrice(currencyId, value) {
    const currency = currencyById(currencyId);
    const amount = Math.max(0, Number(value) || 0);
    return amount.toLocaleString("uk-UA", { minimumFractionDigits: 0, maximumFractionDigits: currency.digits }) + " " + currency.symbol;
  }

  function parseAccount(uid, currencyId, data) {
    if (!data || data.uid !== uid || data.currency !== currencyId || !isValidCardNumber(data.cardNumber)) return null;
    return { currency: currencyId, cardNumber: data.cardNumber };
  }

  function create(options = {}) {
    const doc = options.document || (typeof document !== "undefined" ? document : null);

    let db = null;
    let functions = null;
    let uid = null;
    let session = 0;
    let status = "idle"; // idle | loading | ready | error
    let message = "";
    let accounts = {};
    let balances = { cash: 0, cryp: 0, blue: 0, bitc: 0 };
    let opening = {};
    let hasExtraField = false;
    let bitcUnlocked = false;
    let bitcAvailable = false; // the server offers Bitc (it sends the Bitc rate)
    let skins = {}; // currency -> skin id on that card
    let canStyle = false; // the server knows skins: the brush is shown on the open cards
    let openStyle = null; // game.js: opens the screen "Оформлення картки" for a currency
    let drawn = null; // the cards on the page: { key, amounts: { currency: node } }
    const listeners = []; // bank-transfer.js and bank-deposit.js: told which accounts are open

    const element = (id) => (doc ? doc.getElementById(id) : null);

    function make(tag, className, text) {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    const balanceText = (currency) => formatBalance(currency.id, balances[currency.balanceKey]);

    function buildCard(currency, account, skin = skins[currency.id]) {
      const card = make("article", "bank-card " + (skin ? "bank-card-skin skin-" + skin + " " : "") + "bank-card-" + currency.id);
      card.setAttribute("aria-label", "Картка " + currency.code);

      const top = make("div", "bank-card-top");
      top.append(make("span", "bank-card-brand", "CRYP BANK"), make("span", "bank-card-code", currency.code));

      const balance = make("div", "bank-card-balance");
      balance.append(make("span", "bank-card-label", "Баланс"), make("strong", "bank-card-amount", balanceText(currency)));

      const number = make("div", "bank-card-number", formatCardNumber(account.cardNumber));
      card.append(top, make("div", "bank-card-chip"), balance, number, make("div", "bank-card-name", currency.name));
      return card;
    }

    function buildBrush(currency) {
      const button = make("button", "bank-card-brush");
      button.setAttribute("type", "button");
      button.setAttribute("aria-label", "Оформлення картки " + currency.code);
      button.addEventListener("click", () => openStyle(currency.id));
      return button;
    }

    // The player's card as it would look with `skin` (null: without one), for the screen "Оформлення картки".
    function previewCard(currencyId, skin) {
      return accounts[currencyId] ? buildCard(currencyById(currencyId), accounts[currencyId], skin) : null;
    }

    function buildEmptyCard(currency) {
      const card = make("article", "bank-card bank-card-empty bank-card-" + currency.id);
      card.setAttribute("aria-label", "Рахунок " + currency.code + " не відкрито");
      const top = make("div", "bank-card-top");
      top.append(make("span", "bank-card-brand", "CRYP BANK"), make("span", "bank-card-code", currency.code));
      const price = currency.price || 0;
      const { locked, enough } = offer(currency);
      const label = price ? "Придбати за " + formatPrice(currency.id, price) : "Відкрити рахунок " + currency.code;
      const button = make("button", "primary-button bank-open-button", opening[currency.id] ? (price ? "Купуємо…" : "Відкриваємо…") : (locked ? "🔒 " : "") + label);
      button.setAttribute("type", "button");
      button.disabled = Boolean(opening[currency.id]) || status !== "ready" || locked || !enough;
      button.addEventListener("click", () => openAccount(currency.id));
      let note = price ? "Картка закрита. Її можна лише придбати: " + formatPrice(currency.id, price) + "." : "Рахунок ще не відкрито.";
      if (locked) note = currency.needsBitc
        ? "Відкриється, коли відкриєш усі клітинки поля Blue й купиш поле Bitc."
        : "Відкриється після купівлі поля Blue.";
      card.append(top, make("div", "bank-card-name", currency.name), make("p", "bank-card-note", note), button);
      return card;
    }

    function offer(currency) {
      return {
        locked: (Boolean(currency.needsExtraField) && !hasExtraField) || (Boolean(currency.needsBitc) && !bitcUnlocked),
        enough: !currency.price || balances[currency.balanceKey] >= currency.price
      };
    }

    function render() {
      draw();
      listeners.forEach((listener) => listener({ ...accounts }));
    }

    function draw() {
      const list = element("bankCards");
      const statusNode = element("bankStatus");
      if (statusNode) {
        statusNode.textContent = status === "loading" ? "Завантажуємо рахунки…" : message;
      }
      if (!list || !doc) return;
      if (status === "idle" || status === "loading" || (status === "error" && !Object.keys(accounts).length)) {
        list.replaceChildren();
        drawn = null;
        return;
      }
      const shown = CURRENCIES.filter((currency) => !currency.needsBitc || bitcAvailable || accounts[currency.id]);
      const brush = canStyle && Boolean(openStyle);
      // Mining changes the balances every second. When nothing else changed, only the sums are written anew: a card drawn
      // again under the finger would lose the press on its button.
      const key = JSON.stringify([status, brush, shown.map((currency) => (accounts[currency.id]
        ? [currency.id, accounts[currency.id].cardNumber, skins[currency.id]]
        : [currency.id, Boolean(opening[currency.id]), offer(currency)]))]);
      if (drawn && drawn.key === key) {
        Object.keys(drawn.amounts).forEach((id) => { drawn.amounts[id].textContent = balanceText(currencyById(id)); });
        syncActions(list);
        return;
      }
      const scrolled = list.scrollLeft; // the player may be on a swiped card: keep the position
      const amounts = {};
      list.replaceChildren(...shown.map((currency) => {
        const card = accounts[currency.id] ? buildCard(currency, accounts[currency.id]) : buildEmptyCard(currency);
        if (accounts[currency.id]) {
          amounts[currency.id] = amountOf(card);
          if (brush) card.append(buildBrush(currency));
        }
        if (card.dataset) card.dataset.currency = currency.id;
        return card;
      }));
      drawn = { key, amounts };
      list.scrollLeft = scrolled;
      watchCentredCard(list);
    }

    // The node with the sum: the second line of the balance (buildCard).
    const amountOf = (card) => card.children[2].children[1];

    // Writes the present balance and `number` into a card made by previewCard.
    function syncCard(card, currencyId, number) {
      amountOf(card).textContent = balanceText(currencyById(currencyId));
      card.children[3].textContent = formatCardNumber(number);
    }

    // The server has given the card another number.
    function setCardNumber(currencyId, cardNumber) {
      if (!accounts[currencyId] || !isValidCardNumber(cardNumber)) return;
      accounts[currencyId] = { currency: currencyId, cardNumber };
      render();
    }

    // Under an account that is not opened yet there are no action buttons (transfer, deposit, request, electricity).
    let watching = null;
    function syncActions(list) {
      const row = doc.querySelector && doc.querySelector(".bank-actions");
      if (!row || !list.getBoundingClientRect) return;
      const middle = list.getBoundingClientRect().left + list.clientWidth / 2;
      let best = null;
      Array.from(list.children).forEach((card) => {
        const box = card.getBoundingClientRect();
        const distance = Math.abs(box.left + box.width / 2 - middle);
        if (!best || distance < best.distance) best = { distance, card };
      });
      row.classList.toggle("no-account", Boolean(best && !accounts[best.card.dataset.currency]));
    }
    function watchCentredCard(list) {
      if (list.addEventListener && watching !== list) {
        watching = list;
        list.addEventListener("scroll", () => syncActions(list), { passive: true });
        enableMouseSwipe(list);
      }
      syncActions(list);
    }

    // Computer: the card row is swiped by dragging it with the mouse (touch screens and touchpads scroll it natively).
    // A drag that moved more than a few pixels does not count as a click on a card's button; on release the row
    // settles on the nearest card.
    function enableMouseSwipe(list) {
      let drag = null;
      let swallowClick = false;
      list.addEventListener("pointerdown", (event) => {
        if (event.pointerType !== "mouse" || event.button !== 0 || list.scrollWidth <= list.clientWidth) return;
        drag = { id: event.pointerId, x: event.clientX, left: list.scrollLeft, moved: false };
      });
      list.addEventListener("pointermove", (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const shift = event.clientX - drag.x;
        if (!drag.moved && Math.abs(shift) < 6) return;
        if (!drag.moved) {
          drag.moved = true;
          list.classList.toggle("dragging", true);
          if (list.setPointerCapture) list.setPointerCapture(drag.id);
        }
        list.scrollLeft = drag.left - shift;
      });
      const finish = (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const moved = drag.moved;
        const direction = Math.sign(drag.left - list.scrollLeft);
        drag = null;
        if (!moved) return;
        swallowClick = true;
        setTimeout(() => { swallowClick = false; }, 0);
        list.classList.toggle("dragging", false);
        settle(list, direction);
      };
      list.addEventListener("pointerup", finish);
      list.addEventListener("pointercancel", finish);
      list.addEventListener("click", (event) => {
        if (!swallowClick) return;
        swallowClick = false;
        event.preventDefault();
        event.stopPropagation();
      }, true);
      list.addEventListener("dragstart", (event) => event.preventDefault());
    }

    // Scroll to the card whose left edge is nearest; a drag of a third of a card already moves on to the next one.
    function settle(list, direction) {
      const cards = Array.from(list.children);
      if (!cards.length || !list.scrollTo) return;
      const view = doc.defaultView;
      const padding = parseFloat(view && view.getComputedStyle ? view.getComputedStyle(list).scrollPaddingLeft : "0") || 0;
      const base = list.getBoundingClientRect().left + padding;
      let best = null;
      cards.forEach((card) => {
        const offset = card.getBoundingClientRect().left - base;
        const width = card.getBoundingClientRect().width || 1;
        const score = Math.abs(offset - direction * width / 6);
        if (!best || score < best.score) best = { score, target: list.scrollLeft + offset };
      });
      const max = list.scrollWidth - list.clientWidth;
      list.scrollTo({ left: Math.max(0, Math.min(max, best.target)), behavior: "smooth" });
    }

    // The badge on the "Банк" button is shared: each part of the bank reports its own count.
    const badgeCounts = {};
    // "debt" is 1 while the player owes for electricity: the badge then shows a red "!" like the "Електроенергія" button.
    const BADGE_LABELS = { debt: "Є борг за електроенергію", bills: "Неоплачених рахунків за електроенергію", deposits: "Завершених депозитів", requests: "Нових запитів і сповіщень" };
    function setBadge(kind, count) {
      badgeCounts[kind] = count;
      const badge = element("bankBadge");
      if (!badge) return;
      const parts = Object.keys(BADGE_LABELS).filter((key) => badgeCounts[key]);
      const total = parts.reduce((sum, key) => sum + badgeCounts[key], 0);
      badge.hidden = total === 0;
      badge.textContent = badgeCounts.debt ? "!" : (total ? String(total) : "");
      badge.setAttribute("aria-label", parts.map((key) => BADGE_LABELS[key] + ": " + badgeCounts[key]).join(". "));
    }

    function setBalances(next) {
      if (!next) return;
      const updated = {
        cash: Math.max(0, Number(next.cash) || 0),
        cryp: Math.max(0, Number(next.cryp) || 0),
        blue: Math.max(0, Number(next.blue) || 0),
        bitc: Math.max(0, Number(next.bitc) || 0)
      };
      // Mining changes the balances every second: redraw only when a displayed value actually changed.
      const shownChanged = CURRENCIES.some((currency) => (
        formatBalance(currency.id, updated[currency.balanceKey]) !== formatBalance(currency.id, balances[currency.balanceKey])
      ));
      const unlockChanged = hasExtraField !== (next.hasExtraField === true)
        || bitcUnlocked !== (next.bitcUnlocked === true) || bitcAvailable !== (next.bitcAvailable === true);
      // `skins`: currency -> skin id, or nothing while the server does not know skins yet.
      const nextSkins = {};
      CURRENCIES.forEach(({ id }) => { if (next.skins && /^[a-z]+$/.test(next.skins[id] || "")) nextSkins[id] = next.skins[id]; });
      const skinsChanged = canStyle !== Boolean(next.skins) || JSON.stringify(skins) !== JSON.stringify(nextSkins);
      skins = nextSkins;
      canStyle = Boolean(next.skins);
      balances = updated;
      hasExtraField = next.hasExtraField === true;
      bitcUnlocked = next.bitcUnlocked === true;
      bitcAvailable = next.bitcAvailable === true;
      if (status === "ready" && (shownChanged || unlockChanged || skinsChanged)) render();
    }

    async function load() {
      const mySession = session;
      status = "loading";
      message = "";
      render();
      try {
        // The Bitc account is read on its own terms: until the new firestore.rules are published (the page is published
        // when the pull request is merged, the rules right after), reading it is refused, and that must never break the
        // other cards. A refused Bitc read counts as "no Bitc card".
        const snapshots = await Promise.all(CURRENCIES.map((currency) => {
          const read = db.collection(COLLECTION_ACCOUNTS).doc(accountDocId(uid, currency.id)).get();
          return currency.needsBitc ? read.catch(() => ({ exists: false })) : read;
        }));
        if (mySession !== session) return;
        accounts = {};
        snapshots.forEach((snapshot, index) => {
          if (!snapshot.exists) return;
          const account = parseAccount(uid, CURRENCIES[index].id, snapshot.data());
          if (account) accounts[CURRENCIES[index].id] = account;
        });
        status = "ready";
        message = "";
      } catch (error) {
        if (mySession !== session) return;
        console.error("Не вдалося завантажити банківські рахунки:", error);
        status = "error";
        message = "Банк недоступний — перевір правила Firestore (опублікуй оновлений firestore.rules).";
      }
      render();
    }

    // The server picks the card number and creates both documents; the browser never writes them.
    async function openAccount(currencyId) {
      const currency = currencyById(currencyId);
      if (!currency || !db || !functions || !uid || status !== "ready") return false;
      if (accounts[currencyId] || opening[currencyId]) return false;
      const mySession = session;
      opening[currencyId] = true;
      message = "";
      render();
      let opened = false;
      try {
        const response = await functions.httpsCallable("openBankAccount")({ currency: currencyId });
        const cardNumber = response && response.data && response.data.cardNumber;
        if (!isValidCardNumber(cardNumber)) throw new Error("Сервер повернув некоректний номер картки");
        opened = true;
        if (mySession === session) accounts[currencyId] = { currency: currencyId, cardNumber };
      } catch (error) {
        console.error("Не вдалося відкрити рахунок " + currency.code + ":", error);
        const declined = error && error.code === "functions/failed-precondition" && error.message;
        if (mySession === session) message = declined ? error.message : "Не вдалося " + (currency.price ? "придбати картку " : "відкрити рахунок ") + currency.code + ". Спробуй ще раз.";
      }
      if (mySession === session) {
        delete opening[currencyId];
        render();
      }
      return opened;
    }

    function start(database, playerUid, functionsClient) {
      stop();
      if (!database || !playerUid) return;
      db = database;
      functions = functionsClient || null;
      uid = playerUid;
      load();
    }

    function stop() {
      session += 1;
      db = null;
      functions = null;
      uid = null;
      status = "idle";
      message = "";
      accounts = {};
      opening = {};
      hasExtraField = false;
      bitcUnlocked = false;
      bitcAvailable = false;
      skins = {};
      canStyle = false;
      render();
    }

    return {
      start, stop, setBalances, setBadge, render, openAccount, previewCard, syncCard, setCardNumber,
      onStyle: (open) => { openStyle = open; },
      subscribe: (next) => { listeners.push(next); },
      balances: () => ({ ...balances }),
      _state: () => ({ status, message, accounts: { ...accounts }, balances: { ...balances } })
    };
  }

  return {
    COLLECTION_ACCOUNTS, COLLECTION_CARD_NUMBERS, CURRENCIES,
    currencyById, accountDocId, isValidCardNumber,
    formatCardNumber, formatBalance, formatPrice, parseAccount, create
  };
});
