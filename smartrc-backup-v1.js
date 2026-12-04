/* Private, device-local SmartRc rollback snapshots. No network or horse DB access. */
(() => {
  'use strict';
  const DB = 'my-keiba-smartrc-backup-v1';
  const STORE = 'snapshots';
  const LEGACY = 'my-keiba-smartrc-before-sync-v1';
  let snapshots = [];
  let generation = 0;
  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onerror = () => reject(request.error);
      request.onblocked = () => { blocked = true; reject(Error('別の画面がバックアップを使用中です')); };
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) db.close();
        else resolve(db);
      };
    });
  }
  function parse(raw) {
    try {
      const data = JSON.parse(raw);
      return Array.isArray(data?.races) ? data : null;
    } catch { return null; }
  }
  function update(values) {
    snapshots = values.map(parse).filter(Boolean);
    window.dispatchEvent(new Event('mykeiba:smartrc-backup-ready'));
  }
  async function read() {
    const initial = generation;
    const db = await open();
    try {
      const values = await new Promise((resolve,reject) => {
        const tx = db.transaction(STORE, 'readonly');
        const store = tx.objectStore(STORE);
        const latest = store.get('latest'), legacy = store.get('legacy');
        tx.oncomplete = () => resolve([latest.result?.raw, legacy.result?.raw]);
        tx.onabort = () => reject(tx.error || Error('バックアップを読み取れませんでした'));
      });
      if (initial === generation) update(values);
    } finally { db.close(); }
  }
  async function save(before) {
    const legacy = localStorage.getItem(LEGACY);
    const db = await open();
    try {
      const archived = await new Promise((resolve,reject) => {
        const tx = db.transaction(STORE, 'readwrite', {durability:'strict'});
        const store = tx.objectStore(STORE);
        const old = store.get('legacy');
        const record = raw => ({raw, savedAt:new Date().toISOString()});
        let archived;
        tx.oncomplete = () => resolve(archived);
        tx.onabort = () => reject(tx.error || Error('バックアップ保存が中断されました'));
        // Keep the previously exported format as-is; migrate it in the same transaction.
        old.onsuccess = () => {
          archived = legacy ?? old.result?.raw;
          if (legacy != null) store.put(record(legacy), 'legacy');
          store.put(record(before), 'latest');
        };
      });
      generation++;
      // Only free the duplicate after IndexedDB commits, and never remove a newer copy.
      if (legacy != null && localStorage.getItem(LEGACY) === legacy) localStorage.removeItem(LEGACY);
      update([before, archived]);
    } finally { db.close(); }
  }
  window.MyKeibaSmartrcBackup = {save, getSnapshots: () => snapshots};
  read().catch(error => console.warn('SmartRc backup read',error));
})();
