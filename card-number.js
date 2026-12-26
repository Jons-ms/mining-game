(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CrypCardNumber = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /*
   * The player's own card number: the tab «Номер» of the screen "Оформлення картки" (card-skins.js). The player sees the 16
   * digits of the card, touches one and presses another digit. The first four never change; every other digit that becomes
   * different costs the price the server sent (functions/lib/bank.js, DIGIT_PRICE). Whether the number is free is asked from
   * the server when the player stops for a moment; the change itself is checked there once more.
   */
  const LOCKED = 4;
  const PAUSE_MS = 600;

  const uah = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 2 }) + "\u00a0₴";
  const changedDigits = (from, to) => [...to].filter((digit, index) => digit !== from[index]).length;
  const digitsWord = (count) => (count === 1 ? "цифра" : count < 5 ? "цифри" : "цифр"); // never more than 12

  // What the server said about the number, and whether it may be bought.
  const SAID = {
    wait: { state: "Перевіряю номер…" },
    free: { state: "Номер вільний", tone: "is-good", ready: true },
    own: { state: "Це твій попередній номер", tone: "is-good", ready: true },
    taken: { state: "Цей номер уже зайнятий", tone: "is-bad" },
    unknown: { state: "Не вдалося перевірити номер. Сервер перевірить його під час зміни.", ready: true }
  };

  // The panel under the digits: `base` is the number on the card, `draft` the one the player is making.
  function offerFor({ base, draft, price, cash, status }) {
    const note = "Старий номер теж лишиться твоїм: перекази на нього й далі приходитимуть.";
    const count = changedDigits(base, draft);
    if (!count) {
      return { title: "Власний номер", where: uah(price) + " за цифру", state: "Торкнись цифри й обери нову", action: null, button: "Змінити номер", note };
    }
    const cost = count * price, missing = Math.round((cost - cash) * 100) / 100;
    const { state, tone, ready } = SAID[status];
    return {
      title: uah(cost), where: count + " " + digitsWord(count) + " × " + uah(price), state, tone, note,
      action: ready && missing <= 0 ? "number" : null,
      button: status === "taken" ? "Обери інший номер" : missing > 0 ? "Бракує " + uah(missing) : "Змінити номер за " + uah(cost)
    };
  }

  /*
   * The cells and the keypad inside `root`. check(currency, number) -> a promise of { free, own }; onChange(edited) draws the
   * screen (`edited`: the player has changed the number).
   * Every card keeps its own draft until the screen is opened again.
   */
  function createEditor(doc, root, { check, onChange }) {
    let drafts = {}; // currency -> { currency, base, draft, cell }
    let known = new Map(); // number -> what the server said
    let now = null;
    let timer = 0;

    function button(className, text, press) {
      const node = doc.createElement("button");
      node.type = "button";
      node.className = className;
      node.textContent = text;
      node.addEventListener("click", press);
      return node;
    }
    function box(className, ...nodes) {
      const node = doc.createElement("div");
      node.className = className;
      node.append(...nodes);
      return node;
    }

    const cells = Array.from({ length: 16 }, (_, index) => button("number-cell", "", () => { now.cell = index; onChange(); }));
    cells.slice(0, LOCKED).forEach((cell) => { cell.disabled = true; });
    const groups = [0, 4, 8, 12].map((start) => box("number-group", ...cells.slice(start, start + 4)));
    const lock = doc.createElement("p");
    lock.textContent = "Перші 4 цифри показують банк і валюту, їх змінити не можна.";
    const keypad = box("number-keys", ...[..."1234567890"].map((digit) => button("number-key", digit, () => press(digit))));
    keypad.setAttribute("role", "group");
    keypad.setAttribute("aria-label", "Нова цифра");
    const undoOne = button("number-key", "Повернути цифру", undo);
    const undoAll = button("number-key", "Скинути все", () => write(now.base, LOCKED));
    root.append(box("number-cells", ...groups), lock, keypad, box("number-undo", undoOne, undoAll));

    function write(draft, cell) {
      now.draft = draft;
      now.cell = cell;
      ask();
      onChange(true);
    }
    const withDigit = (index, digit) => now.draft.slice(0, index) + digit + now.draft.slice(index + 1);

    function press(digit) {
      write(withDigit(now.cell, digit), Math.min(15, now.cell + 1));
    }

    // Gives back the digit under the mark, or the last changed one before it (the mark has moved on after a press).
    function undo() {
      const changed = (index) => now.draft[index] !== now.base[index];
      let index = now.cell;
      while (index > LOCKED && !changed(index)) index -= 1;
      if (!changed(index)) index = [...cells.keys()].filter(changed).pop();
      if (index !== undefined) write(withDigit(index, now.base[index]), index);
    }

    function ask() {
      clearTimeout(timer);
      const { currency, base, draft } = now;
      if (draft === base || known.has(draft)) return;
      const book = known;
      timer = setTimeout(async () => {
        try {
          const answer = await check(currency, draft);
          book.set(draft, answer.own ? "own" : answer.free ? "free" : "taken");
        } catch (error) {
          book.set(draft, "unknown");
        }
        onChange();
      }, PAUSE_MS);
    }

    function draw() {
      const held = cells.includes(doc.activeElement);
      cells.forEach((cell, index) => {
        const digit = now.draft[index], isNew = digit !== now.base[index];
        cell.textContent = digit;
        cell.className = "number-cell" + (isNew ? " is-new" : "");
        cell.setAttribute("aria-label", "Цифра " + (index + 1) + ": " + digit + (index < LOCKED ? ", не змінюється" : isNew ? ", була " + now.base[index] : ""));
        if (index >= LOCKED) cell.setAttribute("aria-pressed", String(index === now.cell));
      });
      undoOne.disabled = undoAll.disabled = now.draft === now.base;
      if (held) cells[now.cell].focus({ preventScroll: true });
    }

    return {
      // The card on the screen. A number that has changed (bought just now) starts a new draft.
      show(currency, base) {
        if (!drafts[currency] || drafts[currency].base !== base) drafts[currency] = { currency, base, draft: base, cell: LOCKED };
        if (now !== drafts[currency]) {
          now = drafts[currency];
          ask();
        }
        draw();
      },
      draft: () => now.draft,
      status: () => known.get(now.draft) || "wait",
      // The server refused the number: ask about it again.
      recheck() {
        known = new Map();
        ask();
      },
      reset() {
        clearTimeout(timer);
        drafts = {};
        known = new Map();
        now = null;
      },
      // The digits, the arrows and Backspace of a keyboard. true: the key was used.
      key(name) {
        if (/^[0-9]$/.test(name)) press(name);
        else if (name === "ArrowLeft" || name === "ArrowRight") {
          now.cell = Math.max(LOCKED, Math.min(15, now.cell + (name === "ArrowLeft" ? -1 : 1)));
          onChange();
        } else if (name === "Backspace" || name === "Delete") undo();
        else return false;
        return true;
      }
    };
  }

  return { LOCKED, changedDigits, offerFor, createEditor };
});
