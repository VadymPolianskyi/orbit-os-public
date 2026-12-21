import type { AssetIncomeKind } from '../../selectors/assetInsights';
import { t, locale, type TKey } from '../../i18n';

const INCOME_KIND_KEYS: Record<AssetIncomeKind, TKey> = {
  Dividend: 'assets.incomeKind.Dividend',
  Interest: 'assets.incomeKind.Interest',
  Staking: 'assets.incomeKind.Staking',
};

/** An income kind's name on screen ("Dividends" / "Dividendos"). The kind itself is a stored key. */
export function incomeKindLabel(kind: AssetIncomeKind | string): string {
  const key = INCOME_KIND_KEYS[kind as AssetIncomeKind];
  return key ? t(key) : kind;
}

/** "Mar 26" / "mar. 26" for a `YYYY-MM` month, in the current language. */
export function shortMonthTick(ym: string): string {
  const month = new Date(Date.UTC(2000, Number(ym.slice(5, 7)) - 1, 15)).toLocaleDateString(locale(), { month: 'short', timeZone: 'UTC' });
  return `${month} ${ym.slice(2, 4)}`;
}
