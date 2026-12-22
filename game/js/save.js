// Save storage that survives embedded play (itch.io runs the game in a third-party iframe where
// localStorage can be full, blocked or wiped). Every save goes to BOTH localStorage and IndexedDB,
// stamped with a time; load takes the newest valid copy of four (main + rolling previous, in each).
// Nothing here throws. status: 'ok' (localStorage works), 'backup-only' (only IndexedDB works),
// 'blocked' (neither), 'unknown' (before the first write).
const DB_STORE = 'saves';
const SAVE_VERSION = 2;

export const isSave = (o) => !!o && typeof o === 'object' && !!o.meta && typeof o.meta === 'object';
const stamp = (o) => Number(o?.savedAt) || Number(o?.meta?.lastSeen) || 0;
function parse(str) {
  if (typeof str !== 'string' || !str) return null;
  try { const o = JSON.parse(str); return isSave(o) ? o : null; } catch { return null; }
}

export class SaveStore {
  constructor({ key = 'deepwick.save', db = 'deepwick' } = {}) {
    this.key = key;
    this.prevKey = `${key}.prev`;
    this.dbName = db;
    this.db = null;
    this.ls = 'unknown';  // 'ok' | 'fail'
    this.idb = 'unknown'; // 'ok' | 'fail'
    this.status = 'unknown';
    this.lastSaved = 0;
    this.lastSource = '';
    this.onChange = null; // (status) => void, after each write settles
    this._ready = null;
  }

  // Opens IndexedDB (with a timeout: some private modes never answer). Safe to call many times.
  ready() {
    if (this._ready) return this._ready;
    this._ready = new Promise((resolve) => {
      let done = false, timer = 0;
      const finish = (db) => { if (done) return; done = true; clearTimeout(timer); this.db = db; this.idb = db ? 'ok' : 'fail'; resolve(db); };
      timer = setTimeout(() => finish(null), 2500);
      try {
        const req = globalThis.indexedDB?.open(this.dbName, 1);
        if (!req) { finish(null); return; }
        req.onupgradeneeded = () => { try { req.result.createObjectStore(DB_STORE); } catch { /* exists */ } };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => { try { db.close(); } catch { /* ignore */ } this.db = null; };
          finish(db);
        };
        req.onerror = () => finish(null);
        req.onblocked = () => finish(null);
      } catch { finish(null); }
    });
    // Ask the browser to keep our storage (best effort; ignored where unsupported).
    try { globalThis.navigator?.storage?.persist?.().catch(() => {}); } catch { /* ignore */ }
    return this._ready;
  }

  // ------------------------------------------------------------ localStorage
  _lsGet(k) { try { return globalThis.localStorage.getItem(k); } catch { return null; } }
  _lsSet(k, v) {
    try { globalThis.localStorage.setItem(k, v); return true; } catch { return false; }
  }
  _lsWrite(str) {
    const old = this._lsGet(this.key);
    let ok = this._lsSet(this.key, str);
    if (!ok) {
      // Quota: drop our own previous copy and try once more.
      try { globalThis.localStorage.removeItem(this.prevKey); } catch { /* ignore */ }
      ok = this._lsSet(this.key, str);
    } else if (old && old !== str && parse(old)) this._lsSet(this.prevKey, old);
    this.ls = ok ? 'ok' : 'fail';
    return ok;
  }

  // ------------------------------------------------------------ IndexedDB
  _idbRun(fn) {
    return this.ready().then((db) => new Promise((resolve) => {
      if (!db) { resolve(null); return; }
      try {
        const tx = db.transaction(DB_STORE, 'readwrite');
        const st = tx.objectStore(DB_STORE);
        let out = null;
        fn(st, (v) => { out = v; });
        tx.oncomplete = () => resolve(out ?? true);
        tx.onerror = () => resolve(null);
        tx.onabort = () => resolve(null);
      } catch { resolve(null); }
    }));
  }
  _idbWrite(str) {
    return this._idbRun((st) => {
      const g = st.get('main');
      g.onsuccess = () => {
        const old = g.result;
        if (old && old !== str && parse(old)) st.put(old, 'prev');
        st.put(str, 'main');
      };
    }).then((r) => { this.idb = r ? 'ok' : 'fail'; return !!r; });
  }
  _idbReadAll() {
    return this._idbRun((st, set) => {
      const a = st.get('main'), b = st.get('prev');
      const res = {};
      a.onsuccess = () => { res.main = a.result; set(res); };
      b.onsuccess = () => { res.prev = b.result; set(res); };
    }).then((r) => (r && typeof r === 'object' ? r : {}));
  }

  // ------------------------------------------------------------ API
  // Loads the newest valid save (or null). Remembers it as `latest`.
  async load() {
    const cands = [
      ['local', parse(this._lsGet(this.key))],
      ['local-prev', parse(this._lsGet(this.prevKey))],
    ];
    const idb = await this._idbReadAll().catch(() => ({}));
    cands.push(['idb', parse(idb.main)], ['idb-prev', parse(idb.prev)]);
    let best = null, src = '';
    for (const [s, o] of cands) if (o && (!best || stamp(o) > stamp(best))) { best = o; src = s; }
    this.lastSource = src;
    this.latest = best;
    return best;
  }

  // Writes a save (a plain object from Game.toJSON()) everywhere. Returns a promise of the status;
  // localStorage is written synchronously, so a save during pagehide still lands there.
  write(obj) {
    let str;
    try { str = JSON.stringify({ ...obj, savedAt: Date.now(), sv: SAVE_VERSION }); } catch { return Promise.resolve(this.status); }
    const lsOk = this._lsWrite(str);
    this.latest = JSON.parse(str);
    if (lsOk) { this.status = 'ok'; this.lastSaved = Date.now(); }
    return this._idbWrite(str).then((idbOk) => {
      this._setStatus(lsOk ? 'ok' : idbOk ? 'backup-only' : 'blocked', lsOk || idbOk);
      return this.status;
    }).catch(() => { this._setStatus(lsOk ? 'ok' : 'blocked', lsOk); return this.status; });
  }
  _setStatus(st, saved) {
    if (saved) this.lastSaved = Date.now();
    this.status = st;
    try { this.onChange?.(st, saved); } catch { /* ignore */ }
  }

  // Wipes every copy (reset). Resolves when IndexedDB is done.
  async clear() {
    this.latest = null;
    for (const k of [this.key, this.prevKey]) { try { globalThis.localStorage.removeItem(k); } catch { /* ignore */ } }
    await this._idbRun((st) => { st.delete('main'); st.delete('prev'); }).catch(() => null);
  }
}
