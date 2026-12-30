(() => {
  "use strict";

  let currentUserUID = null;
  // Bumped on every auth state change, so an older onAuthStateChanged callback that is still awaiting
  // (initPlayer, shared rates) can tell it is stale and must not open the game or start timers.
  let authStateVersion = 0;
  const SLOT_COUNT = 16;
  const FIELD_PRICE = 5000;
  const FIELD_CELL_PRICE = 10000;
  const INITIAL_EXTRA_UNLOCKED = 8;
  // Third field (Bitc): bought after every cell of the second field is open; 8 cells, all closed at first. Bitc cards
  // go only there; any other card may go there too. The server checks all of it (functions/lib/engine.js).
  const THIRD_FIELD_PRICE = 300000;
  const THIRD_CELL_PRICE = 100000;
  const THIRD_SLOT_COUNT = 8;
  const BITC_FIELD = 2;
  const BITC_MAX_SELL = 20; // Bitc per sale
  // Buyers take sold Bitc off the market as N x e^(-t/tau): the same tau as functions/lib/bitc-market.js (CURVE.tauMs).
  const BITC_MARKET_TAU_MS = 8 * 60 * 60 * 1000;
  const MIN_PRICE = 0.25;
  const MAX_PRICE = 7;

  const GPU_TYPES = [
    { id: "starter", name: "GTX 1650", icon: "▰", price: 250, rate: 0.02, currency: "cryp", kw: 0 },
    { id: "rtx3060", name: "RTX 3050", icon: "▰", price: 600, rate: 0.06, currency: "cryp", kw: 0 },
    { id: "rtx4090", name: "RTX 3060", icon: "▰", price: 1200, rate: 0.15, currency: "cryp", kw: 0 },
    { id: "blue-rtx4060", name: "RTX 4060", icon: "▰", price: 2400, rate: 0.015, currency: "blue", kw: 10 },
    { id: "blue-rtx3070", name: "RTX 3070", icon: "▰", price: 10000, rate: 0.06, currency: "blue", kw: 36 },
    { id: "blue-rtx4070", name: "RTX 4070", icon: "▰", price: 15000, rate: 0.08, currency: "blue", kw: 44 },
    { id: "bitc-1", name: "RTX 5080", icon: "▰", price: 40000, rate: 4 / 3600, currency: "bitc", kw: 60 },
    { id: "bitc-2", name: "RTX 4090", icon: "▰", price: 70000, rate: 5 / 3600, currency: "bitc", kw: 75 },
    { id: "bitc-3", name: "RTX 5090", icon: "▰", price: 110000, rate: 6 / 3600, currency: "bitc", kw: 90 }
  ];

  // Shared card illustrations for the farm, shop, and inventory: a shrouded board
  // with spinning fans, a glowing light bar, an I/O bracket and PCIe fingers.
  const GPU_ART = {
    starter:        { label: "GTX 1650",    fans: 2, spin: 3.2, body: "#5d676e", bodyLight: "#7b858b", bodyDark: "#39434b", fin: "#48525a", ring: "#2b3238", hub: "#6c767c", blade: "#aab4b7", led: "#d9e2e2" },
    rtx3060:        { label: "RTX 3050",   fans: 3, spin: 2.4, body: "#223146", bodyLight: "#30455f", bodyDark: "#131d2a", fin: "#1b2635", ring: "#0f1823", hub: "#2c405a", blade: "#6fa3cd", led: "#53baff" },
    rtx4090:        { label: "RTX 3060",  fans: 3, spin: 1.7, body: "#3a3328", bodyLight: "#554a36", bodyDark: "#1d1a14", fin: "#2c2619", ring: "#191610", hub: "#473c28", blade: "#c79a4e", led: "#ffd36b" },
    "blue-rtx4060": { label: "RTX 4060",   fans: 2, spin: 3.0, body: "#174a69", bodyLight: "#21698f", bodyDark: "#0b2537", fin: "#123c56", ring: "#0a1f2e", hub: "#1d5c7f", blade: "#79cdee", led: "#9be5ff" },
    "blue-rtx3070": { label: "RTX 3070",  fans: 3, spin: 2.2, body: "#13506f", bodyLight: "#1d7298", bodyDark: "#092a3f", fin: "#0f4158", ring: "#082233", hub: "#186283", blade: "#7fd6f7", led: "#b0efff" },
    "blue-rtx4070": { label: "RTX 4070", fans: 3, spin: 1.6, body: "#1b5287", bodyLight: "#2a73b4", bodyDark: "#0c2748", fin: "#164268", ring: "#0a1f38", hub: "#22608f", blade: "#8ed4ff", led: "#c7f2ff" },
    "bitc-1":       { label: "RTX 5080",   fans: 2, spin: 2.8, body: "#332b22", bodyLight: "#4b3c2c", bodyDark: "#17120d", fin: "#271f17", ring: "#15100b", hub: "#443425", blade: "#e8a654", led: "#ffc56b" },
    "bitc-2":       { label: "RTX 4090",  fans: 3, spin: 2.0, body: "#36291f", bodyLight: "#503a28", bodyDark: "#180f0a", fin: "#291e15", ring: "#160e09", hub: "#4a3423", blade: "#f2b263", led: "#ffd27e" },
    "bitc-3":       { label: "RTX 5090", fans: 3, spin: 1.4, body: "#3b2a1a", bodyLight: "#5a3f24", bodyDark: "#190f07", fin: "#2d1f12", ring: "#170e07", hub: "#513722", blade: "#ffbb63", led: "#ffe09a" }
  };
  const SVG_NS = "http://www.w3.org/2000/svg";
  let gpuIconSeed = 0;

  function svgShape(parent, name, attributes) {
    const shape = document.createElementNS(SVG_NS, name);
    Object.entries(attributes).forEach(([key, value]) => shape.setAttribute(key, String(value)));
    parent.appendChild(shape);
    return shape;
  }

  function drawGpuFan(svg, cx, cy, radius, art, wellId) {
    const fan = svgShape(svg, "g", { transform: "translate(" + cx + " " + cy + ")" });
    svgShape(fan, "circle", { cx: 0, cy: 0, r: radius + 1.6, fill: art.bodyDark });
    svgShape(fan, "circle", { cx: 0, cy: 0, r: radius + 0.4, fill: art.ring });
    svgShape(fan, "circle", { cx: 0, cy: 0, r: radius, fill: "url(#" + wellId + ")" });
    const blades = svgShape(fan, "g", { class: "gpu-fan" });
    blades.style.animationDuration = art.spin + "s";
    for (let i = 0; i < 7; i += 1) {
      svgShape(blades, "path", {
        d: "M0 -1.7 C " + (radius * 0.55) + " " + (-radius * 0.78) + ", " + (radius * 0.92) + " " + (-radius * 0.42) +
           ", " + (radius * 0.86) + " " + (radius * 0.1) + " C " + (radius * 0.5) + " " + (-radius * 0.12) +
           ", " + (radius * 0.22) + " " + (radius * 0.2) + ", 0 1.7 Z",
        fill: art.blade,
        opacity: 0.85,
        transform: "rotate(" + (i * 360 / 7) + ")"
      });
    }
    svgShape(fan, "circle", { cx: 0, cy: 0, r: radius * 0.3, fill: art.hub });
    svgShape(fan, "circle", { cx: 0, cy: 0, r: radius * 0.16, fill: art.bodyDark });
    svgShape(fan, "circle", { cx: 0, cy: -radius * 0.12, r: radius * 0.09, fill: art.led, class: "gpu-led" });
  }

  function createGpuIcon(gpu, className) {
    const art = GPU_ART[gpu?.id] || GPU_ART.starter;
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", className);
    svg.setAttribute("viewBox", "0 0 96 56");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", gpu?.name || art.label);
    svg.setAttribute("focusable", "false");
    const title = svgShape(svg, "title", {});
    title.textContent = gpu?.name || art.label;
    const uid = "g" + (gpuIconSeed += 1);

    const defs = svgShape(svg, "defs", {});
    const shroud = svgShape(defs, "linearGradient", { id: "shroud" + uid, x1: 0, y1: 0, x2: 0, y2: 1 });
    svgShape(shroud, "stop", { offset: 0, "stop-color": art.bodyLight });
    svgShape(shroud, "stop", { offset: 1, "stop-color": art.body });
    for (let i = 0; i < 3; i += 1) {
      const well = svgShape(defs, "radialGradient", { id: "well" + uid + i, cx: 0.5, cy: 0.4, r: 0.7 });
      svgShape(well, "stop", { offset: 0, "stop-color": art.fin });
      svgShape(well, "stop", { offset: 1, "stop-color": art.ring });
    }

    // PCIe fingers under the board.
    svgShape(svg, "rect", { x: 18, y: 44, width: 42, height: 3, fill: "#8d7230" });
    for (let x = 20; x < 58; x += 4) svgShape(svg, "rect", { x, y: 44, width: 3, height: 7, rx: 0.6, fill: "#c9a449" });

    // I/O bracket.
    svgShape(svg, "rect", { x: 2, y: 6, width: 7, height: 42, rx: 1.5, fill: "#9aa5ad" });
    svgShape(svg, "rect", { x: 3.4, y: 7.4, width: 4.2, height: 39, rx: 1, fill: "#c3ccd2" });
    [11, 20, 29, 38].forEach((y) => svgShape(svg, "rect", { x: 4.2, y, width: 2.6, height: 5.5, rx: 1, fill: "#4a545d" }));

    // Shroud with a heatsink lip and a glowing light bar.
    svgShape(svg, "rect", { x: 7, y: 9, width: 86, height: 38, rx: 4, fill: art.bodyDark });
    svgShape(svg, "rect", { x: 8, y: 8, width: 85, height: 37, rx: 4, fill: "url(#shroud" + uid + ")" });
    svgShape(svg, "rect", { x: 10, y: 40, width: 81, height: 5, rx: 1.5, fill: art.fin });
    for (let x = 12; x < 90; x += 3) svgShape(svg, "rect", { x, y: 40.5, width: 1.2, height: 4, fill: art.ring, opacity: 0.75 });
    svgShape(svg, "rect", { x: 12, y: 10, width: 77, height: 2.4, rx: 1.2, fill: art.led, class: "gpu-bar" });

    // Power connector.
    svgShape(svg, "rect", { x: 72, y: 4.5, width: 18, height: 5, rx: 1.4, fill: art.bodyDark });
    for (let x = 74; x < 89; x += 3) svgShape(svg, "rect", { x, y: 5.6, width: 2, height: 2.8, rx: 0.5, fill: art.fin });

    const centers = art.fans === 2 ? [34, 66] : [26.5, 50.5, 74.5];
    const radius = art.fans === 2 ? 14 : 11.4;
    centers.forEach((cx, i) => drawGpuFan(svg, cx, 26.5, radius, art, "well" + uid + i));
    svgShape(svg, "rect", { x: 12, y: 36.4, width: 20, height: 1.6, rx: 0.8, fill: art.led, opacity: 0.35 });
    return svg;
  }

  const $ = (id) => document.getElementById(id);
  const els = {
    cash: $("cashValue"), cryp: $("crypValue"), rate: $("rateValue"),
    blue: $("blueValue"), blueRate: $("blueRateValue"), bluePrice: $("bluePriceValue"),
    bitc: $("bitcValue"), bitcRate: $("bitcRateValue"), bitcPrice: $("bitcPriceValue"),
    bitcExchangePrice: $("bitcExchangePrice"), bitcExchangeBalance: $("bitcExchangeBalance"), bitcMarketStatus: $("bitcMarketStatus"),
    gpuCount: $("gpuCount"), price: $("priceValue"), grid: $("farmGrid"),
    shop: $("shopList"), inventory: $("inventoryList"),
    inventoryHint: $("inventoryHint"), inventoryModal: $("inventoryModal"),
    gpuActionModal: $("gpuActionModal"), gpuActionDetails: $("gpuActionDetails"),
    playerName: $("playerName"), toast: $("toast"), saveStatus: $("saveStatus"),
    sellAmount: $("sellAmount"), sellPreview: $("sellPreview"), sellLabel: $("sellAmountLabel"),
    exchangePrice: $("exchangePrice"), exchangeBalance: $("exchangeBalance"), marketStatus: $("marketStatus"),
    blueExchangePrice: $("blueExchangePrice"), blueExchangeBalance: $("blueExchangeBalance"), blueMarketStatus: $("blueMarketStatus"),
    podiumRows: $("podiumRows"), podiumStatus: $("podiumStatus"), podiumUpdatedAt: $("podiumUpdatedAt"),
    farmSwitcher: $("farmSwitcher"), farmFieldLabel: $("farmFieldLabel"),
    farmPrevious: $("farmPrevious"), farmNext: $("farmNext")
  };

  // Electricity (electricity.js). Null only when the script is missing: the game then shows no electricity screens.
  // Statistics of the bank (bank-info.js): kept on this device only, for 7 days. They never touch a balance.
  const bankInfo = window.CrypBankInfo || null;
  const stats = bankInfo ? bankInfo.createStats({ storage: (() => { try { return window.localStorage; } catch (error) { return null; } })() }) : null;
  const SHOP_ACTIONS = ["buyGpu", "buyExtraCell", "buyExtraField", "buyThirdCell", "buyThirdField", "buyCardSkin"];
  const electricity = window.CrypElectricity || null;
  const electricityPanel = electricity ? electricity.createPanel(document) : null;
  const serverNow = () => Date.now() + serverClockOffset;
  const electricityView = () => (electricity ? electricity.summary(state.electricity, serverNow()) : null);
  let electricityOpen = false; // the screen opens with the "Електроенергія" button in the bank
  // Bottom sheet of the electricity screen: null | "topup" (amount) | "confirm" | "done".
  const electricitySheet = { step: null, kind: "topup", amount: 0, last: 0 };
  let debtReported = false; // the server refused a sale because of a debt this tab has not received yet

  function powerKw() {
    return allGPUs().reduce((sum, gpu) => sum + (GPU_TYPES.find((type) => type.id === gpu.id)?.kw || 0), 0);
  }

  function exchangeFeeRate() {
    const view = electricityView();
    return view && (view.debt > 0 || debtReported) ? electricity.EXCHANGE_FEE_RATE : 0;
  }

  // What a sale brings: the value at the rate shown, less the debt fee (rounded like on the server).
  function saleValue(amount, price) {
    const gross = Math.round(amount * price * 100) / 100;
    return gross - Math.round(gross * exchangeFeeRate() * 100) / 100;
  }

  // Until the player has something that uses electricity, the button in the bank is dark and only explains itself.
  function electricityRelevant(view, power) {
    return Boolean(state.hasExtraField || power > 0 || view.bills.length > 0 || view.owed > 0 || view.meterKwh > 0);
  }

  function renderElectricity() {
    const view = electricityView();
    if (!view) return;
    const power = powerKw();
    const relevant = electricityRelevant(view, power);
    if (!relevant) electricityOpen = false;
    if (!relevant || !electricityOpen) electricitySheet.step = null;
    document.body.classList.toggle("electricity-open", relevant && electricityOpen);
    electricityPanel({
      ...view, visible: relevant, open: electricityOpen, powerKw: view.stopped ? 0 : power,
      cards: electricityCards(), cash: state.cash,
      sheet: { ...electricitySheet, input: parseAmount($("electricityAmount").value) }
    });
    // A bill waiting for payment is announced on the "Банк" button until it is paid or becomes debt.
    // A debt is shown as a red "!" on the "Банк" button, like on the "Електроенергія" button.
    if (window.CrypBank && window.CrypBank.setBadge) {
      window.CrypBank.setBadge("bills", view.bills.filter((bill) => bill.status === "unpaid").length);
      window.CrypBank.setBadge("debt", view.debt > 0 ? 1 : 0);
    }
    const note = $("farmPower");
    // The usual "kW per hour" note is gone; only the warning that Blue has stopped stays on the farm.
    const stopped = power > 0 && view.stopped;
    note.hidden = !stopped;
    note.textContent = stopped ? "⚠️ Відеокарти Blue і Bitc зупинено: борг за електроенергію досяг межі. Погаси його в Банку." : "";
    note.classList.toggle("is-stopped", stopped);
  }

  // The cards on the field grouped by model, for the "Хто споживає" list. CRYP cards are one free row.
  function electricityCards() {
    const rows = {};
    allGPUs().forEach((gpu) => {
      const type = GPU_TYPES.find((item) => item.id === gpu.id);
      const free = !type || !(type.kw > 0);
      const key = free ? "cryp" : type.id;
      const group = type && type.currency === "bitc" ? "Bitc" : "Blue";
      rows[key] = rows[key] || { label: free ? "Карти CRYP" : group + " · " + type.name, count: 0, kw: free ? 0 : type.kw, free };
      rows[key].count += 1;
    });
    return Object.values(rows).sort((a, b) => Number(a.free) - Number(b.free) || b.kw - a.kw);
  }

  function setElectricitySheet(changes) {
    Object.assign(electricitySheet, changes);
    renderElectricity();
  }

  // "Сплатити": everything owed, or as much as the UAH card holds. It is sent as a top-up of exactly the confirmed amount,
  // so a bill issued between the confirmation and the request can never make the server take more than the player saw.
  function openElectricityPay() {
    const view = electricityView();
    if (!view || view.owed <= 0) return;
    setElectricitySheet({ step: "confirm", kind: "pay", amount: Math.round(Math.min(view.owed, state.cash) * 100) / 100 });
  }

  function openElectricityTopUp() {
    const view = electricityView();
    $("electricityAmount").value = view && view.owed > 0 ? String(view.owed).replace(".", ",") : "";
    setElectricitySheet({ step: "topup", kind: "topup" });
    $("electricityAmount").focus();
  }

  async function confirmElectricity() {
    const { kind, amount } = electricitySheet;
    const done = await serverAction("topUpElectricity", { amount });
    if (done) setElectricitySheet({ step: "done", last: amount });
  }

  async function setAutoPay(on) {
    if (await serverAction("setAutoPay", { on })) showToast(on ? "Автосписання ввімкнено." : "Автосписання вимкнено.");
    else renderElectricity(); // put the checkbox back
  }

  // Skins of the bank cards (card-skins.js). The save has `cardSkins` only when the server knows skins: until then neither the
  // item in the bank settings nor the banner in the shop is shown.
  const cardSkins = window.CrypCardSkins || null;
  let digitPrice = 0; // what one digit of a card's own number costs; 0 while the server does not offer it
  const skinsScreen = cardSkins ? cardSkins.createScreen(document, {
    view: () => {
      const cards = Object.keys(cardSkins.CARDS).filter((id) => bankAccounts[id]);
      return { cash: state.cash, skins: state.cardSkins || null, cards, numbers: Object.fromEntries(cards.map((id) => [id, bankAccounts[id].cardNumber])), digitPrice };
    },
    preview: (currency, skin) => window.CrypBank.previewCard(currency, skin),
    sync: (card, currency, number) => window.CrypBank.syncCard(card, currency, number),
    buy: (skin, currency) => serverAction("buyCardSkin", { skin, currency }),
    put: (skin, currency) => serverAction("setCardSkin", { skin, currency }),
    checkNumber: (currency, number) => bankCall("numberCheck", { currency, number }),
    changeNumber: async (currency, number, price) => {
      const uid = currentUserUID;
      try {
        const answer = await bankCall("numberChange", { currency, number, price });
        if (uid === currentUserUID) window.CrypBank.setCardNumber(currency, answer.cardNumber);
        return "";
      } catch (error) {
        return error.message;
      }
    }
  }, window.CrypCardNumber) : null;
  let skinsOpener = null; // where the player came from: the keyboard goes back there

  function openSkins(currency) {
    if (!skinsScreen) return;
    skinsOpener = document.activeElement;
    skinsScreen.show(currency);
  }

  function closeSkins() {
    skinsScreen.close();
    if (skinsOpener) skinsOpener.focus();
  }

  // From the bank settings: the card the player looks at (`wanted`). From the shop: the first card without a skin.
  function openSkinsFor(wanted) {
    const open = Object.keys(cardSkins.CARDS).filter((id) => bankAccounts[id]);
    if (!open.length) {
      showPage("bank");
      showToast("Спершу відкрий картку в Банку.");
      return;
    }
    openSkins(open.includes(wanted) ? wanted : open.find((id) => !state.cardSkins.on[id]) || open[0]);
  }

  function newState() {
    return {
      playerName: "Гравець 1",
      cash: 490,
      cryp: 0,
      blue: 0,
      slots: Array(SLOT_COUNT).fill(null),
      inventory: [],
      hasExtraField: false,
      extraSlots: Array(SLOT_COUNT).fill(null),
      extraUnlockedSlots: Array.from({ length: SLOT_COUNT }, (_, index) => index < INITIAL_EXTRA_UNLOCKED),
      bitc: 0,
      hasThirdField: false,
      thirdSlots: Array(THIRD_SLOT_COUNT).fill(null),
      thirdUnlockedSlots: Array(THIRD_SLOT_COUNT).fill(false),
      hasLab: false
    };
  }

  function normalizeSavedState(saved) {
    const normalized = { ...newState(), ...saved };
    const costFor = (gpu) => Number(gpu.cost) || (GPU_TYPES.find((type) => type.id === gpu.id)?.price ?? 0);
    const normalizeGPU = (gpu) => {
      const knownType = GPU_TYPES.find((type) => type.id === gpu.id);
      return {
        ...gpu,
        // The catalog name wins, so cards saved under an older name show the current one.
        name: knownType?.name || gpu.name,
        currency: knownType?.currency || (["blue", "bitc"].includes(gpu.currency) ? gpu.currency : "cryp"),
        cost: costFor(gpu)
      };
    };
    const blueBalance = Number(normalized.blue);
    normalized.blue = Number.isFinite(blueBalance) ? Math.max(0, blueBalance) : 0;
    normalized.slots = Array.from({ length: SLOT_COUNT }, (_, index) => saved.slots[index] || null)
      .map((gpu) => gpu ? normalizeGPU(gpu) : null);
    normalized.inventory = Array.isArray(saved.inventory) ? saved.inventory.map(normalizeGPU) : [];
    normalized.hasExtraField = saved.hasExtraField === true;
    normalized.extraSlots = Array.from({ length: SLOT_COUNT }, (_, index) => saved.extraSlots?.[index] || null);
    const savedUnlocks = Array.isArray(saved.extraUnlockedSlots) && saved.extraUnlockedSlots.length ? saved.extraUnlockedSlots : null;
    normalized.extraUnlockedSlots = Array.from({ length: SLOT_COUNT }, (_, index) => savedUnlocks ? savedUnlocks[index] === true : index < INITIAL_EXTRA_UNLOCKED);
    normalized.extraSlots = normalized.extraSlots.map((gpu) => gpu ? normalizeGPU(gpu) : null);
    const bitcBalance = Number(normalized.bitc);
    normalized.bitc = Number.isFinite(bitcBalance) ? Math.max(0, bitcBalance) : 0;
    normalized.hasThirdField = saved.hasThirdField === true;
    normalized.thirdSlots = Array.from({ length: THIRD_SLOT_COUNT }, (_, index) => saved.thirdSlots?.[index] || null)
      .map((gpu) => gpu ? normalizeGPU(gpu) : null);
    normalized.thirdUnlockedSlots = Array.from({ length: THIRD_SLOT_COUNT }, (_, index) => Array.isArray(saved.thirdUnlockedSlots) && saved.thirdUnlockedSlots[index] === true);
    return normalized;
  }

  const INITIAL_MARKET_STATE = {
    price: 1,
    trendDirection: 0,
    trendTicksLeft: 0,
    lastPriceAt: 0
  };
  let marketState = { ...INITIAL_MARKET_STATE };
  let ratesUnsubscribe = null; // one listener on market/rates for both currencies
  let marketReady = false;
  const BLUE_MIN_PRICE = 4.25;
  const BLUE_MAX_PRICE = 13.75;
  const INITIAL_BLUE_MARKET_STATE = {
    price: BLUE_MIN_PRICE,
    trendDirection: 0,
    trendTicksLeft: 0,
    lastPriceAt: 0
  };
  let blueMarketState = { ...INITIAL_BLUE_MARKET_STATE };
  let blueMarketReady = false;
  // Bitc: the server computes the rate when it is read and sends it with every login, heartbeat and Bitc action
  // (bitcRate: { price, at }). Bitc is shown only once the server has sent it, so this page works unchanged with a server
  // that has no Bitc yet (release order: Functions and Rules first, then this page).
  let bitcMarketState = { price: 0, at: 0 };
  // market/bitc: { n, nAt, stock } — sold Bitc still on the market. Only shown ("На ринку"); the server keeps the real value.
  let bitcCounter = null;
  let bitcCounterUnsubscribe = null;
  let bitcMarketReady = false;
  // The chart only reads the shared history: the server (marketClock) writes every point.
  const getMarketDb = () => (window.crypFirebase && window.crypFirebase.db) || null;
  const marketChart = window.CrypChart
    ? window.CrypChart.create({
      document,
      getDb: getMarketDb,
      documentId: () => {
        const fieldPath = window.firebase && window.firebase.firestore && window.firebase.firestore.FieldPath;
        return fieldPath ? fieldPath.documentId() : null;
      }
    })
    : null;
  // Bitc has its own chart: at ~1000 UAH it would flatten CRYP and Blue on a shared scale.
  const bitcChart = window.CrypBitcChart
    ? window.CrypBitcChart.create({ document, getDb: getMarketDb })
    : null;
  // Only chart reads and rendering follow page visibility.
  let currentPageName = "farm";
  function syncChartVisibility() {
    if (marketChart) marketChart.setVisible(currentPageName === "exchange");
    if (bitcChart) bitcChart.setVisible(currentPageName === "exchange" && bitcMarketReady);
  }
  // Cloud writes are expensive (Firestore daily quota), so periodic saves are throttled and skipped when nothing changed.
  // A shared rate timestamp further in the future than this is treated as poisoned (kept from the client-rate era).
  const MAX_CLOCK_SKEW_MS = 60000;
  let podiumUnsubscribe = null;
  let podiumEntries = [];
  let podiumUpdatedAtValue = null;
  let podiumRenderKey = "";

  // Progress lives on the server. The local state is only what is shown until the server answers.
  let state = newState();
  let targetSlotIndex = null;
  let actionSlotIndex = null;
  let activeFarm = 0;
  let farmTouchStart = null;
  let suppressFarmClickUntil = 0;
  let lastVisibleTick = document.hidden ? null : Date.now();
  let hiddenAt = null;
  let toastTimeout = null;

  function money(value) {
    return Number(value || 0).toLocaleString("uk-UA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₴";
  }

  function number(value, digits = 3) {
    return Number(value || 0).toLocaleString("uk-UA", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  function currencyLabel(currency) {
    return currency === "blue" ? "Blue" : (currency === "bitc" ? "Bitc" : "CRYP");
  }

  function allGPUs() {
    return state.slots
      .concat(state.hasExtraField ? state.extraSlots : [])
      .concat(state.hasThirdField ? state.thirdSlots : [])
      .filter(Boolean);
  }

  // Bitc opens when every cell of the second field is open and the third field is bought (the server decides the same).
  function bitcUnlocked() {
    return state.hasExtraField && state.hasThirdField && state.extraUnlockedSlots.every(Boolean);
  }

  // Bitc per hour of the installed Bitc cards (shown per hour: per second it is a tiny number).
  function bitcPerHour() {
    return totalRate("bitc") * 3600;
  }

  function applyBitcRate(data) {
    const price = Number(data && data.price);
    if (!(price > 0)) return;
    const at = Number(data.at);
    bitcMarketState = { price, at: Number.isFinite(at) && at > 0 ? at : Date.now() };
    const first = !bitcMarketReady;
    bitcMarketReady = true;
    if (bitcChart) bitcChart.setLiveRate(bitcMarketState.price, bitcMarketState.at);
    if (els.bitcMarketStatus) els.bitcMarketStatus.textContent = "";
    if (first) syncChartVisibility();
  }

  function applyBitcMarketDoc(data) {
    const n = Number(data && data.n);
    const nAt = Number(data && data.nAt);
    bitcCounter = Number.isFinite(n) && n >= 0 && Number.isFinite(nAt) && nAt > 0 ? { n, nAt, stock: data.stock } : null;
    renderBitcMarketCount();
  }

  // Sold Bitc on the market now, as the players can buy them in the laboratory (`stock`). A server without the stock: N, decayed to
  // the current moment.
  function bitcMarketCount(nowMs = serverNow()) {
    if (!bitcCounter) return null;
    if (Number.isFinite(bitcCounter.stock)) return bitcCounter.stock;
    return bitcCounter.n * Math.exp(-Math.max(0, nowMs - bitcCounter.nAt) / BITC_MARKET_TAU_MS);
  }

  function renderBitcMarketCount() {
    const node = $("bitcMarketCount");
    if (!node) return;
    const count = bitcMarketCount();
    node.textContent = count === null
      ? "—"
      : count.toLocaleString("uk-UA", { maximumFractionDigits: count < 10 ? 1 : 0 }) + " Bitc";
  }

  function totalRate(currency = "cryp") {
    return allGPUs().reduce((sum, gpu) => sum + (gpu.currency === currency ? (gpu.rate || 0) : 0), 0);
  }

  // ---- Server-authoritative game: every change goes through Cloud Functions. ----
  const HEARTBEAT_INTERVAL_MS = 60000;
  // Tells the server this tab reads market/rates and the combined chart history; without it the server keeps writing
  // the old per-currency documents for the tab (functions/lib/market-clock.js, legacyMirror).
  const CLIENT_VERSION = 2;
  // The laboratory (lab.js, lab-night.js, lab-book.js, lab.css) is loaded only when the player goes in; this version is its cache key.
  const LAB_VERSION = "20261230-3";
  const labNumbers = window.CrypLabNumbers || null;
  let actionBusy = false;
  let stateEpoch = 0;
  let heartbeatTimer = null;
  let serverReady = false;

  function functionsClient() {
    return window.crypFirebase && window.crypFirebase.functions ? window.crypFirebase.functions : null;
  }

  function makeOpId() {
    const random = window.crypto && window.crypto.getRandomValues
      ? Array.from(window.crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("")
      : Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    return ("op" + Date.now().toString(36) + random).slice(0, 60);
  }

  // Replaces the local view with the server's state. Local mining counters are only an animation between syncs.
  function applyServerState(data) {
    noteServerTime(data);
    if (data && data.bitcRate) applyBitcRate(data.bitcRate);
    if (!data || !data.state || !Array.isArray(data.state.slots)) return;
    state = normalizeSavedState(data.state);
    stateEpoch += 1;
    debtReported = false;
    render();
  }

  function isRetryableError(error) {
    return !error || ["unavailable", "deadline-exceeded", "internal", "unknown"].includes(String(error.code || "").replace("functions/", ""));
  }

  function errorMessage(error) {
    const code = String((error && error.code) || "").replace("functions/", "");
    if (code === "unavailable" || code === "deadline-exceeded" || !code) return "Немає зв'язку із сервером. Спробуй ще раз.";
    return (error && error.message) || "Операція не виконана.";
  }

  // The same request (with its opId) is sent once more after a lost response, so an action can never be applied twice.
  async function callServer(call, request) {
    try {
      return (await call(request)).data;
    } catch (error) {
      if (!isRetryableError(error)) throw error;
      return (await call(request)).data;
    }
  }

  // Sends one action. The browser sends what the player wants, never a balance.
  async function serverAction(type, payload = {}) {
    const functions = functionsClient();
    if (!functions || !serverReady) {
      showToast("Сервер ще не підключений. Спробуй за кілька секунд.");
      return null;
    }
    if (actionBusy) {
      showToast("Зачекай, попередня операція ще виконується.");
      return null;
    }
    actionBusy = true;
    try {
      const cashBefore = state.cash;
      const data = await callServer(functions.httpsCallable("gameAction"), { type, payload, opId: makeOpId() });
      applyServerState(data);
      if (stats && data && data.state) {
        const spent = Math.round((cashBefore - state.cash) * 100) / 100;
        if (SHOP_ACTIONS.includes(type)) stats.add("shop", "uah", spent);
        else if (type === "topUpElectricity") stats.add("light", "uah", spent);
        else if (type === "sellGpu") stats.add("cardSale", "uah", -spent);
      }
      return data;
    } catch (error) {
      console.error("Серверна операція не виконана:", error);
      if (type === "sellCurrency" && String(error && error.code).endsWith("aborted")) {
        debtReported = true;
        updateSellPreview();
      }
      showToast(errorMessage(error));
      return null;
    } finally {
      actionBusy = false;
    }
  }

  async function sendHeartbeat(force = false) {
    const functions = functionsClient();
    if (!functions || !serverReady || (document.hidden && !force) || actionBusy) return;
    const epoch = stateEpoch;
    try {
      const response = await functions.httpsCallable("heartbeat")({ client: CLIENT_VERSION });
      // An action finished while this request was in flight: its state is newer, keep it.
      if (epoch === stateEpoch && !actionBusy) {
        applyServerState(response.data);
        noteLabPurse(response.data);
        if (window.CrypLab && response.data && response.data.lab) window.CrypLab.receive(response.data.lab);
      }
      else if (response.data && response.data.bitcRate) applyBitcRate(response.data.bitcRate);
      // Money requests changed (a new one to me, mine declined or expired): bank-request.js asks for the lists again.
      if (window.CrypRequests && response.data) window.CrypRequests.noteInbox(response.data.bankInboxAt);
    } catch (error) {
      console.warn("Heartbeat не виконано:", error);
    }
  }

  function clearHeartbeatTimer() {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  // Only restarts the timer. It must not touch serverReady: sign-in sets serverReady = true right before calling this,
  // and resetting it here left every login with a "server not connected" game (no actions, heartbeats or rate steps).
  function startHeartbeat() {
    clearHeartbeatTimer();
    heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
  }

  function stopHeartbeat() {
    clearHeartbeatTimer();
    serverReady = false;
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("show");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => els.toast.classList.remove("show"), 2600);
  }

  // Mining is paid in portions: CRYP cards every 3 s, Blue every 10 s, Bitc every 15 s (each portion = rate x interval).
  const PAYOUT_SECONDS = { cryp: 3, blue: 10, bitc: 15 };
  const payoutWait = { cryp: 0, blue: 0, bitc: 0 };

  function payoutDue(currency, seconds) {
    payoutWait[currency] += seconds;
    const step = PAYOUT_SECONDS[currency];
    const portions = Math.floor(payoutWait[currency] / step);
    payoutWait[currency] -= portions * step;
    return portions * step;
  }

  function addMining(seconds) {
    if (seconds <= 0 || document.hidden) return;
    const cryp = totalRate("cryp") * payoutDue("cryp", seconds);
    state.cryp += cryp;
    if (stats) stats.add("mined", "cryp", cryp);
    const view = electricityView();
    if (view && view.stopped) return;
    const blue = totalRate("blue") * payoutDue("blue", seconds);
    const bitc = totalRate("bitc") * payoutDue("bitc", seconds);
    state.blue += blue;
    state.bitc += bitc;
    if (stats) { stats.add("mined", "blue", blue); stats.add("mined", "bitc", bitc); }
  }

  // Shared rates live on the server. market/rates ({ cryp, blue }: both rates in one document) and the chart history are
  // written only by the scheduled Cloud Function marketClock, which moves the market on its own (every 10 s while
  // somebody is in the game, every 5 minutes when nobody is). The browser only subscribes to the document.
  const PRICE_BASELINE = 1;
  let serverClockOffset = 0; // server time - device time, from the serverNow of every server response

  function noteServerTime(data) {
    const serverNow = Number(data && data.serverNow);
    if (Number.isFinite(serverNow) && serverNow > 0) serverClockOffset = serverNow - Date.now();
  }

  function clampPrice(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return PRICE_BASELINE;
    return Math.max(MIN_PRICE, Math.min(MAX_PRICE, parsed));
  }

  // Server timestamps are compared with the estimated server time, so a wrong device clock changes nothing.
  function sanitizeLastPriceAt(value) {
    const serverNow = Date.now() + serverClockOffset;
    if (!Number.isFinite(value) || value <= 0) return serverNow;
    return value > serverNow + MAX_CLOCK_SKEW_MS ? 0 : value;
  }

  function normalizedMarketState(data) {
    const parsedLastAt = Number(data.lastPriceAt);
    const direction = Number(data.trendDirection);
    const ticksLeft = Number(data.trendTicksLeft);
    return {
      price: clampPrice(data.price),
      trendDirection: direction === -1 || direction === 1 ? direction : 0,
      trendTicksLeft: Number.isFinite(ticksLeft) ? Math.max(0, Math.floor(ticksLeft)) : 0,
      lastPriceAt: sanitizeLastPriceAt(parsedLastAt)
    };
  }

  function clampBluePrice(value) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return BLUE_MIN_PRICE;
    return Math.max(BLUE_MIN_PRICE, Math.min(BLUE_MAX_PRICE, parsed));
  }

  function normalizedBlueMarketState(data) {
    const parsedLastAt = Number(data.lastPriceAt);
    const direction = Number(data.trendDirection);
    const ticksLeft = Number(data.trendTicksLeft);
    return {
      price: clampBluePrice(data.price),
      trendDirection: direction === -1 || direction === 1 ? direction : 0,
      trendTicksLeft: Number.isFinite(ticksLeft) ? Math.max(0, Math.floor(ticksLeft)) : 0,
      lastPriceAt: sanitizeLastPriceAt(parsedLastAt)
    };
  }

  function stopRatesSync() {
    if (ratesUnsubscribe) ratesUnsubscribe();
    ratesUnsubscribe = null;
    if (bitcCounterUnsubscribe) bitcCounterUnsubscribe();
    bitcCounterUnsubscribe = null;
    bitcCounter = null;
    marketReady = false;
    marketState = { ...INITIAL_MARKET_STATE };
    blueMarketReady = false;
    blueMarketState = { ...INITIAL_BLUE_MARKET_STATE };
  }

  // The Bitc rate does not come from market/rates but with the server responses (initPlayer, heartbeat, actions), so it is
  // reset only when the signed-in player changes. startRatesSync (which calls stopRatesSync) runs right after initPlayer
  // has delivered the Bitc rate and must not hide Bitc again until the next heartbeat.
  function resetBitcMarket() {
    bitcMarketReady = false;
    bitcMarketState = { price: 0, at: 0 };
    if (bitcChart) bitcChart.stop();
  }

  // Each currency is applied on its own, so a missing or broken Blue field never blocks CRYP (and the reverse).
  function applyCrypRate(data) {
    if (!data || typeof data !== "object") return;
    marketState = normalizedMarketState(data);
    marketReady = true;
    if (marketChart) marketChart.setLiveRate("cryp", marketState.price, marketState.lastPriceAt);
    if (els.marketStatus) els.marketStatus.textContent = "";
  }

  function applyBlueRate(data) {
    if (!data || typeof data !== "object") return;
    blueMarketState = normalizedBlueMarketState(data);
    blueMarketReady = true;
    if (marketChart) marketChart.setLiveRate("blue", blueMarketState.price, blueMarketState.lastPriceAt);
    if (els.blueMarketStatus) els.blueMarketStatus.textContent = "";
  }

  // Read-only subscription to market/rates (one document, both currencies). A missing document is created by the server
  // on the next marketClock run.
  async function startRatesSync(db, expectedUID) {
    stopRatesSync();
    if (!db) {
      if (els.marketStatus) els.marketStatus.textContent = "Спільний курс недоступний: Firestore не підключився.";
      if (els.blueMarketStatus) els.blueMarketStatus.textContent = "Спільний курс Blue недоступний: Firestore не підключився.";
      return false;
    }
    if (expectedUID !== currentUserUID) return false;

    try {
      ratesUnsubscribe = db.collection("market").doc("rates").onSnapshot((snapshot) => {
        if (!snapshot.exists) return;
        const data = snapshot.data() || {};
        applyCrypRate(data.cryp);
        applyBlueRate(data.blue);
        renderStats();
      }, (error) => {
        marketReady = false;
        blueMarketReady = false;
        console.error("Не вдалося синхронізувати спільний курс:", error);
        if (els.marketStatus) els.marketStatus.textContent = "Спільний курс недоступний — перевір підключення.";
        if (els.blueMarketStatus) els.blueMarketStatus.textContent = "Курс Blue недоступний — перевір підключення.";
      });
      // "На ринку" for Bitc: one small document, written by the server on sales and card changes.
      bitcCounterUnsubscribe = db.collection("market").doc("bitc").onSnapshot((snapshot) => {
        applyBitcMarketDoc(snapshot.exists ? snapshot.data() : null);
      }, (error) => {
        console.warn("Не вдалося прочитати кількість Bitc на ринку:", error);
        applyBitcMarketDoc(null);
      });
      return true;
    } catch (error) {
      console.error("Не вдалося підключити спільний курс:", error);
      if (els.marketStatus) els.marketStatus.textContent = "Спільний курс недоступний — перевір підключення.";
      if (els.blueMarketStatus) els.blueMarketStatus.textContent = "Курс Blue недоступний — перевір підключення.";
      return false;
    }
  }

  function renderStats() {
    els.cash.textContent = money(state.cash);
    els.cryp.textContent = number(state.cryp) + " CRYP";
    els.rate.textContent = number(totalRate()) + " CRYP/с";
    if (els.blue) els.blue.textContent = number(state.blue, 4) + " Blue";
    if (els.blueRate) els.blueRate.textContent = number(totalRate("blue")) + " Blue/с";
    if (els.bluePrice) els.bluePrice.textContent = blueMarketReady ? money(blueMarketState.price) : "—";
    const availableSlots = SLOT_COUNT + (state.hasExtraField ? state.extraUnlockedSlots.filter(Boolean).length : 0)
      + (state.hasThirdField ? state.thirdUnlockedSlots.filter(Boolean).length : 0);
    els.gpuCount.textContent = allGPUs().length + " / " + availableSlots + " встановлено";
    els.price.textContent = marketReady ? money(marketState.price) : "—";
    renderWallet(availableSlots);
    if (window.CrypBank) {
      window.CrypBank.setBalances({
        cash: state.cash, cryp: state.cryp, blue: state.blue, bitc: state.bitc, hasExtraField: state.hasExtraField,
        bitcUnlocked: bitcUnlocked(), bitcAvailable: bitcMarketReady,
        skins: skinsScreen && state.cardSkins ? state.cardSkins.on : null
      });
    }
    if (skinsScreen) {
      skinsScreen.render();
      $("skinsBanner").hidden = $("settingsSkinsButton").hidden = !state.cardSkins;
    }
    // Bitc is shown only when the server offers it.
    document.querySelectorAll(".bitc-only").forEach((node) => { node.hidden = !bitcMarketReady; });
    if (els.bitc) els.bitc.textContent = number(state.bitc, 4) + " Bitc";
    if (els.bitcRate) els.bitcRate.textContent = number(bitcPerHour(), 2) + " Bitc/год";
    if (els.bitcPrice) els.bitcPrice.textContent = bitcMarketReady ? money(bitcMarketState.price) : "—";
    if (els.bitcExchangePrice) els.bitcExchangePrice.textContent = bitcMarketReady ? money(bitcMarketState.price) : "—";
    if (els.bitcExchangeBalance) els.bitcExchangeBalance.textContent = number(state.bitc, 4) + " Bitc";
    renderBitcMarketCount();
    $("infoInventory").textContent = String(state.inventory.length);
    if (els.exchangePrice) els.exchangePrice.textContent = marketReady ? money(marketState.price) : "—";
    if (els.exchangeBalance) els.exchangeBalance.textContent = number(state.cryp) + " CRYP";
    if (els.blueExchangePrice) els.blueExchangePrice.textContent = blueMarketReady ? money(blueMarketState.price) : "—";
    if (els.blueExchangeBalance) els.blueExchangeBalance.textContent = number(state.blue, 4) + " Blue";
    updateSellPreview();
    renderElectricity();
    renderPodium();
  }

  // The new look of the balance (variant A, "Гаманець"): capital on top, then one row per coin.
  // Coins are counted at the current rate; a coin whose rate is not known yet adds nothing and shows "—".
  function renderWallet(availableSlots) {
    const set = (id, text) => { const node = $(id); if (node) node.textContent = text; };
    const crypWorth = marketReady ? state.cryp * marketState.price : 0;
    const blueWorth = blueMarketReady ? state.blue * blueMarketState.price : 0;
    const bitcWorth = bitcMarketReady ? state.bitc * bitcMarketState.price : 0;
    const cryptoWorth = crypWorth + blueWorth + bitcWorth;
    set("walletTotal", money(state.cash + cryptoWorth));
    set("walletCash", money(state.cash));
    set("walletCrypto", money(cryptoWorth));
    set("walletCrypMeta", (marketReady ? money(marketState.price) : "—") + " · +" + number(totalRate()) + "/с");
    set("walletCrypAmount", number(state.cryp));
    set("walletCrypValue", marketReady ? "≈ " + money(crypWorth) : "—");
    set("walletBlueMeta", (blueMarketReady ? money(blueMarketState.price) : "—") + " · +" + number(totalRate("blue")) + "/с");
    set("walletBlueAmount", number(state.blue, 4));
    set("walletBlueValue", blueMarketReady ? "≈ " + money(blueWorth) : "—");
    set("walletBitcMeta", (bitcMarketReady ? money(bitcMarketState.price) : "—") + " · +" + number(bitcPerHour(), 2) + "/год");
    set("walletBitcAmount", number(state.bitc, 4));
    set("walletBitcValue", bitcMarketReady ? "≈ " + money(bitcWorth) : "—");
  }

  function renderPodiumMessage(message) {
    if (!els.podiumRows) return;
    const key = "message:" + message;
    if (podiumRenderKey === key) return;
    podiumRenderKey = key;
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 4;
    cell.className = "empty-podium";
    cell.textContent = message;
    row.appendChild(cell);
    els.podiumRows.replaceChildren(row);
  }

  function stopPodiumSync() {
    if (podiumUnsubscribe) podiumUnsubscribe();
    podiumUnsubscribe = null;
    podiumEntries = [];
    podiumUpdatedAtValue = null;
    podiumRenderKey = "";
  }


  function formatPodiumUpdatedAt(timestamp) {
    if (!timestamp) return "—";
    const date = typeof timestamp.toDate === "function"
      ? timestamp.toDate()
      : (timestamp instanceof Date ? timestamp : new Date(timestamp));
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("uk-UA", {
      dateStyle: "medium",
      timeStyle: "short"
    }).format(date);
  }

  // The Podium is an hourly server snapshot (podium/current): the browser only reads and shows it.
  function renderPodium() {
    if (!els.podiumRows) return;
    const entries = podiumEntries.slice(0, 10).map((entry) => ({
      nickname: String(entry.nickname || "Гравець").slice(0, 20),
      totalCapital: Math.max(0, Number(entry.totalCapital) || 0)
    }));

    if (!entries.length) {
      renderPodiumMessage("Рейтинг з’явиться після наступного погодинного оновлення.");
    } else {
      // Rebuild the table only when its visible content changed (render runs every second).
      const key = "rows:" + JSON.stringify(entries.map((entry) => [entry.nickname, money(entry.totalCapital)]));
      if (key !== podiumRenderKey) {
        podiumRenderKey = key;
        els.podiumRows.replaceChildren();
        entries.forEach((entry, index) => {
          const row = document.createElement("tr");
          const rank = document.createElement("td");
          const nickname = document.createElement("td");
          const total = document.createElement("td");
          rank.textContent = String(index + 1);
          nickname.textContent = entry.nickname;
          total.textContent = money(entry.totalCapital);
          row.append(rank, nickname, total);
          els.podiumRows.appendChild(row);
        });
      }
    }

    const latest = podiumUpdatedAtValue && typeof podiumUpdatedAtValue.toMillis === "function" ? podiumUpdatedAtValue : null;
    els.podiumUpdatedAt.textContent = formatPodiumUpdatedAt(latest);
    els.podiumUpdatedAt.dateTime = latest && typeof latest.toDate === "function" ? latest.toDate().toISOString() : "";
    els.podiumStatus.textContent = "";
  }

  function startPodiumSync(db, expectedUID) {
    stopPodiumSync();
    if (!db || expectedUID !== currentUserUID) return;
    els.podiumStatus.textContent = "Завантажуємо рейтинг…";
    renderPodiumMessage("Рейтинг з’явиться після наступного погодинного оновлення.");

    // One document, one read per hourly change.
    podiumUnsubscribe = db.collection("podium").doc("current").onSnapshot((snapshot) => {
      if (expectedUID !== currentUserUID) return;
      const data = snapshot.exists ? snapshot.data() : null;
      podiumEntries = data && Array.isArray(data.entries) ? data.entries : [];
      podiumUpdatedAtValue = data ? data.updatedAt : null;
      renderPodium();
    }, (error) => {
      if (expectedUID !== currentUserUID) return;
      console.error("Не вдалося завантажити рейтинг:", error);
      renderPodiumMessage("Не вдалося завантажити рейтинг.");
      els.podiumStatus.textContent = "Перевір правила Firestore для рейтингу.";
      els.podiumUpdatedAt.textContent = "—";
    });
  }

  // The fields the player has: 0 main, 1 extra, 2 third (Bitc).
  const FIELD_NAMES = ["Поле CRYP", "Поле Blue", "Поле Bitc"];
  const FIELD_SHORT = ["CRYP", "Blue", "Bitc"];
  function ownedFields() {
    return [0].concat(state.hasExtraField ? [1] : []).concat(state.hasThirdField ? [BITC_FIELD] : []);
  }

  function activeFarmSlots() {
    if (activeFarm === BITC_FIELD && state.hasThirdField) return state.thirdSlots;
    return activeFarm === 1 && state.hasExtraField ? state.extraSlots : state.slots;
  }

  function showFarmField(fieldIndex) {
    if (!ownedFields().includes(fieldIndex)) return;
    activeFarm = fieldIndex;
    renderFarm();
  }

  // Swipe or arrow: the next or previous field the player has.
  function stepFarmField(direction) {
    const fields = ownedFields();
    const position = Math.max(0, fields.indexOf(activeFarm));
    showFarmField(fields[Math.max(0, Math.min(fields.length - 1, position + direction))]);
  }

  function renderFarm() {
    const fields = ownedFields();
    if (!fields.includes(activeFarm)) activeFarm = 0;
    const isExtraField = activeFarm === 1;
    const isThirdField = activeFarm === BITC_FIELD;
    const slots = activeFarmSlots();
    const position = fields.indexOf(activeFarm);
    const previous = fields[position - 1];
    const next = fields[position + 1];
    els.grid.replaceChildren();
    els.farmSwitcher.hidden = fields.length < 2;
    els.farmFieldLabel.textContent = FIELD_NAMES[activeFarm];
    els.farmPrevious.disabled = previous === undefined;
    els.farmNext.disabled = next === undefined;
    els.farmPrevious.textContent = "← " + FIELD_SHORT[previous === undefined ? 0 : previous];
    els.farmNext.textContent = FIELD_SHORT[next === undefined ? fields[fields.length - 1] : next] + " →";
    els.farmPrevious.setAttribute("aria-label", previous === undefined ? "Попереднього поля немає" : "Перейти на поле: " + FIELD_NAMES[previous]);
    els.farmNext.setAttribute("aria-label", next === undefined ? "Наступного поля немає" : "Перейти на поле: " + FIELD_NAMES[next]);
    els.grid.classList.toggle("third-field-grid", isThirdField);
    els.grid.setAttribute("aria-label", "Слоти: " + FIELD_NAMES[activeFarm]);

    slots.forEach((gpu, index) => {
      const button = document.createElement("button");
      button.type = "button";
      const lockedExtra = isExtraField && !state.extraUnlockedSlots[index];
      const lockedThird = isThirdField && !state.thirdUnlockedSlots[index];
      if (lockedExtra || lockedThird) {
        const cellPrice = lockedThird ? THIRD_CELL_PRICE : FIELD_CELL_PRICE;
        button.className = "slot locked";
        button.setAttribute("aria-label", "Заблокована клітинка " + (index + 1) + ", відкрити за " + money(cellPrice));
        button.title = "Придбати клітинку за " + money(cellPrice);
        const lock = document.createElement("span");
        lock.className = "lock-icon";
        lock.textContent = "🔒";
        const label = document.createElement("strong");
        label.textContent = "Відкрити клітинку";
        const price = document.createElement("span");
        price.className = "locked-price";
        price.textContent = money(cellPrice);
        button.append(lock, label, price);
        button.addEventListener("click", () => (lockedThird ? purchaseThirdCell(index) : purchaseExtraCell(index)));
      } else {
        const currencyClass = gpu && gpu.currency === "blue" ? " blue-gpu-slot" : (gpu && gpu.currency === "bitc" ? " bitc-gpu-slot" : "");
        button.className = "slot" + (gpu ? " occupied" + currencyClass : "");
        button.setAttribute("aria-label", gpu ? gpu.name + ", видобуває " + currencyLabel(gpu.currency) + ", слот " + (index + 1) : "Порожній слот " + (index + 1));
        if (gpu) {
          button.appendChild(createGpuIcon(gpu, "farm-gpu-icon"));
          if (!farmLabelsHidden()) {
            const slotName = document.createElement("span");
            slotName.className = "slot-name";
            slotName.textContent = gpu.name;
            const slotRate = document.createElement("span");
            slotRate.className = "slot-rate";
            slotRate.textContent = gpu.currency === "bitc"
              ? number(gpu.rate * 3600, 0) + " Bitc/год"
              : number(gpu.rate) + " " + currencyLabel(gpu.currency) + "/с";
            button.append(slotName, slotRate);
          }
          button.title = gpu.name + " — видобуває " + currencyLabel(gpu.currency) + "; натисни для дій";
          button.addEventListener("click", () => openGPUActions(index));
        } else {
          const plus = document.createElement("span");
          plus.className = "plus";
          plus.textContent = "+";
          button.appendChild(plus);
          button.addEventListener("click", () => openInventory(index));
        }
      }
      els.grid.appendChild(button);
    });
  }

  // ---- The shop. Two tabs: the farm (one shelf per coin) and the laboratory (raw materials and chips). ----
  const shopNode = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const shopButton = (className, text, run) => {
    const node = shopNode("button", className, text);
    node.type = "button";
    node.addEventListener("click", run);
    return node;
  };
  const shopRate = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 3 });

  // One video card: the picture, the name, what it mines, its electricity and the price.
  function shopCard(gpuType) {
    const item = shopNode("div", "shop-tile");
    item.append(createGpuIcon(gpuType, "gpu-icon"), shopNode("strong", "shop-tile-name", gpuType.name),
      shopNode("span", "shop-tile-rate", gpuType.currency === "bitc"
        ? shopRate(gpuType.rate * 3600) + " Bitc/год"
        : shopRate(gpuType.rate) + " " + currencyLabel(gpuType.currency) + "/с"));
    if (electricity && gpuType.kw > 0) item.append(shopNode("span", "shop-tile-power", "⚡ " + gpuType.kw + " кВт/год"));
    const locked = (gpuType.currency === "blue" && !state.hasExtraField) || (gpuType.currency === "bitc" && !bitcUnlocked());
    if (locked) item.className += " locked";
    const buy = shopButton("shop-buy", wholeMoney(gpuType.price), () => purchaseGPU(gpuType));
    buy.disabled = locked || state.cash < gpuType.price;
    item.append(buy);
    return item;
  }

  // A field stands at the head of its coin's shelf, because it is what opens the cards below. A bought one is not goods any more.
  function shopField(name, details, price, ready, run) {
    const item = shopNode("div", "shop-field");
    const picture = shopNode("span", "shop-field-icon");
    picture.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 9; i += 1) picture.append(shopNode("i", ""));
    const info = shopNode("div", "shop-info");
    info.append(shopNode("strong", "", name), shopNode("span", "", details));
    const buy = shopButton("shop-buy", wholeMoney(price), run);
    buy.disabled = !ready || state.cash < price;
    item.append(picture, info, buy);
    return item;
  }

  function shopShelf(className, currency, title, line, owned) {
    const shelf = shopNode("section", "shop-shelf " + className);
    const head = shopNode("div", "shop-shelf-head");
    const names = shopNode("div", "shop-shelf-names");
    names.append(shopNode("h3", "", title), shopNode("p", "", line));
    if (currency) {
      const coin = shopNode("span", "shop-coin");
      coin.setAttribute("aria-hidden", "true");
      coin.append(shopNode("span", "coin-sign coin-sign-" + currency));
      head.append(coin);
    }
    head.append(names);
    if (owned) head.append(shopNode("span", "shop-owned", owned));
    shelf.append(head);
    return shelf;
  }

  function farmShelves() {
    const cards = (shelf, currency) => {
      const grid = shopNode("div", "shop-grid");
      GPU_TYPES.filter((gpu) => gpu.currency === currency).forEach((gpu) => grid.append(shopCard(gpu)));
      shelf.append(grid);
      return shelf;
    };
    const shelves = [cards(shopShelf("shelf-cryp", "cryp", "CRYP", "Не споживають світла"), "cryp")];

    const blue = shopShelf("shelf-blue", "blue", "Blue", state.hasExtraField ? "Споживають світло" : "Відкриються з полем Blue", state.hasExtraField ? "✓ Поле є" : "");
    if (!state.hasExtraField) blue.append(shopField("Поле Blue", "16 клітинок, 8 одразу відкриті", FIELD_PRICE, true, purchaseExtraField));
    shelves.push(cards(blue, "blue"));

    if (bitcMarketReady || state.hasThirdField) {
      const ready = state.hasExtraField && state.extraUnlockedSlots.every(Boolean);
      const bitc = shopShelf("shelf-bitc", "bitc", "Bitc", state.hasThirdField ? "Лише для поля Bitc, споживають світло" : "Відкриються з полем Bitc", state.hasThirdField ? "✓ Поле є" : "");
      if (!state.hasThirdField) {
        bitc.append(shopField("Поле Bitc", ready ? "8 клітинок, кожна відкривається за " + wholeMoney(THIRD_CELL_PRICE) : "Спершу відкрий усі клітинки поля Blue",
          THIRD_FIELD_PRICE, ready, purchaseThirdField));
      }
      shelves.push(cards(bitc, "bitc"));
    }
    return shelves;
  }

  let shopTab = "farm"; // the tab the player chose
  function openShopTab(tab) {
    shopTab = tab;
    labShopAsk = null;
    renderShop();
    loadLabPurse();
  }

  function shopTabs() {
    const bar = shopNode("div", "shop-tabs");
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Розділи магазину");
    [["farm", "Ферма"], ["lab", "Лабораторія"]].forEach(([id, name]) => {
      const tab = shopButton("shop-tab shop-tab-" + id + (shopTab === id ? " active" : ""), "", () => { if (shopTab !== id) openShopTab(id); });
      tab.setAttribute("aria-pressed", String(shopTab === id));
      const picture = id === "farm" ? createGpuIcon(GPU_TYPES[0], "shop-tab-gpu") : shopNode("span", "shop-tab-chip");
      if (id === "lab") picture.style.cssText = labNumbers.spriteStyle("ch_cryp");
      picture.setAttribute("aria-hidden", "true");
      tab.append(picture, shopNode("span", "", name));
      bar.append(tab);
    });
    return bar;
  }

  function renderShop() {
    // The shop is drawn anew with every state from the server: a kilogram field that is being typed in keeps its focus.
    const typing = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.kg;
    els.shop.replaceChildren();
    const fromVault = shopTab === "lab" && Boolean(labNumbers) && state.hasLab, purse = labPurse();
    $("shopCashLabel").textContent = fromVault ? "У Сховищі" : "На рахунку";
    $("shopCash").textContent = !fromVault ? wholeMoney(state.cash) : purse === null ? "…" : wholeMoney(purse);
    const hasLabTab = Boolean(labNumbers); // every player sees the goods of the laboratory; buying waits for the laboratory itself
    if (!hasLabTab) shopTab = "farm";
    else els.shop.append(shopTabs());
    if (shopTab === "lab") els.shop.append(labShop());
    else els.shop.append(...farmShelves());
    if (typing) {
      const field = els.shop.querySelector(`[data-kg="${typing}"]`);
      if (field) { field.focus({ preventScroll: true }); field.setSelectionRange(field.value.length, field.value.length); }
    }
  }

  // ---- The laboratory: the banner under the menu (on every page), the section in the Shop and the way in. The rest is in lab.js. ----
  let labOpen = false; // the server lets this account see the laboratory (labConfig/access)
  let labLoading = null;
  // The hryvnias in the vault of the laboratory: they pay for its raw material and chips in the Shop. null: not known yet.
  let labPurseSeen = { uid: null, uah: null };
  const labPurse = () => (labPurseSeen.uid === currentUserUID ? labPurseSeen.uah : null);
  const labCanPay = (sum) => state.hasLab && labPurse() !== null && labPurse() >= sum;
  function noteLabPurse(data) {
    const vault = data && data.lab && data.lab.vault;
    if (!vault || !Number.isFinite(vault.uah)) return;
    const changed = labPurse() !== vault.uah;
    labPurseSeen = { uid: currentUserUID, uah: vault.uah };
    if (changed && currentPageName === "shop" && shopTab === "lab") renderShop();
  }
  // Asked for each time the goods of the laboratory are opened: money may have come into the vault meanwhile.
  async function loadLabPurse() {
    const functions = functionsClient(), uid = currentUserUID, epoch = stateEpoch;
    if (shopTab !== "lab" || !labNumbers || !state.hasLab || !functions || !serverReady) return;
    try {
      const data = await callServer(functions.httpsCallable("labAction"), { type: "state", payload: {} });
      // A purchase finished while this was in flight: its answer is newer.
      if (uid === currentUserUID && (epoch === stateEpoch || labPurse() === null)) noteLabPurse(data);
    } catch (error) {
      console.warn("Сховище не прочитано:", error);
      if (uid === currentUserUID && labPurse() === null) showToast(errorMessage(error));
    }
  }

  let labShopAsk = null; // the item whose purchase waits for a confirmation
  const labKilograms = { cu: 1, al: 1, pl: 1, si: 1 };
  let bankAccounts = {};
  if (window.CrypBank && window.CrypBank.subscribe) window.CrypBank.subscribe((next) => { bankAccounts = next; });

  const wholeMoney = (value) => Number(value).toLocaleString("uk-UA", { maximumFractionDigits: 2 }) + " ₴";

  // The banner shown while an admin is signed in as a player (window.crypImpersonating, firebase-config.js). It is built
  // once; "Вийти" closes the tab, which ends the in-memory session.
  function showImpersonationBar(name) {
    if (document.getElementById("impBar")) return;
    const bar = document.createElement("div");
    bar.id = "impBar";
    bar.innerHTML = `<span>Режим адміністратора: ти в акаунті гравця <strong></strong>. Дії відбуваються від його імені.</span><button type="button">Вийти</button>`;
    bar.querySelector("strong").textContent = name || "—";
    bar.querySelector("button").addEventListener("click", () => window.close());
    document.body.appendChild(bar);
    document.body.classList.add("has-imp-bar");
  }

  // The admin console (admin.html): the link in the menu and the icon under the roof of the laboratory (lab.js).
  let isAdmin = false;
  function setAdmin(on) {
    isAdmin = on;
    const link = $("adminLink");
    if (link) link.hidden = !on;
  }

  function setLabOpen(open) {
    labOpen = open;
    renderLabSettings();
    // The banner uses the laboratory's own fonts; the pictures of the laboratory are not loaded before the first visit.
    if (open && !$("labFonts")) {
      const link = document.createElement("link");
      link.id = "labFonts";
      link.rel = "stylesheet";
      link.href = "assets/lab/fonts/fonts.css";
      document.head.appendChild(link);
    }
  }

  function renderLabBanner() {
    const banner = $("labBanner");
    if (!banner) return;
    banner.hidden = !labOpen || !labNumbers;
    if (banner.hidden) return;
    const look = state.hasLab ? "own" : state.hasThirdField ? "sale" : "locked";
    const price = wholeMoney(labNumbers.PRICES.lab);
    banner.className = "lab-banner " + look;
    banner.setAttribute("aria-label", look === "own" ? "Лабораторія" : look === "sale" ? "Відкрити лабораторію за " + price : "Лабораторія, закрито");
    $("labBannerLine").hidden = look === "own";
    $("labBannerChip").textContent = look === "sale" ? price : "закрито";
    $("labBannerGo").hidden = look !== "sale";
  }

  function loadLab() {
    if (labLoading) return labLoading;
    const add = (tag, attributes) => new Promise((resolve, reject) => {
      const node = Object.assign(document.createElement(tag), attributes);
      node.onload = resolve;
      node.onerror = () => { node.remove(); reject(new Error("Лабораторія не завантажилась. Перевір з'єднання і спробуй ще раз.")); };
      document.head.appendChild(node);
    });
    labLoading = Promise.all([
      add("link", { rel: "stylesheet", href: "lab.css?v=" + LAB_VERSION }),
      add("script", { src: "lab.js?v=" + LAB_VERSION }),
      add("script", { src: "lab-paint.js?v=" + LAB_VERSION }).then(() => Promise.all(["lab-studio.js", "lab-auction.js", "lab-exchange.js"].map((name) => add("script", { src: name + "?v=" + LAB_VERSION })))),
      add("script", { src: "lab-night.js?v=" + LAB_VERSION }),
      add("script", { src: "lab-cat.js?v=" + LAB_VERSION }),
      add("script", { src: "lab-book.js?v=" + LAB_VERSION })
    ]).catch((error) => { labLoading = null; throw error; });
    return labLoading;
  }

  // One request of the laboratory. Throws an Error with a text for the player.
  // What the design floor saves goes in the background and holds nothing back.
  const LAB_SAVES = ["designSave", "designCard"];
  // The auction and the market of coins are looked at again and again while they are open. It changes nothing, so a heartbeat in flight stays good.
  const LAB_LOOKS = ["marketLook", "coinsLook"];
  async function labRequest(type, payload = {}) {
    const functions = functionsClient();
    if (!functions || !serverReady) throw new Error("Сервер ще не підключений. Спробуй за кілька секунд.");
    const looks = LAB_LOOKS.includes(type), quiet = looks || LAB_SAVES.includes(type);
    if (!quiet && actionBusy) throw new Error("Зачекай, попередня операція ще виконується.");
    if (!quiet) actionBusy = true;
    try {
      const data = await callServer(functions.httpsCallable("labAction"), { type, payload, opId: makeOpId() });
      if (!looks) stateEpoch += 1; // a heartbeat still in flight is older than this answer
      applyServerState(data);
      noteLabPurse(data);
      return data;
    } catch (error) {
      if (!looks) console.error("Дія лабораторії не виконана:", error);
      throw new Error(errorMessage(error));
    } finally {
      if (!quiet) actionBusy = false;
    }
  }

  // One request to the bank: the vault of the laboratory (transfers, whose card it is, the history) and a card number of the
  // player's own. What only reads does not hold back the other actions. Throws an Error with a text for the player.
  const BANK_READS = ["labFind", "labHistory", "contacts", "numberCheck"];
  async function bankCall(action, data = {}) {
    const functions = functionsClient();
    if (!functions || !serverReady) throw new Error("Сервер ще не підключений. Спробуй за кілька секунд.");
    const reads = BANK_READS.includes(action);
    if (!reads && actionBusy) throw new Error("Зачекай, попередня операція ще виконується.");
    if (!reads) actionBusy = true;
    try {
      const answer = await callServer(functions.httpsCallable("bankTransfer"), { ...data, action, ...(action === "labCreate" ? { opId: makeOpId() } : {}) });
      if (!reads) stateEpoch += 1;
      if (answer.state) applyServerState(answer);
      noteLabPurse(answer);
      return answer;
    } catch (error) {
      if (!reads) console.error("Операцію банку не виконано:", error);
      throw new Error(errorMessage(error));
    } finally {
      if (!reads) actionBusy = false;
    }
  }

  // A laboratory that was open when the game was closed opens again on the next start (this device, this account).
  // lab.js marks it on the way in and clears it when the player leaves; the game only reads the mark.
  const LAB_WAS_OPEN_KEY = "crypLabWasOpen:";
  function forgetLabOpen(uid) {
    try { window.localStorage.removeItem(LAB_WAS_OPEN_KEY + uid); } catch (error) { /* storage blocked */ }
  }
  function labWasOpen(uid) {
    try { return window.localStorage.getItem(LAB_WAS_OPEN_KEY + uid) === "1"; } catch (error) { return false; }
  }

  // Settings of the laboratory on the Info page. They live on this device only (lab.js reads the same keys); no progress.
  const LAB_PREF_KEYS = { intro: "crypLabIntro:", calm: "crypLabCalm:" };
  function labPref(name) {
    try { return currentUserUID ? window.localStorage.getItem(LAB_PREF_KEYS[name] + currentUserUID) : null; } catch (error) { return null; }
  }
  function setLabPref(name, value) {
    try { if (currentUserUID) window.localStorage.setItem(LAB_PREF_KEYS[name] + currentUserUID, value); } catch (error) { /* storage blocked */ }
  }
  function renderLabSettings() {
    const box = $("labSettings");
    if (!box) return;
    box.hidden = !labOpen;
    const intro = labPref("intro") !== "off", motion = labPref("calm") !== "on";
    $("labIntroSwitch").checked = intro;
    $("labIntroSwitch").setAttribute("aria-checked", String(intro));
    $("labIntroSwitch").disabled = !motion; // without animations there is no flight either
    $("labMotionSwitch").checked = motion;
    $("labMotionSwitch").setAttribute("aria-checked", String(motion));
  }
  // The farm labels (card name and mining speed under the picture) are off by default; the switch turns them back on.
  // Like the laboratory settings, the choice lives on this device only, per account, and holds no progress.
  const FARM_LABELS_KEY = "crypFarmLabels:";
  function farmLabelsHidden() {
    try { return !currentUserUID || window.localStorage.getItem(FARM_LABELS_KEY + currentUserUID) !== "on"; } catch (error) { return true; }
  }
  function renderFarmSettings() {
    const hidden = farmLabelsHidden();
    $("farmLabelsSwitch").checked = hidden;
    $("farmLabelsSwitch").setAttribute("aria-checked", String(hidden));
  }
  $("farmLabelsSwitch").addEventListener("change", (event) => {
    try {
      if (currentUserUID) window.localStorage.setItem(FARM_LABELS_KEY + currentUserUID, event.target.checked ? "off" : "on");
    } catch (error) { /* storage blocked */ }
    renderFarmSettings();
    renderFarm();
  });

  // The look of the game, chosen by the player in Налаштування: "classic" = the old cards and the old menu buttons;
  // "tabs" (default), "top" and "big" = the wallet with one of the three new menus. Stored on this device only, per account.
  const HOME_VIEW_KEY = "crypHomeView:";
  const HOME_LOOKS = ["tabs", "top", "big", "classic"];
  function homeLook() {
    try {
      const stored = currentUserUID ? window.localStorage.getItem(HOME_VIEW_KEY + currentUserUID) : null;
      return HOME_LOOKS.includes(stored) ? stored : "tabs";
    } catch (error) { return "tabs"; }
  }
  function setNavMore(open) {
    $("pageNav").classList.toggle("more-open", open);
    $("navMore").setAttribute("aria-expanded", String(open));
  }
  function renderHomeView() {
    const look = homeLook();
    $("statsClassic").hidden = look !== "classic";
    $("walletView").hidden = look === "classic";
    $("gameApp").setAttribute("data-nav", look);
    setNavMore(false);
    renderNavSide();
    document.querySelectorAll('input[name="homeLook"]').forEach((input) => { input.checked = input.value === look; });
  }
  document.querySelectorAll('input[name="homeLook"]').forEach((input) => {
    input.addEventListener("change", () => {
      try {
        if (currentUserUID) window.localStorage.setItem(HOME_VIEW_KEY + currentUserUID, input.value);
      } catch (error) { /* storage blocked */ }
      renderHomeView();
    });
  });
  // On a computer the bottom panel can stand as a column on the left or the right instead (only in the "tabs" look,
  // only from 761 px; the CSS ignores it on a phone). Stored on this device only, per account.
  const NAV_SIDE_KEY = "crypNavSide:";
  const NAV_SIDES = ["bottom", "left", "right"];
  function navSide() {
    try {
      const stored = currentUserUID ? window.localStorage.getItem(NAV_SIDE_KEY + currentUserUID) : null;
      return NAV_SIDES.includes(stored) ? stored : "bottom";
    } catch (error) { return "bottom"; }
  }
  function renderNavSide() {
    const side = navSide();
    $("gameApp").setAttribute("data-side", side);
    document.querySelectorAll('input[name="navSide"]').forEach((input) => { input.checked = input.value === side; });
  }
  document.querySelectorAll('input[name="navSide"]').forEach((input) => {
    input.addEventListener("change", () => {
      try {
        if (currentUserUID) window.localStorage.setItem(NAV_SIDE_KEY + currentUserUID, input.value);
      } catch (error) { /* storage blocked */ }
      renderNavSide();
    });
  });

  // The bottom panel hides while the player scrolls down and slides back when they scroll up (or reach the top / the end).
  let navScrollY = 0;
  window.addEventListener("scroll", () => {
    const nav = $("pageNav");
    const y = Math.max(0, window.scrollY || 0);
    const atEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 4;
    if (y < 40 || atEnd || y < navScrollY - 6) nav.classList.remove("nav-hidden");
    else if (y > navScrollY + 6) { nav.classList.add("nav-hidden"); setNavMore(false); }
    navScrollY = y;
  }, { passive: true });

  // "Ще" (only in the bottom-panel look) opens Подіум, Налаштування and Адмін above the panel.
  $("navMore").addEventListener("click", (event) => {
    event.stopPropagation();
    setNavMore(!$("pageNav").classList.contains("more-open"));
  });
  document.addEventListener("click", (event) => {
    if (!$("pageNav").classList.contains("more-open")) return;
    if (event.target.closest(".nav-extras .nav-button") || !event.target.closest("#pageNav")) setNavMore(false);
  });

  $("labIntroSwitch").addEventListener("change", (event) => { setLabPref("intro", event.target.checked ? "on" : "off"); renderLabSettings(); });
  $("labMotionSwitch").addEventListener("change", (event) => { setLabPref("calm", event.target.checked ? "off" : "on"); renderLabSettings(); });

  // The rates of the last 24 hours for the exchange of the laboratory: { cryp: [[at, price]], blue, bitc }. Four documents, no subscription.
  async function rateHistory() {
    const db = getMarketDb(), now = serverNow(), today = Math.floor(now / 86400000), found = { cryp: [], blue: [], bitc: [] };
    if (!db) throw new Error("no database");
    const read = async (id) => { const snapshot = await db.collection("marketHistory").doc(id).get(); return snapshot.exists ? snapshot.data() : null; };
    const keep = (id, points) => points.forEach(({ t, v }) => { if (t >= now - 86400000 && t <= now) found[id].push([t, v]); });
    await Promise.all([today - 1, today].map(async (day) => {
      const [pair, bitc] = await Promise.all([read("d2-" + day), read("db-" + day)]);
      if (pair) ["cryp", "blue"].forEach((id) => keep(id, window.CrypMarketHistory.parseCombinedDocument("coarse", pair, id)));
      if (bitc) keep("bitc", window.CrypBitcChart.parseDocument("coarse", bitc));
    }));
    Object.values(found).forEach((points) => points.sort((a, b) => a[0] - b[0]));
    return found;
  }

  async function openLab() {
    const banner = $("labBanner");
    if (banner.disabled) return;
    banner.disabled = true;
    const uid = currentUserUID;
    try {
      await loadLab();
      if (uid !== currentUserUID) return;
      window.CrypLab.open({
        uid, player: () => state, accounts: () => bankAccounts, serverNow, request: labRequest, transfer: bankCall, isAdmin: () => isAdmin,
        rates: () => ({ cryp: marketReady ? marketState.price : 0, blue: blueMarketReady ? blueMarketState.price : 0, bitc: bitcMarketReady ? bitcMarketState.price : 0 }), rateHistory,
        // Before the third field is bought the laboratory sends the player for that field, afterwards for its own goods.
        toShop: () => { openShopTab(state.hasThirdField ? "lab" : "farm"); showPage("shop"); },
        toBank: () => document.querySelector('.nav-button[data-page="bank"]').click() // like a press on the menu: the history is asked for anew
      });
    } catch (error) {
      showToast(error.message);
    } finally {
      banner.disabled = false;
    }
  }
  $("labBanner").addEventListener("click", openLab);

  // `bought` runs only after the server has made the purchase (before the shop is drawn again).
  async function buyForLab(type, payload, done, bought = () => {}) {
    labShopAsk = null;
    try {
      await labRequest(type, payload);
      bought();
      showToast(done);
    } catch (error) {
      showToast(error.message);
      loadLabPurse(); // perhaps the vault has less than this page thinks
    }
    renderShop();
  }

  // One raw material (with the number of kilograms) or one chip. Buying asks once more, like every purchase for the laboratory:
  // the question takes the place of the price inside the same tile.
  function labShopCard(id, sprite, name, details, price, buy) {
    const make = shopNode, button = shopButton;
    const item = make("div", "shop-tile lab-tile lab-tile-" + id);
    const icon = make("span", "lab-shop-icon");
    const picture = make("span", "");
    picture.style.cssText = labNumbers.spriteStyle(sprite);
    icon.setAttribute("aria-hidden", "true");
    icon.append(picture);
    if (id === "cryp") icon.append(make("em", "lab-new", "Нове покоління"));
    item.append(icon, make("strong", "shop-tile-name", name), make("span", "shop-tile-rate", details));
    const total = price * (labKilograms[id] || 1);
    if (labShopAsk === id && labCanPay(total)) {
      const ask = make("div", "lab-shop-ask");
      const yes = button("shop-buy", "Купити", () => { yes.disabled = true; buy(labKilograms[id] || 1); });
      ask.append(make("span", "", (id in labKilograms ? labKilograms[id] + " кг за " : "Спишеться ") + wholeMoney(total)),
        make("span", "", "У Сховищі залишиться " + wholeMoney(labPurse() - total)), yes,
        button("shop-back", "Назад", () => { labShopAsk = null; renderShop(); }));
      item.className += " asking";
      item.append(ask);
      return item;
    }
    const side = make("div", "lab-shop-side");
    let open = null;
    if (id in labKilograms) {
      const clamp = (kg) => Math.min(labNumbers.MAX_RAW_KG, Math.max(1, kg));
      // The amount and the price change in place: the buttons stay the same, so quick taps are taps, not a zoom.
      const show = () => {
        if (labShopAsk === id) { renderShop(); return; } // the question shows the sum: it is drawn anew
        input.value = String(labKilograms[id]);
        const sum = price * labKilograms[id];
        open.textContent = wholeMoney(sum);
        open.disabled = !labCanPay(sum);
      };
      const input = make("input", "");
      input.type = "text";
      input.inputMode = "numeric";
      input.dataset.kg = id;
      input.value = String(labKilograms[id]);
      input.setAttribute("aria-label", name + ", кілограмів");
      // Every typed digit is kept at once, so a new picture of the shop never takes it back.
      input.addEventListener("input", () => {
        const kg = Math.floor(Number(input.value.replace(/\D/g, "")));
        if (!kg) return;
        labKilograms[id] = clamp(kg);
        const sum = price * labKilograms[id];
        open.textContent = wholeMoney(sum);
        open.disabled = !labCanPay(sum);
      });
      input.addEventListener("change", () => { labKilograms[id] = clamp(Math.floor(Number(input.value)) || 1); show(); });
      // A tap adds one kilogram; held down, the amount keeps growing faster and faster.
      const stepper = (className, text, change) => {
        const node = make("button", className, text);
        node.type = "button";
        let timer = null, held = false;
        const stop = () => { clearTimeout(timer); timer = null; };
        const tick = (delay, count) => {
          if (!node.isConnected) { stop(); return; } // the shop was drawn anew under the finger
          held = true;
          labKilograms[id] = clamp(labKilograms[id] + change * (count > 20 ? 10 : 1));
          show();
          timer = setTimeout(() => tick(Math.max(40, delay * 0.85), count + 1), delay);
        };
        node.addEventListener("pointerdown", (event) => {
          if (node.disabled || event.button > 0) return;
          held = false;
          stop();
          timer = setTimeout(() => tick(140, 0), 420);
          window.addEventListener("pointerup", stop, { once: true });
        });
        ["pointerup", "pointerleave", "pointercancel"].forEach((type) => node.addEventListener(type, stop));
        node.addEventListener("click", () => {
          if (held) { held = false; return; } // the hold has already counted
          labKilograms[id] = clamp(labKilograms[id] + change);
          show();
        });
        node.addEventListener("contextmenu", (event) => event.preventDefault());
        return node;
      };
      const less = stepper("", "−", -1);
      const more = stepper("", "+", 1);
      less.setAttribute("aria-label", name + ": менше на кілограм");
      more.setAttribute("aria-label", name + ": більше на кілограм");
      [less, input, more].forEach((node) => { node.disabled = !state.hasLab; });
      const kilograms = make("div", "lab-kg");
      kilograms.append(less, input, make("span", "", "кг"), more);
      side.append(kilograms);
    }
    open = button("shop-buy", wholeMoney(total), () => { labShopAsk = id; renderShop(); });
    open.disabled = !labCanPay(total);
    side.append(open);
    item.append(side);
    return item;
  }

  function labShop() {
    const wrap = shopNode("div", "lab-shop");
    wrap.id = "labShop";
    if (!state.hasLab) {
      const closed = shopNode("div", "lab-shop-closed");
      closed.append(shopNode("span", "", "Спершу відкрий лабораторію: тут сировина й чипи для її станків."));
      if (labOpen) closed.append(shopButton("shop-buy", "До лабораторії", openLab)); // the server lets this account in
      wrap.append(closed);
    } else {
      const payment = shopNode("div", "lab-shop-closed");
      payment.append(shopNode("span", "", "Оплата — з ₴-картки Сховища. Поповнити її можна переказом зі звичайного Банку."),
        shopButton("shop-buy", "До Банку", () => document.querySelector('.nav-button[data-page="bank"]').click()));
      wrap.append(payment);
    }
    const { PRICES, CHIPS, RAW_NAMES, CHIP_NAMES } = labNumbers;
    const raw = shopShelf("shelf-lab", "", "Сировина", "З неї станки роблять деталі");
    const rawGrid = shopNode("div", "shop-grid lab-raw-grid");
    ["pl", "al", "cu", "si"].forEach((id) => rawGrid.append(labShopCard(id, id, RAW_NAMES[id], wholeMoney(PRICES.raw[id]) + " за кг", PRICES.raw[id],
      (kg) => buyForLab("buyRaw", { item: id, kg }, RAW_NAMES[id] + ", " + kg + " кг: уже на складі лабораторії.", () => { labKilograms[id] = 1; }))));
    raw.append(rawGrid);
    const chips = shopShelf("shelf-lab", "", "Чипи", "Чип визначає, яку монету майнить карта");
    const chipGrid = shopNode("div", "shop-grid");
    labNumbers.CHIP_IDS.forEach((id) => {
      const { min, max, per } = CHIPS[id];
      chipGrid.append(labShopCard(id, "ch_" + id, CHIP_NAMES[id], shopRate(min) + "–" + shopRate(max) + (per === "h" ? " за год" : " за с"),
        PRICES.chips[id], () => buyForLab("buyChip", { chip: id }, "Чип " + CHIP_NAMES[id] + " уже на складі лабораторії.")));
    });
    chips.append(chipGrid);
    wrap.append(raw, chips);
    return wrap;
  }

  function renderInventory() {
    els.inventory.replaceChildren();
    if (!state.inventory.length) {
      const empty = document.createElement("div");
      empty.className = "empty-inventory";
      empty.textContent = "Інвентар порожній. Купи відеокарту в магазині.";
      els.inventory.appendChild(empty);
      els.inventoryHint.textContent = "Інвентар порожній. Закрий це вікно та купи відеокарту в магазині.";
      return;
    }
    els.inventoryHint.textContent = "Вибери відеокарту, щоб установити її у вибрану клітинку ферми.";
    state.inventory.forEach((gpu) => {
      const item = document.createElement("div");
      item.className = "shop-item inventory-item";
      const icon = createGpuIcon(gpu, "gpu-icon");
      const info = document.createElement("div");
      info.className = "shop-info";
      const title = document.createElement("strong");
      title.textContent = gpu.name;
      const details = document.createElement("span");
      details.textContent = number(gpu.rate) + " " + currencyLabel(gpu.currency) + "/с · видобуває " + currencyLabel(gpu.currency);
      info.append(title, details);
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "shop-buy";
      const wrongField = gpu.currency === "bitc" && activeFarm !== BITC_FIELD;
      choose.textContent = wrongField ? "Лише на поле Bitc" : "Установити";
      choose.disabled = wrongField;
      choose.addEventListener("click", () => installInventoryGPU(gpu.inventoryId));
      item.append(icon, info, choose);
      els.inventory.appendChild(item);
    });
  }

  async function purchaseGPU(gpuType) {
    if (state.cash < gpuType.price) {
      showToast("Недостатньо гривень для цієї відеокарти.");
      return;
    }
    if (await serverAction("buyGpu", { gpuId: gpuType.id })) showToast(gpuType.name + " додано в інвентар.");
  }

  async function purchaseExtraField() {
    if (state.hasExtraField) return;
    if (state.cash < FIELD_PRICE) {
      showToast("Для нового поля потрібно " + money(FIELD_PRICE) + ".");
      return;
    }
    if (await serverAction("buyExtraField")) {
      activeFarm = 0;
      render();
      showToast("Поле Blue придбано. Проведи вліво у Фермі, щоб перейти до нього.");
    }
  }

  async function purchaseThirdField() {
    if (state.hasThirdField) return;
    if (!state.hasExtraField || !state.extraUnlockedSlots.every(Boolean)) {
      showToast("Спершу відкрий усі клітинки другого поля.");
      return;
    }
    if (state.cash < THIRD_FIELD_PRICE) {
      showToast("Для поля Bitc потрібно " + money(THIRD_FIELD_PRICE) + ".");
      return;
    }
    if (await serverAction("buyThirdField")) {
      render();
      showToast("Поле Bitc придбано. Відкрий на ньому клітинки й став карти Bitc.");
    }
  }

  async function purchaseThirdCell(index) {
    if (!state.hasThirdField || state.thirdUnlockedSlots[index]) return;
    if (state.cash < THIRD_CELL_PRICE) {
      showToast("Для клітинки потрібно " + money(THIRD_CELL_PRICE) + ".");
      return;
    }
    if (await serverAction("buyThirdCell", { index })) showToast("Клітинку " + (index + 1) + " поля Bitc відкрито.");
  }

  async function purchaseExtraCell(index) {
    if (!state.hasExtraField || state.extraUnlockedSlots[index]) return;
    if (state.cash < FIELD_CELL_PRICE) {
      showToast("Для клітинки потрібно " + money(FIELD_CELL_PRICE) + ".");
      return;
    }
    if (await serverAction("buyExtraCell", { index })) showToast("Клітинку " + (index + 1) + " відкрито.");
  }

  function openGPUActions(slotIndex) {
    const gpu = activeFarmSlots()[slotIndex];
    if (!gpu) return;
    actionSlotIndex = slotIndex;
    const resalePrice = (Number(gpu.cost) || (GPU_TYPES.find((type) => type.id === gpu.id)?.price ?? 0)) * 0.5;
    const speed = gpu.currency === "bitc" ? number(gpu.rate * 3600, 0) + " Bitc/год" : number(gpu.rate) + " " + currencyLabel(gpu.currency) + "/с";
    els.gpuActionDetails.textContent = gpu.name + " · " + speed + " · Продаж: " + money(resalePrice);
    els.gpuActionModal.hidden = false;
    $("removeGpuButton").focus();
  }

  function closeGPUActions() {
    els.gpuActionModal.hidden = true;
    actionSlotIndex = null;
  }

  async function removeGPUFromFarm() {
    if (actionSlotIndex === null) return;
    const slotIndex = actionSlotIndex;
    const gpu = activeFarmSlots()[slotIndex];
    if (!gpu) {
      closeGPUActions();
      return;
    }
    closeGPUActions();
    if (await serverAction("removeGpu", { field: activeFarm, index: slotIndex })) {
      showToast(gpu.name + " знято з ферми та повернуто в інвентар.");
    }
  }

  async function sellGPUFromFarm() {
    if (actionSlotIndex === null) return;
    const slotIndex = actionSlotIndex;
    const gpu = activeFarmSlots()[slotIndex];
    if (!gpu) {
      closeGPUActions();
      return;
    }
    const originalCost = Number(gpu.cost) || (GPU_TYPES.find((type) => type.id === gpu.id)?.price ?? 0);
    const resalePrice = originalCost * 0.5;
    closeGPUActions();
    if (await serverAction("sellGpu", { field: activeFarm, index: slotIndex })) {
      showToast(gpu.name + " продано за " + money(resalePrice) + " (50% від собівартості).");
    }
  }

  function openInventory(slotIndex) {
    targetSlotIndex = slotIndex;
    renderInventory();
    els.inventoryModal.hidden = false;
    $("closeInventory").focus();
  }

  function closeInventory() {
    els.inventoryModal.hidden = true;
    targetSlotIndex = null;
  }

  async function installInventoryGPU(inventoryId) {
    const slots = activeFarmSlots();
    if (targetSlotIndex === null || slots[targetSlotIndex]) {
      closeInventory();
      return;
    }
    const gpu = state.inventory.find((item) => item.inventoryId === inventoryId);
    if (!gpu) return;
    if (gpu.currency === "bitc" && activeFarm !== BITC_FIELD) {
      showToast("Відеокарти Bitc ставляться лише на поле Bitc.");
      return;
    }
    const slotIndex = targetSlotIndex;
    const installedName = gpu.name;
    closeInventory();
    if (await serverAction("installGpu", { field: activeFarm, index: slotIndex, inventoryId })) {
      showToast(installedName + " встановлено на ферму.");
    }
  }

  const CRYP_DISPLAY_DIGITS = 3;
  const BLUE_DISPLAY_DIGITS = 4;

  // Accepts "1.5", "1,5" and numbers copied from the UI such as "1 234,5".
  function parseAmount(raw) {
    const text = String(raw ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
    return text === "" ? NaN : Number(text);
  }

  // Balances are displayed rounded, so the value a player types may exceed the real balance by up to
  // half of the last displayed digit. Allow that and sell no more than the actual balance.
  function resolveSellAmount(amount, balance, digits) {
    if (!Number.isFinite(amount) || amount <= 0) return { status: "empty", amount: 0 };
    const tolerance = 0.5 * Math.pow(10, -digits) + 1e-9;
    if (amount > balance + tolerance) return { status: "insufficient", amount: 0 };
    return { status: "ok", amount: Math.min(amount, balance) };
  }

  // One shared sell form; the toggle chooses which currency it sells.
  let sellCurrencyChoice = "cryp";

  function sellInfo(currency) {
    if (currency === "bitc") {
      return { name: "Bitc", digits: BLUE_DISPLAY_DIGITS, balance: state.bitc, price: bitcMarketState.price, ready: bitcMarketReady, max: BITC_MAX_SELL, notReady: "Курс Bitc ще не завантажився. Спробуй трохи пізніше." };
    }
    return currency === "blue"
      ? { name: "Blue", digits: BLUE_DISPLAY_DIGITS, balance: state.blue, price: blueMarketState.price, ready: blueMarketReady, notReady: "Спільний курс Blue ще не завантажився. Спробуй трохи пізніше." }
      : { name: "CRYP", digits: CRYP_DISPLAY_DIGITS, balance: state.cryp, price: marketState.price, ready: marketReady, notReady: "Спільний курс ще не завантажився. Спробуй трохи пізніше." };
  }

  // Bitc: one sale is at most info.max. The amount is never cut down silently; the player corrects it.
  function overSellLimit(info, amount) {
    return Boolean(info.max) && Number.isFinite(amount) && amount > info.max + 1e-9;
  }

  function sellLimitText(info) {
    return "За один раз можна продати не більше " + info.max + " " + info.name + ".";
  }

  function updateSellPreview() {
    if (!els.sellAmount || !els.sellPreview) return;
    const info = sellInfo(sellCurrencyChoice);
    const wanted = parseAmount(els.sellAmount.value);
    const limitNote = $("sellLimitNote");
    const overLimit = overSellLimit(info, wanted);
    if (limitNote) {
      limitNote.hidden = !overLimit;
      limitNote.textContent = overLimit ? sellLimitText(info) : "";
    }
    if (overLimit) {
      els.sellPreview.textContent = "—";
      return;
    }
    const result = resolveSellAmount(wanted, info.balance, info.digits);
    if (result.status === "insufficient") {
      els.sellPreview.textContent = "Недостатньо " + info.name;
      return;
    }
    // Bitc: the server sells along the curve, so the rate falls during a big sale and the sum here is an estimate.
    els.sellPreview.textContent = (info.max && result.amount > 0 ? "≈ " : "") + money(info.ready ? saleValue(result.amount, info.price) : 0);
    const note = $("sellFeeNote");
    const rate = exchangeFeeRate();
    note.hidden = rate === 0;
    note.textContent = rate === 0 ? "" : "Борг за електроенергію: біржа утримує " + rate * 100 + "%"
      + (info.ready && result.amount > 0 ? " (" + money(result.amount * info.price * rate) + ")" : "") + ".";
  }

  function setSellCurrency(currency, clearAmount = true) {
    sellCurrencyChoice = currency === "blue" ? "blue" : (currency === "bitc" && bitcMarketReady ? "bitc" : "cryp");
    const info = sellInfo(sellCurrencyChoice);
    document.querySelectorAll("[data-sell-currency]").forEach((button) => {
      const active = button.dataset.sellCurrency === sellCurrencyChoice;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const crypGroup = $("tradeCryp");
    const blueGroup = $("tradeBlue");
    if (crypGroup) crypGroup.hidden = sellCurrencyChoice !== "cryp";
    if (blueGroup) blueGroup.hidden = sellCurrencyChoice !== "blue";
    const bitcGroup = $("tradeBitc");
    if (bitcGroup) bitcGroup.hidden = sellCurrencyChoice !== "bitc";
    if (els.sellLabel) els.sellLabel.textContent = "Скільки " + info.name + " продати?";
    if (els.sellAmount) {
      // A typed amount of one currency must never silently become an amount of the other.
      if (clearAmount) els.sellAmount.value = "";
      els.sellAmount.setAttribute("placeholder", sellCurrencyChoice === "cryp" ? "Наприклад, 10" : "Наприклад, 1.5");
    }
    const sellButton = $("sellButton");
    const sellAllButton = $("sellAllButton");
    if (sellButton) sellButton.textContent = "Продати " + info.name;
    if (sellAllButton) {
      // Bitc has a per-sale limit, so there is no "sell all" for it: one "Продати Bitc" button.
      sellAllButton.hidden = Boolean(info.max);
      sellAllButton.textContent = "Продати все " + info.name;
    }
    updateSellPreview();
  }

  async function sellCurrency(currency, all = false) {
    const info = sellInfo(currency);
    if (!info.ready) {
      showToast(info.notReady);
      return;
    }
    const wanted = all ? (info.max ? Math.min(info.balance, info.max) : info.balance) : parseAmount(els.sellAmount.value);
    if (overSellLimit(info, wanted)) {
      showToast(sellLimitText(info));
      return;
    }
    const result = resolveSellAmount(wanted, info.balance, info.digits);
    if (result.status === "empty") {
      showToast("Введи кількість " + info.name + ", яку хочеш продати.");
      return;
    }
    if (result.status === "insufficient") {
      showToast("У тебе недостатньо " + info.name + " для цієї операції.");
      return;
    }
    // The server sells at the shared rate it reads itself; the amount is the only thing the browser sends.
    const cashBefore = state.cash;
    const billsBefore = new Set((state.electricity?.bills || []).map((bill) => bill.id));
    const debtFeeShown = exchangeFeeRate() > 0;
    const sale = all ? { currency, all: true } : { currency, amount: result.amount };
    const done = await serverAction("sellCurrency", { ...sale, debtFeeShown });
    if (!done) return;
    els.sellAmount.value = "";
    // What auto-pay took from the card for a bill issued in the same server step is not part of the sale. New bills say
    // it in `card` (all of it, part of it, or 0 when the electricity balance paid); a server without that field took the
    // whole bill from the card only when it marked the bill paid.
    const autoPaid = (state.electricity?.bills || [])
      .filter((bill) => !billsBefore.has(bill.id))
      .reduce((sum, bill) => sum + (typeof bill.card === "number" ? bill.card : (bill.status === "paid" ? bill.paid : 0)), 0);
    if (stats) { stats.add("sold", currency, result.amount); stats.add("proceeds", "uah", state.cash - cashBefore + autoPaid); }
    showToast("Продано " + number(result.amount, info.digits) + " " + info.name + " за " + money(state.cash - cashBefore + autoPaid) + ".");
  }

  const sellCRYP = () => sellCurrency("cryp");
  const sellBlue = () => sellCurrency("blue");

  function showPage(pageName) {
    currentPageName = pageName;
    $("gameApp").setAttribute("data-page", pageName); // the new looks show the wallet and the lab banner on the farm only
    document.querySelectorAll(".page-section").forEach((section) => {
      section.hidden = section.id !== "page-" + pageName;
    });
    document.querySelectorAll(".nav-button").forEach((button) => {
      const active = button.dataset.page === pageName;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });
    if (pageName === "shop") { renderShop(); loadLabPurse(); }
    if (pageName === "farm") renderFarm();
    if (pageName === "info") { renderLabSettings(); renderFarmSettings(); renderHomeView(); }
    syncChartVisibility();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function render() {
    renderStats();
    renderLabBanner();
    renderFarm();
    renderInventory();
    renderShop();
  }

  function tick() {
    const now = Date.now();
    if (!document.hidden) {
      if (lastVisibleTick !== null) addMining(Math.max(0, Math.min(2, (now - lastVisibleTick) / 1000)));
      lastVisibleTick = now;
    } else {
      lastVisibleTick = null;
    }
    if (marketChart) marketChart.tick(now);
    renderStats();
  }

  // ---- A new version of the game ----
  // A phone keeps an opened page (above all the game on the home screen) in memory for days, so it would go on with the old
  // files after an update. When the player comes back after a break, the files named in index.html are looked for in
  // this page; if one is missing, the page is loaded anew. The session and an open laboratory come back by themselves.
  const LONG_BREAK_MS = 5 * 60000; // after a shorter one (to copy a card number, for example) nothing typed may be lost
  const filesOf = (html) => html.match(/[\w-]+\.(?:js|css)\?v=[\w-]+/g) || [];
  const openedFiles = document.head ? filesOf(document.head.innerHTML) : []; // before the laboratory adds its own
  async function newVersionOut() {
    try {
      const answer = await fetch("index.html", { cache: "no-cache" });
      const files = answer.ok ? filesOf(await answer.text()) : [];
      return files.some((file) => !openedFiles.includes(file));
    } catch (error) { return false; /* no connection: the game goes on as it is */ }
  }
  async function reloadIfOld() {
    if (await newVersionOut()) {
      if (!actionBusy && !document.hidden) window.location.reload();
      else showUpdateBar();
    }
  }
  // While the game stays open, a new version is offered with a button: the player chooses the moment, nothing typed is lost.
  const UPDATE_CHECK_MS = 5 * 60000;
  let updateBar = null;
  let lastUpdateCheck = 0;
  function showUpdateBar() {
    if (updateBar) { updateBar.hidden = false; return; }
    updateBar = document.createElement("div");
    updateBar.className = "update-bar";
    updateBar.setAttribute("role", "status");
    const part = (tag, className, text) => {
      const node = document.createElement(tag);
      node.className = className;
      node.textContent = text;
      if (tag === "button") node.setAttribute("type", "button");
      return node;
    };
    const go = part("button", "primary-button update-bar-go", "Оновити");
    const later = part("button", "update-bar-later", "✕");
    later.setAttribute("aria-label", "Пізніше");
    go.addEventListener("click", () => window.location.reload());
    later.addEventListener("click", () => { updateBar.hidden = true; });
    updateBar.append(part("span", "", "Вийшла нова версія гри"), go, later);
    document.body.appendChild(updateBar);
  }
  async function offerUpdate() {
    if (document.hidden || (updateBar && !updateBar.hidden) || Date.now() - lastUpdateCheck < 60000) return;
    lastUpdateCheck = Date.now();
    if (await newVersionOut()) showUpdateBar();
  }
  setInterval(offerUpdate, UPDATE_CHECK_MS);
  // sw.js keeps the game's files on the device (faster start); pages still come from the network first.
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => { /* the game works without it */ }));
  }

  document.addEventListener("visibilitychange", () => {
    const now = Date.now();
    if (document.hidden) {
      hiddenAt = now;
      lastVisibleTick = null;
      sendHeartbeat(true); // best effort: the server credits mining up to this moment
    } else {
      if (hiddenAt !== null && now - hiddenAt >= LONG_BREAK_MS) reloadIfOld();
      else if (hiddenAt !== null) offerUpdate();
      // No local credit for the time the tab was hidden: only the server decides how much of the break counts
      // (60 s rule, server clock), so the balance never shows unpaid mining that the heartbeat below would take back.
      hiddenAt = null;
      lastVisibleTick = now;
      render();
      sendHeartbeat(); // the server decides how much of the break counts (60 s rule, server clock)
    }
  });

  window.addEventListener("resize", () => {
    if (marketChart) marketChart.render();
    if (bitcChart) bitcChart.render();
  });

  // Exchange charts: CRYP/Blue and Bitc sit side by side; swipe left outside the plot (or tap a tab) to see Bitc.
  const chartCarousel = $("chartCarousel");
  const chartCarouselTabs = $("chartCarouselTabs");
  if (chartCarousel && chartCarouselTabs) {
    const slideButtons = Array.from(document.querySelectorAll("#chartCarouselTabs [data-chart-slide]"));
    const visibleSlides = () => Array.from(document.querySelectorAll("#chartCarousel > .chart-slide")).filter((node) => !node.hidden);
    const currentSlide = () => {
      const width = chartCarousel.clientWidth || 1;
      return Math.round(chartCarousel.scrollLeft / width);
    };
    const showSlide = (index) => {
      const slides = visibleSlides();
      const target = slides[Math.max(0, Math.min(slides.length - 1, index))];
      if (target) chartCarousel.scrollTo({ left: target.offsetLeft - slides[0].offsetLeft, behavior: "smooth" });
    };
    const markSlide = () => {
      const index = currentSlide();
      slideButtons.forEach((button, i) => {
        button.classList.toggle("active", i === index);
        button.setAttribute("aria-selected", String(i === index));
      });
    };
    chartCarousel.addEventListener("scroll", () => window.requestAnimationFrame(markSlide), { passive: true });
    slideButtons.forEach((button) => button.addEventListener("click", () => showSlide(Number(button.dataset.chartSlide))));
    // The plot itself belongs to the rate slider (chart-scrub.js): a sideways drag there moves the slider.
    // The charts switch with the tabs or a swipe over the rest of the card (title row, rates, buttons).
  }

  els.farmPrevious.addEventListener("click", () => stepFarmField(-1));
  els.farmNext.addEventListener("click", () => stepFarmField(1));

  els.grid.addEventListener("touchstart", (event) => {
    if (event.touches.length === 1) {
      const touch = event.touches[0];
      farmTouchStart = { x: touch.clientX, y: touch.clientY };
    }
  }, { passive: true });
  els.grid.addEventListener("touchend", (event) => {
    if (!farmTouchStart || !event.changedTouches.length) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - farmTouchStart.x;
    const deltaY = touch.clientY - farmTouchStart.y;
    farmTouchStart = null;
    if (ownedFields().length < 2 || Math.abs(deltaX) < 55 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;
    suppressFarmClickUntil = Date.now() + 500;
    stepFarmField(deltaX < 0 ? 1 : -1);
  }, { passive: true });
  els.grid.addEventListener("click", (event) => {
    if (Date.now() < suppressFarmClickUntil) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  $("closeGpuAction").addEventListener("click", closeGPUActions);
  $("cancelGpuAction").addEventListener("click", closeGPUActions);
  $("removeGpuButton").addEventListener("click", removeGPUFromFarm);
  $("sellGpuButton").addEventListener("click", sellGPUFromFarm);
  els.gpuActionModal.addEventListener("click", (event) => {
    if (event.target === els.gpuActionModal) closeGPUActions();
  });

  $("closeInventory").addEventListener("click", closeInventory);
  els.inventoryModal.addEventListener("click", (event) => {
    if (event.target === els.inventoryModal) closeInventory();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.inventoryModal.hidden) closeInventory();
    if (event.key === "Escape" && !els.gpuActionModal.hidden) closeGPUActions();
    if (event.key === "Escape" && electricityOpen) {
      if (electricitySheet.step) setElectricitySheet({ step: null });
      else toggleElectricity(false);
    }
    if (event.key === "Escape" && skinsScreen && skinsScreen.isOpen()) closeSkins();
  });
  if (skinsScreen) {
    $("skinsClose").addEventListener("click", closeSkins);
    $("skinsBanner").addEventListener("click", () => openSkinsFor(null));
    $("settingsSkinsButton").addEventListener("click", () => openSkinsFor(window.CrypBank.centred()));
  }

  $("electricityPayButton").addEventListener("click", openElectricityPay);
  $("electricityTopUpButton").addEventListener("click", openElectricityTopUp);
  $("electricityQuick").addEventListener("click", () => {
    const view = electricityView();
    if (view) $("electricityAmount").value = String(view.owed).replace(".", ",");
    renderElectricity();
  });
  $("electricityAmount").addEventListener("input", renderElectricity);
  $("electricityStepTopUp").addEventListener("submit", (event) => {
    event.preventDefault();
    const view = electricityView();
    const amount = parseAmount($("electricityAmount").value);
    if (!view || !electricity.checkTopUp(amount, view, state.cash).ok) return;
    setElectricitySheet({ step: "confirm", kind: "topup", amount: Math.round(amount * 100) / 100 });
  });
  $("electricityConfirmButton").addEventListener("click", confirmElectricity);
  ["electricityTopUpCancel", "electricityConfirmCancel", "electricityDoneClose"].forEach((id) =>
    $(id).addEventListener("click", () => setElectricitySheet({ step: null })));
  $("electricitySheet").addEventListener("click", (event) => {
    if (event.target === $("electricitySheet")) setElectricitySheet({ step: null });
  });
  $("electricityAutoPay").addEventListener("change", () => setAutoPay($("electricityAutoPay").checked));
  function toggleElectricity(open) {
    const view = electricityView();
    if (open && view && !electricityRelevant(view, powerKw())) {
      showToast("Рахунки за електроенергію з'являться, коли відкриєш поле Blue.");
      return;
    }
    electricityOpen = open;
    if (!open) electricitySheet.step = null;
    renderElectricity();
    if (open) $("electricityScreen").scrollTop = 0;
  }
  $("electricitySwipeButton").addEventListener("click", () => toggleElectricity(!electricityOpen));
  $("electricityOpenButton").addEventListener("click", () => toggleElectricity(!electricityOpen));
  $("electricityClose").addEventListener("click", () => toggleElectricity(false));

  // The "Ліміти" and "Статистика" screens of the bank (bank-info.js).
  let bankInfoScreen = null; // "limits" | "stats" | null
  let limitsTimer = null;
  const infoScreens = { limits: $("limitsScreen"), stats: $("statsScreen") };
  function closeBankInfo() {
    bankInfoScreen = null;
    clearInterval(limitsTimer);
    limitsTimer = null;
    Object.values(infoScreens).forEach((screen) => { screen.hidden = true; });
    document.body.classList.remove("info-open");
  }
  function paintStats() {
    if (bankInfo && stats && stats.active()) bankInfo.renderStats($("statsBody"), stats.summary(Date.now()), document);
  }
  async function paintLimits() {
    const functions = functionsClient();
    const open = Object.keys(bankAccounts).filter((id) => bankAccounts[id]);
    const status = $("limitsStatus");
    if (!functions) { status.textContent = "Немає зв'язку із сервером."; return; }
    try {
      const answer = (await functions.httpsCallable("bankTransfer")({ action: "limits" })).data;
      if (bankInfoScreen !== "limits") return;
      status.textContent = "";
      bankInfo.renderLimits($("limitsBody"), answer, open, Date.now(), document);
    } catch (error) {
      if (bankInfoScreen === "limits") status.textContent = "Не вдалося завантажити ліміти. Спробуй ще раз.";
    }
  }
  function openBankInfo(name) {
    if (!bankInfo) return;
    closeBankInfo();
    bankInfoScreen = name;
    infoScreens[name].hidden = false;
    infoScreens[name].scrollTop = 0;
    document.body.classList.add("info-open");
    if (name === "stats") paintStats();
    else {
      $("limitsStatus").textContent = "Завантажую…";
      $("limitsBody").replaceChildren();
      paintLimits();
      limitsTimer = setInterval(paintLimits, 30000); // a transfer made meanwhile (or the new day) shows up by itself
    }
  }
  ["limits", "stats"].forEach((name) => {
    [name + "SwipeButton", name + "OpenButton"].forEach((id) => $(id).addEventListener("click", () => openBankInfo(name)));
    $(name + "Close").addEventListener("click", closeBankInfo);
  });
  if (window.CrypTransfers && window.CrypTransfers.onHistory) window.CrypTransfers.onHistory((items) => { if (stats) stats.noteTransfers(items); if (bankInfoScreen === "stats") paintStats(); });

  document.querySelectorAll(".nav-button[data-page]").forEach((button) => {
    button.addEventListener("click", () => showPage(button.dataset.page));
  });

  $("openShop").addEventListener("click", () => {
    openShopTab("farm");
    showPage("shop");
    showToast("Обери відеокарту, щоб купити її в інвентар.");
  });

  els.sellAmount.addEventListener("input", updateSellPreview);
  const bitcInfoButton = $("bitcInfoButton");
  if (bitcInfoButton) {
    bitcInfoButton.addEventListener("click", () => {
      const text = $("bitcInfoText");
      if (!text) return;
      text.hidden = !text.hidden;
      bitcInfoButton.setAttribute("aria-expanded", text.hidden ? "false" : "true");
    });
  }
  document.querySelectorAll("[data-sell-currency]").forEach((button) => {
    button.addEventListener("click", () => setSellCurrency(button.dataset.sellCurrency));
  });
  $("sellButton").addEventListener("click", () => sellCurrency(sellCurrencyChoice));
  $("sellAllButton").addEventListener("click", () => {
    const info = sellInfo(sellCurrencyChoice);
    const all = info.max ? Math.min(info.balance, info.max) : info.balance;
    els.sellAmount.value = all > 0 ? String(all) : "";
    updateSellPreview();
    if (info.balance > 0) sellCurrency(sellCurrencyChoice, true);
    else showToast("Поки що немає " + info.name + " для продажу.");
  });

  els.playerName.value = state.playerName;
  els.playerName.addEventListener("change", () => {
    const name = els.playerName.value.trim().slice(0, 20) || "Гравець 1";
    els.playerName.value = name;
    serverAction("setPlayerName", { name }).then(() => { els.playerName.value = state.playerName; });
  });

  // Nicknames may use Ukrainian letters. Firebase logs in by e-mail and an e-mail cannot hold Cyrillic, so a nickname with
  // Ukrainian letters is turned into an ASCII login "u.<2 base-36 chars per symbol>" (the "." cannot appear in a plain
  // Latin nickname, so the two kinds never collide). Case does not matter for the login, as before.
  const NICK_ALPHABET = "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя'abcdefghijklmnopqrstuvwxyz0123456789_-";
  const NICK_PATTERN = /^[A-Za-z0-9_\-АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯабвгґдеєжзиіїйклмнопрстуфхцчшщьюя']{3,20}$/;
  function normalizeNickname(name) {
    return String(name).trim().replace(/[’ʼ`´]/g, "'");
  }
  function nicknameToLogin(name) {
    const lower = normalizeNickname(name).toLowerCase();
    if (/^[a-z0-9_-]+$/.test(lower)) return lower;
    return "u." + Array.from(lower).map((ch) => NICK_ALPHABET.indexOf(ch).toString(36).padStart(2, "0")).join("");
  }
  function loginToNickname(login) {
    if (!login.startsWith("u.")) return login;
    const chars = login.slice(2).match(/../g) || [];
    return chars.map((pair) => NICK_ALPHABET[parseInt(pair, 36)] || "").join("");
  }

  // Firebase Authentication: local saves are separated by Firebase UID.
  const firebase = window.crypFirebase;
  const authScreen = $("authScreen");
  const gameApp = $("gameApp");
  const authForm = $("authForm");
  const authUsername = $("authUsername");
  const authPassword = $("authPassword");
  const authSubmit = $("authSubmit");
  const authMessage = $("authMessage");
  const showLogin = $("showLogin");
  const showRegister = $("showRegister");
  const googleSignIn = $("googleSignIn");
  const signOutButton = $("signOutButton");
  let authMode = "login";
  let pendingRegistration = null;
  let sessionPassword = null;
  // The player's password is remembered on THIS device only (localStorage, per account), so it can be shown on the
  // Information page later. It is never sent to the game server or Firestore; Firebase itself keeps only a hash.
  const PASSWORD_KEY = "crypPassword:";
  function rememberPassword(uid, password) {
    try { if (uid && password) window.localStorage.setItem(PASSWORD_KEY + uid, password); } catch (error) { /* storage blocked */ }
  }
  function rememberedPassword(uid) {
    try { return uid ? window.localStorage.getItem(PASSWORD_KEY + uid) : null; } catch (error) { return null; }
  }

  function setAuthMode(mode) {
    authMode = mode;
    showLogin.classList.toggle("active", mode === "login");
    showRegister.classList.toggle("active", mode === "register");
    authSubmit.textContent = mode === "login" ? "Увійти" : "Створити акаунт";
    authPassword.autocomplete = mode === "login" ? "current-password" : "new-password";
    authMessage.textContent = "";
  }

  function authErrorMessage(error) {
    const code = error && error.code;
    const messages = {
      "auth/invalid-credential": "Неправильний нікнейм або пароль.",
      "auth/user-not-found": "Акаунт не знайдено. Перевір нікнейм або створи акаунт.",
      "auth/wrong-password": "Неправильний нікнейм або пароль.",
      "auth/email-already-in-use": "Цей нікнейм уже зайнятий.",
      "auth/weak-password": "Пароль має містити щонайменше 6 символів.",
      "auth/invalid-email": "Нікнейм має неправильний формат.",
      "auth/popup-closed-by-user": "Вікно Google було закрито до завершення входу.",
      "auth/popup-blocked": "Браузер заблокував вікно входу. Дозволь спливаючі вікна й повтори.",
      "auth/network-request-failed": "Немає з'єднання. Перевір інтернет і спробуй ще раз.",
      "auth/operation-not-allowed": "Цей спосіб входу не ввімкнено у Firebase Console.",
      "auth/unauthorized-domain": "Домен сайту не дозволений у Firebase. Додай jons-ms.github.io в Authentication → Settings → Authorized domains.",
      "auth/too-many-requests": "Забагато спроб. Зачекай трохи й повтори.",
      "auth/internal-error": "Внутрішня помилка Firebase. Перевір налаштування та спробуй ще раз."
    };
    return messages[code] || "Не вдалося увійти. Перевір налаштування Firebase та спробуй ще раз.";
  }

  function showAuthError(error) {
    console.error("Firebase Auth:", error);
    authMessage.textContent = authErrorMessage(error);
  }

  if (!firebase || !firebase.ready || !firebase.auth) {

    authScreen.hidden = false;
    gameApp.hidden = true;
    authMessage.textContent = "Firebase не завантажився. Перевір інтернет і конфігурацію Firebase.";
    authSubmit.disabled = true;
    googleSignIn.disabled = true;
  } else {
    const auth = firebase.auth;

    showLogin.addEventListener("click", () => setAuthMode("login"));
    showRegister.addEventListener("click", () => setAuthMode("register"));

    authForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      authMessage.textContent = "";
      const username = normalizeNickname(authUsername.value);
      const password = authPassword.value;
      sessionPassword = password;

      if (!NICK_PATTERN.test(normalizeNickname(username))) {
        authMessage.textContent = "Нікнейм: 3–20 символів: українські чи латинські літери, цифри, _ або -.";
        return;
      }
      const syntheticEmail = nicknameToLogin(username) + "@players.cryp-togame.firebaseapp.com";
      authSubmit.disabled = true;
      showLogin.disabled = true;
      showRegister.disabled = true;
      googleSignIn.disabled = true;
      authMessage.textContent = authMode === "register" ? "Створюємо акаунт…" : "Входимо в акаунт…";

      try {
        if (authMode === "register") {
          pendingRegistration = { email: syntheticEmail, username };
          const credential = await auth.createUserWithEmailAndPassword(syntheticEmail, password);
          rememberPassword(credential.user && credential.user.uid, password);
          authMessage.textContent = "Акаунт створено. Відкриваємо гру…";
          try {
            await credential.user.updateProfile({ displayName: username });
          } catch (profileError) {
            console.warn("Не вдалося зберегти нікнейм у профілі Firebase:", profileError);
          }
        } else {
          const signedIn = await auth.signInWithEmailAndPassword(syntheticEmail, password);
          rememberPassword(signedIn.user && signedIn.user.uid, password);
        }
      } catch (error) {
        sessionPassword = null;
        showAuthError(error);
      } finally {
        authSubmit.disabled = false;
        showLogin.disabled = false;
        showRegister.disabled = false;
        googleSignIn.disabled = false;
      }
    });

    googleSignIn.addEventListener("click", async () => {
      authMessage.textContent = "";
      googleSignIn.disabled = true;
      try {
        const provider = new window.firebase.auth.GoogleAuthProvider();
        await auth.signInWithPopup(provider);
      } catch (error) {
        showAuthError(error);
      } finally {
        googleSignIn.disabled = false;
      }
    });

    if (signOutButton) {
      signOutButton.addEventListener("click", async () => {
        signOutButton.disabled = true;
        try {
          sessionPassword = null;
          await auth.signOut();
        } catch (error) {
          showToast("Не вдалося вийти з акаунта.");
          console.error(error);
        } finally {
          signOutButton.disabled = false;
        }
      });
    }

    // Permanent account deletion: the player must open the warning, tick the box and press the final button.
    const deleteMenuButton = $("deleteAccountMenuButton");
    if (deleteMenuButton) {
      const panel = $("deleteAccountPanel");
      const confirmBox = $("deleteAccountConfirm");
      const finalButton = $("deleteAccountFinalButton");
      const cancelButton = $("deleteAccountCancelButton");
      const message = $("deleteAccountMessage");
      const closePanel = () => {
        panel.hidden = true;
        confirmBox.checked = false;
        finalButton.disabled = true;
        message.textContent = "";
        deleteMenuButton.setAttribute("aria-expanded", "false");
      };
      deleteMenuButton.addEventListener("click", () => {
        if (panel.hidden) {
          panel.hidden = false;
          deleteMenuButton.setAttribute("aria-expanded", "true");
        } else closePanel();
      });
      cancelButton.addEventListener("click", closePanel);
      confirmBox.addEventListener("change", () => { finalButton.disabled = !confirmBox.checked; });
      finalButton.addEventListener("click", async () => {
        if (!confirmBox.checked || !firebase.functions) return;
        finalButton.disabled = true;
        confirmBox.disabled = true;
        message.textContent = "Видаляємо акаунт…";
        try {
          await firebase.functions.httpsCallable("deleteAccount")({ confirm: true });
          sessionPassword = null;
          try {
            const user = auth.currentUser;
            if (user) window.localStorage.removeItem(PASSWORD_KEY + user.uid);
          } catch (storageError) { /* storage blocked */ }
          closePanel();
          try { await auth.signOut(); } catch (signOutError) { /* the account is already gone */ }
          showToast("Акаунт видалено назавжди.");
        } catch (error) {
          console.error(error);
          message.textContent = "Не вдалося видалити акаунт. Спробуй ще раз.";
          confirmBox.disabled = false;
          finalButton.disabled = !confirmBox.checked;
        }
      });
    }

    // The nickname typed at registration. updateProfile may not be finished when this callback runs, so the
    // name is also taken from the pending registration and from the login e-mail (nickname@players...).
    function wishedName(user) {
      if (user.displayName) return user.displayName.slice(0, 20);
      if (pendingRegistration && pendingRegistration.email === user.email) return pendingRegistration.username;
      const match = /^(.+)@players\.cryp-togame\.firebaseapp\.com$/.exec(user.email || "");
      return match ? loginToNickname(match[1]).slice(0, 20) : "";
    }

    // Change password from the Information page. Firebase never returns a stored password, so a forgotten one
    // cannot be shown; instead the signed-in player sets a new one (re-checking the current one first).
    const passwordForm = $("passwordForm");
    if (passwordForm) {
      const menuButton = $("passwordMenuButton");
      const menu = $("passwordMenu");
      const showButton = $("showPasswordButton");
      const changeMenuButton = $("changePasswordMenuButton");
      const shown = $("shownPassword");
      const currentField = $("currentPassword");
      const newField = $("newPassword");
      const message = $("passwordMessage");
      menuButton.addEventListener("click", () => {
        menu.hidden = !menu.hidden;
        menuButton.setAttribute("aria-expanded", String(!menu.hidden));
      });
      // Firebase never returns a stored password. "Show" can only show the one typed when signing in during this
      // visit; it is kept in memory only and is gone after a reload.
      showButton.addEventListener("click", () => {
        passwordForm.hidden = true;
        message.textContent = "";
        if (!shown.hidden) { shown.hidden = true; showButton.textContent = "Показати пароль"; return; }
        const user = auth.currentUser;
        const password = (user && rememberedPassword(user.uid)) || sessionPassword;
        if (password) shown.textContent = "Твій пароль: " + password;
        else if (user && !user.email) shown.textContent = "Ти входиш через Google, окремого пароля в грі немає.";
        else shown.textContent = "На цьому пристрої пароль ще не збережено. Увійди з паролем ще раз або натисни «Змінити пароль».";
        shown.hidden = false;
        showButton.textContent = "Сховати пароль";
      });
      changeMenuButton.addEventListener("click", () => {
        shown.hidden = true;
        showButton.textContent = "Показати пароль";
        passwordForm.hidden = !passwordForm.hidden;
        message.textContent = "";
      });
      passwordForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const user = auth.currentUser;
        if (!user || !user.email) { message.textContent = "Для цього акаунта пароль не використовується."; return; }
        if (newField.value.length < 6) { message.textContent = "Пароль має містити щонайменше 6 символів."; return; }
        message.textContent = "Зберігаємо…";
        try {
          const credential = window.firebase.auth.EmailAuthProvider.credential(user.email, currentField.value);
          await user.reauthenticateWithCredential(credential);
          await user.updatePassword(newField.value);
          sessionPassword = newField.value;
          rememberPassword(user.uid, newField.value);
          currentField.value = newField.value = "";
          passwordForm.hidden = true;
          message.textContent = "Пароль змінено.";
        } catch (error) {
          message.textContent = ["auth/wrong-password", "auth/invalid-credential"].includes(error && error.code)
            ? "Поточний пароль неправильний." : authErrorMessage(error);
        }
      });
    }

    auth.onAuthStateChanged(async (user) => {
      const version = ++authStateVersion;
      const isStale = () => version !== authStateVersion || !user || currentUserUID !== user.uid;

      stopRatesSync();
      resetBitcMarket();
      if (marketChart) marketChart.stop();
      stopPodiumSync();
      if (skinsScreen) skinsScreen.close();
      if (window.CrypBank) window.CrypBank.stop();
      if (stats) stats.stop();
      closeBankInfo();
      if (window.CrypTransfers) window.CrypTransfers.stop();
      if (window.CrypDeposits) window.CrypDeposits.stop();
      if (window.CrypRequests) window.CrypRequests.stop();
      if (window.CrypLab) window.CrypLab.stop();
      labOpen = false;
      labShopAsk = null;
      stopHeartbeat();

      if (!user) {

        currentUserUID = null;
        authScreen.hidden = false;
        gameApp.hidden = true;
        setAdmin(false); // another account may not be an administrator
        if (signOutButton) signOutButton.hidden = true;
        return;
      }

      try {
        currentUserUID = user.uid;
        renderHomeView(); // this account's choice of the old or new balance look
        state = newState();

        const db = firebase.db;
        const functions = firebase.functions;
        if (!functions) throw new Error("Cloud Functions недоступні");
        // The server creates the player (490 UAH) or returns the saved one. The browser sends nothing about progress.
        const init = await functions.httpsCallable("initPlayer")({ client: CLIENT_VERSION, name: wishedName(user) });
        // Signed out or switched account while initPlayer was pending: this callback has started nothing yet,
        // so it just stops here without applying the old player's state.
        if (isStale()) return;
        setLabOpen(Boolean(init.data && init.data.labOpen));
        // Who may open the admin console is decided by the server alone (adminConfig/main, functions/lib/admin.js). The
        // game only shows or hides the way in: a player who takes the link all the same gets "permission-denied" there.
        setAdmin(Boolean(init.data && init.data.admin));
        digitPrice = Number(init.data && init.data.digitPrice) || 0;
        if (cardSkins) $("skinsBannerLine").textContent = cardSkins.offerLine(digitPrice > 0);
        applyServerState(init.data);
        serverReady = true;
        // Impersonation (firebase-config.js): a clear, always-visible bar so an admin can never mistake this tab for
        // their own account. Closing the tab ends the session (it lives in memory only).
        if (window.crypImpersonating) showImpersonationBar(state.playerName);
        startHeartbeat();

        // Both shared rates come from one document; a broken Blue rate never blocks CRYP or the game.
        await startRatesSync(db, user.uid);
        // The newer callback has already stopped the heartbeat and syncs it found running when it began
        // (and the rate syncs check the UID themselves); a stale callback must not start or show anything more.
        if (isStale()) return;
        startPodiumSync(db, user.uid);
        // CRYP BANK reads its own accounts and asks the server (openBankAccount) to open one; it never changes balances.
        if (window.CrypBank && db) window.CrypBank.start(db, user.uid, functions);
        if (stats) stats.start(user.uid);
        if (window.CrypTransfers) window.CrypTransfers.start(functions, applyServerState);
        if (window.CrypDeposits) window.CrypDeposits.start(functions, applyServerState);
        if (window.CrypRequests) window.CrypRequests.start(functions, applyServerState);

        els.playerName.value = state.playerName;
        render();

        authScreen.hidden = true;
        gameApp.hidden = false;
        if (signOutButton) signOutButton.hidden = false;
        syncChartVisibility();
        els.saveStatus.textContent = "Прогрес зберігається на сервері";
        if (labWasOpen(user.uid)) {
          if (labOpen && state.hasLab) openLab();
          else forgetLabOpen(user.uid);
        }
      } catch (error) {
        if (isStale()) return;
        console.error("Не вдалося відкрити гру після входу:", error);

        authScreen.hidden = false;
        gameApp.hidden = true;
        authMessage.textContent = "Вхід виконано, але гра не змогла завантажитися. Перезавантаж сторінку; якщо проблема повториться, надішли скриншот.";
      }
    });
  }

  window.__crypAuthHandlersReady = Boolean(firebase && firebase.ready && firebase.auth);
  setAuthMode("login");
  // Run the on-screen mining display and price updates once per second.
  window.setInterval(tick, 1000);
})();

