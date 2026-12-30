import { describe, expect, it } from 'vitest';
import {
  EXPORT_VERSION,
  base64ToBlob,
  base64ToBytes,
  blobToBase64,
  buildBackupPayload,
  bytesToBase64,
  describeImport,
  isBase64,
  validateImport,
  type BackupSections,
} from './exportImport';
import type { Goal, GoalPath, Habit, SubGoal, Task, TimeEntry } from '../types';

const T = '2026-01-01T00:00:00.000Z';
const goal = (id: string, extra: Partial<Goal> = {}): Goal => ({ id, title: `Goal ${id}`, createdAt: T, ...extra });
const sub = (id: string, goalId: string, extra: Partial<SubGoal> = {}): SubGoal => ({ id, goalId, title: `Sub ${id}`, order: 0, createdAt: T, ...extra });
const task = (id: string, subGoalId: string): Task => ({ id, subGoalId, title: `Task ${id}`, status: 'not-started', createdAt: T });
const habit = (id: string): Habit => ({ id, name: id, type: 'do', emoji: 'x', color: '#000', created: '2026-01-01' });

const path = (id: string, order = 0): GoalPath => ({ id, name: `Path ${id}`, order, createdAt: T });

const fileGoal = goal('g1', {
  priority: 0,
  pathId: 'p1',
  tags: ['a'],
  attachments: [
    { id: 'f1', name: 'notes.txt', kind: 'file', mimeType: 'text/plain', size: 5, addedAt: T },
    { id: 'l1', name: 'example.com', kind: 'link', url: 'https://example.com', addedAt: T },
  ],
});

const state = {
  paths: [path('p1')],
  goals: [fileGoal, goal('g2')],
  subGoals: [sub('s1', 'g1')],
  tasks: [task('t1', 's1'), task('t2', 's1')],
  timeEntries: [{ id: 'e1', kind: 'task' as const, targetId: 't1', date: '2026-09-01', minutes: 45, note: 'chapter 1', createdAt: T }],
  habits: [habit('h1')],
  logs: { '2026-09-01': { h1: 'success' as const } },
};

async function fullPayload() {
  const blobs: Record<string, Blob> = { f1: new Blob(['hello'], { type: 'text/plain' }) };
  return buildBackupPayload(state, async (id) => blobs[id], new Date(T));
}

describe('base64', () => {
  it('round-trips arbitrary bytes, including all 256 values', () => {
    const bytes = new Uint8Array(256).map((_, i) => i);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it('handles inputs larger than the fromCharCode chunk size', () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 31) % 256);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
  });

  it('matches the standard encoding', () => {
    expect(bytesToBase64(new TextEncoder().encode('hello'))).toBe('aGVsbG8=');
    expect(bytesToBase64(new Uint8Array())).toBe('');
  });

  it('round-trips a Blob, preserving mime type', async () => {
    const b64 = await blobToBase64(new Blob(['hi there'], { type: 'text/plain' }));
    const back = base64ToBlob(b64, 'text/plain');
    expect(back.type).toBe('text/plain');
    expect(await back.text()).toBe('hi there');
  });

  it('isBase64 rejects malformed strings', () => {
    expect(isBase64('aGVsbG8=')).toBe(true);
    expect(isBase64('')).toBe(true);
    expect(isBase64('abc')).toBe(false);
    expect(isBase64('not base64!')).toBe(false);
  });
});

describe('buildBackupPayload', () => {
  it('is versioned and inlines file attachment blobs only', async () => {
    const { payload, missingFiles } = await fullPayload();
    expect(payload).toMatchObject({ app: 'goals-tracker', version: EXPORT_VERSION, exportedAt: T });
    expect(missingFiles).toBe(0);
    expect(payload.attachmentFiles).toEqual([
      { id: 'f1', name: 'notes.txt', mimeType: 'text/plain', size: 5, data: 'aGVsbG8=' },
    ]);
    expect(payload.goals).toBe(state.goals);
    expect(payload.logs).toBe(state.logs);
  });

  it('skips and counts file attachments whose blob is missing', async () => {
    const { payload, missingFiles } = await buildBackupPayload(state, async () => undefined);
    expect(payload.attachmentFiles).toEqual([]);
    expect(missingFiles).toBe(1);
  });
});

describe('validateImport', () => {
  const roundTrip = async () => JSON.parse(JSON.stringify((await fullPayload()).payload));

  it('accepts its own export after a JSON round-trip', async () => {
    const result = validateImport(await roundTrip());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.goals).toHaveLength(2);
    expect(result.data.attachmentFiles[0].data).toBe('aGVsbG8=');
    expect(Object.keys(result.data)).toEqual(['paths', 'goals', 'subGoals', 'tasks', 'timeEntries', 'habits', 'logs', 'hobbies', 'attachmentFiles']);
  });

  it('accepts the legacy unversioned export (no attachment bytes)', () => {
    const legacy = { ...state, exportedAt: T };
    const result = validateImport(JSON.parse(JSON.stringify(legacy)));
    expect(result).toMatchObject({ ok: true, data: { attachmentFiles: [] } });
  });

  const rejects = async (mutate: (j: Record<string, unknown>) => void, match: RegExp) => {
    const json = await roundTrip();
    mutate(json);
    const result = validateImport(json);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(match);
  };

  it('rejects non-objects and other apps', async () => {
    expect(validateImport(null).ok).toBe(false);
    expect(validateImport([]).ok).toBe(false);
    await rejects((j) => (j.app = 'finance-tracker'), /finance-tracker/);
  });

  it('rejects missing sections', async () => {
    await rejects((j) => delete j.habits, /missing "habits"/);
  });

  it('rejects a newer or bogus version', async () => {
    await rejects((j) => (j.version = EXPORT_VERSION + 1), /Unsupported backup version/);
    await rejects((j) => (j.version = 'one'), /bad version/);
  });

  it('rejects malformed items with the offending field', async () => {
    await rejects((j) => ((j.tasks as Task[])[1].status = 'done' as never), /task #2 .*"status"/);
    await rejects((j) => ((j.habits as Habit[])[0].type = 'maybe' as never), /habit #1 .*"type"/);
    await rejects((j) => ((j.subGoals as SubGoal[])[0].order = '1' as never), /sub-goal #1 .*"order"/);
    await rejects((j) => (j.goals = {}), /"goals" must be a list/);
  });

  it('rejects bad optional goal fields', async () => {
    await rejects((j) => ((j.goals as Goal[])[0].priority = 'high' as never), /priority/);
    await rejects((j) => ((j.goals as Goal[])[0].tags = 'a' as never), /tags/);
    await rejects((j) => ((j.goals as Goal[])[0].attachments![0].kind = 'blob' as never), /attachment #1/);
  });

  it('rejects duplicate ids', async () => {
    await rejects((j) => (j.goals as Goal[]).push(goal('g1')), /duplicate goal id "g1"/);
  });

  it('rejects malformed logs', async () => {
    await rejects((j) => (j.logs = { '2026-09-01': { h1: 'yes' } }), /"logs"/);
    await rejects((j) => (j.logs = []), /"logs"/);
  });

  it('rejects orphaned sub-goals and tasks', async () => {
    await rejects((j) => ((j.subGoals as SubGoal[])[0].goalId = 'nope'), /missing goal/);
    await rejects((j) => ((j.tasks as Task[])[0].subGoalId = 'nope'), /missing sub-goal/);
  });

  it('rejects bad optional sub-goal fields', async () => {
    await rejects((j) => ((j.subGoals as SubGoal[])[0].importance = 'huge' as never), /sub-goal #1 .*importance/);
    await rejects((j) => ((j.subGoals as SubGoal[])[0].tags = 'a' as never), /tags/);
    await rejects((j) => ((j.subGoals as SubGoal[])[0].statusOverride = 'done' as never), /statusOverride/);
    await rejects((j) => ((j.goals as Goal[])[0].importance = 'huge' as never), /goal #1 .*importance/);
    await rejects((j) => ((j.goals as Goal[])[0].pathId = 5 as never), /pathId/);
  });

  it('rejects broken sub-goal nesting', async () => {
    await rejects((j) => ((j.subGoals as SubGoal[])[0].parentId = 'nope'), /missing parent/);
    await rejects(
      (j) => (j.subGoals as SubGoal[]).push(sub('s2', 'g2', { parentId: 's1' })),
      /different goal/
    );
    await rejects((j) => ((j.subGoals as SubGoal[])[0].parentId = 's1'), /inside itself/);
    await rejects(
      (j) => {
        const subs = j.subGoals as SubGoal[];
        subs[0].parentId = 's2';
        subs.push(sub('s2', 'g1', { parentId: 's1' }));
      },
      /inside itself/
    );
  });

  it('accepts nested sub-goals with every new field, and v1 files without them', async () => {
    const json = await roundTrip();
    (json.subGoals as SubGoal[]).push(
      sub('s2', 'g1', { parentId: 's1', description: 'd', tags: ['x'], importance: 'urgent', statusOverride: 'completed', targetDate: '2026-12-01', icon: '🎯', color: '#fff' })
    );
    expect(validateImport(json).ok).toBe(true);
    json.version = 1;
    expect(validateImport(json).ok).toBe(true);
  });

  it('rejects a goal on a missing path, and malformed paths', async () => {
    await rejects((j) => ((j.goals as Goal[])[0].pathId = 'nope'), /missing path/);
    await rejects((j) => ((j.paths as GoalPath[])[0].name = 3 as never), /path #1 .*"name"/);
    await rejects((j) => (j.paths as GoalPath[]).push(path('p1')), /duplicate path id "p1"/);
  });

  it('rejects bad, dangling and circular goal dependencies', async () => {
    await rejects((j) => ((j.goals as Goal[])[0].dependsOn = 'g2' as never), /dependsOn/);
    await rejects((j) => ((j.goals as Goal[])[0].dependsOn = ['nope']), /depends on a missing goal/);
    await rejects((j) => ((j.goals as Goal[])[0].dependsOn = ['g1']), /loop/);
    await rejects(
      (j) => {
        const gs = j.goals as Goal[];
        gs[0].dependsOn = ['g2'];
        gs[1].dependsOn = ['g1'];
      },
      /loop/
    );
  });

  it('accepts valid dependencies', async () => {
    const json = await roundTrip();
    (json.goals as Goal[])[1].dependsOn = ['g1'];
    expect(validateImport(json).ok).toBe(true);
  });

  it('rejects bad sub-goal counters', async () => {
    const bad = (m: unknown) => rejects((j) => ((j.subGoals as SubGoal[])[0] as unknown as Record<string, unknown>).measure = m, /measure/);
    await bad({ done: 1, total: 0 });
    await bad({ done: -1, total: 5 });
    await bad({ done: 'a', total: 5 });
    await bad({ done: 1, total: 5, unit: 3 });
    await bad('half');
  });

  it('validates a goal’s hand-placed position on its path', async () => {
    const set = (v: unknown) => (j: Record<string, unknown>) => ((j.goals as Goal[])[0] as unknown as Record<string, unknown>).pathOffset = v;
    await rejects(set({ fx: 0.1 }), /pathOffset/);
    await rejects(set({ fx: 'a', dy: 2 }), /pathOffset/);
    await rejects(set(5), /pathOffset/);
    const json = await roundTrip();
    set({ fx: -0.12, dy: 40 })(json);
    expect(validateImport(json).ok).toBe(true);
  });

  it('validates a sub-goal’s hand-placed position', async () => {
    const set = (v: unknown) => (j: Record<string, unknown>) => ((j.subGoals as SubGoal[])[0] as unknown as Record<string, unknown>).flowOffset = v;
    await rejects(set({ dx: 1, dy: 2 }), /flowOffset/);
    await rejects(set({ dx: 'a', dy: 2, o: 'h' }), /flowOffset/);
    await rejects(set({ dx: 1, dy: 2, o: 'x' }), /flowOffset/);
    await rejects(set('left'), /flowOffset/);
    const json = await roundTrip();
    set({ dx: 12.5, dy: -30, o: 'v' })(json);
    expect(validateImport(json).ok).toBe(true);
  });

  it('rejects broken sub-goal dependencies', async () => {
    await rejects((j) => ((j.subGoals as SubGoal[])[0].dependsOn = ['nope']), /missing sub-goal/);
    await rejects(
      (j) => {
        const subs = j.subGoals as SubGoal[];
        subs.push(sub('s2', 'g1', { parentId: 's1' }));
        subs[0].dependsOn = ['s2']; // s2 is a child of s1, not a sibling
      },
      /siblings/
    );
    await rejects(
      (j) => {
        const subs = j.subGoals as SubGoal[];
        subs.push(sub('s2', 'g1'));
        subs[0].dependsOn = ['s2'];
        subs[1].dependsOn = ['s1'];
      },
      /loop/
    );
  });

  it('accepts sibling dependencies and counters', async () => {
    const json = await roundTrip();
    const subs = json.subGoals as SubGoal[];
    subs[0].measure = { done: 150, total: 300, unit: 'pages' };
    subs.push(sub('s2', 'g1', { dependsOn: ['s1'], measure: { done: 4, total: 17, unit: 'steps' } }));
    expect(validateImport(json).ok).toBe(true);
  });

  it('rejects bad time entries', async () => {
    const entry = (j: Record<string, unknown>) => (j.timeEntries as TimeEntry[])[0];
    await rejects((j) => (entry(j).minutes = 0), /no time/);
    await rejects((j) => (entry(j).date = '1/9/2026'), /bad date/);
    await rejects((j) => (entry(j).targetId = 'nope'), /no longer exists/);
    await rejects((j) => (entry(j).kind = 'subgoal'), /no longer exists/); // t1 is a task, not a sub-goal
    await rejects((j) => (entry(j).kind = 'goal' as never), /time entry #1/);
  });

  it('a backup without timeEntries restores none', async () => {
    const json = await roundTrip();
    delete json.timeEntries;
    const result = validateImport(json);
    expect(result.ok && result.data.timeEntries).toEqual([]);
  });

  it('gives a backup without paths (v1, or before paths) a "Main" path for its already-placed goals', async () => {
    const json = await roundTrip();
    delete json.paths;
    delete (json.goals as Goal[])[0].pathId; // still has priority: 0
    const result = validateImport(json);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.paths.map((p) => p.name)).toEqual(['Main']);
    expect(result.data.goals[0].pathId).toBe(result.data.paths[0].id);
    expect(result.data.goals[1].pathId).toBeUndefined(); // g2 was unplaced
  });

  it('rejects unreferenced or corrupt attachment files', async () => {
    await rejects(
      (j) => ((j.attachmentFiles as BackupSections['attachmentFiles'])[0].id = 'l1'),
      /isn't referenced/
    );
    await rejects(
      (j) => ((j.attachmentFiles as BackupSections['attachmentFiles'])[0].data = '%%%'),
      /corrupt data/
    );
  });
});

describe('describeImport', () => {
  it('states counts and that it overwrites', async () => {
    const { payload } = await fullPayload();
    const text = describeImport(payload);
    expect(text).toMatch(/OVERWRITE/);
    expect(text).toContain('2 goals, 1 sub-goal, 2 tasks, 1 time entry, 1 habit, 1 tracked day, 1 attached file');
    expect(text).not.toMatch(/no file contents/);
  });

  it('warns about file attachments without bytes', () => {
    const text = describeImport({ ...state, attachmentFiles: [] });
    expect(text).toMatch(/1 file attachment in the backup has no file contents/);
  });
});
