// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The photo layer (server files, IndexedDB) is mocked: photoLibrary.test.ts covers it. Everything
// else (stores, persist → localStorage, payload/validation) is real.
vi.mock('../utils/photoLibrary', () => ({
  exportPhotos: vi.fn(),
  importPhotos: vi.fn(),
}));
vi.mock('../utils/exportImport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/exportImport')>()),
  downloadJSON: vi.fn(),
}));

import { applyStores, exportFullBackup, importFullBackup, snapshotStores } from './backup';
import type { StoreSections } from './backup';
import { exportPhotos, importPhotos } from '../utils/photoLibrary';
import { downloadJSON, validateBackup } from '../utils/exportImport';
import type { BackupSections } from '../utils/exportImport';
import { useFoodStore } from './foodStore';
import { useWorkoutStore } from './workoutStore';
import { useBodyStore } from './bodyStore';
import { useSupplementStore } from './supplementStore';
import { useGoalStore } from './goalStore';
import { useRecipeStore } from './recipeStore';

function storesOf(d: BackupSections): StoreSections {
  const copy: Partial<BackupSections> = { ...d };
  delete copy.photos;
  return copy as StoreSections;
}

const stores = [useFoodStore, useWorkoutStore, useBodyStore, useSupplementStore, useGoalStore, useRecipeStore] as const;

const data = (): BackupSections => ({
  foodEntries: [{ id: 'f1', date: '2026-09-01', meal: 'lunch', name: 'Rice', calories: 200 }],
  workoutSessions: [{ id: 'w1', date: '2026-09-02', type: 'gym', name: 'Push', durationMin: 60 }],
  bodyEntries: [{ id: 'b1', date: '2026-09-03', weight: 82 }],
  profile: { height: 180, name: 'V' },
  goalTargets: [{ id: 'g1', date: '2026-01-01', calorieGoal: 2500 }],
  supplementEntries: [{ id: 's1', date: '2026-09-01', name: 'Creatine', amount: 5, unit: 'g' }],
  goals: [{ id: 'goal1', type: 'daily_protein', target: 150, direction: 'min', startDate: '2026-01-01' }],
  recipes: [{ id: 'r1', name: 'Shake', ingredients: [] }],
  photos: [{ id: 'p1', date: '2026-09-04', dataUrl: 'data:image/png;base64,iVBOR' }],
});

beforeEach(() => {
  localStorage.clear();
  for (const s of stores) (s.setState as (v: unknown, replace: boolean) => void)(s.getInitialState(), true);
  vi.mocked(exportPhotos).mockReset();
  vi.mocked(importPhotos).mockReset();
  vi.mocked(downloadJSON).mockReset();
});

describe('snapshotStores / applyStores', () => {
  it('round-trips every persisted store', () => {
    const rest = storesOf(data());
    applyStores(rest);
    expect(snapshotStores()).toEqual(rest);
  });

  it('writes through to localStorage via persist', () => {
    const rest = storesOf(data());
    applyStores(rest);
    expect(JSON.parse(localStorage.getItem('fitness-recipes')!).state.recipes).toEqual(rest.recipes);
    expect(JSON.parse(localStorage.getItem('fitness-body')!).state.profile).toEqual({ height: 180, name: 'V' });
  });

  it('keeps store actions intact after applying', () => {
    const rest = storesOf(data());
    applyStores(rest);
    useFoodStore.getState().deleteEntry('f1');
    expect(useFoodStore.getState().entries).toEqual([]);
  });
});

describe('exportFullBackup', () => {
  it('downloads stores + photos as a payload that validates back to the same data', async () => {
    const d = data();
    applyStores(storesOf(d));
    vi.mocked(exportPhotos).mockResolvedValue(d.photos);

    await exportFullBackup();

    expect(downloadJSON).toHaveBeenCalledOnce();
    const [payload, filename] = vi.mocked(downloadJSON).mock.calls[0];
    expect(filename).toMatch(/^fitness-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(validateBackup(JSON.parse(JSON.stringify(payload)))).toEqual({ ok: true, data: d });
  });

  it('does not download anything when photos cannot be read', async () => {
    vi.mocked(exportPhotos).mockRejectedValue(new Error('IndexedDB is not available'));
    await expect(exportFullBackup()).rejects.toThrow(/not available/);
    expect(downloadJSON).not.toHaveBeenCalled();
  });
});

describe('importFullBackup', () => {
  it('replaces photos and every store', async () => {
    useRecipeStore.getState().addRecipe({ name: 'Old', ingredients: [] });
    vi.mocked(importPhotos).mockResolvedValue();
    const d = data();

    await importFullBackup(d);

    expect(importPhotos).toHaveBeenCalledWith(d.photos);
    expect(snapshotStores()).toEqual(storesOf(d));
  });

  it('leaves the stores untouched when writing photos fails', async () => {
    useRecipeStore.getState().addRecipe({ name: 'Keep me', ingredients: [] });
    const before = snapshotStores();
    vi.mocked(importPhotos).mockRejectedValue(new Error('QuotaExceededError'));

    await expect(importFullBackup(data())).rejects.toThrow(/Quota/);
    expect(snapshotStores()).toEqual(before);
  });
});
