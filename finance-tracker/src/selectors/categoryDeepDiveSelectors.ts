import type { CreditCard, MonthlyEntry } from '../types';
import { formatBRL, monthName, monthNameFull } from '../utils/formatters';
import { normalizeName } from '../utils/normalizeName';
import { categorySpend, entryKind, purchasePlanIds, type EntryKind, type YearMonth } from './categorySpend';
import { itemisedFaturas } from './caixinhaSelectors';
import { walletRemainders } from './walletSelectors';
import { trailingMonths, type MonthKey } from './insightSelectors';
import { t, getLang } from '../i18n';

/**
 * Everything behind the per-category page (/insights/category/:id). Every
 * function after `categoryTxns` works on its output, so the page can filter
 * the transactions (by subcategory, by name) once and have the chart, KPIs,
 * breakdowns and insights all describe the same slice.
 *
 * Counting is by purpose — see `categorySpend` — and matches the Categorias grid.
 */

export interface CategoryTxn {
  entry: MonthlyEntry;
  kind: EntryKind;
  /** Centavos counted toward the category (0 for a fatura/parcela/unpaid plan). */
  spend: number;
  /** Fatura payment: the part its logged card purchases explain, counted in their categories. */
  itemised: number;
  /** False for a fatura or a purchase parcela — listed, never summed. */
  counted: boolean;
  /** Index into the window's months, oldest = 0. */
  slot: number;
  /** ISO date used for ordering: paid date, else the due day, else the 1st. */
  date: string;
  /** '' when the entry has no subcategory. */
  subKey: string;
  nameKey: string;
}

export interface WindowMonth extends MonthKey {
  label: string;
}

export function windowMonths(year: number, month: number, monthsBack: number): WindowMonth[] {
  return trailingMonths(year, month, monthsBack).map((k) => ({ ...k, label: monthName(k.month) }));
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function txnDate(e: MonthlyEntry): string {
  if (e.paidDate) return e.paidDate;
  return `${e.year}-${pad(e.month)}-${pad(e.dueDayOfMonth ?? 1)}`;
}

/** Every lançamento of one category inside the window, with its counted spend. Newest first. */
export function categoryTxns(
  entries: MonthlyEntry[],
  categoryId: string,
  months: MonthKey[],
  today: YearMonth,
  cards: CreditCard[] = []
): CategoryTxn[] {
  const slotOf = new Map<string, number>();
  months.forEach((k, i) => slotOf.set(`${k.year}-${k.month}`, i));
  const purchasePlans = purchasePlanIds(entries);
  const walletLeft = walletRemainders(entries);
  const itemised = itemisedFaturas(entries, cards);
  const out: CategoryTxn[] = [];
  for (const e of entries) {
    if (e.categoryId !== categoryId) continue;
    const slot = slotOf.get(`${e.year}-${e.month}`);
    if (slot === undefined) continue;
    const kind = entryKind(e, purchasePlans);
    out.push({
      entry: e,
      kind,
      spend: categorySpend(e, purchasePlans, today, walletLeft, itemised),
      itemised: itemised.get(e.id) ?? 0,
      counted: kind !== 'fatura' && kind !== 'parcela',
      slot,
      date: txnDate(e),
      subKey: e.subcategoryId ?? '',
      nameKey: normalizeName(e.name),
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.entry.paidTime ?? '').localeCompare(a.entry.paidTime ?? '') || b.spend - a.spend);
}

export interface SeriesPoint extends WindowMonth {
  total: number;
  /** Plan for the month: planned-board and card entries' plannedAmount. */
  planned: number;
  /** Lançamentos with counted spend. */
  count: number;
  bySub: Record<string, number>;
}

export function monthSeries(txns: CategoryTxn[], months: WindowMonth[]): SeriesPoint[] {
  const points: SeriesPoint[] = months.map((m) => ({ ...m, total: 0, planned: 0, count: 0, bySub: {} }));
  for (const t of txns) {
    const p = points[t.slot];
    if (t.kind === 'planejado' || t.kind === 'cartao') p.planned += Math.max(0, t.entry.plannedAmount - t.itemised);
    if (t.spend === 0) continue;
    p.total += t.spend;
    if (t.spend > 0) p.count += 1;
    p.bySub[t.subKey] = (p.bySub[t.subKey] ?? 0) + t.spend;
  }
  return points;
}

export interface SubcategoryRow {
  subKey: string;
  total: number;
  current: number;
  /** Average of the months before the selected one. */
  priorAverage: number;
  share: number; // 0–1 of the window total
  points: number[];
}

function priorAverage(points: number[]): number {
  const prior = points.slice(0, -1);
  return prior.length > 0 ? Math.round(prior.reduce((s, v) => s + v, 0) / prior.length) : 0;
}

export function subcategoryBreakdown(txns: CategoryTxn[], monthsCount: number): SubcategoryRow[] {
  const bySub = new Map<string, number[]>();
  for (const t of txns) {
    if (t.spend === 0) continue;
    let pts = bySub.get(t.subKey);
    if (!pts) {
      pts = new Array(monthsCount).fill(0);
      bySub.set(t.subKey, pts);
    }
    pts[t.slot] += t.spend;
  }
  const grand = Array.from(bySub.values()).reduce((s, pts) => s + pts.reduce((a, b) => a + b, 0), 0);
  return Array.from(bySub.entries())
    .map(([subKey, points]) => {
      const total = points.reduce((a, b) => a + b, 0);
      return {
        subKey,
        total,
        current: points[points.length - 1] ?? 0,
        priorAverage: priorAverage(points),
        share: grand > 0 ? Math.max(0, total / grand) : 0,
        points,
      };
    })
    .sort((a, b) => b.total - a.total);
}

export interface NameRow {
  nameKey: string;
  /** Display name — the most recent spelling. */
  name: string;
  total: number;
  count: number;
  averageTicket: number;
  current: number;
  /** In how many of the window's months this name had spending. */
  monthsPresent: number;
  /** Slot of the first month it shows up in. */
  firstSlot: number;
  lastDate: string;
}

/** Grouped by normalized name — "where exactly the money goes" (Uber, iFood, Mercado X). */
export function nameBreakdown(txns: CategoryTxn[], monthsCount: number): NameRow[] {
  const byName = new Map<string, { row: NameRow; slots: Set<number> }>();
  // txns are newest first, so the first one seen carries the current spelling.
  for (const t of txns) {
    if (t.spend === 0) continue;
    let g = byName.get(t.nameKey);
    if (!g) {
      g = {
        row: { nameKey: t.nameKey, name: t.entry.name, total: 0, count: 0, averageTicket: 0, current: 0, monthsPresent: 0, firstSlot: t.slot, lastDate: t.date },
        slots: new Set(),
      };
      byName.set(t.nameKey, g);
    }
    g.row.total += t.spend;
    if (t.spend > 0) g.row.count += 1; // an estorno isn't one more purchase
    if (t.slot === monthsCount - 1) g.row.current += t.spend;
    if (t.spend > 0) g.slots.add(t.slot);
    g.row.firstSlot = Math.min(g.row.firstSlot, t.slot);
    if (t.date > g.row.lastDate) g.row.lastDate = t.date;
  }
  return Array.from(byName.values())
    .map(({ row, slots }) => ({ ...row, monthsPresent: slots.size, averageTicket: Math.round(row.total / Math.max(1, row.count)) }))
    .filter((row) => row.total !== 0)
    .sort((a, b) => b.total - a.total);
}

/** Least-squares slope of `values` against their index (centavos per month). */
export function linearSlope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  values.forEach((y, x) => {
    num += (x - meanX) * (y - meanY);
    den += (x - meanX) ** 2;
  });
  return den === 0 ? 0 : num / den;
}

export interface CategoryInsight {
  tone: 'up' | 'down' | 'neutral';
  text: string;
}

export interface InsightInput {
  series: SeriesPoint[];
  subs: SubcategoryRow[];
  names: NameRow[];
  subName: (subKey: string) => string;
  /** Today — enables the run-rate projection when the selected month is the current one. */
  today: YearMonth & { day: number };
}

const MAX_INSIGHTS = 5;
const NOTABLE = 0.15; // ±15% is where a month stops being "normal"

function pct(n: number): string {
  return `${Math.abs(Math.round(n * 100))}%`;
}

function listNames(names: string[], max = 3): string {
  const shown = names.slice(0, max).join(', ');
  return names.length > max ? t('insights.ins.andMore', { shown, n: names.length - max }) : shown;
}

/**
 * Short, ranked sentences about one category's selected month — each one only
 * when it says something (no "em linha" filler beyond the first). Most
 * relevant first: how this month compares, where it's heading, what drove it,
 * then the structure of the spending (recurring vs new).
 */
export function categoryInsights({ series, subs, names, subName, today }: InsightInput): CategoryInsight[] {
  const out: CategoryInsight[] = [];
  if (series.length === 0) return out;
  const last = series[series.length - 1];
  const cur = last.total;
  const prior = series.slice(0, -1);
  const baseline = prior.length > 0 ? prior.reduce((s, p) => s + p.total, 0) / prior.length : 0;
  const isCurrentMonth = last.year === today.year && last.month === today.month;
  const ongoing = isCurrentMonth ? t('insights.ins.ongoing') : '';
  const monthLabel = getLang() === 'pt' ? monthNameFull(last.month).toLowerCase() : monthNameFull(last.month);
  const n = prior.length;

  // 1. This month vs the months before it.
  if (cur === 0) {
    out.push({ tone: 'neutral', text: baseline > 0 ? t('insights.ins.noneVsAvg', { month: monthLabel, n, avg: formatBRL(Math.round(baseline)) }) : t('insights.ins.none', { month: monthLabel }) });
  } else if (baseline === 0) {
    out.push({ tone: 'neutral', text: n > 0 ? t('insights.ins.firstIn', { n: n + 1 }) : t('insights.ins.first') });
  } else {
    const ratio = cur / baseline;
    if (ratio > 1 + NOTABLE) out.push({ tone: 'up', text: t('insights.ins.aboveAvg', { pct: pct(ratio - 1), n, avg: formatBRL(Math.round(baseline)), ongoing }) });
    else if (ratio < 1 - NOTABLE) out.push({ tone: 'down', text: t('insights.ins.belowAvg', { pct: pct(ratio - 1), n, avg: formatBRL(Math.round(baseline)), ongoing }) });
    else out.push({ tone: 'neutral', text: t('insights.ins.inLine', { n, avg: formatBRL(Math.round(baseline)), ongoing }) });
  }

  // 2. Run-rate projection for the month in progress.
  if (isCurrentMonth && cur > 0) {
    const days = new Date(today.year, today.month, 0).getDate();
    if (today.day < days) {
      const projected = Math.round((cur / today.day) * days);
      const tone = baseline > 0 && projected > baseline * (1 + NOTABLE) ? 'up' : baseline > 0 && projected < baseline * (1 - NOTABLE) ? 'down' : 'neutral';
      out.push({ tone, text: t('insights.ins.runRate', { spent: formatBRL(cur), days: today.day, projected: formatBRL(projected) }) });
    }
  }

  // 3. Plan vs real.
  if (last.planned > 0 && cur > 0) {
    const diff = cur - last.planned;
    if (diff > 0) out.push({ tone: 'up', text: t('insights.ins.overPlan', { diff: formatBRL(diff), planned: formatBRL(last.planned) }) });
    else out.push({ tone: 'neutral', text: t('insights.ins.planUsed', { pct: pct(cur / last.planned), spent: formatBRL(cur), planned: formatBRL(last.planned) }) });
  }

  let driverLabel: string | null = null;
  // 4. What drove a notable month: the subcategory (or, with only one, the
  //    name) furthest from its own average, in the same direction.
  if (baseline > 0 && cur > 0 && Math.abs(cur / baseline - 1) > NOTABLE) {
    const up = cur > baseline;
    const pool =
      subs.length > 1
        ? subs.map((s) => ({ label: subName(s.subKey), diff: s.current - s.priorAverage }))
        : names.map((r) => ({ label: r.name, diff: r.current - (n > 0 ? (r.total - r.current) / n : 0) }));
    const driver = pool.filter((p) => (up ? p.diff > 0 : p.diff < 0)).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0];
    if (driver) {
      driverLabel = driver.label;
      out.push({
        tone: up ? 'up' : 'down',
        text: t(up ? 'insights.ins.droveUp' : 'insights.ins.droveDown', { label: driver.label, amount: formatBRL(Math.round(Math.abs(driver.diff))) }),
      });
    }
  }

  // 5. Trend over the complete months (the ongoing one would bias it down).
  const complete = (isCurrentMonth ? prior : series).map((p) => p.total);
  if (complete.length >= 4) {
    const avg = complete.reduce((a, b) => a + b, 0) / complete.length;
    const slope = linearSlope(complete);
    if (avg > 0 && Math.abs(slope * (complete.length - 1)) > avg * NOTABLE) {
      out.push({
        tone: slope > 0 ? 'up' : 'down',
        text: t(slope > 0 ? 'insights.ins.trendUp' : 'insights.ins.trendDown', { amount: formatBRL(Math.round(Math.abs(slope))), n: complete.length }),
      });
    }
  }

  // 6. One lançamento dominating the month.
  if (cur > 0 && last.count > 1) {
    const top = names.filter((r) => r.current > 0).sort((a, b) => b.current - a.current)[0];
    if (top && top.current / cur >= 0.4 && top.name !== driverLabel) {
      out.push({ tone: 'neutral', text: t('insights.ins.dominates', { name: top.name, pct: pct(top.current / cur), amount: formatBRL(top.current) }) });
    }
  }

  // 7. Recurring spending — names present in ≥75% of the window.
  const windowLen = series.length;
  if (windowLen >= 4) {
    const recurring = names.filter((r) => r.monthsPresent >= Math.max(3, Math.ceil(windowLen * 0.75)));
    const windowTotal = series.reduce((s, p) => s + p.total, 0);
    if (recurring.length > 0 && windowTotal > 0) {
      const recTotal = recurring.reduce((s, r) => s + r.total, 0);
      out.push({
        tone: 'neutral',
        text: t('insights.ins.recurring', { count: recurring.length, names: listNames(recurring.map((r) => r.name)), avg: formatBRL(Math.round(recTotal / windowLen)), pct: pct(recTotal / windowTotal) }),
      });
    }
  }

  // 8. New this month — names never seen earlier in the window.
  if (windowLen > 1) {
    const fresh = names.filter((r) => r.current > 0 && r.firstSlot === windowLen - 1).sort((a, b) => b.current - a.current);
    if (fresh.length > 0) {
      const sum = fresh.reduce((s, r) => s + r.current, 0);
      out.push({ tone: 'neutral', text: t('insights.ins.fresh', { count: fresh.length, names: listNames(fresh.map((r) => r.name)), amount: formatBRL(sum) }) });
    }
  }

  return out.slice(0, MAX_INSIGHTS);
}
