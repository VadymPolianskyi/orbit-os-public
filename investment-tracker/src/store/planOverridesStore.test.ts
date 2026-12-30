// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { adoptOldPlans, OLD_PLAN_KEY, usePlanOverridesStore } from './planOverridesStore';
import { INVESTMENT_SYNC_KEYS } from '../sync/appSync';
import { ALL_PERSISTED_STORES } from '../sync/persistedStores';

const plans = () => usePlanOverridesStore.getState().byPlan;
beforeEach(() => {
  localStorage.clear();
  usePlanOverridesStore.setState({ byPlan: {} });
});

it('the typed plan figures are synced, so they are in the backups', () => {
  expect(INVESTMENT_SYNC_KEYS).toContain('investment-plan-overrides');
});

it('every synced store has its key listed, and every key its store', () => {
  const names = ALL_PERSISTED_STORES.map((s) => (s as unknown as { persist: { getOptions: () => { name?: string } } }).persist.getOptions().name);
  expect([...names].sort()).toEqual([...INVESTMENT_SYNC_KEYS].sort());
});

describe('figures this browser kept to itself', () => {
  it('are handed over once; what the server has wins, and a reset stays reset', () => {
    localStorage.setItem(OLD_PLAN_KEY, JSON.stringify({ 'w1|USD': { monthly: 100, target: 5000 }, 'w2|BRL': { years: 5 } }));
    usePlanOverridesStore.setState({ byPlan: { 'w2|BRL': { years: 20 } } });
    adoptOldPlans();
    expect(plans()).toEqual({ 'w1|USD': { monthly: 100, target: 5000 }, 'w2|BRL': { years: 20 } });
    expect(localStorage.getItem(OLD_PLAN_KEY)).toContain('5000');
    usePlanOverridesStore.getState().reset('w1|USD');
    adoptOldPlans();
    expect(plans()).toEqual({ 'w2|BRL': { years: 20 } });
  });

  it('an unreadable old value changes nothing', () => {
    localStorage.setItem(OLD_PLAN_KEY, '{oops');
    adoptOldPlans();
    expect(plans()).toEqual({});
  });
});

it('changes one figure and keeps the others', () => {
  usePlanOverridesStore.getState().setOverride('w|USD', { monthly: 10 });
  usePlanOverridesStore.getState().setOverride('w|USD', { years: 3 });
  expect(plans()).toEqual({ 'w|USD': { monthly: 10, years: 3 } });
});
