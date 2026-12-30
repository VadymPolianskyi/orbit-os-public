import { describe, it, expect } from 'vitest';
import { copiesKept, needsAttention, percent, size, type BackupPlan, type BackupStatus } from './backup';

const plan = (p: Partial<BackupPlan> = {}): BackupPlan => ({ mode: 'daily', everyHours: 12, at: '04:15', weekday: 0, timeZone: 'America/Sao_Paulo', keepDays: 30, keepAtLeast: 5, keepMonthly: 12, exclude: [], ...p });
const run = (status: 'ok' | 'failed' | 'cancelled', kind: 'backup' | 'verify' = 'backup') => ({ kind, status, trigger: 'schedule' as const, startedAt: 0, endedAt: 0 });
const status = (s: Partial<BackupStatus>) => ({ connected: true, keySaved: true, retrying: false, history: [], ...s }) as unknown as BackupStatus;

describe('backup', () => {
  it('estimates how many copies a plan keeps', () => {
    expect(copiesKept(plan())).toBe(30 + 11);
    expect(copiesKept(plan({ mode: 'hours', keepDays: 7, keepMonthly: 0 }))).toBe(14);
    expect(copiesKept(plan({ mode: 'weekly', keepDays: 7, keepMonthly: 0 }))).toBe(5);
    expect(copiesKept(plan({ keepDays: 0 }))).toBeNull();
  });
  it('asks for the owner only when they can do something', () => {
    expect(needsAttention(status({ connected: false }))).toBe(false); // never set up
    expect(needsAttention(status({ connected: false, history: [run('ok')] }))).toBe(true);
    expect(needsAttention(status({ keySaved: false }))).toBe(true);
    expect(needsAttention(status({ history: [run('failed'), run('ok')] }))).toBe(true);
    expect(needsAttention(status({ history: [run('failed')], retrying: true }))).toBe(false);
    expect(needsAttention(status({ history: [run('cancelled'), run('failed', 'verify'), run('ok')] }))).toBe(false);
  });
  it('percent and sizes', () => {
    const job = { kind: 'backup' as const, phase: 'uploading', startedAt: 0, speed: null, eta: null };
    expect(percent({ ...job, done: 50, total: 200 })).toBe(25);
    expect(percent({ ...job, done: 201, total: 200 })).toBe(100);
    expect(percent({ ...job, done: 5, total: null })).toBeNull();
    expect([0, 999, 1500, 95_000_000, 16_106_127_360].map(size)).toEqual(['0 B', '999 B', '1.5 KB', '95.0 MB', '16.1 GB']);
  });
});
