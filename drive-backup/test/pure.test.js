import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { nextRun } = require('../schedule.js');
const { nameFor, timeOf, toRemove } = require('../retention.js');
const { badSetting, DEFAULT_SETTINGS } = require('../store.js');
const { reasonFor } = require('../rclone.js');

const iso = (ms) => new Date(ms).toISOString();
const at = (s) => Date.parse(s);
const S = (over) => ({ ...DEFAULT_SETTINGS, ...over });

describe('nextRun', () => {
  it('daily: today if still ahead, else tomorrow, in the person’s time zone', () => {
    const s = S({ mode: 'daily', at: '04:15' }); // São Paulo = UTC-3
    expect(iso(nextRun(s, at('2026-12-30T07:00:00Z')))).toBe('2026-12-30T07:15:00.000Z');
    expect(iso(nextRun(s, at('2026-12-30T07:15:00Z')))).toBe('2026-12-31T07:15:00.000Z');
    // 22:30 on the 30th there, already the 31st in UTC
    expect(iso(nextRun(s, at('2026-12-31T01:30:00Z')))).toBe('2026-12-31T07:15:00.000Z');
  });
  it('weekly: the chosen weekday, a week later when today’s time has passed', () => {
    const s = S({ mode: 'weekly', weekday: 3, at: '04:15' }); // 2026-12-30 is a Wednesday
    expect(iso(nextRun(s, at('2026-12-30T07:00:00Z')))).toBe('2026-12-30T07:15:00.000Z');
    expect(iso(nextRun(s, at('2026-12-30T08:00:00Z')))).toBe('2027-01-06T07:15:00.000Z');
  });
  it('every few hours, and off', () => {
    expect(iso(nextRun(S({ mode: 'hours', everyHours: 6 }), at('2026-12-30T07:00:00Z')))).toBe('2026-12-30T13:00:00.000Z');
    expect(nextRun(S({ mode: 'off' }), 0)).toBeNull();
  });
  it('keeps the wall-clock time across a clock change', () => {
    const s = S({ mode: 'daily', at: '04:15', timeZone: 'Europe/Helsinki' }); // summer time from 2026-03-29
    expect(iso(nextRun(s, at('2026-03-28T03:00:00Z')))).toBe('2026-03-29T01:15:00.000Z');
    expect(iso(nextRun(s, at('2026-03-29T03:00:00Z')))).toBe('2026-03-30T01:15:00.000Z');
  });
});

describe('retention', () => {
  const now = at('2026-12-30T07:15:00Z');
  const daysAgo = (n) => nameFor(new Date(now - n * 86400000));
  it('names carry their time; anything else is not ours', () => {
    expect(nameFor(new Date(now))).toBe('orbit-2026-12-30T071500Z.tar.gz');
    expect(timeOf('orbit-2026-12-30T071500Z.tar.gz')).toBe(now);
    for (const n of ['photo.jpg', '../orbit-2026-12-30T071500Z.tar.gz', 'orbit-2026-12-30.tar.gz']) expect(timeOf(n)).toBeNull();
  });
  it('removes what is older than the limit, and never a file that isn’t ours', () => {
    const names = [...Array(40).keys()].map(daysAgo);
    expect(toRemove([...names, 'taxes.pdf'], { keepDays: 30, keepAtLeast: 5, keepMonthly: 0 }, now)).toEqual(names.slice(31));
  });
  it('after a long outage the newest copies stay, however old', () => {
    const names = [100, 101, 102, 103].map(daysAgo);
    expect(toRemove(names, { keepDays: 7, keepAtLeast: 3, keepMonthly: 0 }, now)).toEqual([daysAgo(103)]);
  });
  it('keeps the last copy of each month', () => {
    const names = [...Array(120).keys()].map(daysAgo);
    const gone = toRemove(names, { keepDays: 7, keepAtLeast: 1, keepMonthly: 3 }, now);
    const kept = names.filter((n) => !gone.includes(n));
    expect(kept).toContain('orbit-2026-11-30T071500Z.tar.gz');
    expect(kept).toContain('orbit-2026-10-31T071500Z.tar.gz');
    expect(kept).toHaveLength(8 + 2);
  });
  it('0 days = keep everything', () => {
    expect(toRemove([5, 500, 5000].map(daysAgo), { keepDays: 0, keepAtLeast: 1, keepMonthly: 0 }, now)).toEqual([]);
  });
});

describe('settings', () => {
  it('accepts good values and names the bad one', () => {
    expect(badSetting(DEFAULT_SETTINGS)).toBeNull();
    for (const [k, v] of Object.entries({ mode: 'yearly', everyHours: 5, at: '25:00', weekday: 7, timeZone: 'Mars/Base', keepDays: -1, keepAtLeast: 0, keepMonthly: 1.5, exclude: ['../x'], tokens: {} })) {
      expect(badSetting({ [k]: v })).toBe(k);
    }
    expect(badSetting([])).toBe('settings');
  });
});

it('tells the person what went wrong from rclone’s messages', () => {
  expect(reasonFor("googleapi: Error 403: The user's Drive storage quota has been exceeded., storageQuotaExceeded")).toBe('DRIVE_FULL');
  expect(reasonFor('oauth2: "invalid_grant" "Token has been expired or revoked."')).toBe('RECONNECT');
  expect(reasonFor('dial tcp: lookup www.googleapis.com: no such host')).toBe('OFFLINE');
  expect(reasonFor('something new')).toBe('UPLOAD');
});
