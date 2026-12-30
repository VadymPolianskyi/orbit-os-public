// Side-effectful glue between the pure backup logic (exportImport.ts), the
// Zustand stores and the attached files (attachmentStorage.ts).

import { useGoalStore } from '../store/goalStore';
import { useHabitStore } from '../store/habitStore';
import { useHobbyStore } from '../store/hobbyStore';
import { SYNC_ENABLED } from '../sync/appSync';
import { replaceAllAttachmentBlobs } from './attachmentFiles';
import { attachmentServer, readAttachmentFile, wording } from './attachmentStorage';
import type { Goal } from '../types';
import { base64ToBlob, backupFileName, buildBackupPayload, downloadJSON, fileAttachmentsOf, type BackupSections } from './exportImport';

/** Builds a full backup (reading every attached file) and downloads it. */
export async function exportBackup(): Promise<{ missingFiles: number }> {
  const { paths, goals, subGoals, tasks, timeEntries } = useGoalStore.getState();
  const { habits, logs } = useHabitStore.getState();
  const { hobbies, sessions, limits, weights } = useHobbyStore.getState();
  const byId = new Map(fileAttachmentsOf(goals).map((a) => [a.id, a]));
  const { payload, missingFiles } = await buildBackupPayload(
    { paths, goals, subGoals, tasks, timeEntries, habits, logs, hobbies: { hobbies, sessions, limits, weights } },
    (id) => readAttachmentFile(byId.get(id)!)
  );
  downloadJSON(payload, backupFileName());
  return { missingFiles };
}

/**
 * Replaces all current data with a validated backup. Files go first: every one is
 * uploaded before anything changes, so if that fails the stores are never touched
 * and the app is never left half-restored.
 */
export async function restoreBackup(data: BackupSections): Promise<void> {
  const blobs = data.attachmentFiles.map((f) => ({ id: f.id, blob: base64ToBlob(f.data, f.mimeType) }));
  const before = fileAttachmentsOf(useGoalStore.getState().goals);
  let goals = data.goals;
  if (SYNC_ENABLED) goals = withFileIds(data.goals, await uploadAll(blobs));
  else await replaceAllAttachmentBlobs(blobs);
  useGoalStore.setState({ paths: data.paths, goals, subGoals: data.subGoals, tasks: data.tasks, timeEntries: data.timeEntries });
  useHabitStore.setState({ habits: data.habits, logs: data.logs });
  if (data.hobbies) useHobbyStore.setState(data.hobbies); // an older file has none: keep the current ones
  if (!SYNC_ENABLED) return;
  const kept = new Set(fileAttachmentsOf(goals).map((a) => a.fileId));
  for (const { fileId } of before) if (fileId && !kept.has(fileId)) void attachmentServer.trash(fileId).catch(() => undefined);
}

async function uploadAll(blobs: { id: string; blob: Blob }[]): Promise<Map<string, string>> {
  const fileIds = new Map<string, string>();
  try {
    for (const { id, blob } of blobs) fileIds.set(id, (await attachmentServer.upload(blob)).id);
  } catch (err) {
    for (const fileId of fileIds.values()) void attachmentServer.trash(fileId).catch(() => undefined);
    throw wording(err);
  }
  return fileIds;
}

const withFileIds = (goals: Goal[], fileIds: Map<string, string>): Goal[] =>
  goals.map((g) =>
    g.attachments ? { ...g, attachments: g.attachments.map((a) => (fileIds.has(a.id) ? { ...a, fileId: fileIds.get(a.id) } : a)) } : g
  );
