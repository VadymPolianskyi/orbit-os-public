import type { AssetDef, Transaction } from '../types';
import { daysBetween } from '../utils/dateUtils';
import { externalFlowValue, FLOW_SIGN, linkedReturnDetail, valueHoldingsAt, type PriceLookup, type YearlyReturn } from './returnSelectors';

/**
 * How fast a wallet grows when money goes in every month — see CLAUDE.md
 * § Wallet return & plan.
 *
 * Two annualised figures, because they answer different questions:
 * - **XIRR** (money-weighted): the single rate that turns every deposit and
 *   withdrawal, on its own date, into today's value. Your return, timing
 *   included, and the rate to plan with.
 * - **TWR** (time-weighted): how the holdings themselves performed, with the
 *   effect of when money was added removed (linked across every flow — see
 *   `linkedReturn` in returnSelectors.ts).
 *
 * A plain "value ÷ money put in" is neither: a deposit from last week has had
 * no time to earn anything, so a regular depositor always looks worse than the
 * investments really did.
 */

export interface DatedFlow {
  date: string; // ISO yyyy-mm-dd
  /** Investor's view: negative = money put in, positive = money taken out (or the final value). */
  amount: number;
}

const DAYS_PER_YEAR = 365;

/** Calendar day before an ISO date, in UTC. */
function previousDay(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Last day of the month of an ISO date. */
function monthEnd(dateISO: string): string {
  const [y, m] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** First day of the month after an ISO date. */
function nextMonthStart(dateISO: string): string {
  const [y, m] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}

// ── XIRR ────────────────────────────────────────────────────────────────────

/**
 * Annual internal rate of return for irregular dated flows (Actual/365, the
 * same convention as a spreadsheet's XIRR()). Newton's method from 10%, with a
 * bisection fallback when Newton wanders off or the derivative vanishes.
 * Returns null when the flows can't have a rate (no sign change) or no root
 * was found in −99%…+1000%.
 */
export function xirr(flows: DatedFlow[]): number | null {
  const cf = flows.filter((f) => Math.abs(f.amount) > 1e-9);
  if (cf.length < 2) return null;
  if (!cf.some((f) => f.amount > 0) || !cf.some((f) => f.amount < 0)) return null;
  const t0 = cf.reduce((min, f) => (f.date < min ? f.date : min), cf[0].date);
  const years = cf.map((f) => daysBetween(t0, f.date) / DAYS_PER_YEAR);

  const npv = (r: number) => cf.reduce((s, f, i) => s + f.amount / (1 + r) ** years[i], 0);
  const dNpv = (r: number) => cf.reduce((s, f, i) => s - (years[i] * f.amount) / (1 + r) ** (years[i] + 1), 0);

  let r = 0.1;
  for (let i = 0; i < 50; i++) {
    const v = npv(r);
    if (Math.abs(v) < 1e-7) return r;
    const d = dNpv(r);
    if (!Number.isFinite(d) || Math.abs(d) < 1e-12) break;
    const next = r - v / d;
    if (!Number.isFinite(next) || next <= -0.99 || next > 10) break;
    if (Math.abs(next - r) < 1e-10) return next;
    r = next;
  }

  let lo = -0.99;
  let hi = 10;
  let fLo = npv(lo);
  const fHi = npv(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) return null;
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-7 || hi - lo < 1e-10) return mid;
    if (fLo * fMid < 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

// ── Flows and value series ──────────────────────────────────────────────────

/** External flows of a wallet in `currency`, investor sign (deposit < 0), oldest first. */
export function walletFlows(
  txns: Transaction[],
  assets: AssetDef[],
  prices: PriceLookup,
  currency: string,
): DatedFlow[] {
  return txns
    .filter((t) => FLOW_SIGN[t.transactionType])
    .map((t) => ({ date: t.date, amount: -externalFlowValue(t, assets, prices, currency) }))
    .filter((f) => Math.abs(f.amount) > 1e-9)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface WalletValuePoint {
  date: string;
  /** Wallet value at the end of that day, in the measuring currency. */
  value: number;
  /** Deposits − withdrawals up to and including that day. */
  netInvested: number;
  /** Part of `value` priced from the last trade, not a market price. */
  estimated: number;
}

/**
 * Month-end values from the first transaction to today, plus today itself.
 * Today's point takes `liveValue` when given — the figure the page already
 * shows as the wallet balance, priced with live quotes — so the card and the
 * balance above it agree.
 */
export function walletValueSeries(
  txns: Transaction[],
  assets: AssetDef[],
  prices: PriceLookup,
  currency: string,
  today: string,
  liveValue?: number,
): WalletValuePoint[] {
  if (txns.length === 0) return [];
  const sorted = [...txns].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0].date;
  if (first > today) return [];
  const flows = walletFlows(sorted, assets, prices, currency);

  const dates: string[] = [];
  for (let d = monthEnd(first); d < today; d = monthEnd(nextMonthStart(d))) dates.push(d);
  dates.push(today);

  const toCurrency = (date: string, usd: number) => (currency === 'USD' ? usd : usd / prices.fxAt(currency, date));
  return dates.map((date) => {
    const v = valueHoldingsAt(sorted, assets, date, prices, today);
    const netInvested = -flows.reduce((s, f) => (f.date <= date ? s + f.amount : s), 0);
    const isToday = date === today;
    return {
      date,
      value: isToday && liveValue !== undefined ? liveValue : toCurrency(date, v.total),
      netInvested,
      estimated: isToday && liveValue !== undefined ? 0 : toCurrency(date, v.estimated),
    };
  });
}

// ── Headline figures ────────────────────────────────────────────────────────

export interface WalletPerformance {
  /** Money-weighted return: annual when `annualized`, else over the whole span. Null if undefined. */
  moneyWeighted: number | null;
  /** The XIRR as an annual rate even under a year of history — what a plan compounds at. */
  annualRate: number | null;
  /** Time-weighted return: annual when `timeWeightedAnnualized`, else over the days measured. */
  timeWeighted: number | null;
  /** True when the days with money at work add up to a year. */
  timeWeightedAnnualized: boolean;
  /** True when the history covers at least a year — shorter periods are never annualised. */
  annualized: boolean;
  spanDays: number;
  firstDate: string;
  netInvested: number;
  currentValue: number;
  gain: number;
  series: WalletValuePoint[];
  flows: DatedFlow[];
  /** Share of today's value priced from the last trade rather than a market price (0–1). */
  estimatedShare: number;
}

export function walletPerformance(
  txns: Transaction[],
  assets: AssetDef[],
  prices: PriceLookup,
  currency: string,
  today: string,
  liveValue?: number,
): WalletPerformance | null {
  const series = walletValueSeries(txns, assets, prices, currency, today, liveValue);
  if (series.length === 0) return null;
  const flows = walletFlows(txns, assets, prices, currency);
  const firstDate = [...txns].sort((a, b) => a.date.localeCompare(b.date))[0].date;
  const spanDays = daysBetween(firstDate, today);
  const annualized = spanDays >= DAYS_PER_YEAR;
  const last = series[series.length - 1];

  // Money-weighted: the XIRR of every flow plus today's value as the final "withdrawal".
  const annualMw = last.value > 0.01 ? xirr([...flows, { date: today, amount: last.value }]) : null;
  const moneyWeighted = annualMw === null
    ? null
    : annualized
      ? annualMw
      : (1 + annualMw) ** (spanDays / DAYS_PER_YEAR) - 1;

  // Time-weighted: linked across every flow (see linkedReturn), opening the
  // day before the first transaction with nothing held. Today is the live value.
  const sortedTxns = [...txns].sort((a, b) => a.date.localeCompare(b.date));
  const valueOn = (date: string): number => {
    if (date === today) return last.value;
    const usd = valueHoldingsAt(sortedTxns, assets, date, prices, today).total;
    return currency === 'USD' ? usd : usd / prices.fxAt(currency, date);
  };
  const linked = linkedReturnDetail(
    flows.map((f) => ({ date: f.date, amount: -f.amount })),
    valueOn,
    previousDay(firstDate),
    today,
    0,
  );
  // Annualised over the days money was actually at work (see linkedReturnDetail),
  // and only once those add up to a year.
  // Capped at the calendar span: the first deposit's own day is counted as a
  // stretch, which would otherwise make a 365-day history "366 days measured".
  const measuredDays = Math.min(linked.measuredDays, spanDays);
  const timeWeightedAnnualized = measuredDays >= DAYS_PER_YEAR;
  const timeWeighted = linked.growth === null || linked.growth <= -1
    ? null
    : timeWeightedAnnualized
      ? (1 + linked.growth) ** (DAYS_PER_YEAR / measuredDays) - 1
      : linked.growth;

  return {
    moneyWeighted,
    annualRate: annualMw,
    timeWeighted,
    timeWeightedAnnualized,
    annualized,
    spanDays,
    firstDate,
    netInvested: last.netInvested,
    currentValue: last.value,
    gain: last.value - last.netInvested,
    series,
    flows,
    estimatedShare: last.value > 0.01 ? last.estimated / last.value : 0,
  };
}

/**
 * Typical monthly contribution: the median net deposit of the last 12
 * calendar months before the current one, counting months with nothing as 0
 * (a median, so one big lump sum doesn't set the plan).
 */
export function typicalMonthlyContribution(flows: DatedFlow[], today: string): number {
  const byMonth = new Map<string, number>();
  for (const f of flows) byMonth.set(f.date.slice(0, 7), (byMonth.get(f.date.slice(0, 7)) ?? 0) - f.amount);
  const [y, m] = today.split('-').map(Number);
  const months: number[] = [];
  for (let i = 1; i <= 12; i++) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7);
    months.push(byMonth.get(d) ?? 0);
  }
  months.sort((a, b) => a - b);
  return Math.max(0, (months[5] + months[6]) / 2);
}

// ── Planning ────────────────────────────────────────────────────────────────

/** What the planner needs about one wallet in one currency (published to walletPlanStore). */
export interface PlanCurrencyInputs {
  /** Today's value (live), in this currency. */
  currentValue: number;
  /** Usual monthly net deposit — median of the last 12 full months. */
  monthly: number;
  /** Money-weighted annual rate (XIRR), e.g. 0.12; null when it can't be computed. */
  annualRate: number | null;
  /** Time-weighted rate, the fallback when there's no XIRR. */
  timeWeighted: number | null;
  /** Distance of the pessimistic/optimistic lines (see scenarioSpread). */
  spread: number;
  /** Complete calendar years behind `spread`. */
  fullYears: number;
  /** Under a year of history — the rate is shaky. */
  shortHistory: boolean;
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const round6 = (v: number | null) => (v === null ? null : Math.round(v * 1e6) / 1e6);

/** The planner's inputs from a wallet's performance and its yearly returns, rounded so republishing is stable. */
export function planInputsFrom(perf: WalletPerformance, years: YearlyReturn[], today: string): PlanCurrencyInputs {
  return {
    currentValue: round2(perf.currentValue),
    monthly: round2(typicalMonthlyContribution(perf.flows, today)),
    annualRate: round6(perf.annualRate),
    timeWeighted: round6(perf.timeWeighted),
    spread: round6(scenarioSpread(years))!,
    fullYears: years.filter((y) => !y.isPartial && y.returnPct !== null).length,
    shortHistory: !perf.annualized,
  };
}

export interface ProjectionPoint {
  month: number; // 0 = today
  contributed: number; // starting value + every contribution so far
  pessimistic: number;
  expected: number;
  optimistic: number;
}

export interface ProjectionInput {
  startValue: number;
  monthly: number;
  /** Expected annual rate, e.g. 0.1 for 10%. */
  annualRate: number;
  /** Distance of the pessimistic/optimistic lines from `annualRate`, e.g. 0.03. */
  spread: number;
  years: number;
}

const monthlyRate = (annual: number) => (1 + Math.max(annual, -0.99)) ** (1 / 12) - 1;

/** Value after `n` months: compound monthly, contribution at the end of each month. */
export function futureValue(startValue: number, monthly: number, annualRate: number, n: number): number {
  const r = monthlyRate(annualRate);
  if (Math.abs(r) < 1e-12) return startValue + monthly * n;
  const g = (1 + r) ** n;
  return startValue * g + monthly * ((g - 1) / r);
}

export function projectGrowth({ startValue, monthly, annualRate, spread, years }: ProjectionInput): ProjectionPoint[] {
  const months = Math.max(0, Math.round(years * 12));
  const points: ProjectionPoint[] = [];
  for (let n = 0; n <= months; n++) {
    points.push({
      month: n,
      contributed: startValue + monthly * n,
      pessimistic: futureValue(startValue, monthly, annualRate - spread, n),
      expected: futureValue(startValue, monthly, annualRate, n),
      optimistic: futureValue(startValue, monthly, annualRate + spread, n),
    });
  }
  return points;
}

/** Months until `target` is reached at this pace, or null if not within 100 years. */
export function monthsToTarget(startValue: number, monthly: number, annualRate: number, target: number): number | null {
  if (startValue >= target) return 0;
  for (let n = 1; n <= 1200; n++) {
    if (futureValue(startValue, monthly, annualRate, n) >= target) return n;
  }
  return null;
}

/**
 * How far the pessimistic/optimistic lines sit from the expected rate: the
 * standard deviation of complete calendar-year returns, kept between 2 and
 * 10 pp (a couple of wild years would otherwise push the pessimistic line
 * below zero for decades). With fewer than two full years there is nothing to
 * measure, so ±3 pp.
 */
export function scenarioSpread(years: YearlyReturn[]): number {
  const full = years.filter((y) => !y.isPartial && y.returnPct !== null).map((y) => y.returnPct! / 100);
  if (full.length < 2) return 0.03;
  const mean = full.reduce((s, v) => s + v, 0) / full.length;
  const sd = Math.sqrt(full.reduce((s, v) => s + (v - mean) ** 2, 0) / (full.length - 1));
  return Math.min(0.1, Math.max(0.02, sd));
}
