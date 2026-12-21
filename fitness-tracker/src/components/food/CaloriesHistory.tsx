import { ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { subDays, format } from 'date-fns';
import { enUS, ptBR } from 'date-fns/locale';
import { useTheme } from '../../hooks/useTheme';
import { useFoodStore } from '../../store/foodStore';
import { useBodyStore } from '../../store/bodyStore';
import { today } from '../../utils/dates';
import { goalAt } from '../../utils/goalTargets';
import { t, getLang } from '../../i18n';

const DAYS = 30;
const INDULGENT_MEALS = new Set(['dessert', 'alcohol']);

export function CaloriesHistory() {
  const { theme } = useTheme();
  const allEntries = useFoodStore((s) => s.entries);
  const goalTargets = useBodyStore((s) => s.goalTargets);
  const isDark = theme === 'dark';
  const todayStr = today();

  const data = Array.from({ length: DAYS }, (_, i) => {
    const d = subDays(new Date(), DAYS - 1 - i);
    const dateStr = format(d, 'yyyy-MM-dd');
    const dayEntries = allEntries.filter((e) => e.date === dateStr);
    const regular = dayEntries.filter((e) => !INDULGENT_MEALS.has(e.meal)).reduce((s, e) => s + e.calories, 0);
    const indulgent = dayEntries.filter((e) => INDULGENT_MEALS.has(e.meal)).reduce((s, e) => s + e.calories, 0);
    // Per-day goal, not "today"'s — so a goal change shows as a step in the line
    // instead of silently reinterpreting every past day's bar.
    const goal = goalAt(goalTargets, dateStr).calorieGoal;
    return { date: format(d, t('food.chartDateFormat'), { locale: getLang() === 'pt' ? ptBR : enUS }), dateStr, regular, indulgent, goal };
  });

  const gridColor = isDark ? '#334155' : '#e2e8f0';
  const tooltipStyle = isDark
    ? { borderRadius: '10px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '10px', border: '1px solid #e2e8f0', fontSize: 12 };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-4">{t('food.historyTitle')}</p>
      <ResponsiveContainer width="100%" height={170}>
        <ComposedChart data={data} margin={{ top: 4, right: 8, bottom: 2, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }}
            interval={4}
          />
          <YAxis
            tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }}
            width={48}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            labelStyle={{ color: isDark ? '#f1f5f9' : '#1e293b' }}
            itemStyle={{ color: isDark ? '#f1f5f9' : '#1e293b' }}
            formatter={(v, name) => [
              `${v} kcal`,
              name === 'indulgent' ? t('food.series.indulgent') : name === 'goal' ? t('food.series.goal') : t('food.series.regular'),
            ]}
          />
          <Bar dataKey="regular" stackId="cal" radius={[0, 0, 0, 0]}>
            {data.map((entry) => (
              <Cell
                key={entry.dateStr}
                fill={entry.dateStr === todayStr ? '#ea580c' : '#f97316'}
                fillOpacity={entry.regular === 0 && entry.indulgent === 0 ? 0.25 : 1}
              />
            ))}
          </Bar>
          <Bar dataKey="indulgent" stackId="cal" radius={[3, 3, 0, 0]}>
            {data.map((entry) => (
              <Cell
                key={entry.dateStr}
                fill="#f43f5e"
                fillOpacity={entry.indulgent === 0 ? 0 : 1}
              />
            ))}
          </Bar>
          <Line type="stepAfter" dataKey="goal" stroke="#f97316" strokeDasharray="4 4" strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
