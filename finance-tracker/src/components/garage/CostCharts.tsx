import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CostSummary } from '../../selectors/vehicleSelectors';
import type { VehicleExpenseType } from '../../types';
import { formatBRL } from '../../utils/formatters';
import { EXPENSE_TYPES } from '../../utils/vehicleExpenseTypes';
import { useChartTheme, kAxis } from '../insights/chartTheme';
import { ChartTooltipCard } from '../insights/ChartTooltipCard';
import { fmtKm } from './format';
import { t } from '../../i18n';

/** Where the money goes: one ranked bar per expense type. */
export function CostByType({ cost }: { cost: CostSummary }) {
  const max = cost.byType[0]?.total ?? 0;
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="mb-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{t('garage.cost.whereTitle')}</h3>
      <p className="mb-4 text-xs text-slate-400 dark:text-slate-500">{t('garage.cost.whereSub')}</p>
      {cost.byType.length === 0 && <p className="text-sm text-slate-400">{t('garage.cost.none')}</p>}
      <ul className="space-y-3">
        {cost.byType.map(({ type, total, count }, i) => {
          const meta = EXPENSE_TYPES[type];
          const share = cost.total ? (total / cost.total) * 100 : 0;
          return (
            <li key={type} className="garage-rise" style={{ animationDelay: `${i * 0.05}s` }}>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                  <span>{meta.icon}</span> {meta.label}
                  <span className="font-normal text-slate-400 dark:text-slate-500">· {count}×</span>
                </span>
                <span className="tabular-nums text-slate-600 dark:text-slate-300">
                  {formatBRL(total)} <span className="text-slate-400 dark:text-slate-500">({share.toFixed(0)}%)</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${max ? (total / max) * 100 : 0}%`, backgroundColor: meta.color, transition: 'width 1s cubic-bezier(0.22,1,0.36,1)' }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Spend per calendar year, stacked by type, with km driven that year in the tooltip. */
export function CostByYearChart({ cost, kmYears }: { cost: CostSummary; kmYears: { year: number; km: number }[] }) {
  const ct = useChartTheme();
  const types = cost.byType.map((b) => b.type);
  const kmOf = new Map(kmYears.map((k) => [k.year, k.km]));
  const data = cost.byYear.map((y) => {
    const row: Record<string, number> = { year: y.year };
    for (const ty of types) row[ty] = (y.byType[ty] ?? 0) / 100;
    return row;
  });

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="mb-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{t('garage.cost.byYear')}</h3>
      <p className="mb-3 text-xs text-slate-400 dark:text-slate-500">{t('garage.cost.stacked')}</p>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={ct.grid} />
            <XAxis dataKey="year" tick={{ fill: ct.tick, fontSize: 11 }} axisLine={{ stroke: ct.axis }} tickLine={false} />
            <YAxis tickFormatter={kAxis} tick={{ fill: ct.tick, fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
            <Tooltip
              cursor={{ fill: ct.cursor }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const year = Number(label);
                const rows = payload
                  .filter((p) => Number(p.value) > 0)
                  .map((p) => ({
                    label: EXPENSE_TYPES[p.dataKey as VehicleExpenseType].label,
                    value: formatBRL(Math.round(Number(p.value) * 100)),
                    swatch: EXPENSE_TYPES[p.dataKey as VehicleExpenseType].color,
                  }));
                const total = payload.reduce((s, p) => s + Number(p.value), 0);
                const km = kmOf.get(year);
                return (
                  <ChartTooltipCard
                    title={year}
                    rows={[...rows, { label: t('garage.stats.total'), value: formatBRL(Math.round(total * 100)), emphasis: true }]}
                    footer={km ? t('garage.cost.kmFooter', { km: fmtKm(km), perKm: formatBRL(Math.round((total * 100) / km)) }) : undefined}
                  />
                );
              }}
            />
            {types.map((ty, i) => (
              <Bar key={ty} dataKey={ty} stackId="a" fill={EXPENSE_TYPES[ty].color} radius={i === types.length - 1 ? [6, 6, 0, 0] : 0} maxBarSize={44} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
