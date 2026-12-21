import { afterEach, describe, expect, it, vi } from 'vitest';
import { closePhotoDb, getPhotoDb, loadPhotos, sortPhotos } from './photoDb';

// No IndexedDB in node or jsdom. These tests cover the connection caching and
// error handling with a minimal fake IDBFactory; the transaction code itself
// only runs in a real browser.

type FakeDb = { close: ReturnType<typeof vi.fn>; onversionchange: (() => void) | null; onclose: (() => void) | null };

function fakeFactory(outcome: 'success' | 'error' = 'success') {
  const dbs: FakeDb[] = [];
  const open = vi.fn(() => {
    const req: Record<string, unknown> = {};
    queueMicrotask(() => {
      if (outcome === 'error') {
        req.error = new Error('open failed');
        (req.onerror as () => void)();
        return;
      }
      const db: FakeDb = { close: vi.fn(), onversionchange: null, onclose: null };
      dbs.push(db);
      req.result = db;
      (req.onsuccess as () => void)();
    });
    return req;
  });
  return { factory: { open } as unknown as IDBFactory, open, dbs };
}

afterEach(async () => {
  await closePhotoDb();
  vi.unstubAllGlobals();
});

describe('getPhotoDb', () => {
  it('opens one connection and reuses it for every caller', async () => {
    const { factory, open } = fakeFactory();
    vi.stubGlobal('indexedDB', factory);
    const [a, b] = await Promise.all([getPhotoDb(), getPhotoDb()]);
    const c = await getPhotoDb();
    expect(open).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(a).toBe(c);
  });

  it('rejects (not throws) without IndexedDB, and retries next time', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(getPhotoDb()).rejects.toThrow(/not available/);
    await expect(loadPhotos()).rejects.toThrow(/not available/);

    const { factory, open } = fakeFactory();
    vi.stubGlobal('indexedDB', factory);
    await expect(getPhotoDb()).resolves.toBeDefined();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('does not cache a failed open', async () => {
    const failing = fakeFactory('error');
    vi.stubGlobal('indexedDB', failing.factory);
    await expect(getPhotoDb()).rejects.toThrow('open failed');
    await expect(getPhotoDb()).rejects.toThrow('open failed');
    expect(failing.open).toHaveBeenCalledTimes(2);
  });

  it('closes and reopens when another tab upgrades the database', async () => {
    const { factory, open, dbs } = fakeFactory();
    vi.stubGlobal('indexedDB', factory);
    const first = await getPhotoDb();
    dbs[0].onversionchange!();
    expect(dbs[0].close).toHaveBeenCalled();
    const second = await getPhotoDb();
    expect(second).not.toBe(first);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('reopens after the browser closes the connection', async () => {
    const { factory, open, dbs } = fakeFactory();
    vi.stubGlobal('indexedDB', factory);
    await getPhotoDb();
    dbs[0].onclose!();
    await getPhotoDb();
    expect(open).toHaveBeenCalledTimes(2);
  });
});

describe('sortPhotos', () => {
  it('orders by date without mutating the input', () => {
    const input = [
      { id: 'b', date: '2026-09-02', dataUrl: '' },
      { id: 'a', date: '2026-08-01', dataUrl: '' },
    ];
    expect(sortPhotos(input).map((p) => p.id)).toEqual(['a', 'b']);
    expect(input[0].id).toBe('b');
  });
});
