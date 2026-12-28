"use strict";
/*
 * In-memory stand-ins for Firestore and the Firebase SDK, for the tests of the real handlers in functions/index.js
 * (handlers.test.js, lab-handlers.test.js). No SDK, network or credentials are needed.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..", "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const clone = (value) => JSON.parse(JSON.stringify(value));

// ---- in-memory stand-ins for Firestore and the Firebase SDK ----
// The composite indexes the project declares: a query with orderBy must match one exactly (equality fields, then the order).
const INDEXES = JSON.parse(read("firestore.indexes.json")).indexes;
function requireIndex(collection, filters, order) {
  const want = [...filters.map(([field]) => field + ":ASCENDING"), order[0] + ":" + (order[1] === "desc" ? "DESCENDING" : "ASCENDING")].join(",");
  const found = INDEXES.some((index) => index.collectionGroup === collection
    && index.fields.map((field) => field.fieldPath + ":" + field.order).join(",") === want);
  if (!found) {
    const error = new Error("FAILED_PRECONDITION: The query requires an index.");
    error.code = 9;
    throw error;
  }
}
function makeFirestore() {
  const docs = new Map();
  const snapshot = (docPath) => ({
    exists: docs.has(docPath),
    id: docPath.slice(docPath.lastIndexOf("/") + 1),
    data: () => clone(docs.get(docPath))
  });
  // Like Firestore: set with { merge: true } merges nested maps field by field, but an empty map replaces the stored one.
  const isMap = (value) => value && typeof value === "object" && !Array.isArray(value) && !(value instanceof Date);
  const deepMerge = (target, source) => {
    const result = { ...target };
    for (const [key, value] of Object.entries(source)) {
      result[key] = isMap(value) && isMap(result[key]) && Object.keys(value).length ? deepMerge(result[key], value) : value;
    }
    return result;
  };
  // Like Firestore: a value that is undefined and an array right inside an array are refused.
  const checkValue = (value, where) => {
    if (value === undefined) throw new Error(`Value for argument "data" is not a valid Firestore document. Cannot use "undefined" as a Firestore value (${where}).`);
    if (Array.isArray(value)) value.forEach((item, index) => { if (Array.isArray(item)) throw new Error(`Nested arrays are not supported (${where}).`); checkValue(item, `${where}[${index}]`); });
    else if (isMap(value)) Object.entries(value).forEach(([key, item]) => checkValue(item, `${where}.${key}`));
  };
  // Like Firestore: FieldValue.increment(n) adds to what is stored (a missing field counts as 0). The treasury of the
  // game (lib/treasury-store.js) is written only this way.
  const solve = (value, old) => {
    if (isMap(value) && typeof value.__increment === "number") return (Number(old) || 0) + value.__increment;
    if (!isMap(value)) return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, solve(item, isMap(old) ? old[key] : undefined)]));
  };
  const writeCount = { value: 0 };
  const queryReads = { value: 0 };
  const apply = (writes) => {
    for (const { docPath, data: sent, merge, remove } of writes) {
      writeCount.value += 1;
      if (remove) { docs.delete(docPath); continue; }
      const data = solve(sent, docs.get(docPath));
      checkValue(data, docPath);
      docs.set(docPath, merge ? deepMerge(docs.get(docPath) || {}, clone(data)) : clone(data));
    }
  };
  // The documents of a collection itself, without the ones in the subcollections of its documents.
  const keysIn = (name) => [...docs.keys()].filter((key) => key.startsWith(name + "/") && !key.slice(name.length + 1).includes("/"));
  const ref = (docPath) => ({
    path: docPath,
    collection: (name) => collection(`${docPath}/${name}`),
    get: async () => snapshot(docPath),
    set: async (data, options) => apply([{ docPath, data, merge: Boolean(options && options.merge) }])
  });
  const collection = (name) => ({
      doc: (id) => ref(`${name}/${id}`),
      // A whole collection (the Podium reads bankDeposits this way).
      get: async () => {
        const list = keysIn(name).map(snapshot);
        queryReads.value += list.length;
        return { docs: list, size: list.length };
      },
      // A query: where(...).where(...).orderBy(field, "desc").limit(n).get(). Without an index in
      // firestore.indexes.json, a query that combines where with orderBy fails like the real Firestore.
      where: function where(field, operator, value) {
        const query = (filters, order, max) => ({
          where: (f, op, v) => query([...filters, [f, op, v]], order, max),
          orderBy: (f, direction) => query(filters, [f, direction || "asc"], max),
          limit: (n) => query(filters, order, n),
          get: async () => {
            if (order) requireIndex(name, filters, order);
            const match = (data) => filters.every(([f, op, v]) => {
              assert.ok(op === "==" || op === ">=", op);
              return op === "==" ? data[f] === v : data[f] >= v;
            });
            let keys = keysIn(name).filter((key) => match(docs.get(key)));
            if (order) keys.sort((a, b) => (docs.get(a)[order[0]] - docs.get(b)[order[0]]) * (order[1] === "desc" ? -1 : 1));
            if (max !== undefined) keys = keys.slice(0, max);
            queryReads.value += keys.length;
            const list = keys.map(snapshot);
            return { docs: list, size: list.length };
          }
        });
        return query([[field, operator, value]], null, undefined);
      }
  });
  return {
    docs,
    collection,
    batch: () => {
      const writes = [];
      return {
        set: (target, data, options) => writes.push({ docPath: target.path, data, merge: Boolean(options && options.merge) }),
        delete: (target) => writes.push({ docPath: target.path, remove: true }),
        commit: async () => apply(writes)
      };
    },
    writeCount,
    queryReads,
    runTransaction: async (callback) => {
      const writes = [];
      const transaction = {
        // A document, or a query (like the real Firestore, a transaction may read a query too).
        // Like the real one, it refuses a read after the first write.
        get: async (target) => {
          assert.equal(writes.length, 0, "Firestore transactions require all reads to be executed before all writes");
          return target.path ? snapshot(target.path) : target.get();
        },
        set: (target, data, options) => writes.push({ docPath: target.path, data, merge: Boolean(options && options.merge) }),
        delete: (target) => writes.push({ docPath: target.path, remove: true })
      };
      const result = await callback(transaction);
      apply(writes);
      return result;
    },
    put: (docPath, data) => docs.set(docPath, clone(data)),
    read: (docPath) => (docs.has(docPath) ? clone(docs.get(docPath)) : undefined)
  };
}

function loadFunctions(db, preexistingApps = []) {
  const calls = { initializeApp: 0, globalOptions: null };
  // Like the real Admin SDK: apps have names, and getFirestore() needs the DEFAULT app.
  const apps = preexistingApps.map((name) => ({ name }));
  class HttpsError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }
  const mark = (fn) => Object.assign(fn, { __endpoint: { platform: "gcfv2" } });
  const stubs = {
    "firebase-functions/v2/https": { HttpsError, onCall: (handler) => mark((request) => handler(request)) },
    "firebase-functions/v2/scheduler": { onSchedule: (options, handler) => Object.assign(mark(() => handler({})), { __options: options }) },
    "firebase-functions/v2": { setGlobalOptions: (options) => { calls.globalOptions = options; } },
    "firebase-admin/app": {
      getApps: () => apps.slice(),
      initializeApp: () => {
        if (apps.some((app) => app.name === "[DEFAULT]")) throw Object.assign(new Error("duplicate app"), { code: "app/duplicate-app" });
        calls.initializeApp += 1;
        apps.push({ name: "[DEFAULT]" });
      }
    },
    "firebase-admin/firestore": {
      getFirestore: () => {
        if (!apps.some((app) => app.name === "[DEFAULT]")) throw Object.assign(new Error("The default Firebase app does not exist."), { code: "app/no-app" });
        return db;
      },
      FieldValue: fieldValue()
    }
  };
  const originalLoad = Module._load;
  Module._load = function patched(request, ...rest) {
    return Object.prototype.hasOwnProperty.call(stubs, request) ? stubs[request] : originalLoad.call(this, request, ...rest);
  };
  const entry = require.resolve("../../index.js");
  delete require.cache[entry];
  try {
    return { exports: require(entry), calls };
  } finally {
    Module._load = originalLoad;
    delete require.cache[entry];
  }
}

// deleteAccount loads firebase-admin/auth when it runs: runs `work` with a stand-in and returns the deleted uids.
async function withAuth(work) {
  const deleted = [];
  const originalLoad = Module._load;
  Module._load = function patched(request, ...rest) {
    if (request === "firebase-admin/auth") return { getAuth: () => ({
      deleteUser: async (uid) => { deleted.push(uid); },
      // A stand-in for createCustomToken (admin impersonation): a token that simply names the uid, and the claims.
      createCustomToken: async (uid, claims) => `token:${uid}:${JSON.stringify(claims || {})}`
    }) };
    return originalLoad.call(this, request, ...rest);
  };
  try {
    await work();
  } finally {
    Module._load = originalLoad;
  }
  return deleted;
}

// The FieldValue of the Admin SDK, as far as the game uses it.
const fieldValue = () => ({ serverTimestamp: () => ({ __serverTimestamp: true }), increment: (amount) => ({ __increment: amount }) });

module.exports = { makeFirestore, loadFunctions, withAuth, fieldValue, INDEXES };
