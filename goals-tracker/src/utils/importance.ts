import type { Importance } from '../types';
import { t } from '../i18n';

// `label` is a getter: it reads the current language each time it's shown.
export const IMPORTANCE_LEVELS: { readonly value: Importance; readonly label: string }[] = [
  { value: 'low', get label() { return t('utils.importance.low'); } },
  { value: 'medium', get label() { return t('utils.importance.medium'); } },
  { value: 'high', get label() { return t('utils.importance.high'); } },
  { value: 'urgent', get label() { return t('utils.importance.urgent'); } },
];

export const importanceLabel = (i: Importance): string => IMPORTANCE_LEVELS.find((l) => l.value === i)!.label;
