import { t } from '../i18n';
import type { TKey } from '../i18n';
import type { AssetClass, TransactionType } from '../types';

/** A stored TransactionType as shown to people ('Buy' → 'Compra' in PT). Never store the result. */
export function txTypeLabel(type: TransactionType | string): string {
  const key = `labels.type.${type}` as TKey;
  const text = t(key);
  return text === key ? type : text;
}

/** A stored AssetClass as shown to people ('Stock' → 'Ações' in PT). Never store the result. */
export function assetClassLabel(cls: AssetClass | string): string {
  const key = `labels.class.${cls}` as TKey;
  const text = t(key);
  return text === key ? cls : text;
}
