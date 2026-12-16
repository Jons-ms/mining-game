"use strict";

/*
 * Rate slider for the Exchange charts (CRYP/Blue and Bitc): move the mouse over a chart, or drag a finger
 * along it, to read the exact rate at that moment.
 *
 * The listeners sit on the chart canvas (the element that stays in the page), not on the SVG, which is
 * redrawn on every move. Touch is read from touch events: the charts sit in a horizontal carousel, and a
 * sideways drag over the plot must move the slider, not scroll the carousel (once the finger has moved
 * 6 px sideways, touchmove is cancelled for the rest of the drag). An up-or-down drag still scrolls the page.
 * After the finger lifts, the value stays shown until the next touch outside the chart.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CrypChartScrub = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  const DECIDE_PX = 6;

  // Position on the plot in SVG units (the viewBox is `width` wide and stretched to the element's width).
  function toSvgX(target, clientX, width) {
    const rect = target.getBoundingClientRect ? target.getBoundingClientRect() : { left: 0, width };
    return (clientX - rect.left) * (width / (rect.width || width));
  }

  // options.width(): current viewBox width; options.onChange(x | null): new slider position.
  function attach(target, options) {
    if (!target || typeof target.addEventListener !== "function") return () => {};
    const doc = options.document;
    const set = (clientX) => options.onChange(toSvgX(target, clientX, options.width()));
    const clear = () => options.onChange(null);
    let touch = null; // { x, y, mode: "pending" | "scrub" | "scroll" }

    const listeners = [];
    const on = (node, type, fn, opts) => {
      node.addEventListener(type, fn, opts);
      listeners.push(() => node.removeEventListener && node.removeEventListener(type, fn, opts));
    };

    // Mouse and pen: the slider follows the pointer and goes away when it leaves the chart.
    const isTouch = (event) => event.pointerType === "touch";
    on(target, "pointermove", (event) => { if (!isTouch(event)) set(event.clientX); });
    on(target, "pointerdown", (event) => { if (!isTouch(event)) set(event.clientX); });
    on(target, "pointerleave", (event) => { if (!isTouch(event)) clear(); });

    // Finger: a touch shows the value right away; a sideways drag moves the slider.
    on(target, "touchstart", (event) => {
      if (event.touches.length !== 1) { touch = null; return; }
      const point = event.touches[0];
      touch = { x: point.clientX, y: point.clientY, mode: "pending" };
      set(point.clientX);
    }, { passive: true });
    on(target, "touchmove", (event) => {
      if (!touch || event.touches.length !== 1) return;
      const point = event.touches[0];
      const dx = Math.abs(point.clientX - touch.x);
      const dy = Math.abs(point.clientY - touch.y);
      if (touch.mode === "pending") {
        if (dy > dx && dy >= DECIDE_PX) { touch.mode = "scroll"; clear(); return; }
        if (dx >= DECIDE_PX) touch.mode = "scrub";
        // Undecided: leave the move alone, so an up-or-down drag can still start scrolling the page.
        else { set(point.clientX); return; }
      }
      if (touch.mode === "scroll") return;
      if (event.cancelable) event.preventDefault(); // keep the carousel (and the page) still while scrubbing
      set(point.clientX);
    }, { passive: false });
    on(target, "touchend", () => { touch = null; });
    on(target, "touchcancel", () => { touch = null; clear(); });

    // A touch anywhere else on the page hides the value left after the finger lifted.
    if (doc && typeof doc.addEventListener === "function") {
      on(doc, "touchstart", (event) => {
        if (!event.target || typeof target.contains !== "function" || !target.contains(event.target)) clear();
      }, { passive: true });
    }

    return () => listeners.splice(0).forEach((off) => off());
  }

  return { attach, toSvgX };
});
