import { formatUSD } from '../../utils/formatters';
import type { ClassPnL } from '../../selectors/portfolioSelectors';
import { t } from '../../i18n';

function pnlColor(v: number): string {
  if (v > 0.01) return 'text-emerald-600 dark:text-emerald-400';
  if (v < -0.01) return 'text-red-600 dark:text-red-400';
  return 'text-slate-400 dark:text-slate-500';
}

function signed(v: number): string {
  return `${v >= 0 ? '+' : ''}${formatUSD(v)}`;
}

/** Unrealized/realized/total P&L row shown at the top of each asset-class page. */
export function ClassPnLSummary({ unrealizedGainLoss, realizedGainLoss, totalGainLoss }: ClassPnL) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
        <div className="px-4 first:pl-0">
          <div className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">{t('assets.pnl.unrealized')}</div>
          <div className={`text-xl font-bold ${pnlColor(unrealizedGainLoss)}`}>{signed(unrealizedGainLoss)}</div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{t('assets.pnl.stillHeld')}</div>
        </div>
        <div className="px-4">
          <div className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">{t('assets.pnl.realized')}</div>
          <div className={`text-xl font-bold ${pnlColor(realizedGainLoss)}`}>{signed(realizedGainLoss)}</div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{t('assets.pnl.soldWithdrawn')}</div>
        </div>
        <div className="px-4">
          <div className="text-xs text-slate-400 dark:text-slate-500 mb-0.5">{t('assets.pnl.total')}</div>
          <div className={`text-xl font-bold ${pnlColor(totalGainLoss)}`}>{signed(totalGainLoss)}</div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{t('assets.pnl.both')}</div>
        </div>
      </div>
    </div>
  );
}
