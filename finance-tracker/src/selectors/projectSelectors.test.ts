import { describe, expect, it } from 'vitest';
import { costMoney, coverFile, moneyByMonth, moneyBySource, nextSteps, projectMoney, projectProgress, projectRange, sortedStages, stageTiming } from './projectSelectors';
import type { Project, ProjectCost, ProjectStage } from '../types/projects';

const cost = (x: Partial<ProjectCost>): ProjectCost => ({ id: 'c', name: 'Cost', estimate: 1000, payments: [], ...x });
const stage = (x: Partial<ProjectStage>): ProjectStage => ({ id: 's', name: 'Stage', status: 'planned', costs: [], notes: [], lists: [], links: [], files: [], ...x });
const project = (x: Partial<Project>): Project => ({ id: 'p', name: 'House', color: '#000000', createdAt: '2026-01-01', sources: [], stages: [], notes: [], lists: [], links: [], files: [], ...x });
const pay = (date: string, amount: number, sourceId?: string) => ({ id: `${date}-${amount}`, date, amount, sourceId });
const rows = (p: Project, now: string) => [...moneyByMonth(p, now).months.values()].sort((a, b) => a.ym.localeCompare(b.ym)).map((m) => [m.ym, m.paid, m.toPay]);

describe('money', () => {
  it('counts what is paid and what is left; settled closes a cheaper cost, overpaying raises the forecast', () => {
    expect(costMoney(cost({ payments: [pay('2027-01-05', 300)] }))).toEqual({ estimate: 1000, paid: 300, remaining: 700, forecast: 1000 });
    expect(costMoney(cost({ payments: [pay('2027-01-05', 800)], settled: true }))).toMatchObject({ remaining: 0, forecast: 800 });
    expect(costMoney(cost({ payments: [pay('2027-01-05', 1200)] }))).toMatchObject({ remaining: 0, forecast: 1200 });
  });

  it('keeps the reserve on what is not paid yet, and compares the total with the budget', () => {
    const p = project({ budget: 1500, reservePct: 10, stages: [stage({ costs: [cost({ payments: [pay('2027-01-05', 400)] }), cost({ id: 'd', estimate: 1000 })] })] });
    expect(projectMoney(p)).toMatchObject({ forecast: 2000, reserve: 160, total: 2160, left: -660 });
    expect(projectMoney(project({}))).not.toHaveProperty('left');
  });

  it('puts money in the cost month, spreads the rest over the stage, and never into the past', () => {
    const s = { start: '2027-01', end: '2027-04' };
    expect(rows(project({ stages: [stage({ ...s, costs: [cost({ month: '2027-03' })] })] }), '2027-01')).toEqual([['2027-03', 0, 1000]]);
    expect(rows(project({ stages: [stage({ ...s, costs: [cost({ estimate: 1001 })] })] }), '2027-02')).toEqual([['2027-02', 0, 333], ['2027-03', 0, 333], ['2027-04', 0, 335]]);
    expect(rows(project({ stages: [stage({ ...s, costs: [cost({ month: '2027-01', payments: [pay('2027-01-31', 400)] })] })] }), '2027-06')).toEqual([['2027-01', 400, 0], ['2027-06', 0, 600]]);
    expect(rows(project({ stages: [stage({ ...s, costs: [cost({})] })] }), '2028-01')).toEqual([['2028-01', 0, 1000]]);
    expect(moneyByMonth(project({ stages: [stage({ costs: [cost({})] })] }), '2027-01').undated).toBe(1000);
  });

  it('counts a payment where it was paid from, and a deleted source as none', () => {
    const p = project({ sources: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], stages: [stage({ costs: [cost({ sourceId: 'a', payments: [pay('2027-01-05', 300, 'b')] }), cost({ id: 'x', sourceId: 'gone' })] })] });
    const use = moneyBySource(p);
    expect(use.get('a')).toMatchObject({ used: 0, needed: 700 });
    expect(use.get('b')).toMatchObject({ used: 300, needed: 300 });
    expect(use.get(null)).toMatchObject({ needed: 1000 });
  });
});

describe('stages', () => {
  it('are ordered by date with undated ones last', () => {
    const p = project({ stages: [stage({ id: 'none' }), stage({ id: 'late', start: '2028-01', end: '2028-02' }), stage({ id: 'first', start: '2027-12', end: '2028-05' })] });
    expect(sortedStages(p).map((s) => s.id)).toEqual(['first', 'late', 'none']);
    expect(projectRange(p)).toEqual({ start: '2027-12', end: '2028-05' });
    expect(projectRange(project({}))).toBeNull();
  });

  it('know whether they are late, should have started, or are fine', () => {
    const s = (x: Partial<ProjectStage>) => stageTiming(stage({ start: '2027-03', end: '2027-05', ...x }), '2027-04');
    expect(s({})).toBe('startLate');
    expect(s({ status: 'doing' })).toBe('doing');
    expect(s({ status: 'doing', end: '2027-03' })).toBe('late');
    expect(s({ status: 'done', end: '2027-03' })).toBe('done');
    expect(s({ start: '2027-04' })).toBe('planned');
    expect(stageTiming(stage({}), '2027-04')).toBe('undated');
  });

  it('progress is the average of the stages, from their ticked items', () => {
    const lists = [{ id: 'l', name: 'L', kind: 'check' as const, items: [{ id: '1', text: 'a', done: true }, { id: '2', text: 'b' }] }, { id: 'm', name: 'M', kind: 'plain' as const, items: [{ id: '3', text: 'c' }] }];
    expect(projectProgress(project({ stages: [stage({ status: 'done' }), stage({ id: 't', lists }), stage({ id: 'u' }), stage({ id: 'v' })] }))).toBe(0.375);
    expect(projectProgress(project({}))).toBe(0);
  });
});

it('next steps: late first, then by date, and nothing from later stages or done ones', () => {
  const list = (id: string, items: { id: string; text: string; due?: string; done?: boolean }[]) => [{ id, name: id, kind: 'check' as const, items }];
  const p = project({
    stages: [
      stage({ id: 'now', status: 'doing', start: '2027-03', end: '2027-05', lists: list('l1', [{ id: 'any', text: 'Any time' }, { id: 'due', text: 'Due', due: '2027-04-20' }, { id: 'ticked', text: 'x', done: true }]), costs: [cost({ id: 'latecost', month: '2027-03' })] }),
      stage({ id: 'soon', start: '2027-05', end: '2027-06', lists: list('l2', [{ id: 'later', text: 'Later' }]) }),
      stage({ id: 'far', start: '2027-09', end: '2027-10', costs: [cost({ id: 'farcost' })], lists: list('l3', [{ id: 'early', text: 'Order early', due: '2027-05-02' }]) }),
      stage({ id: 'done', status: 'done', lists: list('l4', [{ id: 'old', text: 'old' }]) }),
    ],
  });
  expect(nextSteps(p, '2027-04-10').map((n) => [n.key, n.late])).toEqual([['latecost', true], ['due', false], ['early', false], ['start-soon', false], ['any', false]]);
});

it('the cover is the chosen picture, else the newest one, never a PDF', () => {
  const file = (id: string, createdAt: string, mime = 'image/jpeg') => ({ id, name: id, mime, size: 1, createdAt });
  const p = project({ files: [file('a', '2027-01-01')], stages: [stage({ files: [file('b', '2027-02-01'), file('pdf', '2027-03-01', 'application/pdf')] })] });
  expect(coverFile(p)?.id).toBe('b');
  expect(coverFile({ ...p, coverFileId: 'a' })?.id).toBe('a');
  expect(coverFile({ ...p, coverFileId: 'deleted' })?.id).toBe('b');
});
