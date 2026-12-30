'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const engine = require('../functions/lib/engine.js');

function makeElement(id = '') {
  return {
    id,
    value: '',
    textContent: '',
    hidden: false,
    disabled: false,
    children: [],
    attributes: {},
    style: {},
    className: '',
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {},
    setAttribute(name, value) { this.attributes[name] = String(value); },
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.children.push(node); return node; },
    replaceChildren(...nodes) { this.children = nodes; },
    focus() {},
    remove() {}
  };
}

function makeDatabase(seed = {}) {
  const documents = { ...seed };
  const listeners = new Map();
  const notify = (documentPath) => {
    for (const callback of listeners.get(documentPath) || []) {
      const data = documents[documentPath];
      callback({ exists: data !== undefined, data: () => data });
    }
  };
  const database = {
    collection(collectionName) {
      return {
        doc(documentId) {
          const ref = { path: `${collectionName}/${documentId}` };
          ref.onSnapshot = (callback) => {
            if (!listeners.has(ref.path)) listeners.set(ref.path, new Set());
            listeners.get(ref.path).add(callback);
            notify(ref.path);
            return () => listeners.get(ref.path)?.delete(callback);
          };
          ref.set = async (data, options) => { documents[ref.path] = options && options.merge ? { ...(documents[ref.path] || {}), ...data } : { ...data }; notify(ref.path); };
          return ref;
        }
      };
    },
    runTransaction(callback) {
      return Promise.resolve().then(() => callback({
        get: async (ref) => {
          const data = documents[ref.path];
          return { exists: data !== undefined, data: () => data };
        },
        set: (ref, data) => { documents[ref.path] = { ...data }; notify(ref.path); }
      }));
    }
  };
  return { database, documents };
}

// `site`: { opened: the head of the page as it was opened, now: index.html on the site at this moment (null: no connection) }.
function createGame({ firebase = null, site = null } = {}) {
  const gamePath = path.join(__dirname, '..', 'game.js');
  const source = fs.readFileSync(gamePath, 'utf8');
  const elements = new Map();
  const localSaves = new Map();
  const pendingTimers = new Map();
  const documentListeners = new Map();
  let nextTimerId = 1;
  const intervals = new Map();
  let currentTime = 1_700_000_000_000;
  class TestDate extends Date {
    static now() { return currentTime; }
  }
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id);
  };
  const document = {
    hidden: false,
    body: makeElement('body'),
    getElementById: element,
    querySelectorAll: () => [],
    addEventListener(type, callback) {
      if (!documentListeners.has(type)) documentListeners.set(type, []);
      documentListeners.get(type).push(callback);
    },
    createElement: (tag) => makeElement(tag),
    createElementNS: (_namespace, tag) => makeElement(tag),
    ...(site ? { head: { innerHTML: site.opened } } : {})
  };
  let randomSeed = 0.137;
  const deterministicMath = Object.create(Math);
  deterministicMath.random = () => {
    randomSeed = (randomSeed + 0.137) % 1;
    return randomSeed;
  };
  const window = {
    // Same globals index.html provides: market-history.js loads before market-chart.js and game.js.
    CrypMarketHistory: require('../market-history.js'),
    CrypChart: require('../market-chart.js'),
    crypFirebase: firebase,
    firebase: { firestore: { FieldValue: { serverTimestamp: () => ({ serverTimestamp: true }) } } },
    setInterval: () => 1,
    addEventListener() {},
    scrollTo() {},
    location: { reload() { site.reloads = (site.reloads || 0) + 1; } }
  };
  const schedule = (callback) => {
    const id = nextTimerId++;
    pendingTimers.set(id, callback);
    return id;
  };
  const cancel = (id) => pendingTimers.delete(id);
  const hook = `
    window.__blueTest = {
      getState: () => state,
      setState: (value) => { state = value; },
      newState,
      nicknameToLogin,
      loginToNickname,
      NICK_PATTERN,
      normalizeSavedState,
      GPU_TYPES,
      totalRate,
      addMining,
      purchaseGPU,
      installInventoryGPU,
      removeGPUFromFarm,
      sellGPUFromFarm,
      renderFarm,
      renderShop,
      setSellCurrency,
      sellBlue,
      sellCRYP,
      sellCurrency,
      purchaseExtraField,
      gameNow: () => Date.now(),
      updateSellPreview,
      normalizedMarketState,
      normalizedBlueMarketState,
      clampBluePrice,
      startRatesSync,
      getServerClockOffset: () => serverClockOffset,
      money,
      setTargetSlotIndex: (value) => { targetSlotIndex = value; },
      setActionSlotIndex: (value) => { actionSlotIndex = value; },
      setUID: (value) => { currentUserUID = value; },
      setDatabase: (db) => { window.crypFirebase = { db }; },
      setServer: (functions) => { window.crypFirebase = { db: null, functions }; serverReady = true; currentUserUID = 'test-user'; },
      sendHeartbeat,
      applyServerState,
      setBlueMarket: (price, ready = true, lastPriceAt = Date.now()) => {
        blueMarketState = { ...INITIAL_BLUE_MARKET_STATE, price, lastPriceAt };
        blueMarketReady = ready;
      },
      setCrypMarket: (price, ready = true, lastPriceAt = Date.now()) => {
        marketState = { ...INITIAL_MARKET_STATE, price, lastPriceAt };
        marketReady = ready;
      },
      getBlueMarket: () => ({ ...blueMarketState, ready: blueMarketReady }),
      getCrypMarket: () => ({ ...marketState, ready: marketReady }),
      setPodiumEntries: (entries) => { podiumEntries = entries; },
      renderPodium,
      setRenderNoop: () => { render = () => {}; },
      getElement: (id) => document.getElementById(id),
      showPage,
      syncChartVisibility,
      stopChart: () => marketChart.stop(),
      applyBitcRate,
      getBitcMarket: () => ({ ...bitcMarketState, ready: bitcMarketReady }),
      applyBitcMarketDoc,
      bitcMarketCount,
      BITC_MARKET_TAU_MS,
      bitcUnlocked,
      stepFarmField,
      showFarmField,
      getActiveFarm: () => activeFarm,
      purchaseThirdField,
      purchaseThirdCell,
      openInventory,
      renderInventory
    };
  `;
  const instrumented = source.replace(/\}\)\(\);\s*$/, `${hook}\n})();`);
  assert.notEqual(instrumented, source, 'test hook insertion point exists');
  const context = {
    window,
    document,
    localStorage: {
      getItem: (key) => localSaves.get(key) ?? null,
      setItem: (key, value) => localSaves.set(key, value),
      removeItem: (key) => localSaves.delete(key)
    },
    console: { log() {}, warn() {}, error() {} },
    setTimeout: schedule,
    clearTimeout: cancel,
    setInterval: (callback, delay) => { const id = nextTimerId++; intervals.set(id, { callback, delay }); return id; },
    clearInterval: (id) => { intervals.delete(id); },
    Date: TestDate,
    ...(site ? { fetch: async () => { if (site.now === null) throw new TypeError('no connection'); return { ok: !site.error, text: async () => site.now }; } } : {}),
    Intl,
    Math: deterministicMath
  };
  vm.runInNewContext(instrumented, context, { filename: gamePath });
  window.__blueTest.runPendingTimers = async () => {
    while (pendingTimers.size) {
      const callbacks = [...pendingTimers.values()];
      pendingTimers.clear();
      callbacks.forEach((callback) => callback());
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
  window.__blueTest.setDocumentHidden = (hidden) => { document.hidden = hidden; };
  window.__blueTest.triggerVisibilityChange = () => {
    for (const callback of documentListeners.get('visibilitychange') || []) callback();
  };
  window.__blueTest.advanceTime = (milliseconds) => { currentTime += milliseconds; };
  window.__blueTest.activeIntervals = () => [...intervals.values()];
  return { api: window.__blueTest, elements, document };
}

test('legacy saves gain Blue=0 without losing CRYP progress or farm contents', () => {
  const { api } = createGame();
  const legacy = api.normalizeSavedState({
    playerName: 'Miner', cash: 321.5, cryp: 2.75,
    slots: [{ id: 'starter', name: 'Starter GPU', rate: 0.02, cost: 250 }],
    inventory: [], hasExtraField: true,
    extraSlots: [{ id: 'rtx3060', name: 'RTX 3060', rate: 0.06, cost: 600 }]
  });

  assert.equal(legacy.blue, 0);
  assert.equal(legacy.cash, 321.5);
  assert.equal(legacy.cryp, 2.75);
  assert.equal(legacy.slots[0].currency, 'cryp');
  assert.equal(legacy.extraSlots[0].currency, 'cryp');
  assert.equal(legacy.hasExtraField, true);
  assert.equal(legacy.slots.length, 16);
  assert.equal(legacy.extraSlots.length, 16);
});

// The rates are written only by the server (functions/lib/market.js, tested in functions/test). The browser reads them.
function readOnly(database) {
  const writes = [];
  database.runTransaction = () => { writes.push('transaction'); return Promise.reject(new Error('the browser must not write rates')); };
  const collection = database.collection.bind(database);
  database.collection = (name) => {
    const handle = collection(name);
    const doc = handle.doc.bind(handle);
    handle.doc = (id) => {
      const ref = doc(id);
      ref.serverSet = ref.set; // what marketTick does on the server
      ref.set = async () => { writes.push(`${name}/${id}`); throw new Error('the browser must not write ' + name); };
      return ref;
    };
    return handle;
  };
  return writes;
}

test('both rates come from one server-written document (market/rates); the browser only reads it', async () => {
  const { api } = createGame();
  const { api: otherDevice } = createGame();
  const now = api.gameNow();
  const crypRate = { price: 3, trendDirection: 1, trendTicksLeft: 2, lastPriceAt: now - 1000 };
  const { database, documents } = makeDatabase({
    'market/rates': { cryp: crypRate, blue: { price: 4.25, trendDirection: 0, trendTicksLeft: 0, lastPriceAt: now - 1000 } }
  });
  const writes = readOnly(database);
  const listeners = [];
  const collection = database.collection.bind(database);
  database.collection = (name) => {
    const handle = collection(name);
    const doc = handle.doc.bind(handle);
    handle.doc = (id) => {
      const ref = doc(id);
      const onSnapshot = ref.onSnapshot;
      ref.onSnapshot = (callback) => { listeners.push(ref.path); return onSnapshot(callback); };
      return ref;
    };
    return handle;
  };
  api.setUID('synthetic-test-user');
  api.setDatabase(database);
  otherDevice.setUID('synthetic-other-device');

  await api.startRatesSync(database, 'synthetic-test-user');
  await otherDevice.startRatesSync(database, 'synthetic-other-device');
  assert.deepEqual(listeners.filter((path) => path !== 'market/bitc'), ['market/rates', 'market/rates'], 'one listener per tab for both rates');
  assert.deepEqual(listeners.filter((path) => path === 'market/bitc'), ['market/bitc', 'market/bitc'], 'plus one for Bitc on the market');
  assert.equal(api.getBlueMarket().price, 4.25);
  assert.equal(api.getBlueMarket().ready, true);
  assert.equal(api.getCrypMarket().price, 3);
  assert.equal(api.getCrypMarket().ready, true);

  // The server moves Blue: every signed-in client receives the same rate.
  await database.collection('market').doc('rates').serverSet({ cryp: crypRate, blue: { price: 4.4, trendDirection: 1, trendTicksLeft: 3, lastPriceAt: now } });
  assert.equal(api.getBlueMarket().price, 4.4);
  assert.equal(otherDevice.getBlueMarket().price, 4.4);
  assert.equal(api.getCrypMarket().price, 3, 'CRYP is untouched by a Blue step');
  assert.equal(documents['market/rates'].cryp.price, 3);
  assert.deepEqual(writes, [], 'no rate or history write from the browser');

  // A broken Blue field never blocks CRYP.
  await database.collection('market').doc('rates').serverSet({ cryp: { ...crypRate, price: 3.5 }, blue: null });
  assert.equal(api.getCrypMarket().price, 3.5);
  assert.equal(api.getBlueMarket().price, 4.4, 'Blue keeps its last good rate');

  // A missing document is not created by the browser (the server creates it on the next marketClock run).
  const empty = makeDatabase();
  const emptyWrites = readOnly(empty.database);
  await api.startRatesSync(empty.database, 'synthetic-test-user');
  assert.equal(api.getBlueMarket().ready, false);
  assert.equal(api.getCrypMarket().ready, false);
  assert.deepEqual(emptyWrites, []);
  assert.equal(api.clampBluePrice(1), 4.25);
  assert.equal(api.clampBluePrice(99), 13.75);
  assert.equal(api.money(4.25), '4,25 ₴');
});

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('the browser never asks for rate steps: the server (marketClock) moves the market on its own', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  assert.doesNotMatch(source, /httpsCallable\("marketTick"\)/);
  assert.doesNotMatch(source, /requestMarketTick/);
});

test('game.js no longer contains a rate algorithm or any Firestore write', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  for (const pattern of [/runTransaction/, /nextPriceState/, /nextBluePriceState/, /\.set\(/, /FieldValue/, /recordTick/]) {
    assert.doesNotMatch(source, pattern);
  }
});

const shopGroups = (elements) => elements.get('shopList').children.filter((child) => child.className.includes('shop-shelf'));
const shopText = (node) => [node.textContent, ...node.children.map(shopText)].join(' ');
const shopTiles = (shelf) => shelf.children.find((child) => child.className === 'shop-grid').children;

test('shop and farm distinguish Blue cards visually and by currency label', () => {
  const { api, elements } = createGame();
  api.setRenderNoop();
  api.renderShop();
  const groups = shopGroups(elements);
  assert.equal(groups.length, 2);
  assert.match(shopText(groups[0]), /CRYP\/с/);
  assert.doesNotMatch(shopText(groups[0]), /Blue/);
  // without the extra field: the field that opens the cards stands above them, and every Blue buy button is closed
  assert.match(shopText(groups[1]), /Відкриються з полем Blue.*Поле Blue.*5\s000 ₴.*RTX 4060.*Blue\/с/);
  assert.deepEqual(shopTiles(groups[1]).map((tile) => tile.children.at(-1).disabled), [true, true, true]);

  const state = api.newState();
  state.slots[0] = { id: 'blue-rtx4060', name: 'RTX 4060', rate: 0.015, currency: 'blue', cost: 2400 };
  api.setState(state);
  api.renderFarm();
  assert.match(elements.get('farmGrid').children[0].className, /blue-gpu-slot/);
});

test('buying the extra field opens Blue in the shop at once: no lock note, Blue buy buttons enabled', () => {
  const { api, elements } = createGame();
  api.setRenderNoop();
  const state = api.newState();
  state.cash = 20000;
  api.setState(state);
  api.renderShop();
  const blueGroup = () => shopGroups(elements)[1];
  assert.match(shopText(blueGroup()), /Відкриються з полем Blue/);
  assert.equal(shopTiles(blueGroup())[0].children.at(-1).disabled, true, 'locked even with enough cash');
  assert.match(shopTiles(blueGroup())[0].className, /locked/);

  state.hasExtraField = true;
  api.renderShop();
  assert.doesNotMatch(shopText(blueGroup()), /Поле Blue/, 'a bought field is not goods any more');
  assert.equal(shopTiles(blueGroup())[0].children.at(-1).disabled, false);
});

test('Blue balances, rates and exchange controls have unique page elements', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'page element IDs stay unique');
  for (const id of [
    'blueValue', 'blueRateValue', 'bluePriceValue', 'blueExchangeBalance',
    'blueExchangePrice', 'blueMarketStatus', 'sellAmount', 'sellPreview',
    'sellAllButton', 'sellButton'
  ]) assert.ok(ids.includes(id), `missing Blue UI element: ${id}`);
});

test('the page "Налаштування" shows only the inventory count, the rest is already in the top cards', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const code = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  assert.deepEqual([...html.matchAll(/\bid="(info[A-Z]\w*)"/g)].map((match) => match[1]), ['infoInventory']);
  assert.deepEqual([...code.matchAll(/\$\("(info[A-Z]\w*)"\)/g)].map((match) => match[1]), ['infoInventory']);
});

test('a far-future lastPriceAt from a wrong device clock cannot freeze either shared rate', () => {
  const { api } = createGame();
  const now = api.gameNow();
  const day = 24 * 60 * 60 * 1000;
  for (const normalize of [api.normalizedMarketState, api.normalizedBlueMarketState]) {
    assert.equal(normalize({ price: 5, lastPriceAt: now + day }).lastPriceAt, 0, 'poisoned timestamp counts as stale');
    assert.equal(normalize({ price: 5, lastPriceAt: now + 30_000 }).lastPriceAt, now + 30_000, 'small clock skew is tolerated');
    assert.equal(normalize({ price: 5, lastPriceAt: now - 10_000 }).lastPriceAt, now - 10_000);
  }
});

test('farm slot labels use Ukrainian wording', () => {
  const { api, elements } = createGame();
  api.setRenderNoop();
  const state = api.newState();
  state.slots[0] = { id: 'blue-rtx4060', name: 'RTX 4060', rate: 0.015, currency: 'blue', cost: 2400 };
  api.setState(state);
  api.renderFarm();
  const label = elements.get('farmGrid').children[0].attributes['aria-label'];
  assert.match(label, /видобуває Blue/);
  assert.doesNotMatch(label, /майнить/);
});

test('Firestore rules: rates and their history are read-only for the browser; players and Podium too', () => {
  const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/market\/\{docId\}\s*\{\s*allow read: if request\.auth != null;\s*allow write: if false;/);
  assert.match(rules, /match \/marketHistory\/\{docId\}\s*\{\s*allow read: if request\.auth != null;\s*allow write: if false;/);
  assert.doesNotMatch(rules, /validRateData|allow (create|update)/, 'no browser write rule is left anywhere');
  // Server-owned data: players may read their own save but never write it; the Podium snapshot is read-only.
  assert.match(rules, /match \/players\/\{playerId\}\s*\{\s*(?:\/\/[^\n]*\n\s*)*allow read: if request\.auth != null && request\.auth\.uid == playerId;\s*allow write: if false;/);
  // podium/current is public for the site about the game; every other podium document still needs a signed-in player.
  assert.match(rules, /match \/podium\/\{docId\}\s*\{\s*allow read: if request\.auth != null \|\| docId == "current";\s*allow write: if false;/);
  assert.doesNotMatch(rules, /podiumPlayers/);
});

test('the page loads market-history.js before the chart and game.js, so the chart can read the history format', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\s+src="([^"?]+)/g)].map((match) => match[1]);
  const history = scripts.indexOf('market-history.js');
  assert.ok(history >= 0, 'market-history.js is loaded by the page');
  assert.ok(history < scripts.indexOf('market-chart.js'), 'before market-chart.js');
  assert.ok(history < scripts.indexOf('game.js'), 'before game.js');
});

test('after sign-out and a new sign-in the chart is re-armed on the open Exchange page', () => {
  const { api } = createGame();
  const { database } = makeDatabase();
  let historyListeners = 0;
  const collection = database.collection.bind(database);
  database.collection = (name) => {
    const handle = collection(name);
    const doc = handle.doc.bind(handle);
    handle.doc = (id) => {
      const ref = doc(id);
      const onSnapshot = ref.onSnapshot;
      ref.onSnapshot = (callback) => { if (name === 'marketHistory') historyListeners += 1; return onSnapshot(callback); };
      return ref;
    };
    return handle;
  };
  api.setUID('synthetic-test-user');
  api.setDatabase(database);

  api.showPage('exchange');
  assert.equal(historyListeners, 1, 'one live listener (both currencies) on the current hour while the Exchange is open');
  api.stopChart();                       // what onAuthStateChanged does on every sign-out / sign-in
  api.syncChartVisibility();             // what the game now does at the end of a sign-in
  assert.equal(historyListeners, 2, 'the shared history is loaded again after the new sign-in');

  api.showPage('farm');
  api.stopChart();
  api.syncChartVisibility();
  assert.equal(historyListeners, 2, 'no history reads while another page is open');
});

// ---------------------------------------------------------------------------------------------
// Server-authoritative game: the browser only calls Cloud Functions. The fake server below runs the real
// engine (functions/lib/engine.js), so these tests cover the browser and the game rules together.
// ---------------------------------------------------------------------------------------------
function makeServer(api, setup = (state) => state, rates = { cryp: 2, blue: 10 }) {
  const server = { state: setup(engine.newState(api.gameNow())), rates, calls: [] };
  const strip = (state) => { const { recentOps, ...visible } = JSON.parse(JSON.stringify(state)); return visible; };
  server.functions = {
    httpsCallable: (name) => async (data) => {
      server.calls.push({ name, data });
      if (server.failNext) { const error = server.failNext; server.failNext = null; throw error; }
      const nowMs = api.gameNow();
      if (name === 'gameAction') {
        const applied = engine.applyAction(server.state, { type: data.type, payload: data.payload, opId: data.opId }, { nowMs, rates: server.rates, random: Math.random });
        server.state = applied.state;
        return { data: { state: strip(server.state), duplicate: applied.duplicate, serverNow: nowMs } };
      }
      if (name === 'heartbeat') {
        server.state = engine.applyHeartbeat(server.state, nowMs).state;
        return { data: { state: strip(server.state), serverNow: nowMs } };
      }
      throw new Error('unknown function ' + name);
    }
  };
  api.setServer(server.functions);
  api.applyServerState({ state: strip(server.state) });
  return server;
}

test('the browser never writes players or podium data directly: only Cloud Functions change progress', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  assert.ok(!/collection\("players"\)/.test(source), 'no direct access to players/{uid}');
  assert.ok(!/podiumPlayers/.test(source));
  const writes = source.match(/localStorage\.setItem\([^,]*/g) || [];
  assert.ok(writes.every((call) => /PASSWORD_KEY|LAB_PREF_KEYS|FARM_LABELS_KEY|HOME_VIEW_KEY|NAV_SIDE_KEY/.test(call)), 'progress is not stored in the browser any more (only the password and the view settings on this device)');
  assert.match(source, /httpsCallable\("gameAction"\)/);
  assert.match(source, /httpsCallable\("heartbeat"\)/);
  assert.match(source, /httpsCallable\("initPlayer"\)/);
  assert.ok(!/legacySave/.test(source), 'the browser never sends a saved game to the server');
});

test('Blue cards: buy, install, remove and sell through the server at the approved prices and 50% resale', async () => {
  const { api } = createGame();
  api.setRenderNoop();
  const server = makeServer(api, (state) => ({ ...state, cash: 50000, hasExtraField: true }));
  const blueTypes = api.GPU_TYPES.filter((gpu) => gpu.currency === 'blue');

  for (const gpu of blueTypes) await api.purchaseGPU(gpu);
  assert.deepEqual(JSON.parse(JSON.stringify(api.getState().inventory.map((gpu) => [gpu.name, gpu.cost, gpu.rate, gpu.currency]))), [
    ['RTX 4060', 2400, 0.015, 'blue'], ['RTX 3070', 10000, 0.06, 'blue'], ['RTX 4070', 15000, 0.08, 'blue']
  ]);
  assert.equal(api.getState().cash, 22600);
  assert.equal(api.totalRate('blue'), 0, 'inventory does not mine');

  for (let index = 0; index < blueTypes.length; index += 1) {
    api.setTargetSlotIndex(index);
    await api.installInventoryGPU(api.getState().inventory[0].inventoryId);
  }
  assert.equal(api.getState().inventory.length, 0);
  assert.equal(api.totalRate('blue'), 0.155);

  api.setActionSlotIndex(0);
  await api.removeGPUFromFarm();
  assert.equal(api.getState().slots[0], null);
  assert.equal(api.getState().inventory[0].currency, 'blue');
  api.setTargetSlotIndex(0);
  await api.installInventoryGPU(api.getState().inventory[0].inventoryId);

  const before = api.getState().cash;
  for (let index = 0; index < 3; index += 1) { api.setActionSlotIndex(index); await api.sellGPUFromFarm(); }
  assert.equal(api.getState().cash, before + 1200 + 5000 + 7500);
  assert.equal(server.state.cash, api.getState().cash, 'browser and server agree');
});

test('a purchase without enough money is refused and changes nothing on the server', async () => {
  const { api } = createGame();
  api.setRenderNoop();
  const server = makeServer(api);
  await api.purchaseGPU(api.GPU_TYPES.find((gpu) => gpu.id === 'rtx4090'));
  assert.equal(server.state.cash, 490);
  assert.equal(server.calls.length, 0, 'refused locally, no server call needed');
});

test('a failed server call keeps the previous state and a retry reuses the same operation id', async () => {
  const { api } = createGame();
  api.setRenderNoop();
  const server = makeServer(api);
  const starter = api.GPU_TYPES[0];
  server.failNext = Object.assign(new Error('offline'), { code: 'unavailable' });
  await api.purchaseGPU(starter);
  const ids = server.calls.filter((call) => call.name === 'gameAction').map((call) => call.data.opId);
  assert.equal(ids.length, 2, 'one automatic retry after a network error');
  assert.equal(ids[0], ids[1], 'same operation id, so it can never be applied twice');
  assert.equal(server.state.cash, 240);
  assert.equal(server.state.inventory.length, 1);
});

test('selling uses the server rate; fractions, comma input and "sell all" work; overselling is rejected', async () => {
  const { api, elements } = createGame();
  api.setRenderNoop();
  const server = makeServer(api, (state) => ({ ...state, cash: 100, blue: 1.25 }), { cryp: 2, blue: 10 });
  api.setBlueMarket(10);
  api.setCrypMarket(2);
  api.setSellCurrency('blue');
  const amount = elements.get('sellAmount');

  amount.value = '0,25';
  api.updateSellPreview();
  assert.equal(elements.get('sellPreview').textContent, '2,50 ₴');
  await api.sellBlue();
  assert.equal(api.getState().blue, 1);
  assert.equal(api.getState().cash, 102.5);

  amount.value = '2';
  api.updateSellPreview();
  assert.equal(elements.get('sellPreview').textContent, 'Недостатньо Blue');
  const callsBefore = server.calls.length;
  await api.sellBlue();
  assert.equal(server.calls.length, callsBefore, 'an impossible sale never reaches the server');

  await api.sellCurrency('blue', true);
  assert.equal(api.getState().blue, 0);
  assert.equal(api.getState().cash, 112.5);
});

test('selling accepts the rounded balance shown on screen', async () => {
  const { api, elements } = createGame();
  api.setRenderNoop();
  makeServer(api, (state) => ({ ...state, blue: 1.234568, cryp: 5.0004 }), { cryp: 2, blue: 10 });
  api.setBlueMarket(10);
  api.setCrypMarket(2);
  elements.get('sellAmount').value = '1,234568';
  await api.sellBlue();
  assert.equal(api.getState().blue, 0);
  elements.get('sellAmount').value = '5.0005';
  await api.sellCRYP();
  assert.equal(api.getState().cryp, 0);
});

test('one shared sell form: the toggle picks the currency and each currency sells at its own server rate', async () => {
  const { api, elements } = createGame();
  api.setRenderNoop();
  makeServer(api, (state) => ({ ...state, cash: 0, cryp: 10, blue: 2 }), { cryp: 2, blue: 10 });
  api.setCrypMarket(2);
  api.setBlueMarket(10);
  const amount = elements.get('sellAmount');
  amount.value = '3';
  api.updateSellPreview();
  assert.equal(elements.get('sellPreview').textContent, '6,00 ₴');
  api.setSellCurrency('blue');
  assert.equal(amount.value, '', 'switching currency clears the typed amount');
  amount.value = '1,5';
  await api.sellBlue();
  assert.equal(api.getState().blue, 0.5);
  assert.equal(api.getState().cryp, 10);
  assert.equal(api.getState().cash, 15);
  api.setSellCurrency('cryp');
  amount.value = '4';
  await api.sellCRYP();
  assert.equal(api.getState().cryp, 6);
  assert.equal(api.getState().cash, 23);
});

test('mining is credited by the server heartbeat, never twice, and a long break credits at most 60 s', async () => {
  const { api } = createGame();
  api.setRenderNoop();
  const server = makeServer(api, (state) => {
    state.slots[0] = { id: 'blue-rtx4060', name: 'RTX 4060', rate: 0.015, currency: 'blue', cost: 2400 };
    return state;
  });
  api.advanceTime(60_000);
  await api.sendHeartbeat();
  assert.ok(Math.abs(api.getState().blue - 0.9) < 1e-9, 'a normal 60 s heartbeat pays 60 s');
  await api.sendHeartbeat();
  assert.ok(Math.abs(server.state.blue - 0.9) < 1e-9, 'an immediate second heartbeat (other device or tab) pays nothing');

  api.advanceTime(10 * 60_000);
  await api.sendHeartbeat();
  assert.ok(Math.abs(server.state.blue - 1.8) < 1e-9, 'a 10 minute break pays only 60 s (the background cap)');
});

test('returning to the tab: 20 s away pays 20 s, 50 s away pays 50 s, 5 minutes away pays 60 s (server decides)', async () => {
  for (const [awaySeconds, paidSeconds] of [[20, 20], [50, 50], [300, 60]]) {
    const { api } = createGame();
    api.setRenderNoop();
    const server = makeServer(api, (state) => {
      state.slots[0] = { id: 'blue-rtx4060', name: 'RTX 4060', rate: 0.015, currency: 'blue', cost: 2400 };
      return state;
    });
    api.setDocumentHidden(true);
    api.triggerVisibilityChange();
    await new Promise((resolve) => setImmediate(resolve));
    api.advanceTime(awaySeconds * 1000);
    api.setDocumentHidden(false);
    api.triggerVisibilityChange();
    await new Promise((resolve) => setImmediate(resolve));
    const expected = 0.015 * paidSeconds;
    assert.ok(Math.abs(server.state.blue - expected) < 1e-9, `${awaySeconds} s away: the server credits ${paidSeconds} s`);
    assert.ok(Math.abs(api.getState().blue - expected) < 1e-9, 'and the screen shows exactly what the server paid');
  }
});

test('after a long break the screen shows no mining of its own: only what the server paid, with no jump back', async () => {
  const { api } = createGame();
  api.setRenderNoop();
  const server = makeServer(api, (state) => {
    state.slots[0] = { id: 'blue-rtx4060', name: 'RTX 4060', rate: 0.015, currency: 'blue', cost: 2400 };
    return state;
  });
  api.setDocumentHidden(true);
  api.triggerVisibilityChange();
  await new Promise((resolve) => setImmediate(resolve));
  api.advanceTime(10 * 60_000);
  api.setDocumentHidden(false);
  api.triggerVisibilityChange();
  assert.equal(api.getState().blue, 0, 'right after coming back nothing is added locally for the time away');
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(Math.abs(server.state.blue - 0.9) < 1e-9, 'the server pays the 60 s cap');
  assert.ok(Math.abs(api.getState().blue - 0.9) < 1e-9, 'and the screen then agrees with the server');
});

test('a page kept open for long loads itself anew when the site has a new version, and only then', async () => {
  const page = (game, lab) => `<link rel="stylesheet" href="style.css?v=1"><script src="https://cdn/firebase.js"></script><script src="lab-numbers.js?v=${lab}" defer></script><script src="game.js?v=${game}" defer></script>`;
  const reloads = async (site, minutes) => {
    const { api } = createGame({ site });
    api.setRenderNoop();
    api.setDocumentHidden(true);
    api.triggerVisibilityChange();
    api.advanceTime(minutes * 60_000);
    api.setDocumentHidden(false);
    api.triggerVisibilityChange();
    await new Promise((resolve) => setImmediate(resolve));
    return site.reloads || 0;
  };
  const opened = page('20261223-7', '20261223-1');
  assert.equal(await reloads({ opened, now: page('20261224-1', '20261223-1') }, 60), 1, 'a new game.js');
  assert.equal(await reloads({ opened, now: page('20261223-7', '20261224-1') }, 5), 1, 'another new file');
  assert.equal(await reloads({ opened, now: opened }, 60), 0, 'nothing new');
  assert.equal(await reloads({ opened, now: page('20261224-1', '20261224-1') }, 4), 0, 'a short absence keeps what is typed');
  assert.equal(await reloads({ opened, now: null }, 60), 0, 'no connection');
  {
    // A short absence with a new version out: no reload, the bar with the update button is shown instead.
    const site = { opened, now: page('20261224-1', '20261223-1') };
    const { api, document } = createGame({ site });
    api.setRenderNoop();
    api.setDocumentHidden(true);
    api.triggerVisibilityChange();
    api.advanceTime(60_000);
    api.setDocumentHidden(false);
    api.triggerVisibilityChange();
    await new Promise((resolve) => setImmediate(resolve));
    const bar = document.body.children.find((node) => node.className === 'update-bar');
    assert.equal(site.reloads || 0, 0, 'nothing typed is lost');
    assert.ok(bar && !bar.hidden, 'the update bar is shown');
    assert.ok(bar.children.some((node) => node.textContent === 'Оновити'), 'with the button');
  }
  assert.equal(await reloads({ opened, now: page('20261224-1', '20261224-1'), error: true }, 60), 0, 'an error page');
  assert.equal(await reloads({ opened: opened + '<script src="extension.js?v=9"></script>', now: opened }, 60), 0, 'a browser extension is no new version');
});

test('the Podium shows the hourly server snapshot and is not rebuilt when nothing changed', () => {
  const { api, elements } = createGame();
  api.setPodiumEntries([
    { rank: 1, nickname: 'Miner', cashBalance: 100, totalCapital: 111 },
    { rank: 2, nickname: 'Second', cashBalance: 5, totalCapital: 20 }
  ]);
  api.renderPodium();
  const rows = elements.get('podiumRows').children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children[1].textContent, 'Miner');
  assert.equal(rows[0].children[2].textContent, '111,00 ₴');
  assert.equal(rows[0].children.length, 3, 'no hryvnia-balance column');
  const first = rows[0];
  api.renderPodium();
  assert.equal(elements.get('podiumRows').children[0], first, 'unchanged snapshot keeps the same DOM rows');
  api.setPodiumEntries([{ rank: 1, nickname: 'Miner', cashBalance: 100, totalCapital: 150 }]);
  api.renderPodium();
  assert.notEqual(elements.get('podiumRows').children[0], first);
});

test('signing out while initPlayer is pending keeps the game closed and starts no heartbeat for the old player', async () => {
  let authCallback = null;
  let resolveInit = null;
  const calls = [];
  const functions = {
    httpsCallable: (name) => (data) => {
      calls.push(name);
      if (name === 'initPlayer') return new Promise((resolve) => { resolveInit = resolve; });
      return Promise.resolve({ data: {} });
    }
  };
  const { database } = makeDatabase();
  const firebase = {
    ready: true,
    db: database,
    functions,
    auth: {
      onAuthStateChanged: (callback) => { authCallback = callback; },
      signOut: async () => {}
    }
  };
  const { api, elements } = createGame({ firebase });
  const gameApp = elements.get('gameApp');
  const authScreen = elements.get('authScreen');
  const heartbeats = () => api.activeIntervals().filter(({ delay }) => delay === 60000);
  assert.equal(typeof authCallback, 'function', 'game.js registers the auth listener');
  gameApp.hidden = true;
  const heartbeatsBefore = heartbeats().length;

  const userA = { uid: 'synthetic-user-a', displayName: 'Player A' };
  const pendingA = authCallback(userA);
  assert.deepEqual(calls, ['initPlayer'], 'A is waiting for initPlayer');

  await authCallback(null);               // signed out while A's initPlayer is still pending
  assert.equal(gameApp.hidden, true);
  assert.equal(authScreen.hidden, false);

  const serverStateA = engine.newState(api.gameNow());
  serverStateA.playerName = 'Player A';
  serverStateA.cash = 777;
  resolveInit({ data: { state: serverStateA, serverNow: api.gameNow() } });
  await pendingA;
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(gameApp.hidden, true, 'the game UI stays hidden after the stale initPlayer resolves');
  assert.equal(authScreen.hidden, false, 'the sign-in screen stays open');
  assert.equal(heartbeats().length, heartbeatsBefore, 'no heartbeat was started for the signed-out player');
  assert.notEqual(api.getState().cash, 777, "A's server state is not applied after sign-out");
  assert.deepEqual(calls, ['initPlayer'], 'no further server calls (heartbeat, setPlayerName) for the stale callback');
});

test('after a normal sign-in the server is connected: actions, and heartbeats reach the server', async () => {
  let authCallback = null;
  const calls = [];
  const functions = {
    httpsCallable: (name) => async (data) => {
      calls.push(name);
      if (name === 'initPlayer') { initData = data; return { data: { state: { ...engine.newState(0), playerName: data.name || 'Гравець 1' }, serverNow: Date.now() } }; }
      return { data: { serverNow: Date.now() } };
    }
  };
  let initData = null;
  const { database } = makeDatabase();
  const firebase = { ready: true, db: database, functions, auth: { onAuthStateChanged: (callback) => { authCallback = callback; }, signOut: async () => {} } };
  const { api, elements } = createGame({ firebase });
  await authCallback({ uid: 'synthetic-user', displayName: 'Miner' });
  await settle();

  assert.equal(elements.get('gameApp').hidden, false, 'the game is open');
  assert.equal(initData.name, 'Miner', 'the chosen nickname is sent with initPlayer');
  assert.equal(api.getState().playerName, 'Miner');

  const before = calls.length;
  await api.sendHeartbeat();
  assert.equal(calls[before], 'heartbeat', 'heartbeats are sent');

  // Rate steps are never requested by the browser: only the server moves the market.
  assert.ok(!calls.includes('marketTick'), 'no rate step is requested by the browser');
});

test('nicknames may use Ukrainian letters: the login e-mail stays ASCII, unique and reversible', () => {
  const { api } = createGame();
  const t = api;
  assert.equal(t.nicknameToLogin('Ann_1'), 'ann_1', 'Latin nicknames keep the old login');
  for (const name of ['Олена', 'Дм\'ян', 'ҐРИЦЬ-7', 'Миша_ua', 'ЄвгеніЯ']) {
    assert.ok(t.NICK_PATTERN.test(name), name);
    const login = t.nicknameToLogin(name);
    assert.match(login, /^u\.[a-z0-9]+$/, 'ASCII login');
    assert.ok(login.length <= 42, 'short enough for an e-mail');
    assert.equal(t.loginToNickname(login), name.toLowerCase());
  }
  assert.equal(t.nicknameToLogin('ОЛЕНА'), t.nicknameToLogin('олена'), 'case does not matter');
  assert.notEqual(t.nicknameToLogin('олена'), t.nicknameToLogin('олень'));
  assert.ok(!t.NICK_PATTERN.test('Ол'), 'too short');
  assert.ok(!t.NICK_PATTERN.test('Ты'.repeat(3)), 'Russian-only letters are not accepted');
});


// ---- Bitc ----
// A fake server with the real engine and a shared Bitc market (what functions/index.js does with market/bitc).
function makeBitcServer(api, setup) {
  const bitcMarket = require('../functions/lib/bitc-market.js');
  const server = { state: setup(engine.newState(api.gameNow())), calls: [], market: { n: 0, nAt: api.gameNow(), s: 0, rate: 0, noise: { minute: 1, slow: 0, fast: 0 } } };
  const strip = (state) => { const { recentOps, ...visible } = JSON.parse(JSON.stringify(state)); return visible; };
  const rate = () => ({ price: Number(bitcMarket.priceOf(server.market).toFixed(2)), at: api.gameNow() });
  server.functions = {
    httpsCallable: (name) => async (data) => {
      server.calls.push({ name, data });
      const nowMs = api.gameNow();
      if (name === 'gameAction') {
        const bitc = engine.needsBitcMarket(server.state, data) ? { market: server.market } : null;
        const applied = engine.applyAction(server.state, { type: data.type, payload: data.payload, opId: data.opId }, { nowMs, rates: { cryp: 2, blue: 10 }, random: Math.random, bitc });
        server.state = applied.state;
        if (bitc) server.market = bitc.market;
        return { data: { state: strip(server.state), duplicate: applied.duplicate, serverNow: nowMs, bitcRate: rate() } };
      }
      if (name === 'heartbeat') {
        server.state = engine.applyHeartbeat(server.state, nowMs).state;
        return { data: { state: strip(server.state), serverNow: nowMs, bitcRate: rate() } };
      }
      throw new Error('unknown function ' + name);
    }
  };
  api.setServer(server.functions);
  api.applyServerState({ state: strip(server.state), bitcRate: rate() });
  return server;
}
const openAllExtra = (state) => {
  state.cash = 2_000_000;
  state.hasExtraField = true;
  state.extraUnlockedSlots = state.extraUnlockedSlots.map(() => true);
  return state;
};

test('Bitc stays hidden while the server sends no Bitc rate (Functions deployed before this page)', () => {
  const { api, elements } = createGame();
  api.setRenderNoop();
  api.renderShop();
  assert.equal(shopGroups(elements).length, 2, 'no Bitc group');
  assert.doesNotMatch(shopText(elements.get('shopList')), /Поле Bitc/);
  assert.equal(api.getBitcMarket().ready, false);
});

test('Bitc in the shop: locked until the second field is fully open and the third field is bought', async () => {
  const { api, elements } = createGame();
  const server = makeBitcServer(api, openAllExtra);
  assert.equal(api.getBitcMarket().ready, true);
  api.renderShop();
  const bitcGroup = () => shopGroups(elements)[2];
  assert.match(shopText(bitcGroup()), /Bitc/);
  assert.match(shopText(bitcGroup()), /Відкриються з полем Bitc/);
  const firstCardButton = () => shopTiles(bitcGroup())[0].children.at(-1);
  assert.equal(firstCardButton().disabled, true);

  await api.purchaseThirdField();
  assert.equal(server.state.hasThirdField, true);
  assert.equal(server.state.cash, 1_700_000);
  api.renderShop();
  assert.equal(firstCardButton().disabled, false, 'Bitc open');
  await api.purchaseGPU(api.GPU_TYPES.find((gpu) => gpu.id === 'bitc-1'));
  assert.equal(server.state.inventory[0].currency, 'bitc');
});

test('Bitc cards install only on the third field; the farm switches over three fields', async () => {
  const { api, elements } = createGame();
  const server = makeBitcServer(api, (state) => {
    openAllExtra(state);
    state.hasThirdField = true;
    state.inventory.push({ inventoryId: 'b1', id: 'bitc-2', name: 'Bitc II', icon: '▰', rate: 5 / 3600, currency: 'bitc', cost: 70000 });
    return state;
  });
  api.showFarmField(0);
  api.setTargetSlotIndex(0);
  await api.installInventoryGPU('b1');
  assert.equal(server.calls.filter((call) => call.name === 'gameAction').length, 0, 'refused in the browser');
  api.stepFarmField(1);
  api.stepFarmField(1);
  assert.equal(api.getActiveFarm(), 2);
  assert.match(elements.get('farmFieldLabel').textContent, /Поле Bitc/);
  assert.equal(elements.get('farmGrid').children.length, 8);
  assert.match(elements.get('farmGrid').children[0].title, /100/);
  await api.purchaseThirdCell(0);
  assert.equal(server.state.thirdUnlockedSlots[0], true);
  api.setTargetSlotIndex(0);
  await api.installInventoryGPU('b1');
  assert.equal(server.state.thirdSlots[0].id, 'bitc-2');
  assert.equal(server.market.rate, 5, 'the card is in D');
  assert.match(elements.get('farmGrid').children[0].className, /bitc-gpu-slot/);
  api.stepFarmField(1);
  assert.equal(api.getActiveFarm(), 2, 'no field after the third');
});

test('Bitc sale: at most 20 per sale; "all" asks the server for up to 20', async () => {
  const { api, elements } = createGame();
  const server = makeBitcServer(api, (state) => {
    openAllExtra(state);
    state.hasThirdField = true;
    state.bitc = 150;
    return state;
  });
  server.market.s = 150;
  api.setSellCurrency('bitc');
  assert.equal(elements.get('sellAllButton').hidden, true, 'no "sell up to 20" button for Bitc');
  elements.get('sellAmount').value = '120';
  api.updateSellPreview();
  assert.equal(elements.get('sellLimitNote').hidden, false);
  assert.equal(elements.get('sellLimitNote').textContent, 'За один раз можна продати не більше 20 Bitc.');
  assert.equal(elements.get('sellPreview').textContent, '—');
  await api.sellCurrency('bitc');
  assert.equal(server.calls.filter((call) => call.name === 'gameAction').length, 0, 'nothing sold, the amount is not cut to 20');
  elements.get('sellAmount').value = '10';
  api.updateSellPreview();
  assert.equal(elements.get('sellLimitNote').hidden, true, 'the note goes away at 20 or less');
  assert.match(elements.get('sellPreview').textContent, /^≈ /, 'the sum is an estimate: the rate falls during the sale');
  await api.sellCurrency('bitc', true);
  const sent = server.calls.find((call) => call.name === 'gameAction');
  assert.deepEqual([sent.data.type, sent.data.payload.currency, sent.data.payload.all], ['sellCurrency', 'bitc', true]);
  assert.equal(server.state.bitc, 130);
  assert.equal(server.market.n, 20);
  assert.ok(api.getState().cash > 20 * 600);
});

test('the Bitc rate comes with every heartbeat and feeds the Bitc stat', async () => {
  const { api, elements } = createGame();
  const server = makeBitcServer(api, (state) => state);
  server.market.s = 1e6; // everything held: the top of the curve
  api.advanceTime(60000);
  await api.sendHeartbeat();
  assert.ok(api.getBitcMarket().price > 1200);
  api.applyServerState({ state: api.getState(), bitcRate: api.getBitcMarket() });
  assert.match(elements.get('bitcPriceValue').textContent, /₴/);
});

test('the Bitc rate from initPlayer survives the start of the market/rates subscription (no wait for a heartbeat)', async () => {
  const { api } = createGame();
  const { database } = makeDatabase();
  api.setUID('test-user');
  api.applyServerState({ state: api.newState(), bitcRate: { price: 1031.4, at: api.gameNow() } });
  assert.equal(api.getBitcMarket().ready, true);
  // The login flow subscribes to market/rates right after initPlayer; that used to reset the Bitc rate.
  await api.startRatesSync(database, 'test-user');
  assert.equal(api.getBitcMarket().ready, true, 'Bitc stays shown');
  assert.equal(api.getBitcMarket().price, 1031.4);
});

test('the limit note never shows for CRYP and Blue, and their "sell all" button stays', () => {
  const { api, elements } = createGame();
  for (const currency of ['cryp', 'blue']) {
    api.setSellCurrency(currency);
    assert.equal(elements.get('sellAllButton').hidden, false);
    assert.match(elements.get('sellAllButton').textContent, /^Продати все /);
    elements.get('sellAmount').value = '5000';
    api.updateSellPreview();
    assert.equal(elements.get('sellLimitNote').hidden, true);
  }
});

test('Bitc on the market: read from market/bitc and decays with the server tau until the next write', async () => {
  const bitcMarket = require('../functions/lib/bitc-market.js');
  const { api, elements } = createGame();
  assert.equal(api.BITC_MARKET_TAU_MS, bitcMarket.CURVE.tauMs, 'same tau as the server');
  const now = api.gameNow();
  const { database, documents } = makeDatabase({ 'market/bitc': { n: 180, nAt: now, s: 2400, rate: 30 } });
  api.setUID('test-user');
  await api.startRatesSync(database, 'test-user');
  assert.equal(api.bitcMarketCount(now), 180);
  assert.equal(elements.get('bitcMarketCount').textContent, '180 Bitc');
  assert.ok(Math.abs(api.bitcMarketCount(now + bitcMarket.CURVE.tauMs) - 180 / Math.E) < 1e-9);
  // A sale on the server: the document changes and the count follows at once.
  await database.collection('market').doc('bitc').set({ ...documents['market/bitc'], n: 200, nAt: now });
  assert.equal(api.bitcMarketCount(now), 200);
  api.applyBitcMarketDoc({ n: 3.24, nAt: now });
  assert.match(elements.get('bitcMarketCount').textContent, /^3,2 Bitc$/);
  api.applyBitcMarketDoc({ n: 3.24, nAt: now, stock: 57 });
  assert.equal(api.bitcMarketCount(now + bitcMarket.CURVE.tauMs), 57, 'the coins on sale do not melt');
  api.applyBitcMarketDoc(null);
  assert.equal(elements.get('bitcMarketCount').textContent, '—');
});

test('mining is paid in portions: CRYP every 3 s, Blue every 10 s, Bitc every 15 s', () => {
  const { api } = createGame();
  api.setRenderNoop();
  const state = api.newState(0);
  state.slots[0] = { id: 'starter', name: 'GTX 1650', rate: 0.02, currency: 'cryp', cost: 250 };
  state.slots[1] = { id: 'blue-rtx4060', name: 'RTX 4060', rate: 0.015, currency: 'blue', cost: 2400 };
  state.hasThirdField = true;
  state.thirdSlots[0] = { id: 'bitc-1', name: 'RTX 5080', rate: 4 / 3600, currency: 'bitc', cost: 40000 };
  api.setState(state);
  const seen = [];
  for (let second = 1; second <= 30; second += 1) {
    api.addMining(1);
    const s = api.getState();
    seen.push([second, s.cryp, s.blue, s.bitc]);
  }
  const at = (second) => seen[second - 1];
  assert.equal(at(2)[1], 0, 'no CRYP before 3 s');
  assert.ok(Math.abs(at(3)[1] - 0.06) < 1e-9, 'CRYP portion at 3 s = 0.02 x 3');
  assert.ok(Math.abs(at(5)[1] - 0.06) < 1e-9, 'CRYP stays between portions');
  assert.equal(at(9)[2], 0, 'no Blue before 10 s');
  assert.ok(Math.abs(at(10)[2] - 0.15) < 1e-9, 'Blue portion at 10 s = 0.015 x 10');
  assert.equal(at(14)[3], 0, 'no Bitc before 15 s');
  assert.ok(Math.abs(at(15)[3] - 15 * 4 / 3600) < 1e-9, 'Bitc portion at 15 s');
  assert.ok(Math.abs(at(30)[1] - 0.6) < 1e-9 && Math.abs(at(30)[2] - 0.45) < 1e-9 && Math.abs(at(30)[3] - 30 * 4 / 3600) < 1e-9,
    'over 30 s the total equals the old per-second mining');
});
