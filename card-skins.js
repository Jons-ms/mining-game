(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypCardSkins = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /*
   * Skins of the CRYP BANK cards: the screen "Оформлення картки". «Оформлення карток» in the bank settings and the banner in
   * the shop both lead here. A skin changes only the look; it is bought once and stands on one card at a time. The second tab of the
   * screen, «Номер», is in card-number.js.
   *
   * The server decides everything (functions/lib/card-skins.js, actions buyCardSkin and setCardSkin); this list only shows
   * names and prices, and a test compares it with the server's. How a skin looks is in style.css (.skin-<id>), the pictures
   * are assets/skins/<id>.webp and <id>-s.webp (small, for this screen), their sources are in docs/card-skins.
   * A `retired` skin is not sold any more: only a player who has it sees it here.
   */
  const SKINS = [
    { id: "blackhole", name: "Чорна діра", price: 60000 },
    { id: "dragon", name: "Дракон", price: 60000 },
    { id: "neon", name: "Неон", price: 60000 },
    { id: "gate", name: "Брама", price: 60000 },
    { id: "lava", name: "Лава", price: 60000 },
    { id: "aurora", name: "Сяйво", price: 60000 },
    { id: "jelly", name: "Медуза", price: 60000 },
    { id: "crystal", name: "Аметист", price: 60000 },
    { id: "mercury", name: "Ртуть", price: 60000 },
    { id: "banknote", name: "Купюра CRYP", price: 60000 },
    { id: "dawn", name: "Світанок", price: 60000 },
    { id: "liberty", name: "Свобода", price: 60000 },
    { id: "zone", name: "Зона", price: 60000 },
    { id: "gasmask", name: "Протигаз", price: 60000 },
    { id: "flight", name: "Політ", price: 60000 },
    { id: "web", name: "Павутина", price: 60000 },
    { id: "storm", name: "Гроза", price: 60000 },
    { id: "kyiv", name: "Київ", price: 60000 },
    { id: "carpathians", name: "Карпати", price: 60000 },
    // not sold any more; those who bought one keep it
    { id: "team", name: "Команда", price: 60000, retired: true },
    { id: "maidan", name: "Майдан", price: 60000, retired: true },
    { id: "voxel", name: "Кубосвіт", price: 60000, retired: true },
    { id: "fox", name: "Лис", price: 60000, retired: true }
  ];
  const CARDS = { uah: "₴", cryp: "CRYP", blue: "Blue", bitc: "Bitc" };

  const uah = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 2 }) + "\u00a0₴";
  const skinById = (id) => SKINS.find((skin) => skin.id === id) || null;
  const listFor = (owned) => SKINS.filter((skin) => !skin.retired || owned.includes(skin.id));
  const cardOf = (skins, id) => Object.keys(CARDS).find((currency) => skins.on[currency] === id) || null;

  // The line under the banner in the shop: "19 скінів по 60 000 ₴ і власний номер".
  function offerLine(withNumber) {
    const sold = listFor([]);
    const cheapest = Math.min(...sold.map((skin) => skin.price));
    const same = sold.every((skin) => skin.price === cheapest);
    const tens = sold.length % 100, ones = sold.length % 10;
    const word = tens > 10 && tens < 20 ? "скінів" : ones === 1 ? "скін" : ones > 1 && ones < 5 ? "скіни" : "скінів";
    return sold.length + " " + word + (same ? " по " : " від ") + uah(cheapest) + (withNumber ? " і власний номер" : "");
  }

  // What the panel says about the skin the player looks at, and what its button does: buy, move, off or nothing.
  function offerFor(id, currency, skins, cash) {
    const skin = skinById(id);
    if (!skin) return { title: "Без скіна", where: "Звичайна картка", action: null, button: "", note: "Торкнись скіна, щоб приміряти його." };
    const note = "Один скін стоїть на одній картці. Переставляти можна безкоштовно.";
    if (!skins.owned.includes(id)) {
      const missing = Math.round((skin.price - cash) * 100) / 100;
      return missing > 0
        ? { title: skin.name, where: uah(skin.price), action: null, button: "Бракує " + uah(missing), note }
        : { title: skin.name, where: "Приміряємо", action: "buy", button: "Купити й поставити за " + uah(skin.price), note };
    }
    const at = cardOf(skins, id);
    if (at === currency) return { title: skin.name, where: "На цій картці", action: "off", button: "Зняти скін", note };
    return {
      title: skin.name, where: at ? "Стоїть на картці " + CARDS[at] : "Твій, вільний", action: "move",
      button: at ? "Переставити з картки " + CARDS[at] : "Поставити на картку", note
    };
  }

  /*
   * `game`: what the screen needs from game.js:
   *   view() -> { cash, skins: { owned, on } | null, cards: [open currencies], numbers: { currency: card number },
   *     digitPrice: what a digit of the number costs, 0 while the server does not sell numbers },
   *   preview(currency, skin) -> the card's node, sync(node, currency, number): writes the current balance and that number,
   *   buy(skin, currency) and put(skin | null, currency) -> a promise, truthy when the server did it,
   *   checkNumber(currency, number) -> a promise of { free, own },
   *   changeNumber(currency, number, price) -> a promise of "" or a text for the player.
   * `numbers`: card-number.js.
   */
  function createScreen(doc, game, numbers) {
    const $ = (id) => doc.getElementById(id);
    let open = false;
    let currency = "uah";
    let look = null;
    let busy = false;
    let said = "";
    let keys = {};
    let tab = "skin";
    const editor = numbers.createEditor(doc, $("numberEditor"), { check: game.checkNumber, onChange: (edited) => { if (edited) said = ""; render(); } });

    function make(tag, className, text) {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    // Draws a part anew only when what it shows has changed: the balances move every second while the screen is open.
    function part(name, key, draw) {
      const next = JSON.stringify(key);
      if (keys[name] === next) return;
      keys[name] = next;
      draw();
    }

    function choose(id) {
      look = id;
      said = "";
      render();
    }

    function chooseCard(id) {
      currency = id;
      const { skins } = game.view();
      look = (skins && skins.on[id]) || look;
      said = "";
      render();
    }

    function chooseTab(name) {
      tab = name;
      said = "";
      render();
      if (tab !== "number") return;
      // A short phone: just enough is scrolled for the digits and the keypad to stand above the panel.
      $("numberEditor").style.scrollMarginBottom = $("skinsPanel").offsetHeight + 12 + "px";
      $("numberEditor").scrollIntoView({ block: "nearest" });
    }

    // What the panel offers now.
    function offerNow({ cash, skins, numbers: own, digitPrice }) {
      if (tab !== "number") return offerFor(look, currency, skins, cash);
      return numbers.offerFor({ base: own[currency], draft: editor.draft(), price: digitPrice, cash, status: editor.status() });
    }

    function skinButton(skin, skins) {
      const mine = skins.owned.includes(skin.id), at = cardOf(skins, skin.id);
      const button = make("button", "skin-option");
      button.type = "button";
      button.setAttribute("aria-pressed", String(skin.id === look));
      const picture = make("img", "skin-picture");
      picture.src = "assets/skins/" + skin.id + "-s.webp";
      picture.alt = "";
      picture.width = 360;
      picture.height = 227;
      button.append(picture, make("strong", "", skin.name), make("span", mine ? "is-mine" : "", !mine ? uah(skin.price) : at ? "На " + CARDS[at] : "Куплено"));
      button.addEventListener("click", () => choose(skin.id));
      return button;
    }

    function render() {
      const view = game.view();
      const { cash, skins, cards } = view;
      if (open && (!skins || !cards.includes(currency))) open = false; // signed out, or the bank is closed
      $("skinsScreen").hidden = !open;
      doc.body.classList.toggle("skins-open", open);
      if (!open) return;
      const wasFocused = doc.activeElement && doc.activeElement.dataset ? doc.activeElement.dataset.skinFocus : "";

      $("skinsCash").textContent = uah(Math.floor(cash));
      part("cards", [cards, currency], () => {
        $("skinsCards").hidden = cards.length < 2;
        $("skinsCards").replaceChildren(...cards.map((id) => {
          const button = make("button", "deposit-chip" + (id === currency ? " active" : ""), CARDS[id]);
          button.type = "button";
          button.dataset.skinFocus = "card-" + id;
          button.setAttribute("aria-pressed", String(id === currency));
          button.addEventListener("click", () => chooseCard(id));
          return button;
        }));
      });
      if (!view.digitPrice) tab = "skin";
      const isNumber = tab === "number";
      $("skinsTabs").hidden = !view.digitPrice;
      $("skinsTabSkin").setAttribute("aria-pressed", String(!isNumber));
      $("skinsTabNumber").setAttribute("aria-pressed", String(isNumber));
      $("skinsGrid").hidden = isNumber;
      $("numberEditor").hidden = !isNumber;
      $("numberEditor").inert = busy;
      $("skinsScreen").classList.toggle("is-number", isNumber);
      if (isNumber) editor.show(currency, view.numbers[currency]);

      const skin = isNumber ? skins.on[currency] || null : look;
      part("preview", [currency, skin], () => $("skinsPreview").replaceChildren(game.preview(currency, skin)));
      game.sync($("skinsPreview").children[0], currency, isNumber ? editor.draft() : view.numbers[currency]);
      part("grid", [skins, look], () => $("skinsGrid").replaceChildren(...listFor(skins.owned).map((skin) => {
        const button = skinButton(skin, skins);
        button.dataset.skinFocus = "skin-" + skin.id;
        return button;
      })));

      const offer = offerNow(view);
      const act = $("skinsAct");
      $("skinsState").hidden = !offer.state;
      $("skinsState").className = offer.tone || "";
      if ($("skinsState").textContent !== (offer.state || "")) $("skinsState").textContent = offer.state || "";
      $("skinsName").textContent = offer.title;
      $("skinsWhere").textContent = offer.where;
      act.hidden = !offer.button;
      act.textContent = busy ? "Зачекай…" : offer.button;
      act.disabled = busy || !offer.action;
      act.className = offer.action === "off" ? "secondary-button" : "primary-button";
      if ($("skinsNote").textContent !== (said || offer.note)) $("skinsNote").textContent = said || offer.note;
      // The pressed button was drawn anew: the keyboard stays on it.
      if (wasFocused && !doc.activeElement.dataset.skinFocus) {
        const again = $("skinsScreen").querySelector(`[data-skin-focus="${wasFocused}"]`);
        if (again) again.focus({ preventScroll: true });
      }
    }

    async function act() {
      const view = game.view();
      const { action } = offerNow(view);
      if (busy || !action) return;
      const skin = skinById(look), at = JSON.stringify([tab, look, currency]);
      busy = true;
      said = "";
      render();
      const text = await (action === "number" ? changeNumber(view) : changeSkin(action, skin));
      busy = false;
      const lostFocus = doc.activeElement === doc.body; // the pressed button was switched off while the server answered
      if (JSON.stringify([tab, look, currency]) === at) said = text; // otherwise the player already looks at something else
      render();
      if (open && lostFocus) $("skinsAct").focus({ preventScroll: true });
    }

    // Both return what to tell the player ("": nothing, a toast has said it).
    async function changeSkin(action, skin) {
      const card = currency;
      const done = await (action === "buy" ? game.buy(skin.id, card) : game.put(action === "off" ? null : skin.id, card));
      if (!done) return "";
      if (action === "off") return "Скін знято. Він лишився твоїм, його можна поставити знову.";
      return "Скін «" + skin.name + "» " + (action === "buy" ? "куплено. Він уже" : "тепер") + " на картці " + CARDS[card] + ".";
    }

    async function changeNumber(view) {
      const old = view.numbers[currency], number = editor.draft();
      const refused = await game.changeNumber(currency, number, numbers.changedDigits(old, number) * view.digitPrice);
      if (!refused) return "Готово. Перекази на старий номер •• " + old.slice(-4) + " теж приходитимуть.";
      editor.recheck();
      return refused;
    }

    function show(card) {
      const { skins, cards } = game.view();
      if (!skins || !cards.includes(card)) return false;
      open = true;
      currency = card;
      look = skins.on[card] || null;
      tab = "skin";
      editor.reset();
      said = "";
      keys = {};
      render();
      $("skinsScreen").scrollTop = 0;
      $("skinsClose").focus();
      return true;
    }

    function close() {
      open = false;
      editor.reset();
      render();
    }

    $("skinsTabSkin").addEventListener("click", () => chooseTab("skin"));
    $("skinsTabNumber").addEventListener("click", () => chooseTab("number"));
    $("skinsScreen").addEventListener("keydown", (event) => {
      if (tab !== "number" || busy || event.ctrlKey || event.metaKey || event.altKey) return;
      if (editor.key(event.key)) event.preventDefault();
    });

    $("skinsAct").addEventListener("click", act);
    return { show, close, render, isOpen: () => open, _state: () => ({ open, currency, look, tab, busy, said }) };
  }

  return { SKINS, CARDS, skinById, listFor, offerLine, offerFor, createScreen };
});
