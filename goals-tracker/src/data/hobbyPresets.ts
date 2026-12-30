import type { HobbyData } from '../store/hobbyStore';
import type { Hobby, HobbyStatus } from '../types';
import { t } from '../i18n';

// The catalog behind "Add several" and the name suggestions: common hobbies with typical
// numbers, so adding one is a tap and only what's different needs editing. General values,
// nobody's own data. Names live in i18n/dict/hobbies.ts.

type Preset = Pick<Hobby, 'emoji' | 'color' | 'energy' | 'effort' | 'cost' | 'health' | 'together' | 'rhythm'>;

const week = (times: number, minutes: number) => ({ times, per: 'week' as const, minutes });
const month = (times: number, minutes: number) => ({ times, per: 'month' as const, minutes });

const PRESETS = {
  gym: { emoji: '🏋️', color: '#f87171', energy: 30, effort: 3, cost: 2, health: { strength: 3, cardio: 1, mind: 1 }, together: 'could', rhythm: week(3, 60) },
  running: { emoji: '🏃', color: '#fb923c', energy: 15, effort: 3, cost: 1, health: { cardio: 3, mind: 2 }, together: 'could', rhythm: week(1, 40) },
  surfing: { emoji: '🏄', color: '#38bdf8', energy: 20, effort: 4, cost: 3, health: { strength: 2, cardio: 2, coordination: 3, mind: 3 }, together: 'could', rhythm: month(2, 120) },
  kitesurfing: { emoji: '🪁', color: '#22d3ee', energy: 25, effort: 4, cost: 5, health: { strength: 2, coordination: 3, mind: 3 }, together: 'no', rhythm: month(2, 180) },
  sailing: { emoji: '⛵', color: '#818cf8', energy: 15, effort: 2, cost: 4, health: { coordination: 2, mind: 3 }, together: 'could', rhythm: month(2, 180) },
  jetski: { emoji: '🚤', color: '#0ea5e9', energy: 10, effort: 2, cost: 5, health: { coordination: 2, mind: 2 }, together: 'could', rhythm: month(1, 120) },
  cycling: { emoji: '🚴', color: '#4ade80', energy: 15, effort: 3, cost: 3, health: { strength: 1, cardio: 3, mind: 2 }, together: 'could', rhythm: week(1, 90) },
  swimming: { emoji: '🏊', color: '#06b6d4', energy: 15, effort: 3, cost: 2, health: { strength: 2, cardio: 3, mind: 1 }, together: 'could', rhythm: week(2, 45) },
  tennis: { emoji: '🎾', color: '#a3e635', energy: 20, effort: 3, cost: 4, health: { cardio: 3, coordination: 3, mind: 1 }, together: 'could', rhythm: week(1, 60) },
  jiujitsu: { emoji: '🥋', color: '#6366f1', energy: 30, effort: 5, cost: 3, health: { strength: 3, cardio: 2, flexibility: 2, coordination: 3, mind: 2 }, together: 'no', rhythm: week(2, 90) },
  muaythai: { emoji: '🥊', color: '#ef4444', energy: 25, effort: 5, cost: 3, health: { strength: 2, cardio: 3, flexibility: 1, coordination: 3, mind: 2 }, together: 'could', rhythm: week(2, 60) },
  dance: { emoji: '💃', color: '#e879f9', energy: 15, effort: 2, cost: 3, health: { cardio: 2, flexibility: 1, coordination: 3, mind: 3 }, together: 'yes', rhythm: week(1, 60) },
  pilates: { emoji: '🤸', color: '#c084fc', energy: 15, effort: 2, cost: 4, health: { strength: 2, flexibility: 3, coordination: 2, mind: 1 }, together: 'yes', rhythm: week(2, 50) },
  yoga: { emoji: '🧘', color: '#a78bfa', energy: 10, effort: 2, cost: 2, health: { strength: 1, flexibility: 3, coordination: 2, mind: 3 }, together: 'could', rhythm: week(2, 60) },
  hiking: { emoji: '🥾', color: '#84cc16', energy: 15, effort: 3, cost: 1, health: { strength: 1, cardio: 2, mind: 3 }, together: 'could', rhythm: month(2, 240) },
  climbing: { emoji: '🧗', color: '#f59e0b', energy: 20, effort: 4, cost: 3, health: { strength: 3, flexibility: 2, coordination: 3, mind: 2 }, together: 'could', rhythm: week(1, 90) },
  football: { emoji: '⚽', color: '#22c55e', energy: 15, effort: 4, cost: 1, health: { cardio: 3, coordination: 2, mind: 2 }, together: 'no', rhythm: week(1, 90) },
  music: { emoji: '🎸', color: '#fbbf24', energy: 15, effort: 2, cost: 2, health: { coordination: 1, mind: 3 }, together: 'could', rhythm: week(3, 30) },
  photography: { emoji: '📷', color: '#94a3b8', energy: 10, effort: 1, cost: 3, health: { mind: 2 }, together: 'could', rhythm: month(2, 120) },
  cooking: { emoji: '🍳', color: '#facc15', energy: 10, effort: 1, cost: 2, health: { mind: 2 }, together: 'yes', rhythm: week(1, 90) },
  painting: { emoji: '🎨', color: '#fb7185', energy: 10, effort: 1, cost: 2, health: { mind: 3 }, together: 'could', rhythm: week(1, 90) },
  reading: { emoji: '📚', color: '#d97706', energy: 10, effort: 1, cost: 1, health: { mind: 2 }, together: 'no', rhythm: week(4, 30) },
} satisfies Record<string, Preset>;

export type PresetKey = keyof typeof PRESETS;
export const PRESET_KEYS = Object.keys(PRESETS) as PresetKey[];

export const presetEmoji = (key: PresetKey): string => PRESETS[key].emoji;
export const presetName = (key: PresetKey): string => t(`hobbies.preset.${key}`);

/** A new hobby with nothing known about it yet. */
export const blankHobby = (status: HobbyStatus): HobbyData => ({
  name: '',
  emoji: '⭐',
  color: '#a78bfa',
  status,
  wish: 3,
  energy: 15,
  effort: 3,
  cost: 3,
  health: {},
  together: 'no',
  rhythm: week(1, 60),
  slots: [],
  experience: [],
  blockers: [],
});

export function hobbyFromPreset(key: PresetKey, status: HobbyStatus): HobbyData {
  const p: Preset = PRESETS[key];
  return { ...blankHobby(status), ...p, health: { ...p.health }, rhythm: { ...p.rhythm }, name: presetName(key) };
}
