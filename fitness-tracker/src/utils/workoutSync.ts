import type { ActivityType, WorkoutSession } from '../types';

/** One queued workout as returned by the sync server's GET /api/workouts/pending. */
export interface PendingWorkout {
  id: string;
  externalId?: string | null;
  type: ActivityType;
  name: string;
  date: string;
  durationMin: number;
  caloriesBurned?: number;
}

export interface WorkoutImportPlan {
  /** New sessions to add to the workout store. */
  toAdd: Omit<WorkoutSession, 'id'>[];
  /** Server ids to ack (unique) — every pending id, including already-imported ones. */
  toAck: string[];
}

/**
 * Decides which pending server workouts become new sessions. Pure, so the
 * dedupe is testable without fetch or the store.
 *
 * A workout is skipped when a session already carries its server `id` (a
 * previous ack failed, or another tab — standalone + hub iframe — imported it)
 * or its Apple Health `externalId` (the server's data.json was reset and the
 * Shortcut re-sent it under a fresh id). Skipped workouts are still acked, so
 * the server stops offering them.
 */
export function planWorkoutImport(pending: PendingWorkout[], sessions: WorkoutSession[]): WorkoutImportPlan {
  const seenIds = new Set<string>();
  const seenExternal = new Set<string>();
  for (const s of sessions) {
    if (s.syncId) seenIds.add(s.syncId);
    if (s.externalId) seenExternal.add(s.externalId);
  }

  const toAdd: Omit<WorkoutSession, 'id'>[] = [];
  for (const w of pending) {
    const externalId = w.externalId || undefined;
    if (seenIds.has(w.id) || (externalId && seenExternal.has(externalId))) continue;
    seenIds.add(w.id);
    if (externalId) seenExternal.add(externalId);
    toAdd.push({
      date: w.date,
      type: w.type,
      name: w.name,
      durationMin: w.durationMin,
      caloriesBurned: w.caloriesBurned,
      caloriesEstimated: false,
      syncId: w.id,
      ...(externalId ? { externalId } : {}),
    });
  }

  return { toAdd, toAck: [...new Set(pending.map((w) => w.id))] };
}
