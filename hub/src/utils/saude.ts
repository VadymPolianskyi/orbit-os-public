import type { SaudeSummary } from '../types';
import { locale } from '../i18n';

// How far ahead a Saúde follow-up (exam/consultation) shows on the dashboard.
export const FOLLOW_UP_WINDOW_DAYS = 30;

function localDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Whole calendar days from `now` (local) to a 'YYYY-MM-DD' date; null when unparsable. */
export function daysUntil(iso: string, now: Date = new Date()): number | null {
  const d = localDate(iso);
  if (!d) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

/** The next follow-up, only when it falls today or within the next FOLLOW_UP_WINDOW_DAYS days. */
export function upcomingFollowUp(saude: SaudeSummary, now: Date = new Date()) {
  if (!saude.loaded || !saude.nextFollowUp) return null;
  const days = daysUntil(saude.nextFollowUp.date, now);
  if (days === null || days < 0 || days > FOLLOW_UP_WINDOW_DAYS) return null;
  return { ...saude.nextFollowUp, days };
}

/** 'YYYY-MM-DD' → short date in the current language, "12 de jan." / "Jan 12" (local, no TZ shift). */
export function formatShortDate(iso: string): string {
  const d = localDate(iso);
  return d ? d.toLocaleDateString(locale(), { day: '2-digit', month: 'short' }) : iso;
}

/** Expiry is 'YYYY-MM' or 'YYYY-MM-DD' → "mar/2027" (EN "Mar/2027") or a short date. */
export function formatExpiry(expiresOn: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(expiresOn);
  if (m) {
    const month = new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString(locale(), { month: 'short' }).replace('.', '');
    return `${month}/${m[1]}`;
  }
  return formatShortDate(expiresOn);
}

/**
 * The tile's expiry row. Saúde reports the next box to expire even when it's far off,
 * so "Vencendo" (with a count) is only for boxes inside Saúde's warning window;
 * otherwise the row just names the next expiry date.
 */
export function expiryStat(saude: SaudeSummary): { kind: 'expiring' | 'next' | 'none'; name?: string; count: number; when?: string } {
  const next = saude.nextExpiring;
  if (saude.expiringCount > 0) return { kind: 'expiring', name: next?.name, count: saude.expiringCount, when: next ? formatExpiry(next.expiresOn) : undefined };
  if (next) return { kind: 'next', name: next.name, count: 0, when: formatExpiry(next.expiresOn) };
  return { kind: 'none', count: 0 };
}
