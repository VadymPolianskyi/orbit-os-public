// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EXPORT_VERSION,
  backupCounts,
  buildBackupPayload,
  describeBackup,
  downloadJSON,
  validateBackup,
} from './exportImport';
import type { BackupSections } from './exportImport';

const sections = (): BackupSections => ({
  foodEntries: [{ id: 'f1', date: '2026-09-01', meal: 'lunch', name: 'Rice', calories: 200, protein: 4, per100g: { calories: 130, protein: 2.7, carbs: 28, fat: 0.3 }, category: 'carb' }],
  workoutSessions: [{ id: 'w1', date: '2026-09-02', type: 'muaythai', name: 'Pads', durationMin: 60, caloriesBurned: 700, caloriesEstimated: true, syncId: 's1' }],
  bodyEntries: [{ id: 'b1', date: '2026-09-03', weight: 82.4 }],
  profile: { height: 180, birthYear: 1990, gender: 'male', bodyGoal: 'muscle', activityLevel: 'active' },
  goalTargets: [{ id: 'g1', date: '2000-01-01', calorieGoal: 2800, proteinGoal: 160 }],
  supplementEntries: [{ id: 's1', date: '2026-09-01', name: 'Creatine', amount: 5, unit: 'g' }],
  goals: [{ id: 'goal1', type: 'weight_target', target: 85, direction: 'reach', startDate: '2026-01-01', baseline: 80 }],
  recipes: [{
    id: 'r1', name: 'Shake', ingredients: [{
      id: 'i1', foodId: 'whey', foodName: 'Whey', grams: 30,
      caloriesPer100g: 400, proteinPer100g: 80, carbsPer100g: 8, fatPer100g: 6,
    }],
  }],
  photos: [{ id: 'p1', date: '2026-09-04', side: 'front', dataUrl: 'data:image/jpeg;base64,/9j/4AAQ' }],
});

/** A payload as it comes back from disk: serialized and re-parsed. */
const roundTrip = (data = sections()) => JSON.parse(JSON.stringify(buildBackupPayload(data)));

function expectError(json: unknown, match: RegExp) {
  const r = validateBackup(json);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.error).toMatch(match);
}

describe('buildBackupPayload', () => {
  it('stamps app, version and export time around every section', () => {
    const now = new Date('2026-09-22T10:00:00Z');
    const p = buildBackupPayload(sections(), now);
    expect(p).toMatchObject({ app: 'fitness-tracker', version: EXPORT_VERSION, exportedAt: '2026-09-22T10:00:00.000Z' });
    expect(Object.keys(p)).toEqual(expect.arrayContaining([
      'foodEntries', 'workoutSessions', 'bodyEntries', 'profile', 'goalTargets',
      'supplementEntries', 'goals', 'recipes', 'photos',
    ]));
  });
});

describe('validateBackup', () => {
  it('accepts its own export after a JSON round trip, photos included', () => {
    const r = validateBackup(roundTrip());
    expect(r).toEqual({ ok: true, data: sections() });
  });

  it('accepts empty lists and optional fields set to null', () => {
    const json = roundTrip({
      ...sections(),
      foodEntries: [], workoutSessions: [], photos: [], recipes: [],
      bodyEntries: [{ id: 'b', date: '2026-01-01', weight: null } as never],
    });
    expect(validateBackup(json).ok).toBe(true);
  });

  it('rejects things that are not a backup', () => {
    expectError(null, /not a Fitness backup/);
    expectError([], /not a Fitness backup/);
    expectError({ ...roundTrip(), app: 'finance-tracker' }, /not a Fitness backup/);
  });

  it('refuses the old unversioned export instead of half-restoring it', () => {
    expectError({ food: { state: { entries: [] } }, workouts: {}, body: {} }, /older version/);
  });

  it('checks the version', () => {
    expectError({ ...roundTrip(), version: undefined }, /"version"/);
    expectError({ ...roundTrip(), version: '1' }, /"version"/);
    expectError({ ...roundTrip(), version: EXPORT_VERSION + 1 }, /newer version/);
  });

  it.each([
    'foodEntries', 'workoutSessions', 'bodyEntries', 'goalTargets', 'supplementEntries', 'goals', 'recipes', 'photos',
  ])('requires the %s section', (key) => {
    const json = roundTrip();
    delete json[key];
    expectError(json, new RegExp(`"${key}" is missing`));
  });

  it('requires a valid profile', () => {
    expectError({ ...roundTrip(), profile: undefined }, /"profile"/);
    expectError({ ...roundTrip(), profile: { height: '180' } }, /profile field "height"/);
    expectError({ ...roundTrip(), profile: { height: 180, gender: 'x' } }, /profile field "gender"/);
  });

  it('names the malformed record and field', () => {
    const json = roundTrip();
    json.foodEntries[0].calories = 'lots';
    expectError(json, /food entry #1 is malformed \(field "calories"\)/);
  });

  it.each([
    ['foodEntries', 'meal', 'brunch'],
    ['workoutSessions', 'type', 'crossfit'],
    ['goals', 'type', 'daily_steps'],
    ['goals', 'direction', 'up'],
    ['photos', 'side', 'top'],
  ])('rejects an unknown %s.%s', (key, field, value) => {
    const json = roundTrip();
    json[key][0][field] = value;
    expectError(json, new RegExp(`field "${field}"`));
  });

  it('rejects malformed dates and non-finite numbers', () => {
    const a = roundTrip();
    a.bodyEntries[0].date = '03/09/2026';
    expectError(a, /body entry #1 .*"date"/);
    const b = roundTrip();
    b.bodyEntries[0].weight = 'heavy';
    expectError(b, /"weight"/);
  });

  it('accepts the anthropometric fields and type-checks them', () => {
    const ok = roundTrip();
    ok.bodyEntries[0] = { ...ok.bodyEntries[0], thigh: 56, arm: 40, bodyDensity: 1.06, skinfolds: { triceps: 10 } };
    expect(validateBackup(ok).ok).toBe(true);
    const bad = roundTrip();
    (bad.bodyEntries[0] as Record<string, unknown>).thigh = '56';
    expectError(bad, /"thigh"/);
  });

  it('rejects duplicate ids within a section', () => {
    const json = roundTrip();
    json.goals.push({ ...json.goals[0] });
    expectError(json, /share the id "goal1"/);
  });

  it('checks recipe ingredients', () => {
    const json = roundTrip();
    json.recipes[0].ingredients[0].grams = undefined;
    expectError(json, /recipe #1 has a malformed ingredient \(#1\)/);
  });

  it('only accepts embedded images as photos', () => {
    const json = roundTrip();
    json.photos[0].dataUrl = 'https://example.com/me.jpg';
    expectError(json, /photo #1 is not an embedded image/);
  });
});

describe('describeBackup / backupCounts', () => {
  it('lists counts per section with singular/plural', () => {
    expect(backupCounts(sections())).toEqual([
      '1 food entry', '1 workout', '1 body entry', '1 daily goal', '1 supplement log', '1 goal', '1 recipe', '1 photo',
    ]);
    expect(backupCounts({ ...sections(), photos: [], foodEntries: [] })).toContain('0 photos');
  });

  it('warns that current data and photos are replaced', () => {
    const text = describeBackup(sections());
    expect(text).toContain('1 food entry');
    expect(text).toMatch(/REPLACES all current data/);
    expect(text).toMatch(/photo/);
    expect(text).toMatch(/can’t be undone/);
  });
});

describe('downloadJSON', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clicks a download link and revokes the URL only after a delay', () => {
    vi.useFakeTimers();
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    downloadJSON({ a: 1 }, 'fitness-backup-2026-09-22.json');

    expect(click).toHaveBeenCalledOnce();
    const anchor = click.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(anchor.download).toBe('fitness-backup-2026-09-22.json');
    expect(anchor.isConnected).toBe(false);
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});
