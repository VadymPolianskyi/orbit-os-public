import type { StateStorage } from 'zustand/middleware';

// The storage every persisted store writes through. It is `localStorage`, with
// one addition: before a write that would make a store dramatically smaller than
// what is already saved, it keeps the old value aside and raises an alert.
//
// Why: on 2026-10-13 a store was emptied by code that did not understand the
// stored format and saved its own empty state over it — silently, because as
// far as persist is concerned a smaller state is just a state. Nothing here
// tries to second-guess that write (a user can legitimately delete a lot); it
// makes sure the loss is never *unrecoverable* and never *unnoticed*.

/** A store below this many rows in total can't "lose a lot" in any way worth guarding. */
export const SHRINK_MIN_ITEMS = 20;
/** New size at or below this fraction of the old one counts as a shrink. */
export const SHRINK_RATIO = 0.5;

export const ALERT_KEY = 'finance-data-alert';
export const ALERT_EVENT = 'finance:data-alert';
export const rescueKeyFor = (name: string) => `${name}.rescue`;

export interface DataAlert {
  /** Peak row count seen before the shrink (kept across repeated shrinks). */
  from: number;
  /** Row count after the latest shrink. */
  to: number;
  at: string;
}
export type DataAlerts = Record<string, DataAlert>;

/** Total rows across a persisted payload's top-level array fields; 0 when unparseable. */
export function countItems(raw: string | null): number {
  if (!raw) return 0;
  try {
    const state = (JSON.parse(raw) as { state?: Record<string, unknown> }).state;
    if (!state || typeof state !== 'object') return 0;
    return Object.values(state).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
  } catch {
    return 0;
  }
}

export function isShrink(before: number, after: number): boolean {
  return before >= SHRINK_MIN_ITEMS && after <= before * SHRINK_RATIO;
}

export function readAlerts(): DataAlerts {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(ALERT_KEY) ?? '{}');
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as DataAlerts) : {};
  } catch {
    return {};
  }
}

function writeAlerts(alerts: DataAlerts): void {
  try {
    if (Object.keys(alerts).length === 0) localStorage.removeItem(ALERT_KEY);
    else localStorage.setItem(ALERT_KEY, JSON.stringify(alerts));
  } catch {
    // alerts are best-effort; never break a save over one
  }
  window.dispatchEvent(new Event(ALERT_EVENT));
}

export function dismissAlert(name: string): void {
  const alerts = readAlerts();
  delete alerts[name];
  writeAlerts(alerts);
}

function preserve(name: string, old: string, before: number, after: number): void {
  try {
    const key = rescueKeyFor(name);
    // Only ever replace a rescue copy with a fuller one. A store that keeps
    // shrinking (or a wipe followed by ordinary use) must not rotate the good
    // copy out for a worse one — same reasoning as the disk pruning.
    if (before > countItems(localStorage.getItem(key))) localStorage.setItem(key, old);
    const alerts = readAlerts();
    alerts[name] = { from: Math.max(before, alerts[name]?.from ?? 0), to: after, at: new Date().toISOString() };
    writeAlerts(alerts);
  } catch {
    // quota or privacy-mode failures: the write below still goes ahead
  }
}

export const guardedStorage: StateStorage = {
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    try {
      const old = localStorage.getItem(name);
      if (old) {
        const before = countItems(old);
        const after = countItems(value);
        if (isShrink(before, after)) preserve(name, old, before, after);
      }
    } catch {
      // the guard must never be the reason a save fails
    }
    localStorage.setItem(name, value);
  },
  removeItem: (name) => localStorage.removeItem(name),
};
