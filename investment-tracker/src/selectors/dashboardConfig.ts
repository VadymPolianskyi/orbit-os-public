import type { AssetClass } from '../types';
import type { AssetHolding } from './portfolioSelectors';
import { t } from '../i18n';

// Dashboard figures that the user can re-scope to a custom set of assets.
export type DashboardCardId = 'total' | 'stable' | 'investment' | 'allocation';

// Which asset classes a card counts before any override. 'all' = everything held.
// Stable/Investment mirror `stableVsInvestment` (Cash + Metals vs. the rest).
export const DEFAULT_CLASSES: Record<DashboardCardId, AssetClass[] | 'all'> = {
  // Debt here is money owed TO the user; it only counts where explicitly ticked
  // (the allocation chart shows it by default).
  total: ['Crypto', 'Stock', 'Cash', 'Metals', 'Land', 'UA'],
  allocation: 'all',
  stable: ['Cash', 'Metals'],
  investment: ['Crypto', 'Stock', 'Land', 'UA'],
};

// assetId → true (force in) / false (force out). Absent = the card's default rule.
export type CardOverrides = Record<string, boolean>;
export type DashboardOverrides = Partial<Record<DashboardCardId, CardOverrides>>;

/** Money owed to the user, one synthetic holding per counterparty so it can be ticked like any asset. */
export function debtHoldings(debts: { walletId: string; walletName: string; outstandingUSD: number }[]): AssetHolding[] {
  return debts
    .filter((d) => d.outstandingUSD > 0.01)
    .map((d) => ({
      assetId: `debt:${d.walletId}`,
      symbol: t('b-misc2.owedBy', { name: d.walletName }),
      assetClass: 'Debt' as const,
      quantity: d.outstandingUSD,
      avgBuyPrice: 1,
      currentPrice: 1,
      currentValue: d.outstandingUSD,
      costBasis: d.outstandingUSD,
      gainLoss: 0,
      gainLossPct: 0,
      hasPriceData: true,
    }));
}

export function defaultIncluded(card: DashboardCardId, assetClass: AssetClass): boolean {
  const d = DEFAULT_CLASSES[card];
  return d === 'all' || d.includes(assetClass);
}

export function isIncluded(h: Pick<AssetHolding, 'assetId' | 'assetClass'>, card: DashboardCardId, overrides: DashboardOverrides): boolean {
  return overrides[card]?.[h.assetId] ?? defaultIncluded(card, h.assetClass);
}

export function includedHoldings(holdings: AssetHolding[], card: DashboardCardId, overrides: DashboardOverrides): AssetHolding[] {
  return holdings.filter((h) => isIncluded(h, card, overrides));
}

export function sumIncluded(holdings: AssetHolding[], card: DashboardCardId, overrides: DashboardOverrides): number {
  return includedHoldings(holdings, card, overrides).reduce((s, h) => s + h.currentValue, 0);
}
