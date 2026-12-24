import type { Category, CreditCard, MonthConfig, MonthlyEntry, MonthlySaving } from '../types';
import type { Insight } from '../ai/InsightList';
import { categorySpend, entryKind, purchasePlanIds } from './categorySpend';
import { itemisedFaturas } from './caixinhaSelectors';
import { isWalletReturn, walletRemainders } from './walletSelectors';
import { countableEntries, isMonthOver, monthResto, overdueEntries } from './monthSelectors';
import { financeHistory } from './hubSummarySelectors';
import { refundedByEntry } from './refundSelectors';
import { normalizeName } from '../utils/normalizeName';
import { formatBRL, monthNameFull } from '../utils/formatters';
import { t } from '../i18n';

/**
 * The Consultor page's figures: rules over the household's own history, computed in the
 * browser and free. `financeFacts` packs the same figures for the AI, which is only asked
 * on a click (src/ai/). Amounts are centavos until financeFacts, which speaks in reais.
 */
export interface AdvisorInput {
  entries: MonthlyEntry[];
  monthConfigs: MonthConfig[];
  categories: Category[];
  cards?: CreditCard[];
  /** Resolved savings (useResolvedSavings). */
  savings: MonthlySaving[];
  /** This month's caixinha flow net, as monthResto takes it. */
  caixinhaNet: number;
  today: { year: number; month: number; day: number };
}

const R = (reais: number) => reais * 100;
const amountOf = (e: MonthlyEntry) => e.actualAmount ?? e.plannedAmount;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);
function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length === 0 ? 0 : s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
/** Plans are round numbers: to the nearest R$10. */
const roundPlan = (c: number) => Math.round(c / 1000) * 1000;

/** The `count` months before (year, month), newest first. */
function monthsBefore(year: number, month: number, count: number): { year: number; month: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(year, month - 2 - i, 1);
    return { year: d.getFullYear(), month: d.getMonth() + 1 };
  });
}

function dayOf(e: MonthlyEntry): number {
  return e.paidDate ? Number(e.paidDate.slice(8, 10)) : e.dueDayOfMonth ?? 15;
}

export interface Forecast {
  /** Resto as the Dashboard shows it: everything planned gets paid, nothing else is bought. */
  resto: number;
  /** One-off spending that usually still comes after this day of the month (median of past months). */
  stillToCome: number;
  expected: number;
  low: number;
  high: number;
  /** Finished months the forecast is based on. */
  basedOn: number;
}

/** Where the month is heading; null without a salary or with fewer than two past months to learn from. */
export function monthForecast({ entries, monthConfigs, savings, caixinhaNet, today }: AdvisorInput): Forecast | null {
  const { year, month, day } = today;
  const inMonth = <T extends { year: number; month: number }>(xs: T[], y: number, m: number) => xs.filter((x) => x.year === y && x.month === m);
  const config = monthConfigs.find((c) => c.year === year && c.month === month);
  const r = monthResto(config, inMonth(entries, year, month), inMonth(savings, year, month), caixinhaNet);
  if (!r.hasSalary) return null;
  const tails: number[] = [];
  for (const p of monthsBefore(year, month, 6)) {
    const oneOffs = countableEntries(inMonth(entries, p.year, p.month)).filter((e) => e.isQuickExpense && e.isPaid && !e.refundOf && !isWalletReturn(e));
    if (oneOffs.length) tails.push(sum(oneOffs.filter((e) => dayOf(e) > day).map(amountOf)));
  }
  if (tails.length < 2) return null;
  const stillToCome = Math.round(median(tails));
  return {
    resto: r.resto,
    stillToCome,
    expected: r.resto - stillToCome,
    low: r.resto - Math.max(...tails),
    high: r.resto - Math.min(...tails),
    basedOn: tails.length,
  };
}

export interface CategoryMonth {
  year: number;
  month: number;
  /** Budgeted in advance (faturas and parcelas of counted purchases left out). */
  plan: number;
  /** Really spent on things that were planned. */
  planned: number;
  /** Really spent on one-offs. */
  unplanned: number;
  /** A planned bill of this month was never marked as paid, so `planned` may be too low. */
  open: boolean;
  /** Largest one-off of the month. */
  biggest?: { name: string; amount: number };
}
export interface CategoryHistory {
  id: string;
  name: string;
  current: CategoryMonth;
  /** Finished months, newest first. */
  past: CategoryMonth[];
}

export const spentOf = (m: CategoryMonth) => m.planned + m.unplanned;

/** Per category: this month and the six before it, planned against really spent. */
export function categoryHistory({ entries, categories, cards, today }: AdvisorInput): CategoryHistory[] {
  const plans = purchasePlanIds(entries);
  const walletLeft = walletRemainders(entries);
  const itemised = itemisedFaturas(entries, cards ?? []);
  const months = [{ year: today.year, month: today.month }, ...monthsBefore(today.year, today.month, 6)];
  const byKey = new Map<string, MonthlyEntry[]>();
  const withData = new Set<string>();
  for (const e of entries) {
    const mk = `${e.year}-${e.month}`;
    withData.add(mk);
    const key = `${e.categoryId}|${mk}`;
    const list = byKey.get(key);
    if (list) list.push(e);
    else byKey.set(key, [e]);
  }
  // Months before the household started using the app are not months of zero spending.
  const known = months.filter((m, i) => i === 0 || withData.has(`${m.year}-${m.month}`));
  return categories
    .map((c) => {
      const row = known.map((m): CategoryMonth => {
        const out: CategoryMonth = { ...m, plan: 0, planned: 0, unplanned: 0, open: false };
        for (const e of byKey.get(`${c.id}|${m.year}-${m.month}`) ?? []) {
          const kind = entryKind(e, plans);
          const spent = categorySpend(e, plans, today, walletLeft, itemised);
          if (kind === 'fatura' || kind === 'parcela') continue;
          if (kind === 'avulso') {
            out.unplanned += spent;
            if (spent > (out.biggest?.amount ?? 0)) out.biggest = { name: e.name, amount: spent };
          } else {
            out.plan += Math.max(0, e.plannedAmount - (itemised.get(e.id) ?? 0));
            out.planned += spent;
            if (kind === 'planejado' && !e.isPaid) out.open = true;
          }
        }
        return out;
      });
      return { id: c.id, name: c.name, current: row[0], past: row.slice(1) };
    })
    .filter((c) => [c.current, ...c.past].some((m) => m.plan > 0 || spentOf(m) > 0));
}

export interface PlanCheck {
  id: string;
  name: string;
  /** missing = spent every month, never planned; over = the plan is too small; under = too big. */
  verdict: 'missing' | 'over' | 'under';
  /** Median of the last three finished months. */
  plan: number;
  spent: number;
  /** Median one-off spending inside `spent`. */
  unplanned: number;
  suggested: number;
}

/** The plan against the last three finished months. Categories whose plan was already fixed this month are left out. */
export function planChecks(history: CategoryHistory[]): PlanCheck[] {
  const out: PlanCheck[] = [];
  for (const c of history) {
    const last = c.past.slice(0, 3);
    if (last.length < 3) continue;
    const plan = median(last.map((m) => m.plan));
    const spent = median(last.map(spentOf));
    const base = { id: c.id, name: c.name, plan, spent, unplanned: median(last.map((m) => m.unplanned)), suggested: roundPlan(spent) };
    const fixed = c.current.plan >= spent * 0.95;
    if (last.every((m) => m.plan === 0 && m.unplanned > 0)) {
      if (spent >= R(100) && !fixed) out.push({ ...base, verdict: 'missing' });
    } else if (plan > 0 && last.filter((m) => spentOf(m) > m.plan * 1.1 && spentOf(m) - m.plan >= R(50)).length >= 2) {
      if (spent > plan && !fixed) out.push({ ...base, verdict: 'over' });
    } else if (last.every((m) => m.plan >= R(100) && !m.open && spentOf(m) < m.plan * 0.7)) {
      if (c.current.plan > base.suggested * 1.1) out.push({ ...base, verdict: 'under' });
    }
  }
  return out.sort((a, b) => Math.abs(b.spent - b.plan) - Math.abs(a.spent - a.plan));
}

/** The same small one-off again and again in the last three finished months. */
export function frequentSmall({ entries, today }: AdvisorInput): { name: string; times: number; total: number }[] {
  const months = new Set(monthsBefore(today.year, today.month, 3).map((m) => `${m.year}-${m.month}`));
  const groups = new Map<string, { name: string; times: number; total: number }>();
  for (const e of entries) {
    if (!e.isQuickExpense || !e.isPaid || e.walletTransferTo || e.refundOf || !months.has(`${e.year}-${e.month}`) || amountOf(e) > R(80)) continue;
    const key = normalizeName(e.name);
    const g = groups.get(key) ?? { name: e.name, times: 0, total: 0 };
    g.times += 1;
    g.total += amountOf(e);
    groups.set(key, g);
  }
  return [...groups.values()].filter((g) => g.times >= 6 && g.total >= R(150)).sort((a, b) => b.total - a.total);
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const RANK = { warning: 0, tip: 1, info: 2, good: 3 } as const;

/** Every finding, most urgent first. */
export function financeInsights(input: AdvisorInput): Insight[] {
  const { entries, monthConfigs, savings, today } = input;
  const out: Insight[] = [];
  const monthEntries = entries.filter((e) => e.year === today.year && e.month === today.month);

  const overdue = overdueEntries(countableEntries(monthEntries), today.year, today.month);
  if (overdue.length) {
    out.push({
      id: 'overdue', kind: 'warning', to: '/budget',
      title: t('advisor.overdue.title', { n: overdue.length }),
      text: t('advisor.overdue.text', { total: formatBRL(sum(overdue.map((e) => e.plannedAmount))), names: overdue.slice(0, 3).map((e) => e.name).join(', ') }),
    });
  }

  const f = monthForecast(input);
  if (f && f.expected < 0) {
    out.push({
      id: 'forecast', kind: 'warning', to: '/spending',
      title: t('advisor.negative.title', { amount: formatBRL(-f.expected) }),
      text: t('advisor.negative.text', { resto: formatBRL(f.resto), more: formatBRL(f.stillToCome) }),
    });
  } else if (f && f.low >= R(200)) {
    // The worst past month still leaves this much, so it can go to savings today.
    out.push({
      id: 'forecast', kind: 'tip', to: '/savings',
      title: t('advisor.canSave.title', { amount: formatBRL(Math.floor(f.low / R(50)) * R(50)) }),
      text: t('advisor.canSave.text', { months: f.basedOn }),
    });
  }

  const history = categoryHistory(input);
  const spiked = new Set<string>();
  for (const c of history) {
    if (c.past.length < 3) continue;
    const usual = avg(c.past.map(spentOf));
    const now = spentOf(c.current);
    if (now <= usual * 1.3 || now - usual < R(150)) continue;
    spiked.add(c.id);
    const big = c.current.biggest;
    out.push({
      id: `spike-${c.id}`, kind: 'warning', to: `/insights/category/${c.id}`,
      title: t('advisor.spike.title', { name: c.name, amount: formatBRL(now - usual) }),
      text: t('advisor.spike.text', { now: formatBRL(now), usual: formatBRL(usual) })
        + (big && big.amount >= (now - usual) / 2 ? ` ${t('advisor.spike.biggest', { name: big.name, amount: formatBRL(big.amount) })}` : ''),
    });
  }

  for (const p of planChecks(history).slice(0, 6)) {
    out.push({
      id: `plan-${p.id}`, kind: 'tip', to: p.verdict === 'missing' ? '/payments?tab=recurring' : '/budget',
      title: t(`advisor.plan.${p.verdict}.title`, { name: p.name, amount: formatBRL(p.suggested) }),
      text: t(`advisor.plan.${p.verdict}.text`, { amount: formatBRL(p.suggested), spent: formatBRL(p.spent), plan: formatBRL(p.plan), free: formatBRL(p.plan - p.suggested) }),
    });
  }

  // Three finished months against the three before: a category creeping up is the most
  // realistic place to save, because the household already lived with the lower figure.
  const creeping = history
    .filter((c) => c.past.length === 6 && !spiked.has(c.id))
    .map((c) => ({ c, before: avg(c.past.slice(3).map(spentOf)), after: avg(c.past.slice(0, 3).map(spentOf)) }))
    .filter((x) => x.before > 0 && x.after > x.before * 1.2 && x.after - x.before >= R(100))
    .sort((a, b) => b.after - b.before - (a.after - a.before))
    .slice(0, 2);
  for (const { c, before, after } of creeping) {
    out.push({
      id: `creep-${c.id}`, kind: 'tip', to: `/insights/category/${c.id}`,
      title: t('advisor.creep.title', { name: c.name, amount: formatBRL(after - before) }),
      text: t('advisor.creep.text', { before: formatBRL(before), after: formatBRL(after) }),
    });
  }

  for (const g of frequentSmall(input).slice(0, 2)) {
    out.push({
      id: `small-${normalizeName(g.name)}`, kind: 'info', to: '/spending',
      title: t('advisor.small.title', { name: g.name, times: g.times }),
      text: t('advisor.small.text', { total: formatBRL(g.total), month: formatBRL(g.total / 3) }),
    });
  }

  const done = financeHistory(entries, monthConfigs, today.year, today.month, 4, savings).filter((h) => isMonthOver(h.year, h.month) && h.income > 0 && h.spent + h.saved > 0);
  // Someone who logs no savings at all has nothing to compare here.
  if (done.length >= 2 && done.some((h) => h.saved > 0)) {
    const rate = sum(done.map((h) => h.saved)) / sum(done.map((h) => h.income));
    const best = done.reduce((a, b) => (b.saved / b.income > a.saved / a.income ? b : a));
    out.push({
      id: 'rate', kind: rate >= 0.15 ? 'good' : 'info', to: '/savings',
      title: t('advisor.rate.title', { rate: pct(rate) }),
      text: t('advisor.rate.text', { months: done.length, month: monthNameFull(best.month), best: pct(best.saved / best.income) }),
    });
  }

  return out.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
}

/** What the AI gets: totals by category and month, never bank or debt data. Reais, rounded. */
export function financeFacts(input: AdvisorInput): object {
  const { entries, monthConfigs, savings, categories, today } = input;
  const reais = (c: number) => Math.round(c / 100);
  const f = monthForecast(input);
  const label = (m: { year: number; month: number }) => `${m.year}-${String(m.month).padStart(2, '0')}`;
  const history = categoryHistory(input);
  const nameOf = new Map(categories.map((c) => [c.id, c.name]));
  const refunded = refundedByEntry(entries);
  const keptOf = (e: MonthlyEntry) => amountOf(e) - (refunded.get(e.id) ?? 0);
  const oneOffs = entries
    .filter((e) => e.year === today.year && e.month === today.month && e.isQuickExpense && !e.walletTransferTo && !e.refundOf && keptOf(e) > 0)
    .sort((a, b) => keptOf(b) - keptOf(a))
    .slice(0, 15);
  return {
    today: `${label(today)}-${String(today.day).padStart(2, '0')}`,
    months: financeHistory(entries, monthConfigs, today.year, today.month, 6, savings).map((h) => ({
      month: label(h), received: reais(h.income), expected: reais(h.expectedIncome), spent: reais(h.spent), saved: reais(h.saved), ...(h.inProgress ? { inProgress: true } : {}),
    })),
    forecast: f && { leftIfNothingElseIsBought: reais(f.resto), oneOffsUsuallyStillToCome: reais(f.stillToCome), expectedLeft: reais(f.expected), worst: reais(f.low), best: reais(f.high), basedOnMonths: f.basedOn },
    categories: history
      .sort((a, b) => sum(b.past.map(spentOf)) - sum(a.past.map(spentOf)))
      .slice(0, 20)
      .map((c) => ({ name: c.name, months: [c.current, ...c.past].map((m) => ({ month: label(m), plan: reais(m.plan), spentPlanned: reais(m.planned), spentUnplanned: reais(m.unplanned) })) })),
    biggestOneOffsThisMonth: oneOffs.map((e) => ({ name: e.name, amount: reais(keptOf(e)), category: nameOf.get(e.categoryId) ?? '' })),
    oftenBought: frequentSmall(input).slice(0, 8).map((g) => ({ name: g.name, timesIn3Months: g.times, total: reais(g.total) })),
    alreadyShown: financeInsights(input).map((i) => i.title),
  };
}
