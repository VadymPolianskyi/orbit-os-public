import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import type { SavingGoal } from '../../types';
import type { MonthPhase } from '../../selectors/yearOverviewSelectors';
import { formatBRL, monthName, monthNameFull } from '../../utils/formatters';
import { useChartTheme, kAxis } from './chartTheme';
import { ChartTooltipCard } from './ChartTooltipCard';
import { t } from '../../i18n';

interface Props {
  /** Per wallet, what was really saved each month (null = nothing recorded). */
  wallets: { goal: SavingGoal; monthly: (number | null)[] }[];
  planned: number[]; // 12 values, centavos
  phases: MonthPhase[];
}

/**
 * Cumulative savings over the year — the real line stops at the current month,
 * the plan runs dashed to December, so the gap between them is how far ahead or
 * behind the year's plan you are. The old "Evolução da poupança" read
 * `actualAmount ?? plannedAmount` per wallet, which showed plans as if saved and
 * missed everything that arrived through the Investment sync.
 */
export function SavingsYearChart({ wallets, planned, phases }: Props) {
  const ct = useChartTheme();
  const perMonth = Array.from({ length: 12 }, (_, i) => wallets.reduce((s, w) => s + (w.monthly[i] ?? 0), 0));
  const cumulative = (values: number[], i: number) => values.slice(0, i + 1).reduce((a, b) => a + b, 0);
  const data = Array.from({ length: 12 }, (_, i) => {
    const month = perMonth[i];
    const real = cumulative(perMonth, i);
    const plan = cumulative(planned, i);
    return {
      label: monthName(i + 1),
      monthNum: i + 1,
      month,
      realCum: phases[i] === 'future' ? null : real / 100,
      planCum: plan / 100,
      realCents: real,
      planCents: plan,
    };
  });

  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
        <defs>
          <linearGradient id="savingsFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ct.positive} stopOpacity={0.25} />
            <stop offset="100%" stopColor={ct.positive} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={ct.grid} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 12, fill: ct.tick }} axisLine={{ stroke: ct.axis }} tickLine={false} />
        <YAxis tickFormatter={kAxis} tick={{ fontSize: 11, fill: ct.tick }} axisLine={false} tickLine={false} width={52} />
        <Tooltip
          cursor={{ stroke: ct.axis }}
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload as (typeof data)[number];
            const i = p.monthNum - 1;
            const future = phases[i] === 'future';
            const perWallet = wallets
              .map((w) => ({ w, v: w.monthly[i] }))
              .filter((x): x is { w: (typeof wallets)[number]; v: number } => x.v !== null && x.v !== 0)
              .sort((a, b) => b.v - a.v);
            const gap = p.realCents - p.planCents;
            return (
              <ChartTooltipCard
                title={monthNameFull(p.monthNum)}
                rows={[
                  ...perWallet.map(({ w, v }) => ({ label: w.goal.name, swatch: w.goal.color, value: formatBRL(v), tone: v < 0 ? ('negative' as const) : undefined })),
                  ...(future ? [] : [{ label: t('savings.accumulated'), value: formatBRL(p.realCents), emphasis: true }]),
                  { label: t('insights.sav.planAcc'), value: formatBRL(p.planCents), tone: 'muted' as const },
                  ...(future
                    ? []
                    : [{ label: gap >= 0 ? t('insights.sav.ahead') : t('insights.sav.behind'), value: formatBRL(Math.abs(gap)), tone: gap >= 0 ? ('positive' as const) : ('negative' as const) }]),
                ]}
              />
            );
          }}
        />
        <Area dataKey="realCum" name={t('flow.kpiSaved')} stroke={ct.positive} strokeWidth={2} fill="url(#savingsFill)" connectNulls={false} isAnimationActive={false} dot={{ r: 2.5, strokeWidth: 0, fill: ct.positive }} />
        <Line dataKey="planCum" name={t('insights.sav.plan')} stroke={ct.tick} strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
