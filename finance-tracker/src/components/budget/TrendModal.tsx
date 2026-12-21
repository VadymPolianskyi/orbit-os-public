import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { formatBRL } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import type { TrendPoint } from '../../selectors/entryTrendSelectors';
import { t } from '../../i18n';

interface Props {
  title: string;
  icon?: string;
  points: TrendPoint[];
  onClose: () => void;
}

// Shared by "this specific expense", "this category", and "this subcategory" —
// same compact bar-chart-plus-headline treatment for all three, just fed
// different pre-aggregated data (see selectors/entryTrendSelectors.ts). Past
// months (real/paid) and future months (planned) are drawn in different
// colors with a "Hoje" divider between them, so the same chart doubles as a
// history view and a short-term projection.
export function TrendModal({ title, icon, points, onClose }: Props) {
  const { theme } = useTheme();
  const TODAY_LABEL = t('budgetA.trend.today');
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipStyle = isDark
    ? { borderRadius: '12px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: 12 };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };
  const pastPoints = points.filter((p) => !p.isFuture);
  const hasFuture = points.some((p) => p.isFuture);
  const last = pastPoints[pastPoints.length - 1];
  const prev = pastPoints.length > 1 ? pastPoints[pastPoints.length - 2] : undefined;
  const diff = prev && last ? last.amount - prev.amount : 0;
  const diffPct = prev && last && prev.amount > 0 ? Math.round((diff / prev.amount) * 100) : null;
  const average = pastPoints.length > 0
    ? Math.round(pastPoints.reduce((s, p) => s + p.amount, 0) / pastPoints.length)
    : 0;

  const chartData: Array<{ label: string; pastAmount: number | null; futureAmount: number | null }> = points.map((p) => ({
    label: p.label,
    pastAmount: p.isFuture ? null : p.amount,
    futureAmount: p.isFuture ? p.amount : null,
  }));
  if (hasFuture && pastPoints.length > 0) {
    const firstFutureIndex = chartData.findIndex((d) => d.futureAmount !== null);
    chartData.splice(firstFutureIndex, 0, { label: TODAY_LABEL, pastAmount: null, futureAmount: null });
  }

  return (
    <Modal title={`${icon ? icon + ' ' : ''}${title}`} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {t('budgetA.trend.avg', { count: pastPoints.length })}
            </p>
            <p className="text-lg font-bold text-slate-800 dark:text-slate-100">{formatBRL(average)}</p>
          </div>
          {prev && last && (
            <div
              className={`flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-full ${
                diff > 0 ? 'bg-red-50 dark:bg-red-400/10 text-red-600 dark:text-red-400' : diff < 0 ? 'bg-emerald-50 dark:bg-emerald-400/10 text-emerald-600 dark:text-emerald-400' : 'bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400'
              }`}
            >
              {diff > 0 ? <TrendingUp size={14} /> : diff < 0 ? <TrendingDown size={14} /> : <Minus size={14} />}
              {diffPct !== null ? `${diff > 0 ? '+' : ''}${diffPct}%` : formatBRL(diff)}
              <span className="text-xs text-slate-400 dark:text-slate-500 font-normal">{t('budgetA.trend.vsPrev')}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />{t('budgetA.trend.actual')}</span>
          {hasFuture && (
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />{t('budgetA.trend.forecast')}</span>
          )}
        </div>

        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={chartData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
            <YAxis
              // i18n-ignore
              tickFormatter={(v) => `R$${(v / 100000).toFixed(1)}k`}
              tick={{ fontSize: 11, fill: '#94a3b8' }}
              axisLine={false}
              tickLine={false}
              width={44}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={labelStyle}
              formatter={(value) => [formatBRL(Number(value))]}
            />
            {hasFuture && pastPoints.length > 0 && (
              <ReferenceLine
                x={TODAY_LABEL}
                stroke="#cbd5e1"
                strokeDasharray="4 4"
                label={{ value: TODAY_LABEL, position: 'top', fontSize: 10, fill: '#94a3b8' }}
              />
            )}
            <Bar dataKey="pastAmount" name={t('budgetA.trend.actual')} fill="#3b82f6" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="futureAmount" name={t('budgetA.trend.forecast')} fill="#fbbf24" radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>

        {pastPoints.length < 2 && (
          <p className="text-xs text-slate-400 dark:text-slate-500 text-center">{t('budgetA.trend.oneMonth')}</p>
        )}
      </div>
    </Modal>
  );
}
