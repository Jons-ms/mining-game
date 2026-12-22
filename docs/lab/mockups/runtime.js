"use strict";
/*
 * Tiny runtime for the laboratory mockups in this folder. It is a design reference only and is NOT part of the game:
 * the game itself is plain JavaScript (see docs/lab/TECH.md).
 *
 * Template syntax: {{ path }} in text and attributes, <sc-if value="{{ x }}">, <sc-for list="{{ rows }}" as="r">,
 * <dc-import name="Other" prop="value">, ref="{{ fn }}", onClick="{{ fn }}". A mockup is a class with
 * renderVals() (returns the values the template reads), setState() and the usual mount / update / unmount hooks.
 */
class DCLogic {
  constructor(props) { this.props = props; this.queue = []; }
  setState(change) {
    this.queue.push(change);
    if (this.queue.length === 1) queueMicrotask(() => this.flush());
  }
  flush() {
    if (this.gone) return;
    const queue = this.queue;
    this.queue = [];
    for (const change of queue) this.state = { ...this.state, ...(typeof change === "function" ? change(this.state) : change) };
    this.mockRoot.update(this.renderVals());
    if (this.componentDidUpdate) this.componentDidUpdate();
  }
}

const Mock = (() => {
  const registry = {};
  const PATH = /\{\{\s*([^}]+?)\s*\}\}/g;
  const read = (path, ctx) => (path === "true" ? true : path === "false" ? false : path.split(".").reduce((value, key) => (value == null ? undefined : value[key]), ctx));
  const only = (text) => { const found = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(text.trim()); return found ? found[1] : null; };
  const fill = (text, ctx) => text.replace(PATH, (_, path) => { const value = read(path, ctx); return value == null || value === false ? "" : String(value); });
  const camel = (name) => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  const styleMap = (text) => Object.fromEntries(text.split(";").map((rule) => { const at = rule.indexOf(":"); return [rule.slice(0, at).trim(), rule.slice(at + 1).trim()]; }).filter(([key]) => key));

  // Every node of the template becomes { mount(parent, before, ctx, refs), update(ctx), remove() }.
  function block(nodes) {
    const parts = [...nodes].map(part).filter(Boolean);
    return {
      mount: (parent, before, ctx, refs) => parts.forEach((item) => item.mount(parent, before, ctx, refs)),
      update: (ctx) => parts.forEach((item) => item.update(ctx)),
      remove: () => parts.forEach((item) => item.remove())
    };
  }

  function part(node) {
    if (node.nodeType === 3) return textPart(node.nodeValue);
    if (node.nodeType !== 1) return null;
    const tag = node.localName;
    if (tag === "sc-if") return ifPart(node);
    if (tag === "sc-for") return forPart(node);
    if (tag === "dc-import") return importPart(node);
    return elementPart(node);
  }

  function textPart(text) {
    const live = text.includes("{{");
    let node;
    return {
      mount(parent, before, ctx) { node = document.createTextNode(live ? fill(text, ctx) : text); parent.insertBefore(node, before); },
      update(ctx) { if (live) { const next = fill(text, ctx); if (next !== node.nodeValue) node.nodeValue = next; } },
      remove() { node.remove(); }
    };
  }

  function elementPart(source) {
    const live = [...source.attributes].filter((attr) => attr.value.includes("{{"));
    const children = block(source.childNodes);
    let el, ref, handlers, styles, last;
    function apply(ctx) {
      for (const { name, value } of live) {
        const path = only(value);
        if (name === "ref") continue;
        if (name.startsWith("on")) { handlers[name] = read(path, ctx); continue; }
        if (name === "style") {
          const next = styleMap(fill(value, ctx));
          for (const key of Object.keys(next)) if (next[key] !== styles[key]) el.style.setProperty(key, next[key]);
          styles = next;
          continue;
        }
        const next = fill(value, ctx) || (path && read(path, ctx) === false ? "false" : "");
        if (last[name] === next) continue;
        last[name] = next;
        if (name === "value" && "value" in el) el.value = next; else el.setAttribute(name, next);
      }
    }
    return {
      mount(parent, before, ctx, refs) {
        el = source.cloneNode(false);
        handlers = {}; styles = {}; last = {};
        for (const { name, value } of live) {
          el.removeAttribute(name);
          if (name.startsWith("on")) el.addEventListener(name.slice(2), (event) => { if (handlers[name]) handlers[name](event); });
          if (name === "ref") { ref = read(only(value), ctx); refs.push(() => ref && ref(el)); }
        }
        apply(ctx);
        children.mount(el, null, ctx, refs);
        parent.insertBefore(el, before);
      },
      update(ctx) { apply(ctx); children.update(ctx); },
      remove() { children.remove(); if (ref) ref(null); el.remove(); }
    };
  }

  function ifPart(source) {
    const path = only(source.getAttribute("value"));
    let anchor, body, parent;
    const show = (ctx, refs) => { body = block(source.childNodes); body.mount(parent, anchor, ctx, refs); };
    return {
      mount(target, before, ctx, refs) { parent = target; anchor = document.createComment(""); parent.insertBefore(anchor, before); body = null; if (read(path, ctx)) show(ctx, refs); },
      update(ctx) {
        if (!read(path, ctx)) { if (body) { body.remove(); body = null; } return; }
        if (body) return body.update(ctx);
        const refs = []; show(ctx, refs); refs.forEach((call) => call());
      },
      remove() { if (body) body.remove(); anchor.remove(); }
    };
  }

  function forPart(source) {
    const path = only(source.getAttribute("list"));
    const name = source.getAttribute("as");
    let anchor, parent, rows;
    const scope = (ctx, item) => { const inner = Object.create(ctx); inner[name] = item; return inner; };
    function sync(ctx, refs) {
      const list = read(path, ctx) || [];
      while (rows.length > list.length) rows.pop().remove();
      rows.forEach((row, index) => row.update(scope(ctx, list[index])));
      for (let index = rows.length; index < list.length; index += 1) { const row = block(source.childNodes); row.mount(parent, anchor, scope(ctx, list[index]), refs); rows.push(row); }
    }
    return {
      mount(target, before, ctx, refs) { parent = target; rows = []; anchor = document.createComment(""); parent.insertBefore(anchor, before); sync(ctx, refs); },
      update(ctx) { const refs = []; sync(ctx, refs); refs.forEach((call) => call()); },
      remove() { rows.forEach((row) => row.remove()); anchor.remove(); }
    };
  }

  function importPart(source) {
    const attrs = [...source.attributes].filter((attr) => attr.name !== "name" && !attr.name.startsWith("hint-"));
    const propsOf = (ctx) => Object.fromEntries(attrs.map(({ name, value }) => [camel(name), only(value) ? read(only(value), ctx) : value]));
    let child, host;
    return {
      mount(parent, before, ctx, refs) { host = document.createElement("div"); host.style.display = "contents"; parent.insertBefore(host, before); refs.push(() => { child = open(source.getAttribute("name"), host, propsOf(ctx)); }); },
      update(ctx) { if (child) { child.props = propsOf(ctx); child.mockRoot.update(child.renderVals()); } },
      remove() { if (child) child.close(); host.remove(); }
    };
  }

  function open(name, host, props) {
    const item = new registry[name](props);
    item.mockRoot = block(document.getElementById("tpl-" + name).content.childNodes);
    const refs = [];
    item.mockRoot.mount(host, null, item.renderVals(), refs);
    refs.forEach((call) => call());
    if (item.componentDidMount) item.componentDidMount();
    item.close = () => { item.gone = true; if (item.componentWillUnmount) item.componentWillUnmount(); item.mockRoot.remove(); };
    return item;
  }

  return { register: (name, type) => { registry[name] = type; }, open };
})();
