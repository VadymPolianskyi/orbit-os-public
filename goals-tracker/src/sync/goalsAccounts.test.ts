// @vitest-environment jsdom
// Goals are per person and fully separate. A new person starts with an empty roadmap and
// NO habits: the habit store's built-in default is the owner's legacy history.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createSyncClient } from './syncClient';
import { FakeSyncServer } from './syncTestKit';
import { GOALS_EMPTY_DOC, GOALS_SYNC_KEYS } from './appSync';
import { LEGACY_HABITS } from '../data/legacyHabitsSeed';

let server: FakeSyncServer;
const client = (person: string) =>
  createSyncClient({
    app: 'goals',
    kind: 'person',
    keys: GOALS_SYNC_KEYS,
    emptyDoc: GOALS_EMPTY_DOC,
    storage: localStorage,
    fetchImpl: server.fetchFor(person),
  });

/** Loads the real stores the way main.tsx does: after the boot. */
async function loadStores() {
  vi.resetModules();
  const [{ useHabitStore }, { useGoalStore }] = await Promise.all([import('../store/habitStore'), import('../store/goalStore')]);
  return { habits: useHabitStore.getState(), goals: useGoalStore.getState() };
}

beforeEach(() => {
  localStorage.clear();
  server = new FakeSyncServer();
});

describe('a person with no goals document yet', () => {
  it('the legacy habit seed really is the store default (what this guards against)', async () => {
    expect(LEGACY_HABITS.length).toBeGreaterThan(0);
    const { habits } = await loadStores();
    expect(habits.habits.length).toBe(LEGACY_HABITS.length);
  });

  it('Joyce starts with no habits and no goals, and that empty document is saved as hers', async () => {
    const c = client('joyce');
    expect(await c.boot()).toMatchObject({ source: 'new', scope: 'joyce', readOnly: false });
    const { habits, goals } = await loadStores();
    expect(habits.habits).toEqual([]);
    expect(habits.logs).toEqual({});
    expect(goals.goals).toEqual([]);
    const { ALL_PERSISTED_STORES } = await import('./persistedStores');
    c.attach(ALL_PERSISTED_STORES);
    await c.flush();
    expect(server.doc('goals', 'joyce')?.data).toMatchObject({ 'goals-habits': { state: { habits: [] } } });
  });

  it("a browser that held Vadym's habits doesn't hand them to Joyce", async () => {
    // Vadym used this browser before (his data is in localStorage)...
    server.seed('goals', 'vadym', { 'goals-habits': { state: { habits: LEGACY_HABITS, logs: {} }, version: 1 } } as never);
    await client('vadym').boot();
    // ...then Joyce signs in here.
    await client('joyce').boot();
    const { habits } = await loadStores();
    expect(habits.habits).toEqual([]);
    expect(server.doc('goals', 'vadym')?.data).toMatchObject({ 'goals-habits': { state: { habits: LEGACY_HABITS } } });
  });

  it('Vadym gets his own document back', async () => {
    server.seed('goals', 'vadym', { 'goals-roadmap': { state: { goals: [{ id: 'g1', title: 'Casa' }] }, version: 2 } } as never);
    await client('vadym').boot();
    const { goals } = await loadStores();
    expect(goals.goals.map((g: { id: string }) => g.id)).toEqual(['g1']);
  });
});

describe('hobbies', () => {
  it("are saved in the person's own document, and a document from before them just has none", async () => {
    server.seed('goals', 'vadym', { 'goals-roadmap': { state: { goals: [] }, version: 2 } } as never);
    const c = client('vadym');
    await c.boot();
    await loadStores();
    const { useHobbyStore } = await import('../store/hobbyStore');
    const { blankHobby } = await import('../data/hobbyPresets');
    const { ALL_PERSISTED_STORES } = await import('./persistedStores');
    expect(useHobbyStore.getState().hobbies).toEqual([]);
    c.attach(ALL_PERSISTED_STORES);
    useHobbyStore.getState().addHobby({ ...blankHobby('try'), name: 'Sailing' });
    await c.flush();
    expect(server.doc('goals', 'vadym')?.data).toMatchObject({ 'goals-hobbies': { state: { hobbies: [{ name: 'Sailing', status: 'try' }] } } });
    expect(server.doc('goals', 'joyce')).toBeFalsy();
  });
});
