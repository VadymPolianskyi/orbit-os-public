import { useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthsToTarget, projectGrowth } from '../../selectors/walletPerformance';
import type { PlanCurrencyInputs } from '../../selectors/walletPerformance';
import { formatCurrency, formatUSD } from '../../utils/formatters';
import { readJSON, writeJSON } from '../../utils/localJson';
import { useTheme } from '../../hooks/useTheme';
import { ChartTooltip } from '../shared/ChartTooltip';
import { NumberInput } from '../shared/NumberInput';
import { t, locale } from '../../i18n';

const PLAN_KEY = 'investment-wallet-plan';

interface PlanOverrides {
  monthly?: number;
  years?: number;
  ratePct?: number;
  target?: number;
}

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 px-2.5 py-1.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-indigo-500/40';

const monthLabel = (iso: string) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale(), { month: 'short', year: 'numeric', timeZone: 'UTC' });
};

/** ISO date `n` months after `today`'s month. */
function monthsFromToday(today: string, n: number): string {
  const [y, m] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
}

/**
 * "If I keep depositing X a month at my own rate, where am I in N years":
 * three scenarios plus what was put in, starting from the wallet's live value.
 * Defaults come from the wallet (usual deposit, its XIRR); every input can be
 * overridden, remembered per wallet + currency in `localStorage['investment-wallet-plan']`.
 */
export function PlanAhead({ scopeKey, currency, inputs, today }: {
  scopeKey: string;
  currency: string;
  inputs: PlanCurrencyInputs;
  today: string;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const fmt = (v: number) => (currency === 'USD' ? formatUSD(v) : formatCurrency(v, currency));
  const compact = (v: number) =>
    v.toLocaleString(currency === 'BRL' ? 'pt-BR' : 'en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 });

  const planKey = `${scopeKey}|${currency}`;
  const [allPlans, setAllPlans] = useState<Record<string, PlanOverrides>>(() => readJSON(PLAN_KEY, {}));
  const overrides = allPlans[planKey] ?? {};
  const save = (next: Record<string, PlanOverrides>) => {
    setAllPlans(next);
    writeJSON(PLAN_KEY, next);
  };
  const setOverride = (patch: PlanOverrides) => save({ ...allPlans, [planKey]: { ...overrides, ...patch } });
  const resetPlan = () => {
    const next = { ...allPlans };
    delete next[planKey];
    save(next);
  };

  const autoMonthly = Math.round(inputs.monthly);
  const autoRatePct = Math.round(((inputs.annualRate ?? inputs.timeWeighted ?? 0.08) * 100) * 10) / 10;
  const monthly = overrides.monthly ?? autoMonthly;
  const horizon = Math.min(50, Math.max(1, overrides.years ?? 10));
  const ratePct = overrides.ratePct ?? autoRatePct;
  const target = overrides.target ?? 0;
  const { spread } = inputs;
  const projection = projectGrowth({ startValue: inputs.currentValue, monthly, annualRate: ratePct / 100, spread, years: horizon });
  const end = projection[projection.length - 1];
  const reach = target > 0 ? monthsToTarget(inputs.currentValue, monthly, ratePct / 100, target) : null;
  const projectionYear = (m: number) => Number(today.slice(0, 4)) + m / 12;

  return (
    <div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <label className="text-xs text-slate-500 dark:text-slate-400">
          {t('plan.monthlyDeposit', { currency })}
          <NumberInput value={monthly} onChange={(n) => setOverride({ monthly: Math.max(0, n) })} className={inputClass} />
          <span className="text-[11px] text-slate-400 dark:text-slate-500">{t('plan.usual', { amount: fmt(autoMonthly) })}</span>
        </label>
        <label className="text-xs text-slate-500 dark:text-slate-400">
          {t('plan.annualReturn')}
          <NumberInput value={ratePct} onChange={(n) => setOverride({ ratePct: n })} className={inputClass} />
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {t('plan.yoursSoFar', { pct: autoRatePct.toFixed(1) })}{inputs.shortHistory ? ` ${t('plan.underAYear')}` : ''}
          </span>
        </label>
        <label className="text-xs text-slate-500 dark:text-slate-400">
          {t('plan.years')}
          <NumberInput value={horizon} onChange={(n) => setOverride({ years: Math.round(n) })} className={inputClass} />
        </label>
        <label className="text-xs text-slate-500 dark:text-slate-400">
          {t('plan.goalInput', { currency })}
          <NumberInput value={target} onChange={(n) => setOverride({ target: Math.max(0, n) })} className={inputClass} placeholder="0" />
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
          <div className="text-xs text-slate-400 dark:text-slate-500">{t('plan.inYears', { count: horizon })}</div>
          <div className="text-2xl font-bold text-slate-800 dark:text-slate-100 tabular-nums">{fmt(end.expected)}</div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{t('plan.range', { low: fmt(end.pessimistic), high: fmt(end.optimistic) })}</div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
          <div className="text-xs text-slate-400 dark:text-slate-500">{t('plan.putInOfWhich')}</div>
          <div className="text-lg font-bold text-slate-800 dark:text-slate-100 tabular-nums">{fmt(end.contributed)}</div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">{t('plan.growth', { amount: fmt(end.expected - end.contributed) })}</div>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
          <div className="text-xs text-slate-400 dark:text-slate-500">{t('plan.goal')}</div>
          {target > 0 ? (
            <>
              <div className="text-lg font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                {reach === null ? t('plan.notWithin100') : reach === 0 ? t('plan.alreadyReached') : t('plan.aboutYears', { years: (reach / 12).toFixed(1) })}
              </div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500">
                {fmt(target)}{reach !== null && reach > 0 ? ` · ${t('plan.around', { month: monthLabel(monthsFromToday(today, reach)) })}` : ''}
              </div>
            </>
          ) : (
            <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">{t('plan.setGoal')}</div>
          )}
        </div>
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={projection} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis
            dataKey="month"
            type="number"
            domain={[0, projection.length - 1]}
            ticks={projection.filter((p) => p.month % 12 === 0).map((p) => p.month)}
            tickFormatter={(m: number) => String(Math.floor(projectionYear(m)))}
            tick={{ fontSize: 10, fill: tickColor }}
          />
          <YAxis tickFormatter={compact} tick={{ fontSize: 10, fill: tickColor }} width={64} />
          <Tooltip
            content={
              <ChartTooltip order="value" labelFormat={(m) => t('plan.yearsFromNow', { years: (Number(m) / 12).toFixed(1) })} format={(v) => fmt(v)} />
            }
          />
          <Area type="monotone" dataKey="contributed" name={t('plan.putIn')} stroke="none" fill={isDark ? '#334155' : '#e2e8f0'} fillOpacity={0.7} isAnimationActive={false} />
          <Line type="monotone" dataKey="optimistic" name={t('plan.optimistic', { pct: (ratePct + spread * 100).toFixed(1) })} stroke="#10b981" strokeDasharray="4 3" dot={false} strokeWidth={1.5} isAnimationActive={false} />
          <Line type="monotone" dataKey="expected" name={t('plan.expected', { pct: ratePct.toFixed(1) })} stroke="#6366f1" dot={false} strokeWidth={2} isAnimationActive={false} />
          <Line type="monotone" dataKey="pessimistic" name={t('plan.pessimistic', { pct: (ratePct - spread * 100).toFixed(1) })} stroke="#f59e0b" strokeDasharray="4 3" dot={false} strokeWidth={1.5} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>

      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <p className="text-[11px] text-slate-400 dark:text-slate-500 max-w-3xl">
          {t('plan.footnote', { spread: (spread * 100).toFixed(1) })}
          {inputs.fullYears >= 2 ? t('plan.footnoteVaried') : t('plan.footnoteFewYears')}.{' '}
          {t('plan.footnoteGuide', { currency })}
        </p>
        {Object.keys(overrides).length > 0 && (
          <button
            onClick={resetPlan}
            className="text-xs text-slate-500 dark:text-slate-400 underline decoration-dotted underline-offset-2 hover:text-slate-700 dark:hover:text-slate-200"
          >
            {t('plan.reset')}
          </button>
        )}
      </div>
    </div>
  );
}
