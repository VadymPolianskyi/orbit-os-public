// Side-effectful glue between the pure backup logic (exportImport.ts), the
// Zustand stores and the IndexedDB attachment blob store.

import { useGoalStore } from '../store/goalStore';
import { useHabitStore } from '../store/habitStore';
import { useHobbyStore } from '../store/hobbyStore';
import { getAttachmentBlob, replaceAllAttachmentBlobs } from './attachmentFiles';
import { base64ToBlob, backupFileName, buildBackupPayload, downloadJSON, type BackupSections } from './exportImport';

/** Builds a full backup (reading blobs from IndexedDB) and downloads it. */
export async function exportBackup(): Promise<{ missingFiles: number }> {
  const { paths, goals, subGoals, tasks, timeEntries } = useGoalStore.getState();
  const { habits, logs } = useHabitStore.getState();
  const { hobbies, sessions, limits, weights } = useHobbyStore.getState();
  const { payload, missingFiles } = await buildBackupPayload(
    { paths, goals, subGoals, tasks, timeEntries, habits, logs, hobbies: { hobbies, sessions, limits, weights } },
    getAttachmentBlob
  );
  downloadJSON(payload, backupFileName());
  return { missingFiles };
}

/**
 * Replaces all current data with a validated backup. Blobs go first, in one
 * atomic IndexedDB transaction that also clears stale ones — if that fails the
 * stores are never touched, so the app is never left half-restored.
 */
export async function restoreBackup(data: BackupSections): Promise<void> {
  const blobs = data.attachmentFiles.map((f) => ({ id: f.id, blob: base64ToBlob(f.data, f.mimeType) }));
  await replaceAllAttachmentBlobs(blobs);
  useGoalStore.setState({ paths: data.paths, goals: data.goals, subGoals: data.subGoals, tasks: data.tasks, timeEntries: data.timeEntries });
  useHabitStore.setState({ habits: data.habits, logs: data.logs });
  if (data.hobbies) useHobbyStore.setState(data.hobbies); // an older file has none: keep the current ones
}
