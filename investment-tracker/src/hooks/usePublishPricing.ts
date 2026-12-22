import { useEffect } from 'react';
import { useTransactionStore } from '../store/transactionStore';
import { useWalletStore } from '../store/walletStore';
import { useSnapshotStore } from '../store/snapshotStore';
import { useLiveValuationStore } from '../store/liveValuationStore';
import { allocationByClass, debtByCounterparty, totalPortfolioValue } from '../selectors/portfolioSelectors';
import { getTodayISO } from '../utils/dateUtils';
import type { AssetClass } from '../types';
import type { usePricedHoldings } from './usePricedHoldings';

type Holdings = ReturnType<typeof usePricedHoldings>['holdings'];

/**
 * What a live-priced portfolio leaves behind for others: the total the hub shows, and today's
 * snapshot. Run by the Dashboard, and by LivePricer while the app is parked in the hub.
 */
export function usePublishPricing(holdings: Holdings, priced: boolean) {
  const transactions = useTransactionStore((s) => s.transactions);
  const wallets = useWalletStore((s) => s.wallets);
  const liveTotal = totalPortfolioValue(holdings);

  // Share this live-priced total with ParentBridge, so the hub tile matches
  // the number the Dashboard shows instead of a cost-basis-only figure.
  const setLiveValuation = useLiveValuationStore((s) => s.setLive);
  const topAllocation = [...allocationByClass(holdings)].sort((a, b) => b.value - a.value)[0] ?? null;
  const topClass = topAllocation?.assetClass;
  const topValue = topAllocation?.value;
  useEffect(() => {
    if (!priced) return;
    setLiveValuation({
      totalValue: liveTotal,
      topAssetClass: topClass !== undefined && topValue !== undefined ? { assetClass: topClass, value: topValue } : null,
      at: Date.now(),
    });
  }, [priced, liveTotal, topClass, topValue, setLiveValuation]);

  const debts = debtByCounterparty(transactions, wallets);
  const totalDebtOutstanding = debts.reduce((s, d) => s + d.outstandingUSD, 0);
  const today = getTodayISO();
  const liveTotalsByClass: Partial<Record<AssetClass, number>> = {};
  for (const h of holdings) {
    liveTotalsByClass[h.assetClass] = (liveTotalsByClass[h.assetClass] ?? 0) + h.currentValue;
  }
  liveTotalsByClass.Debt = totalDebtOutstanding; // Debt isn't in `holdings` (see assetHoldings)

  // Record today's mark, so the history stops being import-only.
  //
  // Until this existed nothing ever wrote a `Snapshot`: the series ended
  // wherever the last spreadsheet import left it (2026-07-28, 66 days before
  // this was written) and every chart built on it ran flat to that date and
  // then jumped straight to the live "today" point — months of contributions
  // compressed into one vertical step that reads as "no progress, then a
  // spike". Writing one row per class per day is what turns that step back
  // into the curve it actually was.
  //
  // Gated on `priced` for the same reason the hub valuation is: before a real
  // crypto response lands, `holdings` is still the cost-basis estimate, and
  // persisting that would bake a wrong number into the permanent history
  // rather than into a figure the next render replaces.
  const recordDailySnapshot = useSnapshotStore((s) => s.recordDailySnapshot);
  useEffect(() => {
    if (!priced) return;
    recordDailySnapshot(today, liveTotalsByClass);
    // `liveTotalsByClass` is rebuilt every render, so it can't be a dependency
    // without re-recording on every one; `total` moving is the signal that the
    // figures actually changed. Same-day writes replace rather than append
    // (see recordDailySnapshot), so repeating one is harmless either way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priced, today, liveTotal, totalDebtOutstanding, recordDailySnapshot]);

  return { liveTotal, debts, totalDebtOutstanding, liveTotalsByClass };
}
