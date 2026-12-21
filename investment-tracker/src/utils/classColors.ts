import type { AssetClass } from '../types';

export const CLASS_COLORS: Record<AssetClass, string> = {
  Crypto:  '#f59e0b',
  Stock:   '#3b82f6',
  Cash:    '#10b981',
  Metals:  '#a855f7',
  Land:    '#84cc16',
  UA:      '#06b6d4',
  Debt:    '#ef4444',
};

export const ALL_CLASSES: AssetClass[] = ['Crypto', 'Stock', 'Cash', 'Metals', 'Land', 'UA', 'Debt'];
