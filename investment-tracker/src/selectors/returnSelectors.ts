import type { AssetDef, Transaction } from '../types';
import { CURRENCY_SYMBOLS } from './portfolioSelectors';
import { t } from '../i18n';

export interface YearlyReturn {
  /** Calendar year, e.g. "2025" */
  year: string;
  /** Display label — "2025", or "2026 YTD" for a period clipped to today */
  label: string;
  periodStart: string;
  periodEnd: string;
  startValue: number; // USD value held at the start of the period (Modified Dietz BMV)
  endValue: number; // USD value held at the end of the period (EMV)
  netFlow: number; // external capital in, minus capital taken back out, USD
  profitUSD: number; // endValue - startValue - netFlow
  returnPct: number | null; // null when there was no positive capital base to divide by
  isPartial: boolean; // period clipped — start of history, still running, or fully exited mid-year
  /** Share of `endValue` priced from the transaction log because no market history exists for it (0–1). */
  estimatedShare?: number;
}

/**
 * Capital crossing the portfolio boundary.
 *
 * A Buy or a Sell is NOT a flow: it converts cash already inside the portfolio
 * into a security, or back again. Both sides stay inside, so the total doesn't
 * move and nothing was contributed or withdrawn. Counting a Buy as an inflow
 * (as this once did) makes every purchase look like a loss of the same size,
 * because the value didn't rise to match the phantom contribution.
 *
 * Interest, Dividend and Comission are excluded too, for the opposite reason:
 * they change what's held without any capital crossing the boundary, so they
 * are performance and must land in the return, not in the flows.
 */
export const FLOW_SIGN: Partial<Record<Transaction['transactionType'], 1 | -1>> = {
  Deposit: 1,
  Withdraw: -1,
  'Rebalance-In': 1,
  'Rebalance-Out': -1,
};

const INCREASES = new Set(['Deposit', 'Buy', 'Interest', 'Staking Reward', 'Dividend', 'Rebalance-In']); // i18n-ignore (stored value)
const DECREASES = new Set(['Withdraw', 'Sell', 'Comission', 'Rebalance-Out']);

/** Calendar day before an ISO date, in UTC so DST can't shift it. */
function previousDay(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

function signedQuantity(t: Transaction): number {
  if (INCREASES.has(t.transactionType)) return t.amount;
  if (DECREASES.has(t.transactionType)) return -t.amount;
  return 0;
}

export interface PriceLookup {
  /** Market close for a ticker at-or-before a date, already in USD. Undefined when unavailable. */
  priceAt: (symbol: string, date: string) => number | undefined;
  /** USD per unit of a currency at-or-before a date. */
  fxAt: (currency: string, date: string) => number;
}

/**
 * Signed value of an external flow in `currency` (positive = money in), or 0
 * for a row that isn't a flow.
 *
 * - A Deposit/Withdraw of the measuring currency itself (reais into XP, when
 *   measuring in BRL) is exactly `amount` — no round trip through FX.
 * - Any other Deposit/Withdraw is `amount × rate` (USD, as booked), converted
 *   at that day's FX.
 * - A Rebalance leg is valued **at market** on its date. `MoveWalletForm`
 *   books the source wallet's average cost as `rate`, so `amount × rate` would
 *   understate a transfer of an asset that has appreciated — and the
 *   difference would show up as a fake gain in the receiving wallet.
 */
export function externalFlowValue(
  t: Transaction,
  assets: AssetDef[],
  prices: PriceLookup,
  currency = 'USD',
): number {
  const sign = FLOW_SIGN[t.transactionType];
  if (!sign) return 0;
  const asset = assets.find((a) => a.id === t.assetId);
  const isCurrency = !!asset && CURRENCY_SYMBOLS.has(asset.symbol);
  if (asset && asset.symbol === currency) return sign * t.amount;

  let usd: number;
  if (t.transactionType === 'Rebalance-In' || t.transactionType === 'Rebalance-Out') {
    const unit = !asset
      ? t.rate
      : isCurrency
        ? prices.fxAt(asset.symbol, t.date)
        : prices.priceAt(asset.symbol, t.date) ?? t.rate;
    usd = t.amount * unit;
  } else {
    // A currency row booked with rate 0 (the old USD-deposit bug) still moved money.
    const unit = isCurrency && !(t.rate > 0) ? prices.fxAt(asset!.symbol, t.date) : t.rate;
    usd = t.amount * unit;
  }
  return (sign * usd) / (currency === 'USD' ? 1 : prices.fxAt(currency, t.date));
}

/**
 * Time-weighted return between two end-of-day valuations, linked across every
 * external flow — the GIPS method for periods with large flows.
 *
 * Each flow day gets its own one-day sub-period ([day before, flow day]), and
 * the stretches between flows have none, so every sub-period is measured, not
 * approximated: deposits count as arriving at the start of their day (they
 * earn that day), withdrawals at its end (they earned it before leaving).
 * The year's figure is the product of the sub-period growth factors.
 *
 * Why not one Modified Dietz over the year: Dietz divides the gain by the
 * *average* capital over the period. Withdraw most of the wallet in March and
 * that average collapses, so a gain made on R$50k in Jan–Mar was divided by
 * ~R$8k and a ~8% quarter read as "+51% this year". Linking measures each
 * stretch on the money actually invested during it.
 *
 * `flows` are signed in the reporting currency, positive = money in. A stretch
 * with (almost) no capital at work — base under 5% of the capital involved,
 * e.g. the crumbs left after emptying the wallet — has no meaningful rate and
 * is skipped: a cent of noise there reads as ±100%. So is any stretch holding
 * under `MATERIAL_SHARE` of the most capital the period held for a week. Returns null when
 * nothing could be measured.
 */
/** Share of the most capital the period held for a week below which a stretch is too small to measure (see linkedReturn). */
export const MATERIAL_SHARE = 0.05;

export function linkedReturn(
  flows: { date: string; amount: number }[],
  valueOn: (date: string) => number,
  start: string,
  end: string,
  startValue: number = valueOn(start),
): number | null {
  return linkedReturnDetail(flows, valueOn, start, end, startValue).growth;
}

/**
 * `linkedReturn` plus the number of days actually measured: the stretches
 * with material capital at work. Annualising over those, not the calendar
 * span, keeps months with an empty wallet from diluting the rate.
 */
export function linkedReturnDetail(
  flows: { date: string; amount: number }[],
  valueOn: (date: string) => number,
  start: string,
  end: string,
  startValue: number = valueOn(start),
): { growth: number | null; measuredDays: number } {
  if (end <= start) return { growth: null, measuredDays: 0 };
  const inRange = flows.filter((f) => f.date > start && f.date <= end && Math.abs(f.amount) > 1e-9);
  const boundaries = new Set<string>([end]);
  for (const f of inRange) {
    const before = previousDay(f.date);
    if (before > start) boundaries.add(before);
    boundaries.add(f.date);
  }

  const stretches: { days: number; base: number; scale: number; factor: number }[] = [];
  let prev = { date: start, value: startValue };
  for (const date of [...boundaries].sort()) {
    const value = valueOn(date);
    let net = 0;
    let inflow = 0;
    for (const f of inRange) {
      if (f.date <= prev.date || f.date > date) continue;
      net += f.amount;
      if (f.amount > 0) inflow += f.amount;
    }
    const base = prev.value + inflow;
    stretches.push({
      days: Math.max(1, (Date.parse(date) - Date.parse(prev.date)) / 86_400_000),
      base,
      scale: Math.max(prev.value, value, inflow),
      factor: base > 0 ? 1 + (value - prev.value - net) / base : 0,
    });
    prev = { date, value };
  }

  // Materiality: a stretch with under 5% of the most capital the period held
  // for at least a week is left out of the percentage (its money still counts
  // in the R$ gain). Reported on XP: R$52k earned ~3.6% through March and was
  // withdrawn; then +15.6% on the R$1.9k left (the last bonds) weighed as much
  // as the whole quarter on R$52k and showed the year as "+21%". "Held for a
  // week" keeps a one-day in-and-out spike from setting the bar.
  const held = stretches.filter((s) => s.days >= 7);
  const peak = (held.length > 0 ? held : stretches).reduce((m, s) => Math.max(m, s.base), 0);
  let growth = 1;
  let linked = false;
  let measuredDays = 0;
  for (const s of stretches) {
    if (s.base > Math.max(0.01, s.scale * 0.05, peak * MATERIAL_SHARE) && s.factor > 0) {
      growth *= s.factor;
      linked = true;
      measuredDays += s.days;
    }
  }
  return { growth: linked ? growth - 1 : null, measuredDays };
}

interface Valuation {
  total: number;
  /** Portion of `total` priced from the transaction log rather than market history. */
  estimated: number;
}

/**
 * USD value of everything held as of `date`.
 *
 * Quantities are exact from the transaction log. Prices come from market
 * history where the asset has a listing, and otherwise from the last price
 * actually recorded for it — `Transaction.rate` is always USD per unit, so an
 * unlisted bond or fund is carried at what it last traded at. That fallback
 * can't follow a price that moved without a trade, so the share of value it
 * covers is reported back for disclosure.
 *
 * Exception: when `date` is `today` (the live "as of now" point, not a past
 * year boundary), an unlisted asset's `currentPrice` — the manually-maintained
 * mark `assetHoldings()` treats as the source of truth elsewhere in the app —
 * is tried before the last transaction rate. A past date has no such "current"
 * concept (`currentPrice` isn't point-in-time), so historical year boundaries
 * are untouched and still fall back to the last rate known as of that date.
 */
/**
 * Price of a holding with no market listing (a Tesouro bond, a fund) on
 * `date`: interpolated between the last trade before and the first trade
 * after, when `txns` reaches past `date`; otherwise the last trade.
 *
 * Carrying it flat at the last trade put a bond's whole accrual on the day it
 * was finally sold — "+22% in a month" on whatever was left in the wallet then
 * — instead of across the months it accrued. Interpolating spreads it out.
 */
function unlistedPrice(
  last: { date: string; rate: number } | undefined,
  next: { date: string; rate: number } | undefined,
  date: string,
): number | undefined {
  if (!last) return undefined;
  if (!next) return last.rate;
  const span = (Date.parse(next.date) - Date.parse(last.date)) / 86_400_000;
  const into = (Date.parse(date) - Date.parse(last.date)) / 86_400_000;
  return span > 0 ? last.rate + (next.rate - last.rate) * (into / span) : last.rate;
}

export function valueHoldingsAt(
  txns: Transaction[],
  assets: AssetDef[],
  date: string,
  prices: PriceLookup,
  today?: string,
): Valuation {
  const quantity = new Map<string, number>();
  const lastRate = new Map<string, { date: string; rate: number }>();
  const nextRate = new Map<string, { date: string; rate: number }>();
  for (const t of txns) {
    if (t.date > date) {
      // First traded price after `date`, for interpolating an unlisted holding.
      if (t.rate > 0 && !nextRate.has(t.assetId)) nextRate.set(t.assetId, { date: t.date, rate: t.rate });
      continue;
    }
    quantity.set(t.assetId, (quantity.get(t.assetId) ?? 0) + signedQuantity(t));
    if (t.rate > 0) lastRate.set(t.assetId, { date: t.date, rate: t.rate });
  }

  let total = 0;
  let estimated = 0;
  for (const [assetId, qty] of quantity) {
    if (Math.abs(qty) < 1e-8) continue;
    const asset = assets.find((a) => a.id === assetId);
    if (!asset) continue;

    if (CURRENCY_SYMBOLS.has(asset.symbol)) {
      total += qty * prices.fxAt(asset.symbol, date);
      continue;
    }

    const market = prices.priceAt(asset.symbol, date);
    if (market !== undefined) {
      total += qty * market;
    } else {
      const fallback = date === today && asset.currentPrice !== undefined
        ? asset.currentPrice
        : unlistedPrice(lastRate.get(assetId), nextRate.get(assetId), date);
      if (fallback === undefined) continue;
      const value = qty * fallback;
      total += value;
      estimated += value;
    }
  }
  return { total, estimated };
}

/**
 * Per-calendar-year Modified Dietz return for a set of transactions — one
 * wallet, or a whole asset class.
 *
 *   R = (EMV − BMV − ΣCF) / (BMV + Σ(CF × W))
 *
 * where W is the fraction of the period remaining after each flow landed, so
 * capital that was present longer counts for more.
 *
 * Two things it does deliberately, both of which a naive implementation gets
 * wrong on a position that was closed out:
 *
 * 1. **The period ends when the money does.** If everything was sold in
 *    January, the year is measured to that sale, not to December. Otherwise the
 *    exit proceeds get time-weighted down to almost nothing across the eleven
 *    empty months, the denominator collapses, and a profitable sale reports a
 *    ~100% loss. Clipped this way, a terminal withdrawal carries weight 0 —
 *    the standard treatment for an end-of-period flow — and the result reduces
 *    to the plain (proceeds − opening value) / opening value.
 *
 * 2. **Valuations and flows share one basis.** Both come from the transaction
 *    log priced by `prices`. Reading BMV from a separately-recorded valuation
 *    series while taking the exit amount from the transaction log lets the two
 *    disagree, and the difference lands entirely in "profit" — which is how a
 *    gold position that gained $241 came to show −100%: it was marked at
 *    $1,392 by one source and sold for $1,113 according to the other.
 */
export function annualReturns(
  transactions: Transaction[],
  assets: AssetDef[],
  prices: PriceLookup,
  today: string,
  /**
   * The recorded value series for this scope (the `Snapshot` totals), when one
   * is being used instead of pricing each holding — an observation rather than
   * a reconstruction. Supplying it also *restricts* output to the years it
   * covers: outside that window there is no trustworthy valuation, and
   * carrying volatile holdings at a stale transaction price would invent one.
   */
  recorded?: { valueAt: (date: string) => number | undefined; firstDate: string; lastDate: string },
  /**
   * Currency the figures are reported in (default USD). Valuations are divided
   * by that day's `fxAt(currency)` and flows go through `externalFlowValue`, so
   * a BRL wallet measured in BRL is free of the BRL/USD swing. The `*USD` field
   * names are kept for compatibility; with a currency set they hold that currency.
   */
  currency = 'USD',
): YearlyReturn[] {
  if (transactions.length === 0) return [];
  const sorted = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const firstDate = sorted[0].date;
  const lastDate = today < firstDate ? firstDate : today;

  // Clamp the whole run to the recorded window when one is in use — years
  // outside it simply cannot be valued.
  const windowStart = recorded && recorded.firstDate > firstDate ? recorded.firstDate : firstDate;
  const windowEnd = recorded && recorded.lastDate < lastDate ? recorded.lastDate : lastDate;

  const results: YearlyReturn[] = [];
  for (let year = Number(windowStart.slice(0, 4)); year <= Number(windowEnd.slice(0, 4)); year++) {
    const calStart = `${year}-01-01`;
    const calEnd = `${year}-12-31`;
    const periodStart = calStart < windowStart ? windowStart : calStart;
    let periodEnd = calEnd > windowEnd ? windowEnd : calEnd;
    if (periodEnd < periodStart) continue;

    const before = sorted.filter((t) => t.date < periodStart);
    const inPeriod = sorted.filter((t) => t.date >= periodStart && t.date <= periodEnd);
    const toCurrency = (date: string, v: Valuation): Valuation => {
      if (currency === 'USD') return v;
      const fx = prices.fxAt(currency, date);
      return { total: v.total / fx, estimated: v.estimated / fx };
    };
    const valueAt = (date: string, upTo: Transaction[]) => {
      const value = recorded?.valueAt(date);
      return toCurrency(
        date,
        value !== undefined
          ? { total: value, estimated: 0 }
          // Later rows don't change quantities (valueHoldingsAt skips them for
          // that) but let an unlisted holding be interpolated to its next trade.
          : valueHoldingsAt([...upTo, ...sorted.filter((t) => t.date > date)], assets, date, prices, today),
      );
    };

    // BMV is measured the day BEFORE the period opens. A recorded daily total
    // is an end-of-day figure, so reading it on the opening day would already
    // include that day's contributions — which are also counted in netFlow,
    // understating profit by exactly the opening deposit. `valueHoldingsAt`
    // filters `before` by date anyway, so this is a no-op on that path.
    //
    // The exception is the very first recorded day: there is no prior day to
    // read, so that day's own total is the opening position.
    const bmvDate = periodStart === recorded?.firstDate ? periodStart : previousDay(periodStart);
    const start = before.length > 0 || recorded
      ? valueAt(bmvDate, before)
      : { total: 0, estimated: 0 };

    // Nothing held and nothing done — there is no return to report for this year.
    if (start.total < 0.01 && inPeriod.length === 0) continue;

    // Clip to the last day capital was actually at risk (see note 1 above).
    let end = valueAt(periodEnd, [...before, ...inPeriod]);
    if (end.total < 0.01 && inPeriod.length > 0) {
      const lastActivity = inPeriod[inPeriod.length - 1].date;
      if (lastActivity < periodEnd) {
        periodEnd = lastActivity;
        end = valueAt(periodEnd, [...before, ...inPeriod.filter((t) => t.date <= periodEnd)]);
      }
    }

    const flows: { date: string; amount: number }[] = [];
    for (const t of inPeriod) {
      if (t.date > periodEnd || !FLOW_SIGN[t.transactionType]) continue;
      flows.push({ date: t.date, amount: externalFlowValue(t, assets, prices, currency) });
    }
    const netFlow = flows.reduce((sum, f) => sum + f.amount, 0);
    const profitUSD = end.total - start.total - netFlow;

    // The percentage is time-weighted and linked across every flow (see
    // linkedReturn) — not one Modified Dietz over the year, which divides by
    // the year's *average* capital and blows up when most of the money left
    // early. The period opens at BMV (end of `bmvDate`).
    let returnPct: number | null;
    if (periodStart === periodEnd && start.total < 0.01) {
      // In and out on one day with nothing before: the day's gain on what came in.
      const inflow = flows.reduce((sum, f) => (f.amount > 0 ? sum + f.amount : sum), 0);
      returnPct = inflow > 0.01 ? (profitUSD / inflow) * 100 : null;
    } else {
      const sorted2 = [...before, ...inPeriod];
      const r = linkedReturn(
        flows,
        (date) => (date === periodEnd ? end.total : valueAt(date, sorted2.filter((t) => t.date <= date)).total),
        bmvDate,
        periodEnd,
        start.total,
      );
      returnPct = r === null ? null : r * 100;
    }
    const isPartial = periodStart !== calStart || periodEnd !== calEnd;

    results.push({
      year: String(year),
      label: periodEnd === lastDate && periodEnd < calEnd ? t('b-misc2.ytd', { year }) : String(year),
      periodStart,
      periodEnd,
      startValue: start.total,
      endValue: end.total,
      netFlow,
      profitUSD,
      returnPct,
      isPartial,
      estimatedShare: end.total > 0.01 ? end.estimated / end.total : 0,
    });
  }

  return results;
}
