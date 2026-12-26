(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypCardSkins = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /*
   * Skins of the CRYP BANK cards: the screen "Оформлення картки". The brush on a card in the bank and the banner in the shop
   * both lead here. A skin changes only the look; it is bought once and stands on one card at a time.
   *
   * The server decides everything (functions/lib/card-skins.js, actions buyCardSkin and setCardSkin); this list only shows
   * names and prices, and a test compares it with the server's. How a skin looks is in style.css (.skin-<id>), the pictures
   * are assets/skins/<id>.webp and <id>-s.webp (small, for this screen), their sources are in docs/card-skins.
   */
  const SKINS = [
    { id: "banknote", name: "Купюра CRYP", price: 60000 },
    { id: "dawn", name: "Світанок", price: 60000 },
    { id: "liberty", name: "Свобода", price: 60000 },
    { id: "zone", name: "Зона", price: 60000 },
    { id: "gasmask", name: "Протигаз", price: 60000 },
    { id: "team", name: "Команда", price: 60000 },
    { id: "flight", name: "Політ", price: 60000 },
    { id: "web", name: "Павутина", price: 60000 },
    { id: "storm", name: "Гроза", price: 60000 },
    { id: "kyiv", name: "Київ", price: 60000 },
    { id: "maidan", name: "Майдан", price: 60000 },
    { id: "voxel", name: "Кубосвіт", price: 60000 },
    { id: "carpathians", name: "Карпати", price: 60000 },
    { id: "fox", name: "Лис", price: 60000 }
  ];
  const CARDS = { uah: "₴", cryp: "CRYP", blue: "Blue", bitc: "Bitc" };

  const uah = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 2 }) + "\u00a0₴";
  const skinById = (id) => SKINS.find((skin) => skin.id === id) || null;
  const cardOf = (skins, id) => Object.keys(CARDS).find((currency) => skins.on[currency] === id) || null;

  // The line under the banner in the shop: "14 скінів по 60 000 ₴".
  function offerLine() {
    const cheapest = Math.min(...SKINS.map((skin) => skin.price));
    const same = SKINS.every((skin) => skin.price === cheapest);
    const tens = SKINS.length % 100, ones = SKINS.length % 10;
    const word = tens > 10 && tens < 20 ? "скінів" : ones === 1 ? "скін" : ones > 1 && ones < 5 ? "скіни" : "скінів";
    return SKINS.length + " " + word + (same ? " по " : " від ") + uah(cheapest);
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
   *   view() -> { cash, skins: { owned, on } | null, cards: [open currencies] }, preview(currency, skin) -> the card's node,
   *   sync(node, currency): writes the current balance into that node,
   *   buy(skin, currency) and put(skin | null, currency) -> a promise, truthy when the server did it.
   */
  function createScreen(doc, game) {
    const $ = (id) => doc.getElementById(id);
    let open = false;
    let currency = "uah";
    let look = null;
    let busy = false;
    let said = "";
    let keys = {};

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
      const { cash, skins, cards } = game.view();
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
      part("preview", [currency, look], () => $("skinsPreview").replaceChildren(game.preview(currency, look)));
      game.sync($("skinsPreview").children[0], currency);
      part("grid", [skins, look], () => $("skinsGrid").replaceChildren(...SKINS.map((skin) => {
        const button = skinButton(skin, skins);
        button.dataset.skinFocus = "skin-" + skin.id;
        return button;
      })));

      const offer = offerFor(look, currency, skins, cash);
      const act = $("skinsAct");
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
      const { cash, skins } = game.view();
      const { action } = offerFor(look, currency, skins, cash);
      if (busy || !action) return;
      const skin = skinById(look), card = currency;
      busy = true;
      said = "";
      render();
      const done = await (action === "buy" ? game.buy(skin.id, card) : game.put(action === "off" ? null : skin.id, card));
      busy = false;
      const lostFocus = doc.activeElement === doc.body; // the pressed button was switched off while the server answered
      if (done) {
        said = action === "off" ? "Скін знято. Він лишився твоїм, його можна поставити знову."
          : "Скін «" + skin.name + "» " + (action === "buy" ? "куплено. Він уже" : "тепер") + " на картці " + CARDS[card] + ".";
        if (look !== skin.id || currency !== card) said = ""; // the player already looks at something else
      }
      render();
      if (open && lostFocus) $("skinsAct").focus({ preventScroll: true });
    }

    function show(card) {
      const { skins, cards } = game.view();
      if (!skins || !cards.includes(card)) return false;
      open = true;
      currency = card;
      look = skins.on[card] || null;
      said = "";
      keys = {};
      render();
      $("skinsScreen").scrollTop = 0;
      $("skinsClose").focus();
      return true;
    }

    function close() {
      open = false;
      render();
    }

    $("skinsAct").addEventListener("click", act);
    return { show, close, render, isOpen: () => open, _state: () => ({ open, currency, look, busy, said }) };
  }

  return { SKINS, CARDS, skinById, offerLine, offerFor, createScreen };
});
