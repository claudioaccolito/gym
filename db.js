// Piccolo wrapper su IndexedDB: tutti i dati restano nel browser del dispositivo.
const DB_NAME = 'gym';
const DB_VERSION = 1;
const STORES = ['exercises', 'logs', 'meta'];

let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore('exercises', { keyPath: 'id' });
      const logs = d.createObjectStore('logs', { keyPath: 'id' });
      logs.createIndex('exId', 'exId');
      logs.createIndex('date', 'date');
      d.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run(stores, mode, fn) {
  const d = await open();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode);
    let result;
    const req = fn(t);
    if (req) req.onsuccess = () => { result = req.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const db = {
  all: (store) => run(store, 'readonly', (t) => t.objectStore(store).getAll()),
  get: (store, key) => run(store, 'readonly', (t) => t.objectStore(store).get(key)),
  put: (store, value) => run(store, 'readwrite', (t) => t.objectStore(store).put(value)),
  del: (store, key) => run(store, 'readwrite', (t) => t.objectStore(store).delete(key)),
};

// Elimina un esercizio e tutto il suo storico in un'unica transazione.
export function deleteExercise(id, logIds) {
  return run(['exercises', 'logs'], 'readwrite', (t) => {
    t.objectStore('exercises').delete(id);
    const logs = t.objectStore('logs');
    logIds.forEach((l) => logs.delete(l));
  });
}

// Sostituisce tutto il contenuto (usato da import e reset).
export function replaceAll({ exercises = [], logs = [], meta = [] }) {
  return run(STORES, 'readwrite', (t) => {
    STORES.forEach((s) => t.objectStore(s).clear());
    exercises.forEach((e) => t.objectStore('exercises').put(e));
    logs.forEach((l) => t.objectStore('logs').put(l));
    meta.forEach((m) => t.objectStore('meta').put(m));
  });
}
