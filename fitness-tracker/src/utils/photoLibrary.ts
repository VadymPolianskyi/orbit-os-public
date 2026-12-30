// Progress photos: a synced list (store/photoStore.ts) plus one file each on the sync server, which
// only their owner can open. So they are on every device and in every backup.
//
// Until 2026-12 they lived in one browser's IndexedDB (photoDb.ts). Those that are still only there
// are shown too, and moved when the person says so: that storage never recorded whose photos they
// are, so moving them by itself could hand them to whoever else signs in on the same browser.
// The browser's originals stay for KEEP_ORIGINALS_DAYS after the move.
//
// With sync off (VITE_SYNC=off) everything stays in IndexedDB, as before.
import { devUserOverride, fitnessSync, SYNC_ENABLED } from '../sync/appSync';
import { createServerFiles, FileError } from '../sync/serverFiles';
import { usePhotoStore } from '../store/photoStore';
import { deletePhotoById, loadPhotos, markPhotosMoved, putPhoto, replaceAllPhotos, sortPhotos } from './photoDb';
import { blobToDataUrl, dataUrlToBlob, shrinkPhoto } from './photoPrepare';
import type { BodyPhoto, GalleryPhoto, LocalPhoto, PhotoRow } from '../types';
import { t } from '../i18n';

export const KEEP_ORIGINALS_DAYS = 30;
const DAY = 86_400_000;

export const photoFiles = createServerFiles('fitness', { devUser: devUserOverride() });

const rows = () => usePhotoStore.getState().photos;

function wording(err: unknown): Error {
  if (err instanceof FileError) return new Error(t(`body.file.${err.problem}`));
  return err instanceof Error ? err : new Error(String(err));
}

/** Without a synced account there is nowhere else to look; with one, a browser that has no
 *  IndexedDB (private windows) can still show what's on the server. */
async function localPhotos(): Promise<LocalPhoto[]> {
  if (!SYNC_ENABLED) return loadPhotos();
  try {
    return await loadPhotos();
  } catch {
    return [];
  }
}

const onlyHere = (local: LocalPhoto[], list: PhotoRow[]) => {
  const known = new Set(list.map((r) => r.id));
  return local.filter((p) => !p.movedAt && !known.has(p.id));
};

/** Photos that exist in this browser and nowhere else. Also tidies originals long since moved. */
export async function loadLocalOnly(now = Date.now()): Promise<LocalPhoto[]> {
  const local = await localPhotos();
  if (!SYNC_ENABLED) return local;
  await tidy(local, now).catch(() => undefined);
  return onlyHere(local, rows());
}

async function tidy(local: LocalPhoto[], now: number): Promise<void> {
  const known = new Set(rows().map((r) => r.id));
  // Marked only once the list itself is on the server, not just the picture.
  if (fitnessSync.getStatus().state === 'synced') {
    const arrived = local.filter((p) => !p.movedAt && known.has(p.id)).map((p) => p.id);
    if (arrived.length) await markPhotosMoved(arrived, now);
  }
  for (const p of local) if (p.movedAt && now - p.movedAt > KEEP_ORIGINALS_DAYS * DAY) await deletePhotoById(p.id);
}

/** What the gallery shows, oldest first. */
export function gallery(list: PhotoRow[], local: LocalPhoto[]): GalleryPhoto[] {
  return sortPhotos([
    ...list.map(({ fileId, ...p }) => ({ ...p, src: photoFiles.url(fileId), onlyHere: false })),
    ...(SYNC_ENABLED ? onlyHere(local, list) : local).map((p) => ({
      id: p.id, date: p.date, side: p.side, note: p.note, src: p.dataUrl, onlyHere: SYNC_ENABLED,
    })),
  ]);
}

async function store(photo: BodyPhoto, body: Blob): Promise<void> {
  const { id: fileId } = await photoFiles.upload(body);
  usePhotoStore.getState().addPhoto({ id: photo.id, fileId, date: photo.date, side: photo.side, note: photo.note });
}

export async function addPhoto(photo: BodyPhoto): Promise<void> {
  if (!SYNC_ENABLED) return putPhoto(photo);
  try {
    await store(photo, await shrinkPhoto(photo.dataUrl));
  } catch (err) {
    throw wording(err);
  }
}

export async function deletePhoto(id: string): Promise<void> {
  const row = rows().find((r) => r.id === id);
  if (!row) return deletePhotoById(id);
  try {
    await photoFiles.trash(row.fileId); // first: a photo that vanished here must not live on there
  } catch (err) {
    throw wording(err);
  }
  usePhotoStore.getState().removePhoto(id);
  await deletePhotoById(id).catch(() => undefined); // the original, if this browser had it
}

/** The bytes exactly as they are; only what the server refuses is converted. */
async function uploadOriginal(photo: BodyPhoto): Promise<void> {
  try {
    await store(photo, dataUrlToBlob(photo.dataUrl));
  } catch (err) {
    if (!(err instanceof FileError) || (err.problem !== 'type' && err.problem !== 'size')) throw err;
    await store(photo, await shrinkPhoto(photo.dataUrl, { always: true }));
  }
}

/** Moves this browser's photos into the signed-in person's account. A failed one stays here. */
export async function moveLocalPhotos(onProgress?: (done: number, total: number) => void): Promise<{ moved: number; failed: number; reason?: string }> {
  const waiting = await loadLocalOnly();
  let moved = 0;
  let failed = 0;
  let reason: string | undefined;
  for (const photo of waiting) {
    if (rows().some((r) => r.id === photo.id)) continue;
    try {
      await uploadOriginal(photo);
      moved++;
    } catch (err) {
      failed++;
      reason = err instanceof FileError ? wording(err).message : t('body.file.type');
    }
    onProgress?.(moved + failed, waiting.length);
  }
  await fitnessSync.flush();
  await loadLocalOnly(); // marks what has safely arrived
  return { moved, failed, reason };
}

export async function countPhotos(): Promise<number> {
  return gallery(SYNC_ENABLED ? rows() : [], await localPhotos()).length;
}

/** Every photo with its picture, for the backup file. Fails rather than leaving one out. */
export async function exportPhotos(): Promise<BodyPhoto[]> {
  const local = await localPhotos();
  const plain = ({ id, date, side, note, dataUrl }: BodyPhoto): BodyPhoto => ({
    id, date, dataUrl, ...(side ? { side } : {}), ...(note ? { note } : {}),
  });
  if (!SYNC_ENABLED) return local.map(plain);
  const out = onlyHere(local, rows()).map(plain);
  for (const { fileId, ...row } of rows()) {
    let blob: Blob | undefined;
    try {
      blob = await photoFiles.read(fileId);
    } catch (err) {
      throw wording(err);
    }
    if (!blob) throw new Error(t('body.file.missing', { date: row.date }));
    out.push(plain({ ...row, dataUrl: await blobToDataUrl(blob) }));
  }
  return sortPhotos(out);
}

/**
 * Restoring a backup: every photo is uploaded before the list changes, so a failure leaves
 * everything as it was. Photos that are only in this browser are left alone.
 */
export async function importPhotos(photos: BodyPhoto[]): Promise<void> {
  if (!SYNC_ENABLED) return replaceAllPhotos(photos);
  const before = rows();
  const next: PhotoRow[] = [];
  try {
    for (const { dataUrl, ...p } of photos) {
      const { id: fileId } = await photoFiles.upload(dataUrlToBlob(dataUrl));
      next.push({ ...p, fileId });
    }
  } catch (err) {
    for (const r of next) void photoFiles.trash(r.fileId).catch(() => undefined);
    throw wording(err);
  }
  usePhotoStore.getState().replaceAll(next);
  for (const r of before) void photoFiles.trash(r.fileId).catch(() => undefined);
}
