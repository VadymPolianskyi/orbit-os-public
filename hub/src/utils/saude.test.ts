import { beforeEach, describe, expect, it } from 'vitest';
import { daysUntil, expiryStat, formatExpiry, formatShortDate, upcomingFollowUp } from './saude';
import type { SaudeSummary } from '../types';
import { setLang } from '../i18n/lang';

// Written against the Portuguese text; the English versions have their own tests below.
beforeEach(() => void setLang('pt'));

const saude = (o: Partial<SaudeSummary> = {}): SaudeSummary => ({
  loaded: true, total: 0, expiredCount: 0, expiringCount: 0, nextExpiring: null,
  needsReviewCount: 0, pendingCount: 0, documentCount: 0, nextFollowUp: null, packageCount: 0, expiringList: [], ...o,
});
const followUp = (date: string) => saude({ nextFollowUp: { title: 'Vitamina D', personName: 'Vadym', date } });

describe('daysUntil', () => {
  it('counts calendar days, not 24h blocks (late evening in São Paulo)', () => {
    const now = new Date(2026, 11, 15, 22, 30); // after 21:00 — UTC is already the 16th
    expect(daysUntil('2026-12-15', now)).toBe(0);
    expect(daysUntil('2026-12-16', now)).toBe(1);
    expect(daysUntil('2026-12-14', now)).toBe(-1);
  });

  it('crosses a year boundary', () => {
    expect(daysUntil('2027-01-01', new Date(2026, 11, 31, 12))).toBe(1);
  });

  it.each(['2026-12', '', 'soon', '2026-13-45x'])('returns null for %s', (iso) => {
    expect(daysUntil(iso, new Date(2026, 11, 15))).toBeNull();
  });
});

describe('upcomingFollowUp', () => {
  const now = new Date(2026, 11, 15, 10);

  it('returns the follow-up with its distance when within 30 days', () => {
    expect(upcomingFollowUp(followUp('2026-12-15'), now)).toMatchObject({ title: 'Vitamina D', days: 0 });
    expect(upcomingFollowUp(followUp('2027-01-14'), now)).toMatchObject({ days: 30 });
  });

  it('hides follow-ups further out, already past, or not loaded', () => {
    expect(upcomingFollowUp(followUp('2027-01-15'), now)).toBeNull();
    expect(upcomingFollowUp(followUp('2026-12-14'), now)).toBeNull();
    expect(upcomingFollowUp({ ...followUp('2026-12-20'), loaded: false }, now)).toBeNull();
    expect(upcomingFollowUp(saude(), now)).toBeNull();
  });
});

describe('formatting', () => {
  it('formats a day date without shifting it by timezone', () => {
    expect(formatShortDate('2027-01-01')).toMatch(/^01 de jan/);
  });

  it('formats month-only and full expiry dates', () => {
    expect(formatExpiry('2027-03')).toBe('mar/2027');
    expect(formatExpiry('2027-03-09')).toMatch(/^09 de mar/);
  });
});

describe('expiryStat', () => {
  const tylenol = { name: 'Tylenol 750', expiresOn: '2027-08' };
  it('does not call a far-off box "expiring" (it was shown as "Vencendo … 0")', () => {
    expect(expiryStat(saude({ expiringCount: 0, nextExpiring: tylenol }))).toEqual({ kind: 'next', name: 'Tylenol 750', count: 0, when: 'ago/2027' });
  });
  it('counts boxes inside the warning window', () => {
    expect(expiryStat(saude({ expiringCount: 2, nextExpiring: tylenol }))).toMatchObject({ kind: 'expiring', count: 2, when: 'ago/2027' });
  });
  it('is empty with no boxes', () => {
    expect(expiryStat(saude())).toEqual({ kind: 'none', count: 0 });
  });
});
