// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { hobbyFromPreset } from '../data/hobbyPresets';
import { useGoalStore } from './goalStore';
import { DEFAULT_WEIGHTS, useHobbyStore } from './hobbyStore';
import { billsToSend, type FinanceBill } from '../utils/hobbyBills';
import type { HobbyCost } from '../types';

const store = () => useHobbyStore.getState();
const add = (key: Parameters<typeof hobbyFromPreset>[0]) => store().addHobby(hobbyFromPreset(key, 'active'));

beforeEach(() => {
  localStorage.clear();
  useHobbyStore.setState({ hobbies: [], sessions: [], limits: {}, weights: DEFAULT_WEIGHTS, billRemovals: [] });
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

describe('the plan and the week', () => {
  it('moving can be undone, back to exactly where it was', () => {
    const id = store().addHobby({ ...hobbyFromPreset('dance', 'try'), startsOn: '2027-02-01' });
    const undo = store().moveTo(id, 'later');
    expect(store().hobbies[0]).toMatchObject({ status: 'try', later: true, startsOn: undefined });
    undo();
    expect(store().hobbies[0]).toMatchObject({ status: 'try', later: undefined, startsOn: '2027-02-01' });
  });

  it('saves several days at once, changes one in place and removes one', () => {
    const id = add('gym');
    store().saveSlots(id, [{ id: 'a', day: 1, minutes: 60 }, { id: 'b', day: 3, minutes: 60 }]);
    store().saveSlots(id, [{ id: 'a', day: 2, time: '07:00', minutes: 45 }]);
    expect(store().hobbies[0].slots).toEqual([{ id: 'a', day: 2, time: '07:00', minutes: 45 }, { id: 'b', day: 3, minutes: 60 }]);
    store().removeSlot(id, 'a');
    expect(store().hobbies[0].slots.map((s) => s.id)).toEqual(['b']);
  });
});

describe('payments in Finança', () => {
  const cost = (over: Partial<HobbyCost> = {}): HobbyCost => ({
    id: 'c', title: 'Fee', amount: 100, every: 'month', firstOn: '2027-01-10', bill: { id: 'hobby-c', own: true, categoryId: 'fun', since: '2027-01' }, ...over,
  });
  const waiting = () => billsToSend(store().hobbies, store().billRemovals);
  const confirmAll = () => waiting().forEach((m) => store().billDone(m.op === 'save' ? m.order.id : m.id, m.stamp));
  const saved = () => store().hobbies[0].costs![0];
  const bill = (over: Partial<FinanceBill> = {}): FinanceBill => ({ id: 'hobby-c', name: 'x', categoryId: 'fun', amount: 100, payDay: 10, once: false, amounts: {}, paidThisMonth: false, ...over });

  it('a new one waits until Finança confirms it; nothing else asks for it again', () => {
    const id = add('gym');
    store().saveCost(id, cost());
    expect(waiting()).toMatchObject([{ op: 'save', order: { id: 'hobby-c', name: 'Gym: Fee', amount: 100, payDay: 10, from: '2027-01' } }]);
    confirmAll();
    store().logSession(id, '2027-01-02');
    store().updateHobby(id, { wish: 5 });
    store().moveTo(id, 'later');
    expect(waiting()).toEqual([]);
  });

  it('the price, the name and the days of lessons are sent when they change', () => {
    const id = add('gym');
    store().saveCost(id, cost());
    confirmAll();
    store().saveCost(id, { ...saved(), amount: 120 });
    expect(waiting()).toMatchObject([{ order: { amount: 120 } }]);
    confirmAll();
    store().updateHobby(id, { name: 'Crossfit' });
    expect(waiting()).toMatchObject([{ order: { name: 'Crossfit: Fee' } }]);
    confirmAll();
    store().saveSlots(id, [{ id: 'a', day: 1, minutes: 60 }]);
    expect(waiting()).toEqual([]); // a monthly fee doesn't care about the days
    store().saveCost(id, { ...saved(), every: 'session' });
    confirmAll();
    store().saveSlots(id, [{ id: 'b', day: 4, minutes: 60 }]);
    expect(waiting()).toMatchObject([{ order: { every: 'session', weekdays: [1, 4] } }]);
  });

  it('an answer to an older change does not hide a newer one', () => {
    const id = add('gym');
    store().saveCost(id, cost());
    const [first] = waiting();
    store().saveCost(id, { ...saved(), amount: 130 });
    store().billDone('hobby-c', first.stamp);
    expect(waiting()).toMatchObject([{ order: { amount: 130 } }]);
  });

  it('keeps why Finança refused, until it is changed', () => {
    const id = add('gym');
    store().saveCost(id, cost());
    store().billDone('hobby-c', waiting()[0].stamp, 'category');
    expect(saved().bill).toMatchObject({ error: 'category', pending: undefined });
    expect(waiting()).toEqual([]);
    store().saveCost(id, { ...saved(), bill: { ...saved().bill!, categoryId: 'sport' } });
    expect(saved().bill!.error).toBeUndefined();
    expect(waiting()).toHaveLength(1);
  });

  it('a price changed in Finança comes back without being sent again, and is not undone by a later rename', () => {
    const id = add('gym');
    store().saveCost(id, cost());
    store().adoptBills([bill({ amount: 999 })]);
    expect(saved().amount).toBe(100); // our own change is still on its way
    confirmAll();
    store().adoptBills([bill({ amount: 150, payDay: 5 })]);
    expect(saved()).toMatchObject({ amount: 150, firstOn: '2027-01-05' });
    expect(waiting()).toEqual([]);
    store().updateHobby(id, { name: 'Crossfit' });
    expect(waiting()).toMatchObject([{ order: { amount: 150, payDay: 5 } }]);
  });

  it('a payment that was already there is only read', () => {
    const id = add('gym');
    store().saveCost(id, cost({ amount: 1, bill: { id: 'trainer', own: false } }));
    store().adoptBills([bill({ id: 'trainer', amount: 880 })]);
    store().updateHobby(id, { name: 'Crossfit' });
    store().deleteHobby(id, true);
    expect(waiting()).toEqual([]);
  });

  it('removing asks Finança to remove it only when told to', () => {
    const id = add('gym');
    store().saveCost(id, cost());
    confirmAll();
    const before = store().hobbies;
    store().removeCost(id, 'c', false);
    expect(waiting()).toEqual([]);
    useHobbyStore.setState({ hobbies: before });
    store().removeCost(id, 'c', true);
    expect(store().hobbies[0].costs).toEqual([]);
    expect(waiting()).toMatchObject([{ op: 'remove', id: 'hobby-c' }]);
    confirmAll();
    expect(waiting()).toEqual([]);
  });

  it('undoing a deletion makes the payment again, whether or not Finança had removed it', () => {
    for (const heard of [false, true]) {
      useHobbyStore.setState({ hobbies: [], billRemovals: [] });
      const id = add('gym');
      store().saveCost(id, cost());
      confirmAll();
      const undo = store().deleteHobby(id, true);
      if (heard) confirmAll();
      undo();
      expect(waiting()).toMatchObject([{ op: 'save', order: { id: 'hobby-c' } }]);
    }
  });
});
