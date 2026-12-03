/**
 * Receives files dropped on a landing page (landing/entry.js writes them). Same origin, so
 * the File objects travel through the browser's own IndexedDB: nothing leaves the device.
 * The record is deleted as soon as it's read, whether or not it was still fresh.
 *
 * Keep DB/STORE/KEY in sync with landing/entry.js.
 */
export const HANDOFF_DB = 'columnwise-handoff';
export const HANDOFF_STORE = 'files';
export const HANDOFF_KEY = 'pending';
/** A drop is followed by an immediate navigation; anything older is a leftover from an
 *  abandoned tab and must not reappear in a later session. */
export const HANDOFF_MAX_AGE_MS = 10 * 60 * 1000;

export interface HandoffRecord {
  files: File[];
  createdAt: number;
}

export function freshHandoffFiles(record: unknown, now: number): File[] {
  if (!record || typeof record !== 'object') return [];
  const r = record as Partial<HandoffRecord>;
  if (typeof r.createdAt !== 'number' || now - r.createdAt > HANDOFF_MAX_AGE_MS || now < r.createdAt) return [];
  return Array.isArray(r.files) ? r.files.filter((f): f is File => f instanceof File) : [];
}

/** Reads and deletes the pending handoff. Resolves to [] on any failure (no IndexedDB in a
 *  private window, blocked storage...): the user just drops the file again in the app. */
export function takeHandedOffFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(HANDOFF_DB, 1);
    } catch {
      resolve([]);
      return;
    }
    req.onupgradeneeded = () => req.result.createObjectStore(HANDOFF_STORE);
    req.onerror = () => resolve([]);
    req.onsuccess = () => {
      const db = req.result;
      try {
        const tx = db.transaction(HANDOFF_STORE, 'readwrite');
        const store = tx.objectStore(HANDOFF_STORE);
        const get = store.get(HANDOFF_KEY);
        get.onsuccess = () => {
          store.delete(HANDOFF_KEY);
          resolve(freshHandoffFiles(get.result, Date.now()));
        };
        get.onerror = () => resolve([]);
        tx.oncomplete = () => db.close();
      } catch {
        db.close();
        resolve([]);
      }
    };
  });
}
