// This browser's own storage of attached files: where they were kept before they moved to the sync
// server, and still are with sync off. Use attachmentStorage.ts, not this.
//
// IndexedDB blob storage for file-kind goal attachments, mirroring
// fitness-tracker's usePhotos.ts pattern: metadata (name/mimeType/size) lives
// in the Zustand-persisted Goal.attachments array (cheap, small), the actual
// file bytes live here, out-of-line keyed by attachment id — localStorage's
// ~5-10MB shared quota would risk corrupting every other store on a quota
// error if blobs were persisted there instead.

const DB_NAME = 'goals-attachments';
const STORE_NAME = 'files';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function putAttachmentBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).put(blob, id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAttachmentBlob(id: string): Promise<Blob | undefined> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readonly');
  return new Promise((resolve, reject) => {
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as Blob | undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteAttachmentBlob(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  tx.objectStore(STORE_NAME).delete(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Backup restore: wipe every stored blob and write `entries` in their place,
 * in ONE readwrite transaction — either the whole replacement lands or none of
 * it does (a failed put aborts the tx, rolling back the clear too).
 */
export async function replaceAllAttachmentBlobs(entries: { id: string; blob: Blob }[]): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  store.clear();
  for (const { id, blob } of entries) store.put(blob, id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
