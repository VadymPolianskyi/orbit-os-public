// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./attachmentFiles', () => ({
  deleteAttachmentBlob: vi.fn(() => Promise.resolve()),
  getAttachmentBlob: vi.fn(() => Promise.resolve(undefined)),
  replaceAllAttachmentBlobs: vi.fn(() => Promise.resolve()),
}));

import { blankHobby } from '../data/hobbyPresets';
import { DEFAULT_WEIGHTS, useHobbyStore } from '../store/hobbyStore';
import { restoreBackup } from './backupActions';
import { buildBackupPayload, validateImport } from './exportImport';
import { checkHobbies, type HobbiesBackup } from './hobbyBackup';
import type { Hobby } from '../types';

const sailing: Hobby = {
  ...blankHobby('return'),
  id: 'h1',
  name: 'Sailing',
  createdAt: '2026-01-01T00:00:00.000Z',
  health: { mind: 3 },
  slots: [{ id: 's', day: 6, time: '09:00', minutes: 120 }],
  experience: [{ id: 'e', amount: 10, unit: 'lesson' }],
  blockers: [{ id: 'b', title: 'Find a school', done: false, cost: 100 }],
  startsOn: '2027-02-01',
  school: { name: 'Club', link: 'example.com' },
  costs: [{ id: 'c', title: 'Lessons', amount: 120, every: 'session', firstOn: '2027-02-10', bill: { id: 'hobby-c', own: true, categoryId: 'fun', since: '2027-01' } }],
};
const section = (): HobbiesBackup => structuredClone({ hobbies: [sailing], sessions: [{ id: 'x', hobbyId: 'h1', date: '2026-03-01' }], limits: { weeklyHours: 8 }, weights: DEFAULT_WEIGHTS });
const empty = { paths: [], goals: [], subGoals: [], tasks: [], timeEntries: [], habits: [], logs: {} };

beforeEach(() => useHobbyStore.setState({ hobbies: [], sessions: [], limits: {}, weights: DEFAULT_WEIGHTS }));

describe('hobbies in a backup', () => {
  it('come back exactly as they were', async () => {
    const { payload } = await buildBackupPayload({ ...empty, hobbies: section() }, async () => undefined);
    const result = validateImport(JSON.parse(JSON.stringify(payload)));
    if (!result.ok) throw new Error(result.error);
    await restoreBackup(result.data);
    expect(useHobbyStore.getState()).toMatchObject(section());
  });

  it('a file from before hobbies leaves the current ones alone', async () => {
    useHobbyStore.setState(section());
    const result = validateImport({ app: 'goals-tracker', version: 2, ...empty });
    if (!result.ok) throw new Error(result.error);
    await restoreBackup(result.data);
    expect(useHobbyStore.getState().hobbies.map((h) => h.id)).toEqual(['h1']);
  });

  it.each([
    ['a cost of nothing', (s) => Object.assign(s.hobbies[0].costs![0], { amount: 0 })],
    ['an unknown status', (s) => Object.assign(s.hobbies[0], { status: 'someday' })],
    ['energy over 100', (s) => Object.assign(s.hobbies[0], { energy: 140 })],
    ['an unknown health area', (s) => Object.assign(s.hobbies[0].health, { luck: 2 })],
    ['a slot on no day of the week', (s) => Object.assign(s.hobbies[0].slots[0], { day: 7 })],
    ['a missing list', (s) => Object.assign(s.hobbies[0], { blockers: undefined })],
    ['a repeated id', (s) => s.hobbies.push(sailing)],
    ['a session of no hobby', (s) => Object.assign(s.sessions[0], { hobbyId: 'gone' })],
    ['a malformed session date', (s) => Object.assign(s.sessions[0], { date: 'yesterday' })],
    ['missing weights', (s) => Object.assign(s, { weights: {} })],
  ] as [string, (s: HobbiesBackup) => unknown][])('refuses %s', (_, damage) => {
    const s = section();
    expect(checkHobbies(s)).toBeNull();
    damage(s);
    expect(checkHobbies(s)).toMatch(/invalid file/i);
  });
});
