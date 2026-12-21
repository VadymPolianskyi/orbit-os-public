import { useEffect } from 'react';
import { useTransactionStore } from '../../store/transactionStore';
import { useAssetStore } from '../../store/assetStore';
import type { Transaction } from '../../types';

// Self-heal for a bug in TransactionForm's auto-settle feature: several asset
// classes each keep their own same-symbol currency asset (a "BRL" for Stock,
// a separate "BRL" for Cash, another for Debt, ...), and the auto-created
// cash/commission leg's class used to be picked from whichever page the form
// happened to be opened from — including no page at all (editing from the
// Transaction Log), where it could silently match whichever same-symbol
// asset came first overall. That could re-tag an already-linked leg onto the
// wrong class entirely (e.g. a Stock wallet's settled BRL "disappearing"
// onto the Cash page). TransactionForm's cashAsset lookup is now scoped to
// the traded asset's own class, so this can't happen going forward — this
// just repairs any leg already left mismatched by the old behavior.
//
// Detects every "Auto: ..." leg whose assetClass no longer matches its
// group's main (non-auto) transaction, and re-points it at the correct-class
// asset with the same symbol, if one exists. Idempotent — once corrected, a
// leg's assetClass matches and every later pass is a no-op.
export function LinkedLegRepair() {
  const { transactions, updateTransaction } = useTransactionStore();
  const { assets } = useAssetStore();

  useEffect(() => {
    const groups = new Map<string, Transaction[]>();
    for (const t of transactions) {
      if (!t.linkGroupId) continue;
      if (!groups.has(t.linkGroupId)) groups.set(t.linkGroupId, []);
      groups.get(t.linkGroupId)!.push(t);
    }

    for (const members of groups.values()) {
      const mainLeg = members.find((t) => !t.note?.startsWith('Auto:'));
      if (!mainLeg) continue;
      for (const leg of members) {
        if (leg.id === mainLeg.id || !leg.note?.startsWith('Auto:')) continue;
        if (leg.assetClass === mainLeg.assetClass) continue;
        const legAsset = assets.find((a) => a.id === leg.assetId);
        if (!legAsset) continue;
        const correctAsset = assets.find((a) => a.assetClass === mainLeg.assetClass && a.symbol === legAsset.symbol);
        if (!correctAsset) continue;
        updateTransaction(leg.id, { assetClass: mainLeg.assetClass, assetId: correctAsset.id });
      }
    }
  }, [transactions, assets, updateTransaction]);

  return null;
}
