import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { subDays, format } from 'date-fns';
import { useTheme } from '../../hooks/useTheme';
import { useFoodStore } from '../../store/foodStore';
import { sumMacros } from '../../utils/macros';
import { t } from '../../i18n';

const DAYS = 30; // matches CaloriesTrend's window — same food-log data, same recency horizon

// Same palette as MacroBar (Today/FoodLog's same-day macro bar), so a color always
// means the same macro across the whole app.
const COLORS = { protein: '#3b82f6', carbs: '#fbbf24', fat: '#fb7185' };

/**
 * Protein/carbs/fat trended over the last 30 days — the thing MacroBar can't show
 * since it's a single-day snapshot. Reuses `sumMacros` (the same aggregation Today
 * and FoodLog use for their same-day macro bar) per day instead of re-deriving totals.
 */
export function MacroTrend() {
  const { theme } = useTheme();
  const entries = useFoodStore((s) => s.entries);
  const isDark = theme === 'dark';

  const data = Array.from({ length: DAYS }, (_, i) => {
    const d = subDays(new Date(), DAYS - 1 - i);
    const dateStr = format(d, 'yyyy-MM-dd');
    const label = format(d, 'MMM d');
    const totals = sumMacros(entries.filter((e) => e.date === dateStr));
    return { label, protein: totals.protein, carbs: totals.carbs, fat: totals.fat };
  });

  const hasData = data.some((d) => d.protein + d.carbs + d.fat > 0);

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipStyle = isDark
    ? { borderRadius: '10px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };

  if (!hasData) {
    return (
      <div className="h-[220px] flex items-center justify-center text-center px-6">
        <p className="text-sm text-slate-400 dark:text-slate-500">
          {t('progress.noMacros')}
        </p>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ top: 5, right: 16, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} interval={4} />
        <YAxis tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} unit="g" width={44} />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={labelStyle}
          cursor={{ fill: isDark ? '#1e293b' : '#f1f5f9' }}
          formatter={(v, name) => [
            `${Number(v).toLocaleString()} g`,
            name === 'protein' ? t('progress.protein') : name === 'carbs' ? t('progress.carbs') : t('progress.fat'),
          ]}
        />
        <Legend
          iconType="circle"
          iconSize={8}
          wrapperStyle={{ fontSize: 11, paddingTop: 8 }}
          formatter={(name) => (
            <span style={{ color: isDark ? '#94a3b8' : '#64748b' }}>
              {name === 'protein' ? t('progress.protein') : name === 'carbs' ? t('progress.carbs') : t('progress.fat')}
            </span>
          )}
        />
        <Area type="monotone" dataKey="protein" stackId="macro" stroke={COLORS.protein} fill={COLORS.protein} fillOpacity={0.7} />
        <Area type="monotone" dataKey="carbs" stackId="macro" stroke={COLORS.carbs} fill={COLORS.carbs} fillOpacity={0.7} />
        <Area type="monotone" dataKey="fat" stackId="macro" stroke={COLORS.fat} fill={COLORS.fat} fillOpacity={0.7} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
