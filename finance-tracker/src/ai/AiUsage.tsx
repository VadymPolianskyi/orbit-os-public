// This month's AI spending against the budget. SHARED FILE: identical in every app that has src/ai/.
import { t } from '../i18n';
import type { AiStatus } from './aiClient';

const usd = (n: number) => `US$ ${n.toFixed(n > 0 && n < 0.1 ? 3 : 2)}`;

export function AiUsage({ status }: { status: AiStatus | null }) {
  if (!status) return null;
  if (!status.configured) return <p className="text-xs text-amber-600 dark:text-amber-400">{t('ai.notConfigured')}</p>;
  return <p className="text-xs text-slate-400 dark:text-slate-500">{t('ai.usage', { spent: usd(status.spentUsd), budget: usd(status.budgetUsd) })}</p>;
}
