// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ blobs: new Map<string, Blob>() }));
const sync = vi.hoisted(() => ({ status: { readOnly: false, state: 'synced' }, poll: vi.fn(async () => undefined), flush: vi.fn(async () => undefined) }));
vi.mock('./attachmentFiles', () => ({
  getAttachmentBlob: async (id: string) => db.blobs.get(id),
  deleteAttachmentBlob: async (id: string) => void db.blobs.delete(id),
  putAttachmentBlob: async (id: string, b: Blob) => void db.blobs.set(id, b),
}));
vi.mock('../sync/appSync', () => ({
  SYNC_ENABLED: true,
  devUserOverride: () => null,
  goalsSync: { getStatus: () => sync.status, poll: sync.poll, flush: sync.flush },
}));

import { moveAttachmentsToServer, readAttachmentFile, removeAttachmentFile, saveAttachmentFile } from './attachmentStorage';
import { useGoalStore } from '../store/goalStore';
import type { Attachment } from '../types';

const T = '2026-01-01T00:00:00.000Z';
const file = (id: string, more: Partial<Attachment> = {}): Attachment => ({ id, name: `${id}.docx`, kind: 'file', mimeType: 'application/msword', addedAt: T, ...more });
const attachments = () => useGoalStore.getState().goals.flatMap((g) => g.attachments ?? []);
const move = () => moveAttachmentsToServer({ goals: () => useGoalStore.getState().goals, setFileId: useGoalStore.getState().setAttachmentFileId });

let server: Map<string, Blob>;
let down: boolean;
let failing: Set<number>;
beforeEach(() => {
  localStorage.clear();
  db.blobs.clear();
  sync.status = { readOnly: false, state: 'synced' };
  sync.poll.mockReset().mockResolvedValue(undefined);
  server = new Map();
  down = false;
  failing = new Set();
  let n = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    if (down) throw new TypeError('Failed to fetch');
    const id = url.split('/').pop()!;
    if (init.method === 'POST') {
      n++;
      if (failing.has(n)) return new Response('{}', { status: 500 });
      const blob = init.body as Blob;
      server.set(`file${n}`, blob);
      return new Response(JSON.stringify({ id: `file${n}`, mime: 'application/octet-stream', size: blob.size }), { status: 201 });
    }
    if (init.method === 'DELETE') return new Response(JSON.stringify({ deleted: server.delete(id) }), { status: 200 });
    const found = server.get(id);
    return found
      ? ({ ok: true, status: 200, headers: new Headers(), blob: async () => new Blob([found], { type: 'application/octet-stream' }) } as unknown as Response)
      : new Response('{}', { status: 404 });
  }));
  useGoalStore.setState({ goals: [{ id: 'g', title: 'G', createdAt: T, attachments: [file('a'), file('b'), { id: 'l', name: 'x', kind: 'link', url: 'https://x.y', addedAt: T }] }] });
});

describe('moving what only this browser has', () => {
  it('uploads each file, remembers where it is, and keeps the original', async () => {
    db.blobs.set('a', new Blob(['aaa'])).set('b', new Blob(['bb']));
    expect(await move()).toBe(2);
    expect(attachments().map((a) => a.fileId)).toEqual(['file1', 'file2', undefined]);
    expect([...db.blobs.keys()]).toEqual(['a', 'b']);
    expect(sync.flush).toHaveBeenCalled();
    expect(await move()).toBe(0); // done: nothing is sent twice
    expect(server.size).toBe(2);
  });

  it('leaves alone a file that some other browser has, and one that failed', async () => {
    db.blobs.set('a', new Blob(['aaa']));
    failing.add(1);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await move()).toBe(0);
    expect(attachments().map((a) => a.fileId)).toEqual([undefined, undefined, undefined]);
    expect(await move()).toBe(1); // tried again next time
    expect(attachments()[0].fileId).toBe('file2');
  });

  it('sends nothing while offline, or what another tab has just moved', async () => {
    db.blobs.set('a', new Blob(['aaa']));
    sync.status = { readOnly: false, state: 'offline' };
    expect(await move()).toBe(0);
    sync.status = { readOnly: false, state: 'synced' };
    sync.poll.mockImplementation(async () => void useGoalStore.getState().setAttachmentFileId('g', 'a', 'theirs'));
    expect(await move()).toBe(0);
    expect(server.size).toBe(0);
    expect(attachments()[0].fileId).toBe('theirs');
  });
});

describe('one attached file', () => {
  it('is saved on the server, not in the browser, and opens with its own type', async () => {
    const { fileId } = await saveAttachmentFile('n', new Blob(['hi'], { type: 'text/plain' }));
    expect(db.blobs.size).toBe(0);
    const got = await readAttachmentFile({ id: 'n', fileId, mimeType: 'text/plain' });
    expect(got).toMatchObject({ type: 'text/plain', size: 2 });
  });

  it('says so when it cannot be saved or read; the original helps while offline', async () => {
    down = true;
    await expect(saveAttachmentFile('n', new Blob(['hi']))).rejects.toThrow(/no connection/);
    await expect(readAttachmentFile({ id: 'n', fileId: 'x' })).rejects.toThrow(/no connection/);
    db.blobs.set('n', new Blob(['hi']));
    expect((await readAttachmentFile({ id: 'n', fileId: 'x' }))!.size).toBe(2);
  });

  it('is removed from both places', async () => {
    db.blobs.set('a', new Blob(['aaa']));
    await move();
    await removeAttachmentFile(attachments()[0]);
    expect([server.size, db.blobs.size]).toEqual([0, 0]);
  });
});
