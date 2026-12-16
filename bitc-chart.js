"use strict";

/*
 * Bitc chart on the Exchange page, separate from the CRYP/Blue chart: at about 1000 UAH Bitc would flatten CRYP and Blue
 * on a shared scale. Reads only the history the server writes (functions/lib/bitc-market.js, lib/bitc-store.js):
 *  - marketHistory/hb-<hour>: { start, bitc: { t<minute>: price } } — one point per minute (1-hour chart);
 *  - marketHistory/db-<day>:  { start, bitc: { t<5-minute slot>: price } } — one point per 5 minutes (24-hour chart).
 * The live point is the rate the server sends with every heartbeat (bitcRate).
 * Period (1 h / 24 h) and mode (₴ / %) are shared with the CRYP/Blue chart: both charts use the same
 * [data-chart-period] / [data-chart-mode] buttons, so switching on either chart switches both.
 */
(function (root, factory) {
  const scrub = typeof module === "object" && module.exports ? require("./chart-scrub.js") : root && root.CrypChartScrub;
  const api = factory(scrub);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CrypBitcChart = api;
})(typeof window !== "undefined" ? window : globalThis, function (scrub) {
  const COLLECTION = "marketHistory";
  const HOUR_MS = 3600000;
  const DAY_MS = 86400000;
  const KINDS = {
    fine: { prefix: "hb", bucketMs: HOUR_MS, stepMs: 60000 },
    coarse: { prefix: "db", bucketMs: DAY_MS, stepMs: 300000 }
  };
  const PERIODS = { "1h": { ms: HOUR_MS, kind: "fine" }, "24h": { ms: DAY_MS, kind: "coarse" } };
  const MAX_POINTS = 600;

  const bucketIndex = (kind, ms) => Math.floor(ms / KINDS[kind].bucketMs);
  const docId = (kind, index) => KINDS[kind].prefix + "-" + index;

  // Points of one history document: [{ t, v }].
  function parseDocument(kind, data) {
    if (!data || typeof data !== "object" || !data.bitc || typeof data.bitc !== "object") return [];
    const start = Number(data.start);
    if (!Number.isFinite(start)) return [];
    const points = [];
    Object.entries(data.bitc).forEach(([key, value]) => {
      const match = /^t(\d+)$/.exec(key);
      const price = Number(value);
      if (match && price > 0) points.push({ t: start + Number(match[1]) * KINDS[kind].stepMs, v: price });
    });
    return points.sort((a, b) => a.t - b.t);
  }

  // The points of the period, the live rate at the end; long series are thinned out.
  function buildSeries(map, live, periodKey, nowMs) {
    const period = PERIODS[periodKey] || PERIODS["1h"];
    const from = nowMs - period.ms;
    const points = [];
    map.forEach((value, time) => {
      if (time >= from && time <= nowMs) points.push({ t: time, v: value });
    });
    points.sort((a, b) => a.t - b.t);
    if (live && live.price > 0) {
      const last = points.length ? points[points.length - 1].t : -Infinity;
      points.push({ t: Math.max(nowMs, last + 1), v: live.price });
    }
    if (points.length <= MAX_POINTS) return points;
    const stride = Math.ceil(points.length / MAX_POINTS);
    const thinned = points.filter((_, index) => index % stride === 0);
    if (thinned[thinned.length - 1] !== points[points.length - 1]) thinned.push(points[points.length - 1]);
    return thinned;
  }

  function niceTicks(min, max, count) {
    const span = max - min;
    if (!(span > 0)) return [min];
    const rough = span / count;
    const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((value) => value >= rough) || 10 * magnitude;
    const ticks = [];
    for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) ticks.push(Number(value.toFixed(6)));
    return ticks;
  }

  const pad2 = (value) => String(value).padStart(2, "0");
  const formatTime = (ms) => { const date = new Date(ms); return pad2(date.getHours()) + ":" + pad2(date.getMinutes()); };
  const formatMoney = (value) => Number(value).toFixed(2).replace(".", ",") + " ₴";

  const formatPercent = (value, digits = 1) => {
    const rounded = Number(Number(value).toFixed(digits));
    return (rounded > 0 ? "+" : "") + rounded.toFixed(digits).replace(".", ",") + "%";
  };

  // Change from the first point of the period, in percent (the first point is 0%).
  function toPercent(points) {
    if (!points.length || !(points[0].v > 0)) return points.map((point) => ({ t: point.t, v: 0 }));
    const base = points[0].v;
    return points.map((point) => ({ t: point.t, v: (point.v - base) / base * 100 }));
  }

  // The last point at or before `time` (the line is drawn point to point; this is the value shown by the slider).
  function valueAt(points, time) {
    let best = null;
    for (const point of points) {
      if (point.t <= time) best = point;
      else break;
    }
    return best;
  }

  function changePercent(points) {
    if (points.length < 2 || !(points[0].v > 0)) return null;
    return (points[points.length - 1].v - points[0].v) / points[0].v * 100;
  }

  function create(options) {
    const doc = options.document;
    const getDb = options.getDb;
    const $ = (id) => doc.getElementById(id);
    const maps = { fine: new Map(), coarse: new Map() };
    let live = null;
    let period = "1h";
    let mode = "price";
    let visible = false;
    let subscribedKey = null;
    let unsubscribe = null;
    let generation = 0;
    let renderQueued = false;
    let readError = false;
    let hoverX = null;
    // One SVG stays in the page; each render replaces only its contents, so the slider's listeners survive redraws.
    const root = doc && typeof doc.createElementNS === "function" ? doc.createElementNS("http://www.w3.org/2000/svg", "svg") : null;
    let rootWidth = 320;
    if (scrub && doc && typeof doc.getElementById === "function") {
      scrub.attach(doc.getElementById("bitcChartCanvas"), {
        document: doc,
        width: () => rootWidth,
        onChange: (x) => { hoverX = x; scheduleRender(); }
      });
    }

    function ingest(kind, data) {
      parseDocument(kind, data).forEach((point) => maps[kind].set(point.t, point.v));
      const oldest = Date.now() - 3 * DAY_MS;
      maps[kind].forEach((_, time) => { if (time < oldest) maps[kind].delete(time); });
    }

    function clear() {
      generation += 1;
      if (unsubscribe) { try { unsubscribe(); } catch (error) { /* already closed */ } }
      unsubscribe = null;
      subscribedKey = null;
    }

    // One listener on the current bucket and one read of the previous one.
    function subscribe(nowMs) {
      const db = getDb && getDb();
      if (!db) return;
      const kind = PERIODS[period].kind;
      const bucket = bucketIndex(kind, nowMs);
      const key = kind + ":" + bucket;
      if (subscribedKey === key) return;
      clear();
      subscribedKey = key;
      const mine = generation;
      try {
        unsubscribe = db.collection(COLLECTION).doc(docId(kind, bucket)).onSnapshot((snapshot) => {
          if (mine !== generation || !visible) return;
          if (snapshot.exists) ingest(kind, snapshot.data());
          readError = false;
          scheduleRender();
        }, () => { readError = true; scheduleRender(); });
        const previous = db.collection(COLLECTION).doc(docId(kind, bucket - 1));
        if (typeof previous.get === "function") {
          previous.get().then((snapshot) => {
            if (mine !== generation || !visible) return;
            if (snapshot.exists) ingest(kind, snapshot.data());
            scheduleRender();
          }).catch(() => { readError = true; scheduleRender(); });
        }
      } catch (error) {
        readError = true;
      }
    }

    function scheduleRender() {
      if (!visible || renderQueued) return;
      renderQueued = true;
      setTimeout(() => { renderQueued = false; if (visible) render(); }, 0);
    }

    function svg(name, attrs = {}, text) {
      const node = doc.createElementNS("http://www.w3.org/2000/svg", name);
      Object.keys(attrs).forEach((key) => node.setAttribute(key, attrs[key]));
      if (text !== undefined) node.textContent = text;
      return node;
    }

    function render() {
      const canvas = $("bitcChartCanvas");
      if (!canvas || !root) return;
      const nowMs = Date.now();
      const points = buildSeries(maps[PERIODS[period].kind], live, period, nowMs);
      doc.querySelectorAll("[data-chart-period]").forEach((button) => {
        const active = button.dataset.chartPeriod === period;
        button.setAttribute("aria-pressed", active ? "true" : "false");
        button.classList.toggle("active", active);
      });
      doc.querySelectorAll("[data-chart-mode]").forEach((button) => {
        const active = button.dataset.chartMode === mode;
        button.setAttribute("aria-pressed", active ? "true" : "false");
        button.classList.toggle("active", active);
      });
      const percent = mode === "percent";
      const series = percent ? toPercent(points) : points;
      const rate = $("chartBitcRate");
      if (rate) rate.textContent = live ? formatMoney(live.price) : "—";
      const changeEl = $("chartBitcChange");
      if (changeEl) {
        const change = changePercent(points);
        changeEl.textContent = change === null ? "" : "за " + (period === "1h" ? "годину" : "добу") + ": " + (change > 0 ? "+" : "") + change.toFixed(1).replace(".", ",") + "%";
        changeEl.classList.toggle("chart-up", change !== null && change > 0);
        changeEl.classList.toggle("chart-down", change !== null && change < 0);
      }
      const status = $("bitcChartStatus");
      if (status) status.textContent = readError ? "Історія курсу Bitc недоступна — перевір підключення." : (points.length < 3 ? "Історія курсу Bitc накопичується." : "");

      const width = Math.max(260, Math.floor(canvas.clientWidth || 320));
      const height = width < 480 ? 200 : 240;
      const margin = { left: 52, right: 12, top: 14, bottom: 28 };
      const plotWidth = width - margin.left - margin.right;
      const plotHeight = height - margin.top - margin.bottom;
      let yMin = Infinity;
      let yMax = -Infinity;
      series.forEach((point) => { yMin = Math.min(yMin, point.v); yMax = Math.max(yMax, point.v); });
      if (!Number.isFinite(yMin)) { yMin = percent ? -1 : 600; yMax = percent ? 1 : 1400; }
      const minSpan = percent ? 0.5 : 10;
      if (yMax - yMin < minSpan) { const mid = (yMin + yMax) / 2; yMin = mid - minSpan / 2; yMax = mid + minSpan / 2; }
      const padding = (yMax - yMin) * 0.08;
      yMin -= padding;
      yMax += padding;
      const tMin = nowMs - PERIODS[period].ms;
      const x = (time) => margin.left + (time - tMin) / Math.max(1, nowMs - tMin) * plotWidth;
      const y = (value) => margin.top + (1 - (value - yMin) / (yMax - yMin)) * plotHeight;
      rootWidth = width;
      [["viewBox", "0 0 " + width + " " + height], ["width", "100%"], ["height", String(height)],
        ["role", "img"], ["aria-label", "Графік курсу Bitc"]].forEach(([key, value]) => root.setAttribute(key, value));
      const parts = [];
      niceTicks(yMin, yMax, 4).forEach((value) => {
        const zero = percent && Math.abs(value) < 1e-9;
        parts.push(svg("line", { x1: margin.left, x2: width - margin.right, y1: y(value), y2: y(value), class: zero ? "chart-grid chart-zero" : "chart-grid" }));
        const label = percent ? formatPercent(value, Math.abs(value) < 10 ? 1 : 0) : String(Math.round(value));
        parts.push(svg("text", { x: margin.left - 7, y: y(value) + 4, "text-anchor": "end", class: "chart-axis-label" }, label));
      });
      const step = period === "1h" ? 600000 : 3 * HOUR_MS;
      const offset = -new Date(tMin).getTimezoneOffset() * 60000;
      for (let time = Math.ceil((tMin + offset) / step) * step - offset; time <= nowMs; time += step) {
        const tx = x(time);
        if (tx < margin.left + 14 || tx > width - margin.right - 14) continue;
        parts.push(svg("text", { x: tx, y: height - 8, "text-anchor": "middle", class: "chart-axis-label" }, formatTime(time)));
      }
      parts.push(svg("text", { x: margin.left - 7, y: margin.top - 3, "text-anchor": "end", class: "chart-axis-unit" }, percent ? "%" : "₴"));
      if (series.length) {
        const path = series.map((point, index) => (index ? "L" : "M") + x(point.t).toFixed(1) + " " + y(point.v).toFixed(1)).join(" ");
        parts.push(svg("path", { d: path, class: "chart-line chart-line-bitc", fill: "none" }));
        const last = series[series.length - 1];
        parts.push(svg("circle", { cx: x(last.t), cy: y(last.v), r: 3.5, class: "chart-dot chart-dot-bitc" }));
      }
      let hoverTime = null;
      if (hoverX !== null) {
        const clampedX = Math.max(margin.left, Math.min(width - margin.right, hoverX));
        hoverTime = tMin + (clampedX - margin.left) / plotWidth * (nowMs - tMin);
        parts.push(svg("line", { x1: clampedX, x2: clampedX, y1: margin.top, y2: margin.top + plotHeight, class: "chart-cursor" }));
        const point = valueAt(series, hoverTime);
        if (point) parts.push(svg("circle", { cx: x(point.t), cy: y(point.v), r: 3, class: "chart-dot chart-dot-bitc" }));
      }
      root.replaceChildren(...parts);
      if (root.parentNode !== canvas) canvas.replaceChildren(root);

      const readout = $("bitcChartReadout");
      if (readout) {
        const point = hoverTime === null ? null : valueAt(series, hoverTime);
        const rawPoint = hoverTime === null ? null : valueAt(points, hoverTime);
        readout.textContent = hoverTime === null ? ""
          : formatTime(hoverTime) + (point
            ? " · Bitc " + (percent ? formatPercent(point.v, 2) + (rawPoint ? " (" + formatMoney(rawPoint.v) + ")" : "") : formatMoney(point.v))
            : "");
      }
    }

    function setVisible(value) {
      if (value === visible) return;
      visible = value;
      if (visible) {
        subscribe(Date.now());
        scheduleRender();
      } else {
        clear();
        hoverX = null;
      }
    }

    function setLiveRate(price, at) {
      if (!(Number(price) > 0)) return;
      live = { price: Number(price), at: Number(at) || Date.now() };
      // The live rate also becomes a point of the 1-hour series, so the line moves between history writes.
      maps.fine.set(Math.floor(live.at / 60000) * 60000, live.price);
      if (visible) subscribe(Date.now());
      scheduleRender();
    }

    function stop() {
      clear();
      visible = false;
      maps.fine.clear();
      maps.coarse.clear();
      live = null;
      readError = false;
    }

    if (doc && typeof doc.querySelectorAll === "function") {
      doc.querySelectorAll("[data-chart-period]").forEach((button) => {
        button.addEventListener("click", () => {
          period = PERIODS[button.dataset.chartPeriod] ? button.dataset.chartPeriod : "1h";
          hoverX = null;
          if (visible) subscribe(Date.now());
          scheduleRender();
        });
      });
      doc.querySelectorAll("[data-chart-mode]").forEach((button) => {
        button.addEventListener("click", () => {
          mode = button.dataset.chartMode === "percent" ? "percent" : "price";
          hoverX = null;
          scheduleRender();
        });
      });
    }

    return { setVisible, setLiveRate, stop, render: () => { if (visible) render(); }, _maps: maps };
  }

  return { COLLECTION, KINDS, PERIODS, bucketIndex, docId, parseDocument, buildSeries, niceTicks, toPercent, changePercent, valueAt, create };
});
