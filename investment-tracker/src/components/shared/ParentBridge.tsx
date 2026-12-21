import { useEffect } from 'react';
import { useTransactionStore } from '../../store/transactionStore';
import { useAssetStore } from '../../store/assetStore';
import { assetHoldings, allocationByClass, totalPortfolioValue } from '../../selectors/portfolioSelectors';
import { postToHub } from '../../utils/orbitHub';
import { useLiveValuationStore } from '../../store/liveValuationStore';
import { hubValuation, hubPortfolio } from '../../selectors/hubSummarySelectors';
import { useSnapshotStore } from '../../store/snapshotStore';
import { getTodayISO } from '../../utils/dateUtils';

// investment-tracker has no backend — when embedded in the Orbit hub as an
// iframe, this posts a summary up to the parent window so the hub's
// dashboard can show it without needing its own copy of the data.
// A no-op when opened standalone (window.parent === window).
export function ParentBridge() {
  const transactions = useTransactionStore((s) => s.transactions);
  const assets = useAssetStore((s) => s.assets);
  const live = useLiveValuationStore((s) => s.live);
  const snapshots = useSnapshotStore((s) => s.snapshots);

  useEffect(() => {
    if (window.parent === window) return;

    // Prefer the Dashboard's live-priced figures (see hubValuation); the stored
    // estimate is only used until the Dashboard has priced the portfolio once.
    const holdings = assetHoldings(transactions, assets);
    const allocation = allocationByClass(holdings);
    const stored = {
      totalValue: totalPortfolioValue(holdings),
      topAssetClass: [...allocation].sort((a, b) => b.value - a.value)[0] ?? null,
    };

    postToHub({
      source: 'orbit-investment',
      type: 'summary',
      payload: { ...hubValuation(stored, live, Date.now()), ...hubPortfolio(snapshots, getTodayISO()), transactionCount: transactions.length },
    });
  }, [transactions, assets, live, snapshots]);

  return null;
}
