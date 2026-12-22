import type { AppId } from '../types';

// The last summary each app pushed, kept in this browser so the home page opens with numbers
// at once and swaps in fresh ones when the apps have started. Only today's: yesterday's
// calories, habits or daily budget would be wrong, not just old.
const PREFIX = 'orbit:summary:';
const PERSON_KEY = 'orbit:summary-person';

const dayOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

export function loadSummary(app: AppId, now = new Date()): Record<string, unknown> | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFIX + app) ?? 'null') as { day?: unknown; payload?: unknown } | null;
    if (!saved || saved.day !== dayOf(now) || typeof saved.payload !== 'object' || Array.isArray(saved.payload)) return null;
    return saved.payload as Record<string, unknown> | null;
  } catch {
    return null;
  }
}

export function saveSummary(app: AppId, payload: unknown, now = new Date()): void {
  try {
    localStorage.setItem(PREFIX + app, JSON.stringify({ day: dayOf(now), payload }));
  } catch {
    /* storage full or blocked: the home page just waits for the apps, as before */
  }
}

const listeners = new Set<() => void>();
export function onSummariesCleared(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Signing out: the next person must not see these. */
export function clearSummaries(): void {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
  } catch {
    /* blocked storage holds nothing */
  }
  listeners.forEach((l) => l());
}

/** Who is signed in now. Somebody else than last time: drop what the previous person left. */
export function summariesBelongTo(personId: string): void {
  try {
    if (localStorage.getItem(PERSON_KEY) === personId) return;
    localStorage.setItem(PERSON_KEY, personId);
  } catch {
    /* fall through and clear */
  }
  clearSummaries();
}
