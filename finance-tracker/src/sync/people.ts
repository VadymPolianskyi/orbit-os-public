// Who is using the app, as told by the sync server at boot. A tiny module with no side
// effects, so stores (financialStore.addEntry) can read it without pulling in fetch code.
// SHARED FILE: same copy in every app that has src/sync/.
import type { Me, Person } from './syncClient';

let me: Me | null = null;
const listeners = new Set<() => void>();

export function setMe(next: Me | null) {
  me = next;
  listeners.forEach((l) => l());
}

export function getMe(): Me | null {
  return me;
}

/** Person id of whoever is using the app; null before boot or when the server is unknown. */
export function currentPersonId(): string | null {
  return me?.id ?? null;
}

export function subscribeMe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Display name for a person id, falling back to a capitalised id for someone unknown. */
export function personName(id: string, people: Person[] = me?.people ?? []): string {
  return people.find((p) => p.id === id)?.name ?? id.charAt(0).toUpperCase() + id.slice(1);
}

/** First letters of the first and last name: "Vadym Polianskyi" → "VP"; one word → "V". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

/** A stable colour per person, the same in every app. */
export function personColor(id: string): string {
  const PALETTE = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#0891b2'];
  if (id === 'vadym') return PALETTE[0];
  if (id === 'joyce') return PALETTE[1];
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
