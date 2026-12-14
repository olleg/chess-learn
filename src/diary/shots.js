// Screenshots of the day's ChessTempo history, kept in IndexedDB (a phone
// screenshot is a few hundred KB even downscaled — too much for localStorage's
// ~5 MB across the whole app). One image per day, keyed by date.

const DB = 'chess-diary';
const STORE = 'shots';
const MAX_SIDE = 1100;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); resolve(req?.result); };
    t.onerror = () => { db.close(); reject(t.error); };
  });
}

export const getShot = (date) => tx('readonly', s => s.get(date));
export const putShot = (date, blob) => tx('readwrite', s => s.put(blob, date));
export const deleteShot = (date) => tx('readwrite', s => s.delete(date));

/** Downscale a picked image file to a JPEG blob no longer than MAX_SIDE on its long side. */
export async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.75));
}
