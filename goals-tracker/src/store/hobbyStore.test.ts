// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { hobbyFromPreset } from '../data/hobbyPresets';
import { useGoalStore } from './goalStore';
import { DEFAULT_WEIGHTS, useHobbyStore } from './hobbyStore';

const store = () => useHobbyStore.getState();
const add = (key: Parameters<typeof hobbyFromPreset>[0]) => store().addHobby(hobbyFromPreset(key, 'active'));

beforeEach(() => {
  localStorage.clear();
  useHobbyStore.setState({ hobbies: [], sessions: [], limits: {}, weights: DEFAULT_WEIGHTS });
  useGoalStore.setState({ paths: [], goals: [], subGoals: [], tasks: [], timeEntries: [] });
});

describe('hobbyStore', () => {
  it('starts empty: nobody gets made-up hobbies', () => {
    expect(useHobbyStore.getInitialState()).toMatchObject({ hobbies: [], sessions: [] });
  });

  it('deleting takes its sessions along, and Undo puts both back in place', () => {
    const [a, b, c] = [add('gym'), add('sailing'), add('dance')];
    store().logSession(b, '2026-03-01', 60);
    store().logSession(a, '2026-03-02', 60);
    const undo = store().deleteHobby(b);
    expect(store().hobbies.map((h) => h.id)).toEqual([a, c]);
    expect(store().sessions.map((s) => s.hobbyId)).toEqual([a]);
    undo();
    undo(); // a second click changes nothing
    expect(store().hobbies.map((h) => h.id)).toEqual([a, b, c]);
    expect(store().sessions.map((s) => s.hobbyId).sort()).toEqual([a, b].sort());
  });

  it('adds and ticks off what is in the way', () => {
    const id = add('cycling');
    store().addBlocker(id, 'Buy a bike');
    const [blocker] = store().hobbies[0].blockers;
    store().toggleBlocker(id, blocker.id);
    expect(store().hobbies[0].blockers).toEqual([{ id: blocker.id, title: 'Buy a bike', done: true }]);
  });

  it('deleting the linked goal unlinks the hobby', () => {
    const id = add('jetski');
    const goalId = useGoalStore.getState().addGoal({ title: 'Licence' });
    store().updateHobby(id, { linkedGoalId: goalId });
    useGoalStore.getState().deleteGoal(goalId);
    expect(store().hobbies[0].linkedGoalId).toBeUndefined();
  });

  it('follows its goal when that becomes a sub-goal of another', () => {
    const id = add('jetski');
    const goalId = useGoalStore.getState().addGoal({ title: 'Licence' });
    const parent = useGoalStore.getState().addGoal({ title: 'Water sports' });
    store().updateHobby(id, { linkedGoalId: goalId });
    expect(useGoalStore.getState().convertGoalToSubGoal(goalId, { goalId: parent })).toBe(true);
    expect(store().hobbies[0].linkedGoalId).toBe(parent);
  });
});
