import type { AppId } from '../types';
import type { TKey } from '../i18n';

export type QuickActionId = 'spending' | 'food' | 'transaction' | 'habits' | 'weight' | 'medicine' | 'events';

export interface QuickAction {
  id: QuickActionId;
  /** Dictionary keys: shown with t() while rendering. */
  label: TKey;
  hint: TKey;
  app: AppId;
  /** In-app path the hub asks the app to open (`orbit:open`); `?add=1` opens the page's add form. */
  path: string;
}

/**
 * Default order = how often each thing is actually done, from the household's data in the last
 * two months (Dec 2026): ~230 spendings, ~65 meals and ~65 investment transactions, then
 * habits, weight, medicines. Each person's own clicks re-rank it from there (`rankQuickActions`).
 */
export const QUICK_ACTIONS: QuickAction[] = [
  { id: 'spending', label: 'quick.spending', hint: 'nav.finance', app: 'finance', path: '/spending?add=1' },
  { id: 'food', label: 'quick.food', hint: 'nav.fitness', app: 'fitness', path: '/food?add=1' },
  { id: 'transaction', label: 'quick.transaction', hint: 'nav.investment', app: 'investment', path: '/log?add=1' },
  { id: 'habits', label: 'quick.habits', hint: 'nav.goals', app: 'goals', path: '/habits' },
  { id: 'weight', label: 'quick.weight', hint: 'nav.fitness', app: 'fitness', path: '/body?add=1' },
  { id: 'medicine', label: 'quick.medicine', hint: 'nav.saude', app: 'saude', path: '/adicionar' },
  { id: 'events', label: 'quick.events', hint: 'nav.eventScout', app: 'events', path: '/' },
];

/** Per action: a use score that halves every `HALF_LIFE_DAYS`, and when it was last updated. */
export type QuickUsage = Partial<Record<QuickActionId, { score: number; at: number }>>;

const HALF_LIFE_DAYS = 30;
const DAY_MS = 86_400_000;

function decayed(entry: { score: number; at: number } | undefined, now: number): number {
  if (!entry || !Number.isFinite(entry.score) || !Number.isFinite(entry.at)) return 0;
  const days = Math.max(0, now - entry.at) / DAY_MS;
  return entry.score * Math.pow(0.5, days / HALF_LIFE_DAYS);
}

/** Records one use of `id`. Pure: returns the new usage. */
export function recordUse(usage: QuickUsage, id: QuickActionId, now: number): QuickUsage {
  return { ...usage, [id]: { score: decayed(usage[id], now) + 1, at: now } };
}

/** Most used first (recent use counts more); never-used actions keep the default order, after the used ones. */
export function rankQuickActions(usage: QuickUsage, now: number, actions: QuickAction[] = QUICK_ACTIONS): QuickAction[] {
  return actions
    .map((a, i) => ({ a, i, s: decayed(usage[a.id], now) }))
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .map((x) => x.a);
}

const storageKey = (personId: string | null) => `orbit:quick-usage:${personId ?? 'anon'}`;

export function loadUsage(personId: string | null, storage: Storage = localStorage): QuickUsage {
  try {
    const raw = storage.getItem(storageKey(personId));
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as QuickUsage) : {};
  } catch {
    return {};
  }
}

export function saveUsage(personId: string | null, usage: QuickUsage, storage: Storage = localStorage): void {
  try {
    storage.setItem(storageKey(personId), JSON.stringify(usage));
  } catch {
    /* storage full or blocked: ranking just doesn't learn */
  }
}
