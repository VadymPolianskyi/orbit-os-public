// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BodyPhoto, LocalPhoto } from '../types';

// The browser's own storage and the server, as two small fakes.
const db = vi.hoisted(() => ({ photos: new Map<string, unknown>(), broken: false }));
const sync = vi.hoisted(() => ({ state: 'synced', flush: vi.fn(async () => undefined) }));
vi.mock('./photoDb', async (original) => ({
  ...(await original<typeof import('./photoDb')>()),
  loadPhotos: async () => {
    if (db.broken) throw new Error('no IndexedDB');
    return [...db.photos.values()];
  },
  deletePhotoById: async (id: string) => void db.photos.delete(id),
  markPhotosMoved: async (ids: string[], at: number) => {
    for (const id of ids) db.photos.set(id, { ...(db.photos.get(id) as LocalPhoto), movedAt: at });
  },
}));
vi.mock('./photoPrepare', async (original) => {
  const real = await original<typeof import('./photoPrepare')>();
  return { ...real, shrinkPhoto: vi.fn(async (d: string) => real.dataUrlToBlob(d)) };
});
vi.mock('../sync/appSync', () => ({
  SYNC_ENABLED: true,
  devUserOverride: () => null,
  fitnessSync: { getStatus: () => ({ state: sync.state }), flush: sync.flush },
}));

import { addPhoto, countPhotos, deletePhoto, exportPhotos, gallery, importPhotos, KEEP_ORIGINALS_DAYS, loadLocalOnly, moveLocalPhotos } from './photoLibrary';
import { shrinkPhoto } from './photoPrepare';
import { usePhotoStore } from '../store/photoStore';

const PIC = 'data:image/png;base64,aGVsbG8=';
const photo = (id: string, date = '2026-09-01'): BodyPhoto => ({ id, date, side: 'front', dataUrl: PIC });
const rows = () => usePhotoStore.getState().photos;
const local = (id: string) => db.photos.get(id) as LocalPhoto | undefined;

let server: Map<string, Blob>;
let refuse: (n: number) => number | null; // upload number → status to fail with
beforeEach(() => {
  localStorage.clear();
  usePhotoStore.setState({ photos: [] });
  db.photos.clear();
  db.broken = false;
  sync.state = 'synced';
  sync.flush.mockClear();
  vi.mocked(shrinkPhoto).mockClear();
  server = new Map();
  refuse = () => null;
  let n = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const id = url.split('/').pop()!;
    if (init.method === 'POST') {
      n++;
      const status = refuse(n);
      if (status === 0) throw new TypeError('Failed to fetch');
      if (status) return new Response('{}', { status });
      const blob = init.body as Blob;
      server.set(`file${n}`, blob);
      return new Response(JSON.stringify({ id: `file${n}`, mime: blob.type, size: blob.size }), { status: 201 });
    }
    if (init.method === 'DELETE') return new Response(JSON.stringify({ deleted: server.delete(id) }), { status: 200 });
    const found = server.get(id);
    return found
      ? ({ ok: true, status: 200, headers: new Headers({ 'content-type': found.type }), blob: async () => found } as unknown as Response)
      : new Response('{}', { status: 404 });
  }));
});

describe('a new photo', () => {
  it('goes to the server, and only its row into the synced list', async () => {
    await addPhoto(photo('a'));
    expect(rows()).toEqual([{ id: 'a', fileId: 'file1', date: '2026-09-01', side: 'front', note: undefined }]);
    expect(localStorage.getItem('fitness-photos')).not.toContain('base64');
    expect(gallery(rows(), [])[0]).toMatchObject({ src: '/__sync/files/fitness/file1', onlyHere: false });
  });

  it('is not listed when the upload fails', async () => {
    refuse = () => 0;
    await expect(addPhoto(photo('a'))).rejects.toThrow(/no connection/);
    expect(rows()).toEqual([]);
  });
});

describe('photos that are only in this browser', () => {
  it('are shown as such and never moved without being asked', async () => {
    db.photos.set('old', photo('old'));
    const waiting = await loadLocalOnly();
    expect(gallery(rows(), waiting)).toMatchObject([{ id: 'old', src: PIC, onlyHere: true }]);
    expect(server.size).toBe(0);
  });

  it('move on request; the browser keeps its originals, out of sight', async () => {
    db.photos.set('a', photo('a')).set('b', photo('b', '2026-08-01'));
    expect(await moveLocalPhotos()).toMatchObject({ moved: 2, failed: 0 });
    expect(rows().map((r) => r.id).sort()).toEqual(['a', 'b']);
    expect(sync.flush).toHaveBeenCalled();
    expect(local('a')).toMatchObject({ dataUrl: PIC, movedAt: expect.any(Number) });
    expect(await loadLocalOnly()).toEqual([]);
    expect(await countPhotos()).toBe(2);
  });

  it('one that fails stays, and a second try moves only that one', async () => {
    db.photos.set('a', photo('a')).set('b', photo('b'));
    refuse = (n) => (n === 2 ? 0 : null);
    expect(await moveLocalPhotos()).toMatchObject({ moved: 1, failed: 1, reason: expect.stringMatching(/connection/) });
    expect((await loadLocalOnly()).map((p) => p.id)).toEqual(['b']);
    expect(await moveLocalPhotos()).toMatchObject({ moved: 1, failed: 0 });
    expect(rows()).toHaveLength(2);
    expect(server.size).toBe(2);
  });

  it('a format the server refuses is converted, not lost', async () => {
    db.photos.set('heic', photo('heic'));
    refuse = (n) => (n === 1 ? 415 : null);
    expect(await moveLocalPhotos()).toMatchObject({ moved: 1, failed: 0 });
    expect(shrinkPhoto).toHaveBeenCalledWith(PIC, { always: true });
  });

  it('originals are marked moved only once the list itself is saved', async () => {
    db.photos.set('a', photo('a'));
    sync.state = 'offline';
    await moveLocalPhotos();
    expect(local('a')!.movedAt).toBeUndefined();
    expect(await loadLocalOnly()).toEqual([]); // listed already: not shown twice
    sync.state = 'synced';
    await loadLocalOnly();
    expect(local('a')!.movedAt).toBeDefined();
  });

  it(`originals are cleared ${KEEP_ORIGINALS_DAYS} days after the move, never one that did not move`, async () => {
    const now = Date.now();
    const ago = (days: number) => now - days * 86_400_000;
    db.photos.set('old', { ...photo('old'), movedAt: ago(KEEP_ORIGINALS_DAYS + 1) }).set('recent', { ...photo('recent'), movedAt: ago(3) }).set('waiting', photo('waiting', '2020-01-01'));
    await loadLocalOnly(now);
    expect([...db.photos.keys()]).toEqual(['recent', 'waiting']);
  });

  it('a photo deleted on another device does not come back from the kept original', async () => {
    db.photos.set('a', photo('a'));
    await moveLocalPhotos();
    usePhotoStore.setState({ photos: [] });
    expect(await loadLocalOnly()).toEqual([]);
  });
});

describe('deleting', () => {
  it('removes the row, the file and this browser\'s original', async () => {
    db.photos.set('a', photo('a'));
    await moveLocalPhotos();
    await deletePhoto('a');
    expect([rows().length, server.size, db.photos.size]).toEqual([0, 0, 0]);
  });

  it('keeps the photo when the server cannot be told', async () => {
    await addPhoto(photo('a'));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(deletePhoto('a')).rejects.toThrow(/no connection/);
    expect(rows()).toHaveLength(1);
  });
});

describe('the backup file', () => {
  it('has every picture, from the server and from this browser, and restores to the same', async () => {
    await addPhoto(photo('a'));
    db.photos.set('b', photo('b', '2026-10-01'));
    const out = await exportPhotos();
    expect(out).toEqual([photo('a'), photo('b', '2026-10-01')]);
    db.photos.clear();
    await importPhotos(out);
    expect(await exportPhotos()).toEqual(out);
    expect(server.size).toBe(2); // the replaced file is gone
  });

  it('is not made with a photo missing', async () => {
    await addPhoto(photo('a'));
    server.clear();
    await expect(exportPhotos()).rejects.toThrow(/isn't on the server/);
  });

  it('a restore that fails half way changes nothing', async () => {
    await addPhoto(photo('mine'));
    const before = rows();
    refuse = (n) => (n === 3 ? 500 : null);
    await expect(importPhotos([photo('x'), photo('y')])).rejects.toThrow();
    expect(rows()).toEqual(before);
    expect([...server.keys()]).toEqual(['file1']);
  });
});

it('without IndexedDB (a private window) the synced photos still show', async () => {
  await addPhoto(photo('a'));
  db.broken = true;
  expect(await loadLocalOnly()).toEqual([]);
  expect(await countPhotos()).toBe(1);
});
