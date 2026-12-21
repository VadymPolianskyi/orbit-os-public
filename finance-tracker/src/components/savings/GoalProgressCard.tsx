import { Pencil, Trash2, Link2, TrendingUp, CheckCircle2 } from 'lucide-react';
import { formatBRL, formatMonthKey } from '../../utils/formatters';
import { t } from '../../i18n';
import type { SavingsTarget } from '../../types';
import type { GoalProgress } from '../../selectors/goalProgressSelectors';
import { PACE_WINDOW_MONTHS } from '../../selectors/goalProgressSelectors';

interface Props {
  goal: SavingsTarget;
  progress: GoalProgress;
  /** Name of a savings wallet (the goal's members), not an Investment-app one. */
  walletName: (id: string) => string;
  year: number;
  yearPlanned: number; // centavos — the hand-kept plan for the selected year, across member wallets
  yearActual: number; // centavos — what was ticked off that plan
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function GoalProgressCard({
  goal,
  progress,
  walletName,
  year,
  yearPlanned,
  yearActual,
  onOpen,
  onEdit,
  onDelete,
}: Props) {
  const { target, contributed, remaining, pct, reached, monthlyPace, monthsToTarget, etaMonth } = progress;
  const hasWallets = progress.walletIds.length > 0;
  const barPct = Math.min(100, Math.round((contributed / target) * 100));

  return (
    <div
      onClick={onOpen}
      className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 group cursor-pointer hover:border-slate-200 hover:dark:border-slate-700 transition-colors"
    >
      <div className="flex items-start justify-between gap-2 mb-2.5">
        <span className="flex items-center gap-2 min-w-0">
          <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: goal.color }} />
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate">{goal.name}</span>
        </span>
        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
          <button
            onClick={(e) => { e.stopPropagation(); onEdit(); }}
            title={t('savings.editGoal')}
            className="p-1 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 transition-colors"
          >
            <Pencil size={12} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete(); }}
            title={t('savings.deleteGoal')}
            className="p-1 text-slate-400 dark:text-slate-500 hover:text-red-500 hover:dark:text-red-400 transition-colors"
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {/* Headline: what's accumulated, against the target */}
      <div className="flex items-baseline gap-1.5 flex-wrap mb-1.5">
        <span className="text-xl font-bold tabular-nums" style={{ color: goal.color }}>
          {formatBRL(contributed)}
        </span>
        <span className="text-xs text-slate-400 dark:text-slate-500">{t('savings.ofTarget', { target: formatBRL(target) })}</span>
      </div>

      <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all"
          style={{ width: `${barPct}%`, backgroundColor: reached ? '#10b981' : goal.color }}
        />
      </div>
      <div className="flex items-center justify-between gap-2 mt-1.5">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{pct}%</span>
        {!reached && <span className="text-xs text-slate-400 dark:text-slate-500">{t('savings.remaining', { amount: formatBRL(remaining) })}</span>}
      </div>

      {/* The "how quickly am I getting there" line — the reason the card exists */}
      <div className="mt-2.5 pt-2.5 border-t border-slate-50 dark:border-slate-800/60 text-xs">
        {!hasWallets ? (
          <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1">
            <Link2 size={11} /> {t('savings.addWalletToTrack')}
          </span>
        ) : reached ? (
          <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
            <CheckCircle2 size={12} /> {t('savings.goalReached')}
          </span>
        ) : monthsToTarget !== null && etaMonth ? (
          <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
            <TrendingUp size={12} className="text-emerald-500 dark:text-emerald-400 flex-shrink-0" />
            <span className="truncate">
              <strong className="font-semibold text-slate-700 dark:text-slate-200">{formatMonthKey(etaMonth)}</strong>
              {' '}{t('savings.atPaceOf', { amount: formatBRL(monthlyPace) })}
            </span>
          </span>
        ) : monthlyPace > 0 ? (
          <span className="text-slate-400 dark:text-slate-500">{t('savings.paceLastMonths', { amount: formatBRL(monthlyPace), count: PACE_WINDOW_MONTHS })}</span>
        ) : (
          <span className="text-amber-600 dark:text-amber-400">
            {t('savings.noDepositsLastMonths', { count: PACE_WINDOW_MONTHS })}
          </span>
        )}
      </div>

      {(yearPlanned > 0 || yearActual > 0) && (
        <div className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
          {t('savings.yearPlanLine', { year, planned: formatBRL(yearPlanned), actual: formatBRL(yearActual) })}
        </div>
      )}

      {hasWallets && (
        <div className="mt-2 flex flex-wrap gap-1">
          {progress.walletIds.map((id) => (
            <span
              key={id}
              className="text-[10px] bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border border-slate-100 dark:border-slate-700 rounded px-1.5 py-0.5 truncate max-w-[120px]"
              title={walletName(id)}
            >
              {walletName(id)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
