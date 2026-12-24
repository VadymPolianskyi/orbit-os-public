import type { ShoppingPriority } from '../../types';
import type { EntryKind } from '../../selectors/categorySpend';
import { t, type TKey } from '../../i18n';

// Styling shared by the Lista de compras components.

export const INPUT =
  'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500';
export const LABEL = 'block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1';

/** Pill colours per priority — rose/amber/slate, so "urgente" reads as such without a legend. */
export const PRIORITY_PILL: Record<ShoppingPriority, string> = {
  urgent: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  need: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  want: 'bg-slate-100 text-slate-600 dark:bg-slate-700/60 dark:text-slate-300',
};
export const PRIORITY_DOT: Record<ShoppingPriority, string> = {
  urgent: 'bg-rose-500',
  need: 'bg-amber-500',
  want: 'bg-slate-400',
};
/** Opacity of the category colour per priority in the need bars. */
export const PRIORITY_OPACITY: Record<ShoppingPriority, number> = { urgent: 1, need: 0.6, want: 0.28 };

const KIND_KEYS: Partial<Record<EntryKind, TKey>> = { avulso: 'bshop.k.avulso', planejado: 'bshop.k.planejado', cartao: 'bshop.k.cartao', parcelado: 'bshop.k.cartao' };
/** Label for an entry kind pill, or undefined when the kind has none. */
export function kindLabel(kind: EntryKind): string | undefined {
  const key = KIND_KEYS[kind];
  return key ? t(key) : undefined;
}

const PRIORITY_KEYS: Record<ShoppingPriority, TKey> = { urgent: 'bshop.p.urgent', need: 'bshop.p.need', want: 'bshop.p.want' };
/** "Urgent" / "Urgente" — the stored priority shown in the person's language. */
export function priorityLabel(p: ShoppingPriority): string {
  return t(PRIORITY_KEYS[p]);
}
export const KIND_PILL: Partial<Record<EntryKind, string>> = {
  avulso: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  planejado: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  cartao: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  parcelado: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
};

/** "12/11" — the short date used in lists. */
export function shortDate(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** "today", "yesterday", "12 days ago" (in the person's language). */
export function ageLabel(days: number): string {
  if (days <= 0) return t('bshop.today');
  if (days === 1) return t('bshop.yesterday');
  return t('bshop.daysAgo', { n: days });
}

/** Signed percentage, "+12%" / "−8%". */
export function signedPct(v: number): string {
  const p = Math.round(v * 100);
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%`;
}
