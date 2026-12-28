"use strict";

globalThis.RepLiftStorage = (() => {
  const databaseName = "rep-lift-training";
  const legacyKey = "rep-lift-data-v1";

  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("settings");
        request.result.createObjectStore("workouts", { keyPath: "id" });
        request.result.createObjectStore("runs", { keyPath: "id" });
      };
      request.onblocked = () => reject(new Error("REP LIFT storage is open elsewhere"));
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
    });
  }

  function completed(transaction) {
    return new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error ?? new Error("REP LIFT storage transaction aborted"));
    });
  }

  async function write(database, next, previous) {
    if (database === globalThis.RepLiftIOS) return database.save(next);
    const keys = Object.keys(next).filter(key => !previous || next[key] !== previous[key]);
    if (!keys.length) return;
    const stores = ["settings", ...["workouts", "runs"].filter(key => keys.includes(key))];
    const transaction = database.transaction(stores, "readwrite", { durability: "strict" });
    const done = completed(transaction);
    try {
      const settings = transaction.objectStore("settings");
      for (const key of keys) {
        if (key !== "workouts" && key !== "runs") {
          settings.put(next[key], key);
          continue;
        }
        const entries = transaction.objectStore(key);
        const remaining = new Map((previous?.[key] ?? []).map(entry => [entry.id, entry]));
        for (const entry of next[key]) {
          if (entry !== remaining.get(entry.id)) entries.put(entry);
          remaining.delete(entry.id);
        }
        for (const id of remaining.keys()) entries.delete(id);
        settings.put(next[key].map(entry => entry.id), `${key}Order`);
      }
      settings.put(1, "schema");
    } catch (error) {
      transaction.abort();
      await done.catch(() => {});
      throw error;
    }
    await done;
  }

  async function load(normalize) {
    if (globalThis.RepLiftIOS) {
      const database = globalThis.RepLiftIOS;
      const saved = await database.load();
      return { database, data: normalize(saved === null ? null : JSON.parse(saved)) };
    }
    const database = await open();
    const transaction = database.transaction(["settings", "workouts", "runs"], "readonly");
    const settings = transaction.objectStore("settings");
    const keys = settings.getAllKeys();
    const values = settings.getAll();
    const workouts = transaction.objectStore("workouts").getAll();
    const runs = transaction.objectStore("runs").getAll();
    await completed(transaction);
    const meta = Object.fromEntries(keys.result.map((key, index) => [key, values.result[index]]));
    const sortByOrder = (entries, order) => {
      const indexes = new Map((order ?? []).map((id, index) => [id, index]));
      return entries.sort((a, b) => (indexes.get(a.id) ?? Infinity) - (indexes.get(b.id) ?? Infinity));
    };
    const { schema, workoutsOrder, runsOrder, ...saved } = meta;
    if (schema === 1) {
      return { database, data: normalize({ ...saved, workouts: sortByOrder(workouts.result, workoutsOrder), runs: sortByOrder(runs.result, runsOrder) }) };
    }
    const raw = localStorage.getItem(legacyKey);
    const data = normalize(raw === null ? null : JSON.parse(raw));
    await write(database, data, null);
    return { database, data };
  }

  return { load, write };
})();
