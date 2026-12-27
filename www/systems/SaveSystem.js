// Save system IndexedDB: simpan/muat dengan backup & validasi.
window.SunnySave = (function () {
  const DB_NAME = "sunny-shore-db", STORE = "saves";
  function open() {
    return new Promise(function (resolve, reject) {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
        t.oncomplete = function () { db.close(); };
      });
    });
  }
  function get(key) { return tx("readonly", function (s) { return s.get(key); }); }
  function put(key, val) { return tx("readwrite", function (s) { return s.put(val, key); }); }
  function del(key) { return tx("readwrite", function (s) { return s.delete(key); }); }
  return {
    // Simpan dengan backup: data lama disalin ke "backup" dulu,
    // kalau gagal di tengah, save lama tidak hilang.
    save: function (data) {
      return get("main").then(function (old) {
        const steps = old ? put("backup", old) : Promise.resolve();
        return steps.then(function () { return put("main", data); });
      }).catch(function () {
        // Cadangan localStorage kalau IndexedDB bermasalah
        try { localStorage.setItem("sunny-shore-savegame", JSON.stringify(data)); } catch (e) {}
      });
    },
    load: function () {
      return get("main").then(function (data) {
        if (data && data.version) return data;
        return get("backup");
      }).catch(function () {
        try { return JSON.parse(localStorage.getItem("sunny-shore-savegame") || "null"); }
        catch (e) { return null; }
      });
    },
    reset: function () {
      return Promise.all([del("main"), del("backup")]).catch(function () {}).then(function () {
        try { localStorage.removeItem("sunny-shore-savegame"); } catch (e) {}
      });
    }
  };
})();
