import type { LocalPhoto } from '../types';

// This browser's own photo storage (IndexedDB): where photos were kept before they moved to the
// sync server, and still are with sync off. Use utils/photoLibrary.ts, not this, for photos. One connection is opened lazily and reused
// by every caller; it's dropped (and reopened on next use) if the open fails,
// the browser closes it, or another tab upgrades the schema.

export const PHOTO_DB_NAME = 'fitness-photos';
export const PHOTO_STORE_NAME = 'photos';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;
let openDb: IDBDatabase | null = null;

function forget(db: IDBDatabase) {
  if (openDb === db) {
    openDb = null;
    dbPromise = null;
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const factory: IDBFactory | undefined = globalThis.indexedDB;
    if (!factory) {
      reject(new Error('Photo storage (IndexedDB) is not available in this browser.'));
      return;
    }
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(PHOTO_DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE_NAME)) {
        db.createObjectStore(PHOTO_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        forget(db);
      };
      db.onclose = () => forget(db);
      openDb = db;
      resolve(db);
    };
    req.onerror = () => reject(req.error ?? new Error('Could not open photo storage.'));
  });
}

/** The shared connection, opened on first use. A failed open is not cached. */
export function getPhotoDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    const p = openDB();
    dbPromise = p;
    p.catch(() => {
      if (dbPromise === p) dbPromise = null;
    });
  }
  return dbPromise;
}

/** Test/teardown hook: close and forget the cached connection. */
export async function closePhotoDb(): Promise<void> {
  const p = dbPromise;
  dbPromise = null;
  openDb = null;
  if (!p) return;
  try {
    (await p).close();
  } catch {
    // never opened — nothing to close
  }
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Photo storage transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Photo storage transaction was aborted.'));
  });
}

export function sortPhotos<T extends { date: string }>(photos: T[]): T[] {
  return [...photos].sort((a, b) => a.date.localeCompare(b.date));
}

export async function loadPhotos(): Promise<LocalPhoto[]> {
  const db = await getPhotoDb();
  const tx = db.transaction(PHOTO_STORE_NAME, 'readonly');
  const all = await new Promise<LocalPhoto[]>((resolve, reject) => {
    const req = tx.objectStore(PHOTO_STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result as LocalPhoto[]);
    req.onerror = () => reject(req.error ?? new Error('Could not read photos.'));
  });
  return sortPhotos(all);
}

export async function putPhoto(photo: LocalPhoto): Promise<void> {
  const db = await getPhotoDb();
  const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
  tx.objectStore(PHOTO_STORE_NAME).put(photo);
  await txDone(tx);
}

export async function deletePhotoById(id: string): Promise<void> {
  const db = await getPhotoDb();
  const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
  tx.objectStore(PHOTO_STORE_NAME).delete(id);
  await txDone(tx);
}

/** Clear + put in a single transaction — either every photo is replaced or none is. */
export async function replaceAllPhotos(photos: LocalPhoto[]): Promise<void> {
  const db = await getPhotoDb();
  const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
  const store = tx.objectStore(PHOTO_STORE_NAME);
  store.clear();
  for (const p of photos) store.put(p);
  await txDone(tx);
}

/** Notes that these are in the person's account now; the originals stay a while longer. */
export async function markPhotosMoved(ids: string[], at: number): Promise<void> {
  const db = await getPhotoDb();
  const tx = db.transaction(PHOTO_STORE_NAME, 'readwrite');
  const store = tx.objectStore(PHOTO_STORE_NAME);
  for (const id of ids) {
    const req = store.get(id);
    req.onsuccess = () => {
      if (req.result) store.put({ ...(req.result as LocalPhoto), movedAt: at });
    };
  }
  await txDone(tx);
}
