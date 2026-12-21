// i18n-ignore-file — seed data: the person's own habit names, transcribed from the legacy tracker.
// One-time bootstrap of habitStore's initial state, transcribed verbatim from
// the legacy Habit Tracker's tracker/data.json. Zustand's `persist` only ever
// uses this as initial state on the very first load (no `goals-habits` key in
// localStorage yet) — after the user's first edit, the persisted copy takes
// over completely and this file is never consulted again. IDs are kept
// untouched so nothing referencing them needs remapping.
import type { Habit, HabitLogs } from '../types';

export const LEGACY_HABITS: Habit[] = [
  { id: 'e8adc4bd-3702-4a7b-a056-665a10396ed8', name: 'No sugar', type: 'avoid', emoji: '🚫', color: '#facc15', created: '2026-06-05' },
  { id: 'd176fe92-857e-49af-b178-3df11be112cc', name: 'No Facebook', type: 'avoid', emoji: '📵', color: '#fb923c', created: '2026-06-05' },
  { id: '4fdf45b5-66da-4719-aa55-6c81853fb6b5', name: 'Architect Course', type: 'do', emoji: '📚', color: '#38bdf8', created: '2026-06-05' },
  { id: '4bfad7cd-5fb0-4679-b327-699a996f3be4', name: 'Fabric Learning', type: 'do', emoji: '⚡', color: '#34d399', created: '2026-06-05' },
  { id: 'e7731794-f81e-4ce7-bba3-ebafd73ed319', name: 'AI Learning', type: 'do', emoji: '🧠', color: '#22d3ee', created: '2026-06-05' },
  { id: 'd7a19b35-7f26-483c-89a6-cd60ddc75440', name: 'No Reels', type: 'avoid', emoji: '🚫', color: '#e879f9', created: '2026-06-05' },
  { id: '06392bf2-8b31-4375-8be3-85d30f8312d2', name: 'Chest Stretch', type: 'do', emoji: '🧘', color: '#fbbf24', created: '2026-06-22' },
];

export const LEGACY_LOGS: HabitLogs = {};
