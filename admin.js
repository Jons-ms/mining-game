/* The admin console of CRYP (admin.html). Every power is on the server (functions/index.js, adminAction;
 * functions/lib/admin-service.js): this page only shows what the server returns and sends what the admin pressed.
 *
 * A player who is not an administrator gets "permission-denied" for every call here, so the page is useless to them;
 * the entries to it (the Адмін button of the game and of the laboratory) are shown only to the accounts the server
 * itself marked as administrators when they logged in (initPlayer -> { admin: true }).
 */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const text = (value) => String(value == null ? "" : value);
  const escape = (value) => text(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const money = (value) => Number(value || 0).toLocaleString("uk-UA", { maximumFractionDigits: 2 });
  const when = (ms) => (ms ? new Date(ms).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" }) : "—");
  const ago = (ms) => {
    if (!ms) return "ніколи";
    const minutes = Math.round((Date.now() - ms) / 60000);
    if (minutes < 2) return "зараз у грі";
    if (minutes < 60) return `${minutes} хв тому`;
    const hours = Math.round(minutes / 60);
    return hours < 48 ? `${hours} год тому` : `${Math.round(hours / 24)} дн тому`;
  };

  let call = null; // the callable, once Firebase is ready
  let me = null; // the UID of the admin who is looking: an admin never revokes or deletes themselves
  let data = { overview: null, players: [], log: [], treasury: null, coinBot: null };
  let busy = false;

  function say(message, kind = "info") {
    const box = $("adminMessage");
    box.textContent = text(message);
    box.hidden = !message;
    box.className = "admin-message" + (kind === "error" ? " is-error" : kind === "ok" ? " is-ok" : "");
  }

  // One request to the server. Everything the console does goes through here, so one place shows the error.
  async function send(payload, { quiet = false } = {}) {
    if (busy) return null;
    busy = true;
    document.body.classList.add("is-busy");
    try {
      const answer = await call({ payload });
      const result = (answer && answer.data) || {};
      if (result.overview) data.overview = result.overview;
      if (result.players) data.players = result.players;
      if (result.log) data.log = result.log;
      if (result.treasury) data.treasury = result.treasury;
      if (result.coinBot) data.coinBot = result.coinBot;
      if (!quiet) say("");
      render();
      return result;
    } catch (error) {
      say((error && error.message) || "Сервер не відповів. Спробуй ще раз.", "error");
      return null;
    } finally {
      busy = false;
      document.body.classList.remove("is-busy");
    }
  }

  // ---- The overview ----

  function renderOverview() {
    const view = data.overview;
    if (!view) return;
    const cards = [
      ["Гравців", view.players, `заблокованих: ${view.banned}`],
      ["Курс CRYP", money(view.rates.cryp) + " ₴", "курс Blue: " + money(view.rates.blue) + " ₴"],
      ["Лотів на Аукціоні", view.auction.lots + view.auction.bids, `замовлень: ${view.auction.orders}, з них ботових лотів: ${view.auction.ofBot}`],
      ["Монет у продажу", view.coins.open, `пропозицій: ${view.coins.offers}, резерв: ${money(view.coins.reserve)} ₴`]
    ];
    $("adminStats").innerHTML = cards.map(([name, value, note]) => `<div class="stat-card"><span>${escape(name)}</span><strong>${escape(value)}</strong><small>${escape(note)}</small></div>`).join("");
    const rows = [
      ["Бот підтримки ринку", view.bot.on ? "увімкнено" : "вимкнено", view.bot.on ? "ok" : "warn"],
      ["Адміністраторів", String(view.admins.length), view.admins.length >= 2 ? "ok" : "warn"],
      ["Останній гравець у грі", ago(view.online), view.online && Date.now() - view.online < 3600000 ? "ok" : "warn"],
      ["Готових до купівлі лотів", String(view.auction.lots), view.auction.lots > 0 ? "ok" : "warn"],
      ["Замовлень на дошці", String(view.auction.orders), view.auction.orders > 0 ? "ok" : "warn"],
      ["Пропозицій монет", String(view.coins.offers), view.coins.offers > 0 ? "ok" : "warn"]
    ];
    $("adminHealth").innerHTML = rows.map(([name, value, kind]) => `<div class="admin-health-row"><span class="dot ${kind}"></span><span>${escape(name)}</span><strong>${escape(value)}</strong></div>`).join("");
  }

  // ---- The treasury ----

  // What the game has taken out of circulation for good: the light, the fees, the penalties, the shops. Read-only: the
  // console shows it and can do nothing with it, and no player ever sees this screen (functions/lib/treasury.js).
  function renderTreasury() {
    const view = data.treasury;
    if (!view) return;
    const coin = (value, name) => (value > 0 ? `${money(value)} ${name}` : "");
    const crypto = [coin(view.totals.cryp, "CRYP"), coin(view.totals.blue, "Blue"), coin(view.totals.bitc, "Bitc")].filter(Boolean).join(", ");
    const top = view.rows[0];
    const cards = [
      ["У казні", money(view.totals.uah) + " ₴", crypto ? "а ще: " + crypto : "криптовалюта ще не виводилась"],
      ["Частка від усіх грошей", view.share === undefined ? "—" : view.share + " %", view.inGame === undefined ? "" : `у гравців зараз: ${money(view.inGame)} ₴`],
      ["Операцій", money(view.operations), view.last ? "останнє: " + when(view.last.at) : "поки нічого не виводилось"],
      ["Найбільша стаття", top ? top.label : "—", top ? money(top.uah) + " ₴" : ""]
    ];
    $("treasuryStats").innerHTML = cards.map(([name, value, note]) => `<div class="stat-card"><span>${escape(name)}</span><strong>${escape(value)}</strong><small>${escape(note)}</small></div>`).join("");
    $("treasuryWhen").textContent = view.updatedAt ? "оновлено " + when(view.updatedAt) : "";
    const most = view.groups.reduce((max, group) => Math.max(max, group.uah), 0);
    $("treasuryBars").innerHTML = view.groups.map((group) => `<div class="treasury-bar is-${escape(group.id)}"><span>${escape(group.label)} <small class="admin-count">${group.n} оп.</small></span><strong>${escape(money(group.uah))} ₴</strong><span class="track"><span class="fill" style="width: ${most > 0 ? Math.round(100 * group.uah / most) : 0}%"></span></span></div>`).join("");
    const head = `<thead><tr><th>Стаття</th><th>₴</th><th>CRYP</th><th>Blue</th><th>Bitc</th><th>Операцій</th></tr></thead>`;
    const rows = view.rows.map((row) => `<tr><td>${escape(row.label)}</td><td>${money(row.uah)}</td><td>${row.cryp ? money(row.cryp) : "—"}</td><td>${row.blue ? money(row.blue) : "—"}</td><td>${row.bitc ? money(row.bitc) : "—"}</td><td>${row.n}</td></tr>`);
    $("treasuryTable").innerHTML = head + `<tbody>${rows.join("") || '<tr><td colspan="6">Поки з гри нічого не виводилось.</td></tr>'}</tbody>`;
  }

  // ---- The players ----

  function renderPlayers() {
    const filter = text($("playersFilter").value).trim().toLowerCase();
    const list = data.players.filter((one) => !filter || text(one.nick).toLowerCase().includes(filter));
    $("playersCount").textContent = `${list.length} / ${data.players.length}`;
    const head = `<thead><tr><th>Нікнейм</th><th>Капітал</th><th>₴</th><th>CRYP</th><th>Blue</th><th>Bitc</th><th>Карти</th><th>У грі</th><th>Дії</th></tr></thead>`;
    const rows = list.map((one) => {
      const marks = [one.admin ? '<span class="admin-chip is-admin">адмін</span>' : "", one.banned ? '<span class="admin-chip is-banned">бан</span>' : "", one.hasLab ? '<span class="admin-chip">лаб</span>' : ""].join("");
      const buttons = [
        `<button type="button" class="link-button" data-act="give" data-uid="${escape(one.uid)}">Нарахувати</button>`,
        // An admin is never banned and never deleted while they are an admin (the server refuses it too): first revoke.
        one.admin ? "" : `<button type="button" class="link-button" data-act="${one.banned ? "unban" : "ban"}" data-uid="${escape(one.uid)}">${one.banned ? "Розблокувати" : "Блокувати"}</button>`,
        one.uid === me ? "" : `<button type="button" class="link-button" data-act="${one.admin ? "revoke" : "grant"}" data-uid="${escape(one.uid)}">${one.admin ? "Зняти адміна" : "Зробити адміном"}</button>`,
        // Signing in AS the player, to see the game as they do. Not for an admin (that would be a takeover) or for oneself.
        one.admin || one.uid === me ? "" : `<button type="button" class="link-button" data-act="enter" data-uid="${escape(one.uid)}">Зайти як</button>`,
        one.admin ? "" : `<button type="button" class="link-button is-danger" data-act="remove" data-uid="${escape(one.uid)}">Видалити</button>`
      ].join(" ");
      return `<tr><td><strong>${escape(one.nick)}</strong>${marks}</td><td>${money(one.capital)}</td><td>${money(one.cash)}</td><td>${money(one.cryp)}</td><td>${money(one.blue)}</td><td>${money(one.bitc)}</td><td>${one.gpus}</td><td title="${escape(when(one.seenAt))}">${escape(ago(one.seenAt))}</td><td class="admin-row-actions">${buttons}</td></tr>`;
    });
    $("playersTable").innerHTML = head + `<tbody>${rows.join("") || '<tr><td colspan="9">Нікого не знайдено.</td></tr>'}</tbody>`;
  }

  function renderLog() {
    const head = `<thead><tr><th>Коли</th><th>Що</th><th>Кого</th><th>Деталі</th></tr></thead>`;
    const names = { give: "нарахування", ban: "блокування", unban: "розблокування", grant: "надано адміна", revoke: "знято адміна", remove: "видалення", bot: "налаштування бота", tick: "крок бота", restock: "поповнення складу", impersonate: "вхід як гравець",
      coinBot: "налаштування бота монет", coinTick: "крок бота монет", coinCreate: "нова монета бота", coinAgain: "нова партія монети", coinPrice: "ціна монети", coinBoost: "внесок у резерв", coinClose: "закрито партію", coinForceClose: "партію закрито достроково", coinDelete: "монету видалено" };
    const rows = data.log.map((line) => {
      const details = Object.entries(line).filter(([key]) => !["id", "at", "by", "what", "uid", "nick"].includes(key)).map(([key, value]) => `${key}: ${typeof value === "object" ? JSON.stringify(value) : value}`).join(", ");
      return `<tr><td>${escape(when(line.at))}</td><td>${escape(names[line.what] || line.what)}</td><td>${escape(line.nick || "—")}</td><td>${escape(details)}</td></tr>`;
    });
    $("logTable").innerHTML = head + `<tbody>${rows.join("") || '<tr><td colspan="4">Поки порожньо.</td></tr>'}</tbody>`;
  }

  // ---- The bot ----

  const FIELDS = [
    ["on", "Увімкнути бота", "checkbox", "Поки вимкнено, бот не робить нічого."],
    ["lots", "Лотів «купити одразу»", "number", "Скільки лотів бота має бути на Аукціоні."],
    ["bids", "Торгів (ставки)", "number", "Скільки аукціонних торгів бота йде водночас."],
    ["hours", "Тривалість торгів, год", "number", "6, 24 або 48."],
    ["orders", "Замовлень на купівлю", "number", "Щоб гравцеві завжди було кому продати деталь чи карту."],
    ["coinOffers", "Пропозицій монети", "number", "Скільки пропозицій бота тримати на кожну чужу монету."],
    ["coinBuy", "Монет купувати", "number", "Скільки монет однієї партії бот викуповує, щоб випуск монети мав сенс."],
    ["mark", "Націнка", "number", "У скільки разів бот просить більше, ніж коштує річ (1.2 = +20 %)."],
    ["floor", "Нижня межа ціни", "number", "Частка справжньої вартості, нижче якої бот не продає й не замовляє."],
    ["spend", "Витрати за крок, ₴", "number", "Більше за це бот за один крок не витратить."],
    ["minVault", "Мінімум у сховищі, ₴", "number", "Якщо в сховищі адміна менше — бот тільки продає."]
  ];

  function renderBot() {
    const bot = data.overview && data.overview.bot;
    if (!bot) return;
    $("botForm").innerHTML = FIELDS.map(([key, label, kind, note]) => (kind === "checkbox"
      ? `<label class="admin-field is-check"><input type="checkbox" data-bot="${key}" ${bot[key] ? "checked" : ""}><span><strong>${escape(label)}</strong><small>${escape(note)}</small></span></label>`
      : `<label class="admin-field"><span><strong>${escape(label)}</strong><small>${escape(note)}</small></span><input type="number" step="any" data-bot="${key}" value="${escape(bot[key])}"></label>`)).join("");
  }

  const botFromForm = () => {
    const set = {};
    $("botForm").querySelectorAll("[data-bot]").forEach((input) => {
      set[input.dataset.bot] = input.type === "checkbox" ? input.checked : Number(input.value);
    });
    return set;
  };
  // What is typed in the form but not saved yet. A tick reads the SAVED settings, so pressing "run now" with the switch
  // just ticked would do nothing and then draw the switch off again — the form is saved first instead.
  const botUnsaved = () => {
    const bot = data.overview && data.overview.bot;
    const form = botFromForm();
    return Boolean(bot) && Object.keys(form).some((key) => form[key] !== bot[key]);
  };

  function render() {
    renderOverview();
    renderPlayers();
    renderLog();
    renderBot();
    renderTreasury();
    if (window.CrypAdminCoins) window.CrypAdminCoins.render(); // the tab «Бот монет» (admin-coins.js)
  }

  // ---- Asking before something that cannot be undone ----

  let onOk = null;
  function ask(title, body, ok, yes = "Підтвердити") {
    $("adminModalTitle").textContent = title;
    $("adminModalBody").innerHTML = body;
    $("adminModalOk").textContent = yes;
    $("adminModalOk").disabled = false; // a window that asks for more than a click switches it off itself (admin-coins.js)
    $("adminModalOk").classList.remove("is-danger");
    onOk = ok;
    $("adminModal").hidden = false;
    const first = $("adminModalBody").querySelector("input");
    if (first) first.focus();
  }
  const closeModal = () => { $("adminModal").hidden = true; onOk = null; };

  function playerOf(uid) {
    return data.players.find((one) => one.uid === uid) || { uid, nick: "?" };
  }

  const WALLETS = [["uah", "₴"], ["cryp", "CRYP"], ["blue", "Blue"], ["bitc", "Bitc"]];
  const label = (id) => (WALLETS.find(([key]) => key === id) || [id, id])[1];
  // What the player has in both banks: the ordinary one (the balance of the farm) and the vault of the laboratory.
  function purses(player) {
    const bank = { uah: player.cash, cryp: player.cryp, blue: player.blue, bitc: player.bitc };
    const vault = (player.lab && player.lab.vault) || null;
    const row = ([id, name]) => `<tr><td>${escape(name)}</td><td>${money(bank[id])}</td><td>${vault ? money(vault[id]) : "—"}</td></tr>`;
    return `<table class="admin-table admin-purses"><thead><tr><th></th><th>Банк</th><th>Сховище</th></tr></thead><tbody>${WALLETS.map(row).join("")}</tbody></table>`
      + (vault ? "" : '<p class="small-note">Лабораторії ще немає, тож і Сховища теж.</p>');
  }

  const ACTS = {
    async give(one) {
      // The balances come from the server, not from the list: the list has no vault, and it may be a minute old.
      const answer = await send({ do: "player", uid: one.uid }, { quiet: true });
      const player = (answer && answer.player) || one;
      const hasLab = Boolean(player.lab);
      // Adding and taking away are two buttons, not a minus in front of the number: a phone's number keyboard has no
      // minus key at all, and "take away 5000" is plainer than "add -5000".
      ask(`Гроші гравця: ${one.nick}`, `<p class="hint">Bitc не нараховують і не забирають: його курс рахує сама гра з того, скільки Bitc реально в гравців.</p>
        ${purses(player)}
        <div class="admin-field"><span><strong>Що зробити</strong></span>
          <div class="admin-switch" id="askDirection">
            <button type="button" data-sign="1" class="is-on">Нарахувати</button>
            <button type="button" data-sign="-1">Забрати</button>
          </div>
        </div>
        <label class="admin-field"><span><strong>Де</strong></span><select id="askWhere"><option value="bank">Банк (баланс ферми)</option><option value="vault"${hasLab ? "" : " disabled"}>Сховище лабораторії</option></select></label>
        <label class="admin-field"><span><strong>Валюта</strong></span><select id="askCurrency"><option value="uah">гривні</option><option value="cryp">CRYP</option><option value="blue">Blue</option></select></label>
        <label class="admin-field"><span><strong>Скільки</strong></span>
          <span class="admin-amount"><input id="askAmount" type="number" min="0" step="any" value="10000"><button type="button" id="askAll">усе</button></span>
          <small id="askNow"></small>
        </label>`,
      async () => {
        const amount = Math.abs(Number($("askAmount").value)) * sign();
        const result = await send({ do: "give", uid: one.uid, where: $("askWhere").value, currency: $("askCurrency").value, amount });
        if (result) {
          const made = result.result || {};
          say(`${made.nick}: ${made.given > 0 ? "нараховано" : "знято"} ${money(Math.abs(made.given))} ${label(made.currency)} (${made.where === "vault" ? "Сховище" : "Банк"}). Лишилось: ${money(made.left)}.`, "ok");
        }
      });
      // The three controls talk to each other: the line under the field always says what the player has in the wallet
      // that is chosen right now, and "усе" fills exactly that.
      const sign = () => Number($("askDirection").querySelector(".is-on").dataset.sign);
      const have = () => {
        const id = $("askCurrency").value;
        return Number(($("askWhere").value === "vault" ? (player.lab && player.lab.vault) || {} : { uah: player.cash, cryp: player.cryp, blue: player.blue })[id]) || 0;
      };
      const show = () => { $("askNow").textContent = `Зараз у гравця: ${money(have())} ${label($("askCurrency").value)}`; };
      $("askDirection").addEventListener("click", (event) => {
        const button = event.target.closest("[data-sign]");
        if (!button) return;
        $("askDirection").querySelectorAll("button").forEach((one) => one.classList.toggle("is-on", one === button));
      });
      $("askWhere").addEventListener("change", show);
      $("askCurrency").addEventListener("change", show);
      $("askAll").addEventListener("click", () => { $("askAmount").value = have(); });
      show();
    },
    enter(one) {
      ask(`Зайти в гру як ${one.nick}`, `<p class="hint">Відкриє гру в новій вкладці, де ти побачиш усе очима цього гравця. Це <strong>не його пароль</strong> — паролів не бачить ніхто, навіть сервер: це одноразовий тимчасовий вхід. Сесія живе лише в цій вкладці й зникає, щойно її закрити; твій власний акаунт у інших вкладках лишається як був.</p>
        <p class="hint">У цьому режимі ти дієш від імені гравця — зокрема можеш витратити його кошти. Угорі буде помітна смужка, що це режим адміністратора.</p>`,
      async () => {
        const result = await send({ do: "impersonate", uid: one.uid });
        if (!result) return;
        const token = result.result && result.result.token;
        if (!token) { say("Сервер не повернув тимчасовий вхід.", "error"); return; }
        // The token rides in the URL fragment, which the browser never sends to a server; the game clears it at once.
        const tab = window.open("index.html#imp=" + encodeURIComponent(token), "_blank", "noopener");
        if (tab) say(`Відкрито гру як ${one.nick} у новій вкладці.`, "ok");
        else say("Не вдалося відкрити вкладку — дозволь спливні вікна для цього сайту.", "error");
      });
    },
    ban(one) {
      ask(`Заблокувати: ${one.nick}`, `<p class="hint">Акаунт більше не зможе грати, торгувати й переказувати гроші. Нічого не стирається — блокування можна зняти.</p>
        <label class="admin-field"><span><strong>Причина (побачать лише адміни)</strong></span><input id="askReason" type="text" maxlength="200" placeholder="наприклад: використання помилки гри"></label>`,
      () => send({ do: "ban", uid: one.uid, reason: $("askReason").value }));
    },
    unban(one) {
      ask(`Розблокувати: ${one.nick}`, "<p class=\"hint\">Акаунт зможе грати далі, усе його лишилось на місці.</p>", () => send({ do: "unban", uid: one.uid }));
    },
    grant(one) {
      ask(`Зробити адміном: ${one.nick}`, "<p class=\"hint\">Цей акаунт отримає консоль: побачить усіх гравців, зможе блокувати, видаляти й підтримувати ринок.</p>", () => send({ do: "grant", uid: one.uid }));
    },
    revoke(one) {
      ask(`Зняти адміна: ${one.nick}`, "<p class=\"hint\">Акаунт лишиться звичайним гравцем. Останнього адміністратора зняти не можна.</p>", () => send({ do: "revoke", uid: one.uid }));
    },
    remove(one) {
      ask(`Видалити назавжди: ${one.nick}`, `<p class="hint">Буде стерто все: збереження, лабораторію з картами, банківські рахунки, депозити й сам вхід у гру. Це неможливо скасувати.</p>
        <label class="admin-field"><span><strong>Впиши нікнейм, щоб підтвердити</strong></span><input id="askNick" type="text" autocomplete="off" placeholder="${escape(one.nick)}"></label>`,
      () => {
        if (text($("askNick").value).trim() !== one.nick) {
          say("Нікнейм не збігається — нічого не видалено.", "error");
          return null;
        }
        return send({ do: "remove", uid: one.uid, confirm: true });
      });
    }
  };

  // For the tab «Бот монет», which is a file of its own (admin-coins.js).
  window.CrypAdmin = { send, say, ask, money, when, escape, view: () => data.coinBot };

  // ---- Start ----

  async function start() {
    const firebase = window.crypFirebase;
    if (!firebase || !firebase.ready || !firebase.functions) {
      say("Firebase не завантажився. Перезавантаж сторінку.", "error");
      return;
    }
    firebase.auth.onAuthStateChanged(async (user) => {
      if (!user) {
        $("adminWho").textContent = "Потрібен вхід";
        say("Увійди в гру тим самим акаунтом, а тоді повернись сюди.", "error");
        $("adminMain").hidden = true;
        return;
      }
      call = firebase.functions.httpsCallable("adminAction");
      me = user.uid;
      $("adminWho").textContent = user.email || user.displayName || "адміністратор";
      const answer = await send({ do: "overview" }, { quiet: true });
      if (!answer) {
        $("adminMain").hidden = true;
        return;
      }
      $("adminMain").hidden = false;
      await send({ do: "players" }, { quiet: true });
      say("");
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".admin-tabs .nav-button").forEach((button) => {
      button.addEventListener("click", () => {
        document.querySelectorAll(".admin-tabs .nav-button").forEach((one) => one.classList.toggle("active", one === button));
        document.querySelectorAll(".admin-tab").forEach((section) => { section.hidden = section.id !== "tab-" + button.dataset.tab; });
        // The treasury is one read more, so it is asked for only when somebody opens its tab.
        if (button.dataset.tab === "treasury" && !data.treasury) send({ do: "treasury" }, { quiet: true });
        if (button.dataset.tab === "coins") send({ do: "coinBot" }, { quiet: true });
      });
    });
    $("playersFilter").addEventListener("input", renderPlayers);
    $("adminRefresh").addEventListener("click", async () => {
      await send({ do: "overview" });
      await send({ do: "players" });
      if (data.treasury) await send({ do: "treasury" }, { quiet: true });
      if (data.coinBot) await send({ do: "coinBot" }, { quiet: true });
    });
    $("playersTable").addEventListener("click", (event) => {
      const button = event.target.closest("[data-act]");
      if (!button) return;
      const act = ACTS[button.dataset.act];
      if (act) act(playerOf(button.dataset.uid));
    });
    $("botSave").addEventListener("click", () => send({ do: "bot", set: botFromForm() }).then((result) => { if (result) say("Налаштування бота збережено.", "ok"); }));
    $("botTick").addEventListener("click", async () => {
      // Whatever is in the form counts as what the admin meant: it is saved first, so one press is enough.
      const saved = botUnsaved() ? await send({ do: "bot", set: botFromForm() }) : true;
      if (!saved) return;
      const result = await send({ do: "tick" });
      if (!result) return;
      const report = result.result || {};
      $("botOut").hidden = false;
      $("botOut").textContent = report.on === false
        ? "Бот вимкнений. Постав галочку «Увімкнути бота» — і натисни цю кнопку ще раз."
        : `Зроблено: ${(report.ran || []).length}\n${(report.ran || []).map((step) => "· " + JSON.stringify(step)).join("\n")}\n\nВідмовлено: ${(report.failed || []).length}\n${(report.failed || []).map((line) => "· " + line).join("\n")}`;
    });
    $("botRestock").addEventListener("click", async () => {
      const result = await send({ do: "restock" });
      if (!result) return;
      const made = result.result || {};
      say(`Склад поповнено: ${money(made.uah)} ₴, карт: ${made.cards}, видів деталей: ${made.parts}.`, "ok");
    });
    $("adminModalCancel").addEventListener("click", closeModal);
    $("adminModalOk").addEventListener("click", async () => {
      const run = onOk;
      closeModal();
      if (run) await run();
    });
    $("adminModal").addEventListener("click", (event) => { if (event.target === $("adminModal")) closeModal(); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("adminModal").hidden) closeModal(); });
    start();
  });
})();
