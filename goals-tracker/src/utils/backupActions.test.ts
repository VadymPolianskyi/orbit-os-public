// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./attachmentFiles', () => ({
  deleteAttachmentBlob: vi.fn(() => Promise.resolve()),
  getAttachmentBlob: vi.fn(() => Promise.resolve(undefined)),
  replaceAllAttachmentBlobs: vi.fn(() => Promise.resolve()),
}));
const mode = vi.hoisted(() => ({ sync: true }));
vi.mock('../sync/appSync', () => ({
  get SYNC_ENABLED() { return mode.sync; },
  devUserOverride: () => null,
  goalsSync: {},
}));

import { restoreBackup } from './backupActions';
import { replaceAllAttachmentBlobs } from './attachmentFiles';
import { useGoalStore } from '../store/goalStore';
import { useHabitStore } from '../store/habitStore';
import type { BackupSections } from './exportImport';

const T = '2026-01-01T00:00:00.000Z';
const data: BackupSections = {
  paths: [{ id: 'p1', name: 'P', order: 0, createdAt: T }],
  goals: [{ id: 'g1', title: 'G', createdAt: T, attachments: [{ id: 'f1', name: 'a.txt', kind: 'file', addedAt: T }] }],
  subGoals: [{ id: 's1', goalId: 'g1', title: 'S', order: 0, createdAt: T }],
  tasks: [{ id: 't1', subGoalId: 's1', title: 'T', status: 'completed', createdAt: T }],
  timeEntries: [{ id: 'e1', kind: 'task', targetId: 't1', date: '2026-09-01', minutes: 30, createdAt: T }],
  habits: [{ id: 'h1', name: 'H', type: 'avoid', emoji: '', color: '', created: '2026-01-01' }],
  logs: { '2026-09-01': { h1: 'fail' } },
  attachmentFiles: [{ id: 'f1', name: 'a.txt', mimeType: 'text/plain', size: 5, data: 'aGVsbG8=' }],
};

let uploads: Blob[];
let trashed: string[];
let failAt: number;
beforeEach(() => {
  localStorage.clear();
  mode.sync = true;
  uploads = [];
  trashed = [];
  failAt = 0;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === 'DELETE') {
      trashed.push(url.split('/').pop()!);
      return new Response('{}', { status: 200 });
    }
    uploads.push(init.body as Blob);
    if (uploads.length === failAt) return new Response('{}', { status: 500 });
    return new Response(JSON.stringify({ id: `new${uploads.length}`, mime: '', size: (init.body as Blob).size }), { status: 201 });
  }));
  vi.mocked(replaceAllAttachmentBlobs).mockReset().mockResolvedValue(undefined);
  useGoalStore.setState({ goals: [{ id: 'old', title: 'Old', createdAt: T, attachments: [{ id: 'o1', name: 'o', kind: 'file', fileId: 'oldfile', addedAt: T }] }], subGoals: [], tasks: [] });
});

describe('restoreBackup', () => {
  it('uploads the files, points the goals at them, and drops the replaced ones', async () => {
    await restoreBackup(data);
    expect(uploads.map((b) => [b.size, b.type])).toEqual([[5, 'text/plain']]);
    expect(useGoalStore.getState().goals[0].attachments).toEqual([{ ...data.goals[0].attachments![0], fileId: 'new1' }]);
    expect(trashed).toEqual(['oldfile']);
    expect(replaceAllAttachmentBlobs).not.toHaveBeenCalled();
  });

  it('changes nothing when an upload fails, and leaves no stray files', async () => {
    const two = { ...data, attachmentFiles: [data.attachmentFiles[0], { ...data.attachmentFiles[0], id: 'f2' }] };
    failAt = 2;
    await expect(restoreBackup(two)).rejects.toThrow(/server/);
    expect(useGoalStore.getState().goals.map((g) => g.id)).toEqual(['old']);
    expect(trashed).toEqual(['new1']);
  });
});

describe('restoreBackup with sync off', () => {
  beforeEach(() => {
    mode.sync = false;
  });

  it('replaces blobs and both stores', async () => {
    await restoreBackup(data);
    const [entries] = vi.mocked(replaceAllAttachmentBlobs).mock.calls[0];
    expect(entries.map((e) => e.id)).toEqual(['f1']);
    expect(entries[0].blob.size).toBe(5); // 'hello' — jsdom's Blob has no .text()
    expect(entries[0].blob.type).toBe('text/plain');
    expect(useGoalStore.getState()).toMatchObject({ paths: data.paths, goals: data.goals, subGoals: data.subGoals, tasks: data.tasks, timeEntries: data.timeEntries });
    expect(useHabitStore.getState()).toMatchObject({ habits: data.habits, logs: data.logs });
  });

  it('leaves the stores untouched when writing blobs fails', async () => {
    vi.mocked(replaceAllAttachmentBlobs).mockRejectedValueOnce(new Error('quota'));
    await expect(restoreBackup(data)).rejects.toThrow('quota');
    expect(useGoalStore.getState().goals.map((g) => g.id)).toEqual(['old']);
  });
});
