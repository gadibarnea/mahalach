// Games live in this device's IndexedDB; nothing is uploaded.
const db = new Promise((ok, bad) => {
  const r = indexedDB.open('mahalach', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
});
db.catch(() => {});
const run = async (mode, fn) => {
  const tx = (await db).transaction('games', mode), req = fn(tx.objectStore('games'));
  return new Promise((ok, bad) => { tx.oncomplete = () => ok(req.result); tx.onerror = tx.onabort = () => bad(tx.error); });
};
export const loadGames = () => run('readonly', (s) => s.getAll());
export const saveGame = (g) => run('readwrite', (s) => s.put(g));
export const removeGame = (id) => run('readwrite', (s) => s.delete(id));
export const pref = (key, value) => {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem('mahalach.' + key));
    localStorage.setItem('mahalach.' + key, JSON.stringify(value));
  } catch { return null; }
};
