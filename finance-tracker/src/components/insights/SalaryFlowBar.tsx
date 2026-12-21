import { formatBRL } from '../../utils/formatters';
import type { MonthResto } from '../../selectors/monthSelectors';
import { salaryFlow, type WalletLeft } from '../../selectors/salaryFlow';
import { personName } from '../../sync/people';
import { t } from '../../i18n';

interface Segment {
  key: string;
  label: string;
  value: number; // centavos
  color: string;
  striped?: boolean;
}

/**
 * "Where the salary went" for one month as one proportional bar. Once salary
 * is received it shows real money: what was received, what was really paid,
 * saved and put in caixinhas, and what is still to pay as its own striped
 * slice. Before that, the plan. See selectors/salaryFlow.ts.
 */
export function SalaryFlowBar({ resto, walletLeft = [] }: { resto: MonthResto; walletLeft?: WalletLeft[] }) {
  const f = salaryFlow(resto, walletLeft);

  if (!resto.hasSalary && f.spent === 0 && f.quick === 0) {
    return (
      <div className="flex items-center justify-center h-16 text-slate-400 dark:text-slate-500 text-sm">
        {t('insights.sfb.empty')}
      </div>
    );
  }

  const segments: Segment[] = [
    { key: 'spent', label: f.actual ? t('insights.sfb.paid') : t('insights.sfb.planned'), value: f.spent, color: '#3b82f6' },
    { key: 'quick', label: t('dash.lineAvulso'), value: f.quick, color: '#f59e0b' },
    { key: 'saved', label: f.actual ? t('insights.sfb.saved') : t('insights.sfb.plannedSavings'), value: f.saved, color: '#8b5cf6' },
    { key: 'caixinha', label: t('insights.sfb.caixinhas'), value: f.caixinha, color: '#0ea5e9' },
    { key: 'due', label: t('insights.sfb.due'), value: f.due, color: '#94a3b8', striped: true },
    { key: 'left', label: f.wallets.length ? t('insights.sfb.leftAccount') : t('dash.left'), value: Math.max(0, f.left), color: '#10b981' },
    ...f.wallets.map((w) => ({ key: `wallet-${w.person}`, label: t('insights.sfb.leftWallet', { name: personName(w.person) }), value: w.left, color: '#34d399' })),
  ].filter((s) => s.value > 0);

  const total = segments.reduce((s, x) => s + x.value, 0);
  const scale = Math.max(f.salary, total) || 1;
  const savingsRate = f.salary > 0 ? Math.round((f.saved / f.salary) * 100) : 0;

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-slate-400 dark:text-slate-500">
          {f.actual ? t('insights.sfb.received') : t('insights.sfb.expected')}:{' '}
          <span className="font-semibold text-slate-600 dark:text-slate-300">{formatBRL(f.salary)}</span>
          {f.actual && resto.salaryStillExpected > 0 && (
            <span className="ml-1">{t('insights.sfb.stillExpected', { amount: formatBRL(resto.salaryStillExpected) })}</span>
          )}
        </span>
        {f.saved > 0 && (
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {t('insights.sfb.rate')} <span className="font-semibold text-violet-600 dark:text-violet-400">{savingsRate}%</span>
          </span>
        )}
      </div>
      <div className="flex h-8 rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800">
        {segments.map((s) => (
          <div
            key={s.key}
            style={{
              width: `${Math.min(100, (s.value / scale) * 100)}%`,
              backgroundColor: s.color,
              ...(s.striped
                ? { backgroundImage: 'repeating-linear-gradient(45deg, rgba(255,255,255,.25) 0 6px, transparent 6px 12px)', opacity: 0.7 }
                : {}),
            }}
            className="h-full first:rounded-l-lg last:rounded-r-lg transition-all"
            title={`${s.label}: ${formatBRL(s.value)}`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3">
        {segments.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: s.color, opacity: s.striped ? 0.7 : 1 }} />
            {s.label}: <span className="font-medium text-slate-700 dark:text-slate-200">{formatBRL(s.value)}</span>
          </span>
        ))}
        {f.wallets.length > 0 && f.totalLeft > 0 && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {t('insights.sfb.totalLeft')}: <span className="font-semibold text-emerald-600 dark:text-emerald-400">{formatBRL(f.totalLeft)}</span>
          </span>
        )}
        {f.overspent > 0 ? (
          <span className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400">
            ⚠ {t('insights.sfb.over', { amount: formatBRL(f.overspent) })}
          </span>
        ) : (
          f.left < 0 && (
            <span className="flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
              ⚠ {t('insights.sfb.planOver', { amount: formatBRL(-f.left) })}
            </span>
          )
        )}
      </div>
    </div>
  );
}
