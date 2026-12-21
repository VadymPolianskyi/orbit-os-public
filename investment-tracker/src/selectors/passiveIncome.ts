// i18n-ignore-file — category ids are stored-style keys; shown through incomeCategoryLabel().
// Everything that pays: dividends, interest and staking rewards, as one list of
// income events with the questions the Passive income page asks of it — by
// category, source, wallet, month and year, and how the pace is trending.
//
// Value is what the payment was worth in USD when received (`amount × rate`,
// the app's convention everywhere). Staking rewards are paid in the coin, so
// what they are worth *now* can differ a lot; the page adds that separately
// from live prices, since this module stays free of price feeds.
import type { AssetDef, Transaction } from '../types';
import { classifyAsset } from '../utils/assetCategories';
import { t as tr } from '../i18n';

export type IncomeKind = 'Dividend' | 'Interest' | 'Staking';

export const INCOME_KINDS: IncomeKind[] = ['Dividend', 'Interest', 'Staking'];

export type IncomeCategory =
  | 'Stock dividends'
  | 'FII dividends'
  | 'ETF dividends'
  | 'Other dividends'
  | 'Savings interest'
  | 'Broker cash interest'
  | 'Crypto interest'
  | 'Other interest'
  | 'Staking rewards';

/** Display order, also the stacking order of the charts (bottom first). */
export const INCOME_CATEGORIES: IncomeCategory[] = [
  'Stock dividends',
  'FII dividends',
  'ETF dividends',
  'Other dividends',
  'Savings interest',
  'Broker cash interest',
  'Crypto interest',
  'Other interest',
  'Staking rewards',
];

export const CATEGORY_COLORS: Record<IncomeCategory, string> = {
  'Stock dividends': '#3b82f6',
  'FII dividends': '#f59e0b',
  'ETF dividends': '#8b5cf6',
  'Other dividends': '#64748b',
  'Savings interest': '#10b981',
  'Broker cash interest': '#14b8a6',
  'Crypto interest': '#06b6d4',
  'Other interest': '#84cc16',
  'Staking rewards': '#ec4899',
};

export const CATEGORY_KIND: Record<IncomeCategory, IncomeKind> = {
  'Stock dividends': 'Dividend',
  'FII dividends': 'Dividend',
  'ETF dividends': 'Dividend',
  'Other dividends': 'Dividend',
  'Savings interest': 'Interest',
  'Broker cash interest': 'Interest',
  'Crypto interest': 'Interest',
  'Other interest': 'Interest',
  'Staking rewards': 'Staking',
};

export interface IncomeEvent {
  id: string;
  date: string; // ISO
  kind: IncomeKind;
  category: IncomeCategory;
  /**
   * What generated it. A dividend's payer; a staked coin; for interest the
   * wallet + currency (BRL at Mercado Pago and BRL at XP are different sources).
   */
  sourceKey: string;
  sourceLabel: string;
  /** Asset to link to: the paying security, or the coin/currency received. */
  sourceAssetId: string;
  walletId: string;
  /** USD value when received. */
  valueUSD: number;
  /** Units received, and of what (BRL, ATOM, USD…). */
  units: number;
  unitSymbol: string;
  /** Recorded at a $0 rate — received, but its value at the time is unknown. */
  unvalued: boolean;
  transaction: Transaction;
}

function dividendCategory(asset: AssetDef | undefined): IncomeCategory {
  if (!asset) return 'Other dividends';
  const instrument = classifyAsset(asset).instrument;
  if (instrument === 'Stock') return 'Stock dividends';
  if (instrument === 'FII') return 'FII dividends';
  if (instrument === 'ETF') return 'ETF dividends';
  return 'Other dividends';
}

function interestCategory(t: Transaction): IncomeCategory {
  if (t.assetClass === 'Cash') return 'Savings interest';
  if (t.assetClass === 'Stock') return 'Broker cash interest';
  if (t.assetClass === 'Crypto') return 'Crypto interest';
  return 'Other interest';
}

export function incomeEvents(transactions: Transaction[], assets: AssetDef[], walletName: (id: string) => string): IncomeEvent[] {
  const byId = new Map(assets.map((a) => [a.id, a]));
  const out: IncomeEvent[] = [];
  for (const t of transactions) {
    const kind: IncomeKind | null =
      t.transactionType === 'Dividend' ? 'Dividend' : t.transactionType === 'Interest' ? 'Interest' : t.transactionType === 'Staking Reward' ? 'Staking' : null;
    if (!kind) continue;
    const received = byId.get(t.assetId);
    const unitSymbol = received?.symbol ?? '—';
    const valueUSD = Number.isFinite(t.amount * t.rate) ? t.amount * t.rate : 0;
    const base = { id: t.id, date: t.date, kind, walletId: t.walletId, valueUSD, units: t.amount, unitSymbol, unvalued: !(t.rate > 0), transaction: t };
    if (kind === 'Dividend') {
      const payer = t.sourceAssetId ? byId.get(t.sourceAssetId) : undefined;
      out.push({
        ...base,
        category: dividendCategory(payer),
        sourceKey: `div:${t.sourceAssetId ?? 'unknown'}`,
        sourceLabel: payer?.symbol ?? tr('b-misc2.unattributed'),
        sourceAssetId: t.sourceAssetId ?? t.assetId,
      });
    } else if (kind === 'Staking') {
      out.push({ ...base, category: 'Staking rewards', sourceKey: `stake:${t.assetId}`, sourceLabel: unitSymbol, sourceAssetId: t.assetId });
    } else {
      out.push({
        ...base,
        category: interestCategory(t),
        sourceKey: `int:${t.walletId}|${t.assetId}`,
        sourceLabel: `${walletName(t.walletId)} · ${unitSymbol}`,
        sourceAssetId: t.assetId,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const sum = (events: IncomeEvent[]) => events.reduce((s, e) => s + e.valueUSD, 0);

/** 'YYYY-MM' shifted by `n` months. */
export function addMonths(month: string, n: number): string {
  const idx = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export interface IncomeMonthPoint {
  month: string;
  total: number;
  /** Average of the trailing 12 months (fewer at the start of the history). */
  avg12: number;
  byCategory: Partial<Record<IncomeCategory, number>>;
}

/**
 * One point per calendar month from the first payment to `untilMonth`, empty
 * months included: a month that paid nothing is a real gap in the income.
 */
export function incomeByMonth(events: IncomeEvent[], untilMonth: string): IncomeMonthPoint[] {
  if (events.length === 0) return [];
  const totals = new Map<string, Partial<Record<IncomeCategory, number>>>();
  for (const e of events) {
    const m = e.date.slice(0, 7);
    const row = totals.get(m) ?? {};
    row[e.category] = (row[e.category] ?? 0) + e.valueUSD;
    totals.set(m, row);
  }
  const first = events[0].date.slice(0, 7);
  const last = [...totals.keys()].sort().at(-1)!;
  const end = untilMonth > last ? untilMonth : last;
  const points: IncomeMonthPoint[] = [];
  for (let m = first; m <= end; m = addMonths(m, 1)) {
    const byCategory = totals.get(m) ?? {};
    const total = Object.values(byCategory).reduce((s, v) => s + (v ?? 0), 0);
    const window = [...points.slice(-11).map((p) => p.total), total];
    points.push({ month: m, total, avg12: window.reduce((s, v) => s + v, 0) / window.length, byCategory });
  }
  return points;
}

export interface IncomeYear {
  year: string;
  total: number;
  byCategory: Partial<Record<IncomeCategory, number>>;
  /** Change against the previous calendar year, in % (null for the first year or a zero base). */
  growthPct: number | null;
  /** Current year only: months elapsed, so a partial year isn't read as a drop. */
  partialMonths?: number;
}

export function incomeByYear(events: IncomeEvent[], todayISO: string): IncomeYear[] {
  const map = new Map<string, Partial<Record<IncomeCategory, number>>>();
  for (const e of events) {
    const y = e.date.slice(0, 4);
    const row = map.get(y) ?? {};
    row[e.category] = (row[e.category] ?? 0) + e.valueUSD;
    map.set(y, row);
  }
  const years = [...map.keys()].sort();
  const thisYear = todayISO.slice(0, 4);
  return years.map((year, i) => {
    const byCategory = map.get(year)!;
    const total = Object.values(byCategory).reduce((s, v) => s + (v ?? 0), 0);
    const prevYear = i > 0 ? years[i - 1] : null;
    const prevTotal = prevYear && Number(prevYear) === Number(year) - 1 ? Object.values(map.get(prevYear)!).reduce((s, v) => s + (v ?? 0), 0) : 0;
    return {
      year,
      total,
      byCategory,
      growthPct: prevTotal > 0 ? (total / prevTotal - 1) * 100 : null,
      ...(year === thisYear ? { partialMonths: Number(todayISO.slice(5, 7)) } : {}),
    };
  });
}

export interface IncomeSummary {
  total: number;
  count: number;
  sources: number;
  /** Trailing 12 full months plus the current one, i.e. the last 365 days. */
  ttm: number;
  prevTtm: number;
  ttmMonthlyAvg: number;
  ytd: number;
  /** Same calendar span of the previous year (Jan 1 – today's date last year). */
  ytdLastYear: number;
  unvaluedCount: number;
}

function shiftYear(iso: string, n: number): string {
  return `${Number(iso.slice(0, 4)) + n}${iso.slice(4)}`;
}

export function incomeSummary(events: IncomeEvent[], todayISO: string): IncomeSummary {
  const yearAgo = shiftYear(todayISO, -1);
  const twoYearsAgo = shiftYear(todayISO, -2);
  const ttmEvents = events.filter((e) => e.date > yearAgo && e.date <= todayISO);
  const prevEvents = events.filter((e) => e.date > twoYearsAgo && e.date <= yearAgo);
  const year = todayISO.slice(0, 4);
  const lastYear = String(Number(year) - 1);
  const ttm = sum(ttmEvents);
  return {
    total: sum(events),
    count: events.length,
    sources: new Set(events.map((e) => e.sourceKey)).size,
    ttm,
    prevTtm: sum(prevEvents),
    ttmMonthlyAvg: ttm / 12,
    ytd: sum(events.filter((e) => e.date.startsWith(year) && e.date <= todayISO)),
    ytdLastYear: sum(events.filter((e) => e.date.startsWith(lastYear) && e.date <= yearAgo)),
    unvaluedCount: events.filter((e) => e.unvalued).length,
  };
}

export interface IncomeSlice {
  key: string;
  label: string;
  value: number;
  share: number;
  count: number;
}

function slices(events: IncomeEvent[], keyOf: (e: IncomeEvent) => string, labelOf: (e: IncomeEvent) => string): IncomeSlice[] {
  const map = new Map<string, { label: string; value: number; count: number }>();
  for (const e of events) {
    const k = keyOf(e);
    const row = map.get(k) ?? { label: labelOf(e), value: 0, count: 0 };
    row.value += e.valueUSD;
    row.count += 1;
    map.set(k, row);
  }
  const total = [...map.values()].reduce((s, r) => s + r.value, 0);
  return [...map.entries()]
    .map(([key, r]) => ({ key, label: r.label, value: r.value, count: r.count, share: total > 0 ? r.value / total : 0 }))
    .sort((a, b) => b.value - a.value);
}

export function incomeByCategory(events: IncomeEvent[]): IncomeSlice[] {
  return slices(events, (e) => e.category, (e) => e.category);
}

export function incomeByWallet(events: IncomeEvent[], walletName: (id: string) => string): IncomeSlice[] {
  return slices(events, (e) => e.walletId, (e) => walletName(e.walletId));
}

export interface IncomeSource {
  key: string;
  label: string;
  kind: IncomeKind;
  category: IncomeCategory;
  assetId: string;
  walletIds: string[];
  count: number;
  first: string;
  last: string;
  total: number;
  share: number;
  /** Last 365 days. */
  ttm: number;
  /** Units received in total, and of what — for valuing staking rewards today. */
  units: number;
  unitSymbol: string;
  unvaluedCount: number;
}

export function incomeBySource(events: IncomeEvent[], todayISO: string): IncomeSource[] {
  const yearAgo = shiftYear(todayISO, -1);
  const map = new Map<string, IncomeSource>();
  for (const e of events) {
    const row =
      map.get(e.sourceKey) ??
      ({
        key: e.sourceKey,
        label: e.sourceLabel,
        kind: e.kind,
        category: e.category,
        assetId: e.sourceAssetId,
        walletIds: [],
        count: 0,
        first: e.date,
        last: e.date,
        total: 0,
        share: 0,
        ttm: 0,
        units: 0,
        unitSymbol: e.unitSymbol,
        unvaluedCount: 0,
      } satisfies IncomeSource);
    row.count += 1;
    row.total += e.valueUSD;
    if (e.date > yearAgo && e.date <= todayISO) row.ttm += e.valueUSD;
    if (e.date < row.first) row.first = e.date;
    if (e.date > row.last) row.last = e.date;
    if (!row.walletIds.includes(e.walletId)) row.walletIds.push(e.walletId);
    // Units only add up when they are the same thing (a dividend paid in BRL and in USD doesn't).
    if (e.unitSymbol === row.unitSymbol) row.units += e.units;
    if (e.unvalued) row.unvaluedCount += 1;
    map.set(e.sourceKey, row);
  }
  const total = sum(events);
  return [...map.values()].map((r) => ({ ...r, share: total > 0 ? r.total / total : 0 })).sort((a, b) => b.total - a.total);
}

/** Year × month grid of totals, for the seasonality heatmap. Years ascending; months 0–11. */
export function incomeSeasonality(events: IncomeEvent[]): { year: string; months: number[]; total: number }[] {
  const map = new Map<string, number[]>();
  for (const e of events) {
    const y = e.date.slice(0, 4);
    const row = map.get(y) ?? new Array(12).fill(0);
    row[Number(e.date.slice(5, 7)) - 1] += e.valueUSD;
    map.set(y, row);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([year, months]) => ({ year, months, total: months.reduce((s, v) => s + v, 0) }));
}
