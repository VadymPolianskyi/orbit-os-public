import type { AssetIncomeKind } from '../selectors/assetInsights';

export const INCOME_KIND_COLOR: Record<AssetIncomeKind, string> = {
  Dividend: '#3b82f6',
  Interest: '#10b981',
  Staking: '#ec4899',
};

export const INCOME_KIND_LABEL: Record<AssetIncomeKind, string> = {
  Dividend: 'Dividends',
  Interest: 'Interest',
  Staking: 'Staking rewards', // i18n-ignore (stored value)
};
