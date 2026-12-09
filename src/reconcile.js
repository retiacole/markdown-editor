(() => {
  'use strict';

  // Draft-versus-disk reconciliation.
  //
  // The editor autosaves drafts (text, name, checkpoint, history) as JSON in
  // localStorage, but a FileSystemFileHandle cannot be serialised into JSON.
  // The handle and the exact file contents last read or written live together
  // in IndexedDB. A restored draft uses them to check its original before
  // trusting the guarded save path again.

  // Three-way comparison of the exact on-disk representations:
  //   checkpoint - what the editor last read from, or wrote to, the file
  //   draft      - what the restored draft currently holds
  //   disk       - what the file contains now (null when it could not be read)
  function compareDraftToDisk({ checkpoint, draft, disk }) {
    if (typeof disk !== 'string') return 'unreadable';
    if (disk === checkpoint) return draft === checkpoint ? 'unchanged' : 'clean';
    if (draft === checkpoint) return 'disk-moved';
    if (disk === draft) return 'converged';
    return 'conflict';
  }

  // What restore should do with one document, given whether a stored handle
  // was found, the permission state for it, and the comparison verdict.
  //   attach     - reattach the handle; the guarded save path is restored
  //   ask        - the file moved (with or without draft edits); ask the user
  //   pending    - a handle exists but may not be read yet; keep it for the
  //                save flow, which asks for permission on a user gesture
  //   unverified - nothing could be checked; the document stays marked
  function planReconciliation({ hasHandle, permission, verdict }) {
    if (!hasHandle) return 'unverified';
    if (permission !== 'granted') return 'pending';
    if (verdict === 'clean' || verdict === 'unchanged' || verdict === 'converged') return 'attach';
    if (verdict === 'disk-moved' || verdict === 'conflict') return 'ask';
    return 'unverified';
  }

  // Read permission is queried, never requested, during restore: requesting
  // needs a user gesture, and the existing save flow already requests it.
  async function queryHandlePermission(handle) {
    if (!handle || typeof handle.queryPermission !== 'function') return 'unsupported';
    try {
      return await handle.queryPermission({ mode: 'read' });
    } catch {
      return 'denied';
    }
  }

  // Every operation resolves even if IndexedDB is blocked or unavailable.
  function createHandleStore(idb) {
    const databaseName = 'tsuzuri-markdown-handles';
    const storeName = 'handles';
    const unavailable = {
      put: () => Promise.resolve(false),
      get: () => Promise.resolve(null),
      remove: () => Promise.resolve(false),
    };
    if (!idb || typeof idb.open !== 'function') return unavailable;

    let databasePromise = null;
    function open() {
      if (!databasePromise) {
        databasePromise = new Promise((resolve) => {
          let request;
          try {
            request = idb.open(databaseName, 1);
          } catch {
            resolve(null);
            return;
          }
          request.onupgradeneeded = () => {
            const db = request.result;
            if (db && !db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
          };
          request.onsuccess = () => resolve(request.result || null);
          request.onerror = () => resolve(null);
          request.onblocked = () => resolve(null);
        });
      }
      return databasePromise;
    }

    function run(mode, action) {
      return open().then((db) => new Promise((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const transaction = db.transaction(storeName, mode);
          const request = action(transaction.objectStore(storeName));
          transaction.oncomplete = () => resolve({ value: request.result });
          transaction.onabort = () => resolve(null);
        } catch {
          resolve(null);
        }
      }));
    }

    return {
      async put(key, file) {
        return (await run('readwrite', (store) => store.put(file, key))) !== null;
      },
      async get(key) {
        const outcome = await run('readonly', (store) => store.get(key));
        return outcome ? outcome.value ?? null : null;
      },
      async remove(key) {
        return (await run('readwrite', (store) => store.delete(key))) !== null;
      },
    };
  }

  let idb = null;
  try { idb = window.indexedDB; } catch { /* Storage may be restricted. */ }
  const handleStore = createHandleStore(idb);

  window.tsuzuriReconcile = {
    compareDraftToDisk,
    planReconciliation,
    queryHandlePermission,
    createHandleStore,
    handleStore,
  };
})();
