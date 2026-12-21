import { useEffect, useRef } from 'react';
import { useWorkoutStore } from '../store/workoutStore';
import { useWorkoutSyncStore } from '../store/workoutSyncStore';
import { planWorkoutImport, type PendingWorkout } from '../utils/workoutSync';

// Companion server (fitness-tracker/server) that receives workouts pushed by an
// iOS Shortcuts automation and holds them until this app polls and imports them —
// see fitness-tracker/CLAUDE.md § Apple Health sync. Locally it is localhost:8747;
// deployed builds set VITE_WORKOUT_SYNC_URL (deploy/, behind the reverse proxy).
export const WORKOUT_SYNC_SERVER_URL: string = import.meta.env.VITE_WORKOUT_SYNC_URL || 'http://localhost:8747';
const POLL_INTERVAL_MS = 20_000;

/**
 * Mount exactly once (in App.tsx) — this polls and mutates the workout store,
 * so a second instance would race and could double-import the same workout.
 */
export function useWorkoutSync() {
  const addSession = useWorkoutStore((s) => s.addSession);
  const setStatus = useWorkoutSyncStore((s) => s.setStatus);
  const setLastSyncedAt = useWorkoutSyncStore((s) => s.setLastSyncedAt);
  const inFlight = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      if (inFlight.current) return;
      inFlight.current = true;
      try {
        const res = await fetch(`${WORKOUT_SYNC_SERVER_URL}/api/workouts/pending`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const pending: PendingWorkout[] = await res.json();
        if (cancelled) return;

        // Add first, then ack: if an ack fails the session is already stored
        // with its server id, so the next poll skips the add and just re-acks.
        const plan = planWorkoutImport(pending, useWorkoutStore.getState().sessions);
        for (const session of plan.toAdd) addSession(session);
        for (const id of plan.toAck) {
          const ack = await fetch(`${WORKOUT_SYNC_SERVER_URL}/api/workouts/${encodeURIComponent(id)}/ack`, { method: 'POST' });
          if (!ack.ok) throw new Error(`ack HTTP ${ack.status}`);
        }

        if (!cancelled) {
          setStatus('connected');
          setLastSyncedAt(new Date().toISOString());
        }
      } catch {
        if (!cancelled) setStatus('offline');
      } finally {
        inFlight.current = false;
      }
    }

    poll();
    const interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [addSession, setStatus, setLastSyncedAt]);
}
