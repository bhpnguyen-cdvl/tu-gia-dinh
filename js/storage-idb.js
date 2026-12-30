/* IndexedDB storage adapter for Tủ Gia Đình (offline-first, stores images comfortably) */
(function (global) {
  const DB_NAME = 'tu_gia_dinh_db';
  const DB_VERSION = 1;
  const STORES = ['cabinets', 'catalog', 'batches', 'history', 'meta'];

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('cabinets')) {
          db.createObjectStore('cabinets', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('catalog')) {
          db.createObjectStore('catalog', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('batches')) {
          db.createObjectStore('batches', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('history')) {
          db.createObjectStore('history', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Không mở được bộ nhớ thiết bị.'));
    });
    return dbPromise;
  }

  function getAll(storeName) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, 'readonly');
          const req = tx.objectStore(storeName).getAll();
          req.onsuccess = () => resolve(req.result || []);
          req.onerror = () => reject(req.error);
        })
    );
  }

  function getMeta(key) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction('meta', 'readonly');
          const req = tx.objectStore('meta').get(key);
          req.onsuccess = () => resolve(req.result ? req.result.value : null);
          req.onerror = () => reject(req.error);
        })
    );
  }

  function setMeta(key, value) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction('meta', 'readwrite');
          tx.objectStore('meta').put({ key, value });
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
        })
    );
  }

  function replaceStore(storeName, records) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(storeName, 'readwrite');
          const store = tx.objectStore(storeName);
          store.clear();
          (records || []).forEach((item) => store.put(item));
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
        })
    );
  }

  function saveAll(state) {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(STORES, 'readwrite');

          const cabStore = tx.objectStore('cabinets');
          cabStore.clear();
          (state.cabinets || []).forEach((c) => cabStore.put(c));

          const catStore = tx.objectStore('catalog');
          catStore.clear();
          (state.catalog || []).forEach((c) => catStore.put(c));

          const batStore = tx.objectStore('batches');
          batStore.clear();
          (state.batches || []).forEach((b) => batStore.put(b));

          const histStore = tx.objectStore('history');
          histStore.clear();
          // Keep latest 300 history entries to keep device fast
          (state.history || []).slice(0, 300).forEach((h) => histStore.put(h));

          const metaStore = tx.objectStore('meta');
          metaStore.put({ key: 'settings', value: state.settings });

          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
        })
    );
  }

  async function loadAll() {
    const [cabinets, catalog, batches, history, settings] = await Promise.all([
      getAll('cabinets'),
      getAll('catalog'),
      getAll('batches'),
      getAll('history'),
      getMeta('settings')
    ]);

    return {
      cabinets: cabinets.sort((a, b) => (a.order || 0) - (b.order || 0)),
      catalog,
      batches,
      history: history.sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))),
      settings: settings
    };
  }

  function clearAll() {
    return openDb().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(STORES, 'readwrite');
          STORES.forEach((name) => tx.objectStore(name).clear());
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
        })
    );
  }

  global.LocalStorageAdapter = {
    loadAll,
    saveAll,
    getMeta,
    setMeta,
    replaceStore,
    clearAll
  };
})(window);
