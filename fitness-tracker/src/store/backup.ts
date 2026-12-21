import { useFoodStore } from './foodStore';
import { useWorkoutStore } from './workoutStore';
import { useBodyStore } from './bodyStore';
import { useSupplementStore } from './supplementStore';
import { useGoalStore } from './goalStore';
import { useRecipeStore } from './recipeStore';
import { loadPhotos, replaceAllPhotos } from '../utils/photoDb';
import { backupFilename, buildBackupPayload, downloadJSON } from '../utils/exportImport';
import type { BackupSections } from '../utils/exportImport';

// The only place that reads/writes every store for backup purposes. Every
// persisted store is listed here — if you add one, add it to BackupSections
// (utils/exportImport.ts) and to both functions below. workoutSyncStore is
// ephemeral and intentionally absent.

export type StoreSections = Omit<BackupSections, 'photos'>;

export function snapshotStores(): StoreSections {
  const body = useBodyStore.getState();
  return {
    foodEntries: useFoodStore.getState().entries,
    workoutSessions: useWorkoutStore.getState().sessions,
    bodyEntries: body.entries,
    profile: body.profile,
    goalTargets: body.goalTargets,
    supplementEntries: useSupplementStore.getState().entries,
    goals: useGoalStore.getState().goals,
    recipes: useRecipeStore.getState().recipes,
  };
}

/** Replaces every store's data (persist writes it through to localStorage). */
export function applyStores(data: StoreSections): void {
  useFoodStore.setState({ entries: data.foodEntries });
  useWorkoutStore.setState({ sessions: data.workoutSessions });
  useBodyStore.setState({ entries: data.bodyEntries, profile: data.profile, goalTargets: data.goalTargets });
  useSupplementStore.setState({ entries: data.supplementEntries });
  useGoalStore.setState({ goals: data.goals });
  useRecipeStore.setState({ recipes: data.recipes });
}

/** Stores + IndexedDB photos, downloaded as one versioned JSON file. */
export async function exportFullBackup(): Promise<BackupSections> {
  const sections: BackupSections = { ...snapshotStores(), photos: await loadPhotos() };
  downloadJSON(buildBackupPayload(sections), backupFilename());
  return sections;
}

/**
 * Photos go first: they're the step that can fail (IndexedDB quota/availability),
 * and replaceAllPhotos is a single transaction — so a failure leaves both photos
 * and stores exactly as they were.
 */
export async function importFullBackup(data: BackupSections): Promise<void> {
  const { photos, ...stores } = data;
  await replaceAllPhotos(photos);
  applyStores(stores);
}
