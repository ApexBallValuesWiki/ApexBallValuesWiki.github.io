/**
 * IndexedDB L2 persistent cache for large live bundles (14MB+).
 * Eliminates localStorage 5MB quota failures on returning visits while keeping
 * version-safe fallback behavior cleanly synchronized with DataContext.
 */

const DB_NAME = 'apex-cache-db-v1';
const STORE_NAME = 'bundles';
const BUNDLE_KEY = 'latest-overrides-bundle';

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbGetBundle() {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(BUNDLE_KEY);
      req.onsuccess = () => {
        const val = req.result;
        if (!val || typeof val !== 'object') return resolve(null);
        if ('bundle' in val) return resolve(val);
        return resolve({ bundle: val, version: null, savedAt: null });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbPutBundle(bundle, version = null) {
  if (!bundle || typeof bundle !== 'object') return false;
  const db = await openDb();
  if (!db) return false;
  const record = {
    bundle,
    version: typeof version === 'number' ? version : null,
    savedAt: Date.now(),
  };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record, BUNDLE_KEY);
      req.onsuccess = () => resolve(true);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export const readCachedBundleIDB = idbGetBundle;
export const writeCachedBundleIDB = idbPutBundle;
