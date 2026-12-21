import type { IncomeCategory } from '../../selectors/passiveIncome';
import { t, type TKey } from '../../i18n';

/** An income category's name on screen. The category itself is an internal key and stays English. */
export function incomeCategoryLabel(category: IncomeCategory | string): string {
  const key = `passive.cat.${category}` as TKey;
  const text = t(key);
  return text === key ? category : text;
}
