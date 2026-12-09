// Tests for src/reconcile.js: the three-way draft/disk verdict, the restore
// plan derived from it, and the IndexedDB handle store (against a fake
// IndexedDB, plus the degraded no-IndexedDB store).
// Run with: node --test tests/*.test.mjs  (Node only, no dependencies)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function loadReconcile(extraGlobals = {}) {
  const sandbox = { console, ...extraGlobals };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const source = readFileSync(new URL("../src/reconcile.js", import.meta.url), "utf8");
  vm.runInContext(source, sandbox, { filename: "reconcile.js" });
  return sandbox.tsuzuriReconcile;
}

const reconcile = loadReconcile();
const { compareDraftToDisk, planReconciliation } = reconcile;

// --- compareDraftToDisk -------------------------------------------------

test("verdict: nothing moved anywhere", () => {
  assert.equal(compareDraftToDisk({ checkpoint: "a", draft: "a", disk: "a" }), "unchanged");
});

test("verdict: only the draft moved (normal unsaved edits)", () => {
  assert.equal(compareDraftToDisk({ checkpoint: "a", draft: "b", disk: "a" }), "clean");
});

test("verdict: only the file moved on disk", () => {
  assert.equal(compareDraftToDisk({ checkpoint: "a", draft: "a", disk: "b" }), "disk-moved");
});

test("verdict: both moved to different contents (real conflict)", () => {
  assert.equal(compareDraftToDisk({ checkpoint: "a", draft: "b", disk: "c" }), "conflict");
});

test("verdict: both moved to the same contents (converged)", () => {
  assert.equal(compareDraftToDisk({ checkpoint: "a", draft: "b", disk: "b" }), "converged");
});

test("verdict: unreadable disk is its own verdict, never a guess", () => {
  assert.equal(compareDraftToDisk({ checkpoint: "a", draft: "a", disk: null }), "unreadable");
  assert.equal(compareDraftToDisk({ checkpoint: "a", draft: "b", disk: undefined }), "unreadable");
});

test("verdict: empty-file edges", () => {
  assert.equal(compareDraftToDisk({ checkpoint: "", draft: "", disk: "" }), "unchanged");
  assert.equal(compareDraftToDisk({ checkpoint: "", draft: "x", disk: "" }), "clean");
  assert.equal(compareDraftToDisk({ checkpoint: "x", draft: "x", disk: "" }), "disk-moved");
  assert.equal(compareDraftToDisk({ checkpoint: "", draft: "", disk: "x" }), "disk-moved");
  assert.equal(compareDraftToDisk({ checkpoint: "x", draft: "", disk: "" }), "converged");
  assert.equal(compareDraftToDisk({ checkpoint: "x", draft: "", disk: "y" }), "conflict");
});

// --- planReconciliation ---------------------------------------------------

test("plan: no stored handle means nothing can be checked", () => {
  assert.equal(planReconciliation({ hasHandle: false, permission: "granted", verdict: "clean" }), "unverified");
});

test("plan: without read permission the handle waits for the save flow", () => {
  for (const permission of ["prompt", "denied", "unsupported"]) {
    assert.equal(planReconciliation({ hasHandle: true, permission, verdict: "clean" }), "pending");
  }
});

test("plan: clean, unchanged and converged restore the guarded save path", () => {
  for (const verdict of ["clean", "unchanged", "converged"]) {
    assert.equal(planReconciliation({ hasHandle: true, permission: "granted", verdict }), "attach");
  }
});

test("plan: a moved file always asks, with or without draft edits", () => {
  assert.equal(planReconciliation({ hasHandle: true, permission: "granted", verdict: "disk-moved" }), "ask");
  assert.equal(planReconciliation({ hasHandle: true, permission: "granted", verdict: "conflict" }), "ask");
});

test("plan: an unreadable file stays unverified even with permission", () => {
  assert.equal(planReconciliation({ hasHandle: true, permission: "granted", verdict: "unreadable" }), "unverified");
});

// --- queryHandlePermission -------------------------------------------------

test("permission: delegates to queryPermission and never throws", async () => {
  const granted = { queryPermission: async () => "granted" };
  assert.equal(await reconcile.queryHandlePermission(granted), "granted");
  const broken = { queryPermission: async () => { throw new Error("nope"); } };
  assert.equal(await reconcile.queryHandlePermission(broken), "denied");
  assert.equal(await reconcile.queryHandlePermission({}), "unsupported");
  assert.equal(await reconcile.queryHandlePermission(null), "unsupported");
});

// --- handle store against a fake IndexedDB ---------------------------------

// Minimal IndexedDB surface used by createHandleStore: open with an upgrade
// callback, transactions, and put/get/delete requests.
function createFakeIndexedDB() {
  const stores = new Map();
  const db = {
    objectStoreNames: { contains: (name) => stores.has(name) },
    createObjectStore(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      return {};
    },
    transaction(name) {
      const map = stores.get(name);
      const transaction = {
        objectStore: () => ({
          put: (value, key) => request(() => { map.set(key, value); return key; }),
          get: (key) => request(() => map.get(key)),
          delete: (key) => request(() => { map.delete(key); return undefined; }),
        }),
      };
      function request(action) {
        const result = {};
        queueMicrotask(() => {
          result.result = action();
          transaction.oncomplete();
        });
        return result;
      }
      return transaction;
    },
  };
  return {
    open() {
      const req = { result: db, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      queueMicrotask(() => {
        if (req.onupgradeneeded) req.onupgradeneeded();
        queueMicrotask(() => { if (req.onsuccess) req.onsuccess(); });
      });
      return req;
    },
  };
}

test("store: round-trips a handle and the exact original file contents together", async () => {
  const store = reconcile.createHandleStore(createFakeIndexedDB());
  const file = { handle: { kind: "file", name: "notes.md" }, expected: "\uFEFFa\r\nb\nc\r" };
  assert.equal(await store.put("draft-a", file), true);
  assert.deepEqual(await store.get("draft-a"), file);
});

test("store: a missing key reads as null", async () => {
  const store = reconcile.createHandleStore(createFakeIndexedDB());
  assert.equal(await store.get("404"), null);
});

test("store: removing an association with one draft keeps the association with another", async () => {
  const store = reconcile.createHandleStore(createFakeIndexedDB());
  const otherFile = { handle: { name: "b.md" }, expected: "hello" };
  await store.put("draft-a", { handle: { name: "a.md" }, expected: "world" });
  await store.put("draft-b", otherFile);
  assert.equal(await store.remove("draft-a"), true);
  assert.equal(await store.get("draft-a"), null);
  assert.deepEqual(await store.get("draft-b"), otherFile);
});

test("store: no IndexedDB at all degrades to safe no-ops", async () => {
  const store = reconcile.createHandleStore(null);
  assert.equal(await store.put("1", {}), false);
  assert.equal(await store.get("1"), null);
  assert.equal(await store.remove("1"), false);
});

test("store: an IndexedDB that fails to open degrades the same way", async () => {
  const failing = {
    open() {
      const req = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      queueMicrotask(() => { if (req.onerror) req.onerror(); });
      return req;
    },
  };
  const store = reconcile.createHandleStore(failing);
  assert.equal(await store.put("1", {}), false);
  assert.equal(await store.get("1"), null);
});
