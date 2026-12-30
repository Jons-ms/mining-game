/* The tab «Бот монет» of the admin console: the coins the market maker issues itself (functions/lib/coin-bot.js). It shows
 * what the server returned (`coinBot`) and sends what the admin pressed; every check is on the server. The coins are drawn
 * by lab-paint.js, the same code that draws them for the players.
 */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const { send, say, ask, money, when, escape, view } = window.CrypAdmin;
  const FEE = 0.03; // FEE: what giving a coin back to the reserve costs the player (functions/lib/lab-coins.js)
  const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? one : a > 1 && a < 5 && (b < 12 || b > 14) ? few : many; };
  const coinsWord = (n) => `${money(n)} ${plural(n, "монета", "монети", "монет")}`;
  const date = (ms) => new Date(ms).toLocaleDateString("uk-UA", { day: "numeric", month: "long" });

  // ---- The picture of a coin ----

  // `turn`: 0 is the front, Math.PI the reverse.
  function face(coin, turn) {
    const paint = window.CrypLabPaint;
    if (!paint) return "";
    try {
      const painter = new paint.Painter(() => ({ paints: {}, metals: {}, drawings: {}, ...(coin.look.made || {}) }), () => coin.nick || "CRYP"), node = document.createElement("canvas");
      painter.coinSheet({ ...coin.look, name: coin.name, tick: coin.tick, fx: "none" }, 1, turn, false).show(node);
      return node.toDataURL();
    } catch (error) {
      console.warn("coin not drawn:", error);
      return "";
    }
  }
  const faces = new Map(); // emptied when it gets long: every letter that is typed makes a picture
  function picture(coin, turn = 0) {
    const key = JSON.stringify([coin.look, coin.tick, coin.nick, turn]);
    if (faces.size > 80) faces.clear();
    if (!faces.has(key)) faces.set(key, face(coin, turn));
    return `<img class="coinbot-face" alt="" src="${faces.get(key)}">`;
  }

  const both = (coin) => `<figure>${picture(coin)}<figcaption>Лицьовий бік</figcaption></figure><figure>${picture(coin, Math.PI)}<figcaption>Зворотний бік</figcaption></figure>`;
  const BACKS = [["words", "Напис"], ["one", "Номінал"], ["sign", "Імʼя автора"], ["chip", "Чип"], ["gpu", "Відеокарта"]];

  // ---- What the numbers mean ----

  // What a buyer gets for 100 UAH who gives the coin back to the reserve in 30 days.
  const after30 = ({ back, grow }) => Math.round(back * (1 + grow / 100) ** 30 * (1 - FEE));
  function forecast({ n, price, back, grow }, on = true) {
    const cost = n * price * back / 100, get = after30({ back, grow: on ? grow : 0 });
    return `У резерв зі Сховища піде <strong>${money(cost)} ₴</strong>. Якщо продати все, прийде <strong>${money(n * price)} ₴</strong>. `
      + `Гравець, який купить на 100 ₴, може здати монети назад: одразу за ${Math.round(back * (1 - FEE))} ₴, через 30 днів${on && grow ? ", якщо бот працюватиме," : " (без зростання резерву)"} — приблизно за <strong>${get} ₴</strong>.`;
  }

  // «Що таке забезпечення?» in the window of a new batch, with the numbers that are typed there.
  function why({ price, back, grow }, on) {
    const row = (from, to, words) => `<li${back >= from && back <= to ? ' class="is-now"' : ""}><strong>${from}–${to} %</strong> ${words}</li>`;
    return `<p>Це частина ціни, яку бот одразу кладе в резерв монети. За гроші з резерву гравець може будь-коли здати монету назад, навіть якщо її ніхто не купує.</p>
      <p>Зараз за кожною монетою ціною ${money(price)} ₴ лежатиме <strong>${money(price * back / 100)} ₴</strong>. Якщо гравець здасть її одразу, отримає ${money(price * back / 100 * (1 - FEE))} ₴: 3 % — комісія.${on && grow ? ` Поки бот увімкнений, резерв щодня росте на ${money(grow)} %.` : ""}</p>
      <ul>${row(10, 59, "Боту дешевше, але гравець ризикує більше.")}${row(60, 79, "Середина: підходить для більшості монет.")}${row(80, 95, "Гравцеві майже без ризику, але боту дорожче.")}</ul>
      <p>Більше забезпечення — охочіше купують. Згодом його можна підсилити кнопкою «Додати в резерв», але забрати гроші, поки партія відкрита, не можна.</p>`;
  }

  // ---- The state ----

  function planText({ settings, next, coins, others, now }) {
    if (!settings.on) return "Сам нічого не робить: не випускає монет і не поповнює резерв. Уже випущені монети продаються далі, кнопки нижче працюють.";
    const wait = next && next.why === "enough" ? `Зараз у продажу достатньо монет (${settings.keep}). Наступна вийде, коли одну розкуплять.`
      : next && next.why === "slots" ? "На Ринку вже найбільша кількість монет цього акаунта. Наступна вийде, коли закриється одна з партій."
        : next && next.at > now ? `Наступна монета — ${date(next.at)}, близько ${new Date(next.at).toLocaleTimeString("uk-UA", { timeStyle: "short" })}.`
          : "Нова монета вийде протягом 30 хвилин.";
    return `${wait} ${others ? `Монет від гравців на Ринку: ${others}.` : coins.some((coin) => coin.open) ? "Інших монет на Ринку зараз немає." : ""}`;
  }

  function card(coin) {
    const part = coin.issued ? Math.round(100 * coin.sold / coin.issued) : 0, act = (name, label, kind = "secondary-button", off = "") => `<button type="button" class="${kind}" data-coin="${escape(coin.id)}" data-do="${name}"${off ? ` disabled title="${escape(off)}"` : ""}>${label}</button>`;
    const early = coin.closesAt > view().now, remove = act("remove", "Видалити", "secondary-button is-danger"); // the clock of the server
    const status = !coin.open ? '<span class="admin-chip">партію закрито</span>' : coin.unsold ? '<span class="admin-chip is-admin">у продажу</span>' : '<span class="admin-chip is-admin">усе розкупили</span>';
    const facts = coin.open
      ? [["Ціна продажу", coin.unsold ? money(coin.price) + " ₴" : "—"], ["Ціна резерву", money(coin.worth) + " ₴"], ["У резерві", money(coin.reserve) + " ₴"], ["Виручка", money(coin.earned) + " ₴"]]
      : [["Була у продажу", date(coin.openedAt)], ["Остання ціна резерву", money(coin.worth) + " ₴"], ["Залишок резерву", money(coin.rest) + " ₴"]];
    return `<article class="coinbot-card">
      <div class="coinbot-sides">${picture(coin)}${picture(coin, Math.PI)}</div>
      <div class="coinbot-body">
        <h3>${escape(coin.name)} <span>${escape(coin.tick)}</span>${status}</h3>
        <p class="small-note">Автор для гравців: ${escape(coin.nick)} · партія ${coin.batch}${coin.open ? ` · до ${date(coin.closesAt)}` : ""}</p>
        ${coin.open ? `<div class="coinbot-sold"><span class="track"><span class="fill" style="width:${part}%"></span></span><small>Продано ${money(coin.sold)} з ${money(coin.issued)}</small></div>` : ""}
        <dl>${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}</dl>
        <div class="admin-actions">${coin.open
    ? act("price", "Змінити ціну", "secondary-button", coin.unsold ? "" : "Усі монети вже продано") + act("boost", "Додати в резерв") + (early ? act("force", "Закрити достроково", "secondary-button is-danger") : act("close", "Закрити партію")) + remove
    : act("again", "Випустити знову", "primary-button") + remove}</div>
      </div>
    </article>`;
  }

  const FIELDS = [
    ["keep", "Скільки монет тримати у продажу", "Коли розкуплять одну, бот випустить наступну."],
    ["every", "Перерва між випусками, днів", "Щоб нові монети не з'являлись занадто часто."],
    ["n", "Монет у партії", "Стільки матиме кожна нова монета."],
    ["price", "Ціна однієї, ₴", "За цю ціну бот виставить усю партію."],
    ["back", "Забезпечення, % ціни", "Ця частина одразу йде в резерв: гравець завжди може здати монету й повернути її."],
    ["grow", "Зростання резерву, % на день", "Бот щодня докладає гроші, тож монета дорожчає. 0 — не докладає."],
    ["minVault", "Не чіпати у Сховищі, ₴", "Нижче цієї суми бот сам нічого не витрачає."]
  ];
  const field = (id, label, note, value, [, least, most, whole], attr = "") => `<label class="admin-field"><span><strong>${label}</strong><small>${note}</small></span><input type="number" inputmode="decimal" min="${least}" max="${most}" step="${whole ? 1 : "any"}" id="${id}" value="${escape(value)}" ${attr}></label>`;
  let shown = ""; // the settings the form was drawn from: what is typed and not saved must survive a click elsewhere

  const settingsFromForm = () => ({ ...view().settings, ...Object.fromEntries(FIELDS.map(([key]) => [key, $("cb_" + key).value === "" ? null : Number($("cb_" + key).value)])) });
  const showForecast = () => { $("coinForecast").innerHTML = "<strong>Одна партія.</strong> " + forecast(settingsFromForm()); };

  function render() {
    const now = view();
    if (!now) return;
    const { settings, account, coins } = now, open = coins.filter((coin) => coin.open).length;
    $("coinSwitch").setAttribute("aria-checked", String(settings.on));
    $("coinSwitch").disabled = !account;
    $("coinState").textContent = !account ? "Боту нема звідки торгувати" : settings.on ? "Бот працює" : "Бот вимкнений";
    $("coinPlan").textContent = account ? planText(now) : "У жодного адміністратора немає лабораторії. Купи її на адмін-акаунті, і бот зможе випускати монети.";
    $("coinAccount").textContent = account ? `Сховище акаунта ${account.nick}` : "";
    $("coinVault").textContent = account ? money(account.uah) + " ₴" : "";
    $("coinRefill").hidden = !account;
    $("coinNew").disabled = !account;
    $("coinCount").textContent = coins.length ? `${open} на Ринку` : "";
    $("coinList").innerHTML = coins.map(card).join("") || '<p class="hint">Бот ще не випустив жодної монети. Увімкни його або створи першу сам.</p>';
    $("coinRules").textContent = `${settings.n} шт. по ${money(settings.price)} ₴, раз на ${settings.every} дн.`;
    const key = JSON.stringify(settings);
    if (key !== shown) {
      shown = key;
      $("coinForm").innerHTML = FIELDS.map(([id, label, note]) => field("cb_" + id, label, note, settings[id], now.limits[id])).join("");
    }
    showForecast();
  }

  // ---- The windows ----

  const batchFields = ({ n, price, back }) => { const { limits } = view(); return `<div class="coinbot-numbers">${field("cn_n", "Скільки монет", "", n, limits.n)}${field("cn_price", "Ціна однієї, ₴", "", price, limits.price)}${field("cn_back", "Забезпечення, %", "", back, limits.back)}</div><p class="hint" id="cn_out"></p>
    <details class="coinbot-why"><summary>Що таке забезпечення?</summary><div class="hint" id="cn_why"></div></details>`; };
  const batchNow = () => ({ n: Number($("cn_n").value), price: Number($("cn_price").value), back: Number($("cn_back").value) });
  function watchBatch() {
    const { settings } = view(), show = () => {
      const batch = { ...batchNow(), grow: settings.grow };
      $("cn_out").innerHTML = forecast(batch, settings.on);
      $("cn_why").innerHTML = why(batch, settings.on);
    };
    ["cn_n", "cn_price", "cn_back"].forEach((id) => $(id).addEventListener("input", show));
    show();
  }

  async function newCoin() {
    const first = await send({ do: "coinIdea" });
    if (!first) return;
    let idea = first.result.idea;
    ask("Нова монета", `<div class="coinbot-new"><div id="cn_face"></div><div>
        <label class="admin-field"><span><strong>Назва</strong></span><input id="cn_name" type="text" maxlength="14" autocomplete="off"></label>
        <label class="admin-field"><span><strong>Коротка назва</strong></span><input id="cn_tick" type="text" maxlength="5" autocomplete="off"></label>
      </div></div>
      <button type="button" class="secondary-button" id="cn_luck">Інша ідея</button>
      <div class="coinbot-back">
        <label class="admin-field"><span><strong>Зворотний бік</strong></span><select id="cn_back_kind">${BACKS.map(([id, name]) => `<option value="${id}">${name}</option>`).join("")}</select></label>
        <label class="admin-field"><span><strong>Напис на ньому</strong></span><input id="cn_motto" type="text" maxlength="16" autocomplete="off"></label>
      </div>${batchFields(view().settings)}`,
    async () => {
      const done = await send({ do: "coinCreate", name: $("cn_name").value, tick: $("cn_tick").value, look: lookNow(), ...batchNow() });
      if (done) say(`Монета ${done.result.tick} уже на Ринку.`, "ok");
    }, "Випустити");
    // Words that are not written yet are not drawn: the server would put the nominal there too.
    const lookNow = () => { const motto = $("cn_motto").value.trim().toUpperCase(), back = $("cn_back_kind").value; return { ...idea.look, motto, back: back === "words" && !motto ? "one" : back }; };
    const draw = () => { $("cn_motto").disabled = $("cn_back_kind").value !== "words"; $("cn_face").innerHTML = both({ ...idea, look: lookNow(), name: $("cn_name").value, tick: $("cn_tick").value.toUpperCase() || "?" }); };
    const fill = () => { $("cn_name").value = idea.name; $("cn_tick").value = idea.tick; $("cn_back_kind").value = idea.look.back; $("cn_motto").value = idea.look.motto; draw(); };
    ["cn_tick", "cn_motto", "cn_back_kind"].forEach((id) => $(id).addEventListener("input", draw));
    $("cn_luck").addEventListener("click", async () => { const next = await send({ do: "coinIdea" }); if (next && $("cn_name")) { idea = next.result.idea; fill(); } });
    fill();
    watchBatch();
  }

  // What closing an open batch does to the players and to the coins that are not sold.
  function endOf({ end, unsold, worth }) {
    const { holders, held, out } = end;
    return [
      held ? `${holders} ${plural(holders, "гравець втратить", "гравці втратять", "гравців втратять")} свої монети (разом ${money(held)}). Резерв виплатить за них ${money(out)} ₴, по ${money(worth)} ₴ за монету. Хто купив дорожче, матиме збиток.`
        : "Монет у гравців немає, тож виплачувати нікому.",
      ...(held ? ["Монети, які гравці виставили на продаж або переказують одне одному, теж буде викуплено, а пропозиції та перекази зникнуть."] : []),
      unsold ? `Непродані монети бота (${money(unsold)}) згорять.` : "Непроданих монет немає."
    ];
  }
  // A window with all that will happen. The button works only after the box is ticked and, with `word`, that word is typed.
  function warn(title, lines, yes, run, word = "") {
    ask(title, `<div class="coinbot-warn"><strong>Цього не можна скасувати. Що станеться:</strong><ul>${lines.map((line) => `<li>${escape(line)}</li>`).join("")}</ul></div>
      <label class="admin-field is-check"><input type="checkbox" id="cn_sure"><span><strong>Я розумію наслідки</strong></span></label>
      ${word ? `<label class="admin-field"><span><strong>Впиши ${escape(word)}, щоб підтвердити</strong></span><input id="cn_word" type="text" autocomplete="off"></label>` : ""}`, run, yes);
    const ok = $("adminModalOk"), check = () => { ok.disabled = !$("cn_sure").checked || Boolean(word) && $("cn_word").value.trim().toUpperCase() !== word.toUpperCase(); };
    ok.classList.add("is-danger");
    $("adminModalBody").querySelectorAll("input").forEach((input) => input.addEventListener("input", check));
    check();
  }

  const ACTS = {
    price(coin) {
      ask(`Ціна монети ${coin.tick}`, `<p class="hint">Зміниться ціна всіх непроданих (${coinsWord(coin.unsold)}). Найменша зараз — ${money(coin.least)} ₴: резерв уже дає ${money(coin.worth)} ₴ за монету, і дешевші монети здавали б назад із прибутком.</p>
        <label class="admin-field"><span><strong>Нова ціна, ₴</strong></span><input id="cn_value" type="number" inputmode="decimal" min="${coin.least}" step="any" value="${coin.price}"></label>`,
      async () => { if (await send({ do: "coinPrice", id: coin.id, price: Number($("cn_value").value) })) say(`Ціну ${coin.tick} змінено.`, "ok"); });
    },
    boost(coin) {
      ask(`Резерв монети ${coin.tick}`, `<p class="hint">Гроші підуть зі Сховища в резерв, і кожна монета одразу подорожчає для всіх власників. Назад їх не забрати, доки партія відкрита.</p>
        <label class="admin-field"><span><strong>Скільки додати, ₴</strong></span><input id="cn_value" type="number" inputmode="decimal" min="1" step="any" value="${Math.max(100, Math.round(coin.reserve / 10))}"><small id="cn_out"></small></label>`,
      async () => { if (await send({ do: "coinBoost", id: coin.id, sum: Number($("cn_value").value) })) say(`Резерв ${coin.tick} поповнено.`, "ok"); });
      const show = () => { const next = coin.worth * (1 + Number($("cn_value").value) / coin.reserve); $("cn_out").textContent = `Ціна резерву: ${money(coin.worth)} ₴ → ${money(next)} ₴`; };
      $("cn_value").addEventListener("input", show);
      show();
    },
    close(coin) {
      ask(`Закрити партію ${coin.tick}`, "<p class=\"hint\">Резерв викупить монети в усіх гравців за повною ціною, непродані згорять. Монету можна буде випустити знову.</p>",
        async () => { if (await send({ do: "coinClose", id: coin.id })) say(`Партію ${coin.tick} закрито, гравці отримали гроші.`, "ok"); });
    },
    force(coin) {
      const { holders, rest } = coin.end;
      warn(`Закрити достроково: ${coin.name} (${coin.tick})`, [
        ...endOf(coin),
        `У резерві лишиться ${money(rest)} ₴ — вони чекатимуть нової партії цієї монети.`,
        `Обіцяні 30 днів (до ${date(coin.closesAt)}) не минули${holders ? ", тож гравці не дочекаються зростання резерву" : ""}.`,
        view().settings.on ? "Бот увімкнений, тож згодом може сам випустити цю монету знову. Щоб цього не сталося, видали її або вимкни бота." : "Монету можна буде випустити знову кнопкою на її картці."
      ], "Закрити достроково", async () => { if (await send({ do: "coinForceClose", id: coin.id, confirm: true })) say(`Партію ${coin.tick} закрито достроково.${holders ? " Гравці отримали гроші." : ""}`, "ok"); });
    },
    remove(coin) {
      const { rest, back } = coin.end;
      warn(`Видалити назавжди: ${coin.name} (${coin.tick})`, [
        ...(coin.open ? endOf(coin).concat(coin.closesAt > view().now ? `Обіцяні 30 днів (до ${date(coin.closesAt)}) не минули.` : []) : ["Партію вже закрито, тож монет у гравців немає."]),
        rest > 0 ? `Залишок резерву ${money(rest)} ₴ повернеться у Сховище бота мінус 15 % комісії: прийде ${money(back)} ₴.` : "Залишку в резерві немає, у Сховище нічого не повернеться.",
        "Монета зникне з Ринку разом із виглядом, графіком та історією партій, а її картка — зі Сховищ гравців.",
        ...(view().settings.on ? ["Бот увімкнений, тож замість неї може незабаром випустити іншу монету."] : [])
      ], "Видалити назавжди", async () => { if (await send({ do: "coinDelete", id: coin.id, confirm: true })) say(`Монету ${coin.tick} видалено.`, "ok"); }, coin.tick);
    },
    again(coin) {
      ask(`Нова партія ${coin.tick}`, `${coin.rest ? `<p class="hint">Від минулої партії в резерві лишилось ${money(coin.rest)} ₴, вони підуть у нову.</p>` : ""}${batchFields(view().settings)}`,
        async () => { if (await send({ do: "coinAgain", id: coin.id, ...batchNow() })) say(`Монета ${coin.tick} знову на Ринку.`, "ok"); }, "Випустити");
      watchBatch();
    }
  };

  const WORDS = { launch: (one) => `випущено ${one.tick}: ${money(one.n)} шт. по ${money(one.price)} ₴`, grow: (one) => `у резерв ${one.tick} додано ${money(one.sum)} ₴`, price: (one) => `ціна ${one.tick} тепер ${money(one.price)} ₴`, close: (one) => `закрито партію ${one.tick}` };
  function report(done) {
    if (!done.on) { say("Спершу увімкни бота.", "error"); return; }
    const lines = done.ran.map((one) => WORDS[one.what](one)).concat(done.failed);
    say(lines.length ? `Крок зроблено: ${lines.join("; ")}.` : "Крок зроблено: зараз нічого міняти не треба.", done.failed.length ? "error" : "ok");
  }

  document.addEventListener("DOMContentLoaded", () => {
    // The switch keeps the saved numbers: what is typed below is saved only by its own button.
    $("coinSwitch").addEventListener("click", async () => {
      const on = !view().settings.on;
      if (await send({ do: "coinBot", set: { ...view().settings, on } })) say(on ? "Бота увімкнено. Він робить крок кожні 30 хвилин." : "Бота вимкнено.", "ok");
    });
    $("coinSave").addEventListener("click", async () => { if (await send({ do: "coinBot", set: settingsFromForm() })) say("Налаштування збережено.", "ok"); });
    $("coinTick").addEventListener("click", async () => { const done = await send({ do: "coinTick" }); if (done) report(done.result); });
    $("coinRefill").addEventListener("click", async () => { const done = await send({ do: "coinRefill" }); if (done) say(done.result.uah > 0 ? `Сховище поповнено на ${money(done.result.uah)} ₴.` : "Сховище вже повне.", "ok"); });
    $("coinNew").addEventListener("click", newCoin);
    $("coinForm").addEventListener("input", showForecast);
    $("coinForm").addEventListener("submit", (event) => { event.preventDefault(); $("coinSave").click(); });
    $("coinList").addEventListener("click", (event) => {
      const button = event.target.closest("[data-do]"), coin = button && view().coins.find((one) => one.id === button.dataset.coin);
      if (coin) ACTS[button.dataset.do](coin);
    });
  });

  window.CrypAdminCoins = { render, after30 };
})();
