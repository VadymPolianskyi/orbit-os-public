import type { AssetClass, Snapshot } from '../types';
import type { ClassAllocation } from './portfolioSelectors';
import type { LiveValuation } from '../store/liveValuationStore';

// A live total older than this is still sent, but flagged 'last-live'.
export const LIVE_MAX_AGE_MS = 30 * 60_000;

export interface HubValuation {
  totalValue: number;
  topAssetClass: ClassAllocation | null;
  valuation: 'live' | 'last-live' | 'stored';
}

/**
 * What the hub's Investment tile shows. Any live-priced total the Dashboard
 * has ever published beats the offline estimate — the offline path values
 * unpriced crypto at average buy price (i.e. cost), which can be off by an
 * order of magnitude after a drawdown. Stale live figures are flagged rather
 * than dropped for that reason.
 */
export function hubValuation(
  stored: { totalValue: number; topAssetClass: ClassAllocation | null },
  live: LiveValuation | null,
  now: number
): HubValuation {
  if (!live) return { ...stored, valuation: 'stored' };
  return {
    totalValue: live.totalValue,
    topAssetClass: live.topAssetClass,
    valuation: now - live.at < LIVE_MAX_AGE_MS ? 'live' : 'last-live',
  };
}

export interface HubPortfolio {
  /** Value per asset class on the latest snapshot day, largest first. Debt (money owed to us) is left out, like the total. */
  allocation: { assetClass: AssetClass; value: number }[];
  /** Portfolio value at each month's last snapshot, for the `months` months ending at `today`, oldest first. Months with no snapshot are skipped. */
  history: { month: string; value: number }[];
}

/** The portfolio breakdown and trend the hub's home page charts, from the recorded daily snapshots. */
export function hubPortfolio(snapshots: Snapshot[], today: string, months = 12): HubPortfolio {
  const rows = snapshots.filter((s) => s.assetClass !== 'Debt' && s.date <= today);
  const byDate = new Map<string, Snapshot[]>();
  for (const s of rows) {
    const list = byDate.get(s.date);
    if (list) list.push(s);
    else byDate.set(s.date, [s]);
  }
  const dates = [...byDate.keys()].sort();
  const latest = dates[dates.length - 1];
  const allocation = latest
    ? byDate
        .get(latest)!
        .map((s) => ({ assetClass: s.assetClass, value: s.totalValueUSD }))
        .filter((a) => a.value > 0)
        .sort((a, b) => b.value - a.value)
    : [];

  const [y, m] = today.split('-').map(Number);
  const first = new Date(y, m - months, 1);
  const firstMonth = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`;
  const lastDateOfMonth = new Map<string, string>();
  for (const d of dates) {
    const month = d.slice(0, 7);
    if (month >= firstMonth) lastDateOfMonth.set(month, d); // dates are sorted: the last one wins
  }
  const history = [...lastDateOfMonth.entries()].map(([month, d]) => ({
    month,
    value: byDate.get(d)!.reduce((sum, s) => sum + s.totalValueUSD, 0),
  }));
  return { allocation, history };
}
