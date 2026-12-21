import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ReferenceArea, ReferenceLine } from 'recharts';
import { formatBRL } from '../../utils/formatters';
import { useTheme } from '../../hooks/useTheme';
import type { DailyExpectedVsActual } from '../../selectors/monthSelectors';
import { monthWeeks } from '../../utils/monthWeeks';
import { t, locale } from '../../i18n';

interface Props {
  data: DailyExpectedVsActual[];
  year: number;
  month: number; // 1-12
}

/** Short weekday name in the person's language ("Sun" / "dom"). */
function weekdayShort(date: Date): string {
  return date.toLocaleDateString(locale(), { weekday: 'short' }).replace('.', '');
}


/**
 * Day-by-day line chart comparing, for whatever got paid this month:
 * "Esperado" (what a planned entry's plannedAmount was), "Real" (what it
 * actually cost), and "Avulsos" (ad-hoc spending, which has no expected
 * counterpart). All three are plotted on the day the money actually moved —
 * see dailyExpectedVsActual() in monthSelectors.ts for why that's the only
 * date a planned entry reliably has. Days with nothing paid sit at zero for
 * all three lines, which is expected — this tracks payment days, not a
 * running balance.
 */
export function ExpectedVsActualChart({ data, year, month }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#334155' : '#f1f5f9';
  const tickColor = isDark ? '#cbd5e1' : '#94a3b8';
  const tooltipStyle = isDark
    ? { borderRadius: '12px', border: '1px solid #334155', fontSize: 12, background: '#0f172a', color: '#f1f5f9' }
    : { borderRadius: '12px', border: '1px solid #e2e8f0', fontSize: 12 };
  const labelStyle = { color: isDark ? '#f1f5f9' : '#1e293b' };

  const hasData = data.some((d) => d.expected > 0 || d.actual > 0 || d.avulso > 0);
  if (!hasData) {
    return (
      <div className="flex items-center justify-center h-48 text-slate-400 dark:text-slate-500 text-sm">
        {t('dash.chartEmpty')}
      </div>
    );
  }

  // Weeks and weekends as background bands, so the month's rhythm is readable:
  // how many weeks there are, and which spikes landed on a weekend. The axis is
  // numeric so a band can cover whole days (day ± 0.5) instead of starting and
  // ending at a day's centre, as a category axis would.
  const weeks = monthWeeks(year, month);
  const numDays = data.length;
  const weekendFill = isDark ? '#a78bfa' : '#8b5cf6';
  const weekendTick = isDark ? '#c4b5fd' : '#7c3aed';
  const weekLabel = isDark ? '#64748b' : '#94a3b8';
  const isWeekend = (day: number) => {
    const dow = new Date(year, month - 1, day).getDay();
    return dow === 0 || dow === 6;
  };
  // Today, only when the chart shows the current month: a blue column plus a
  // filled pill on the axis, so "where am I in the month" reads at a glance.
  const now = new Date();
  const today = now.getFullYear() === year && now.getMonth() + 1 === month ? now.getDate() : null;
  const todayColor = isDark ? '#60a5fa' : '#2563eb';

  const chartData = data.map((d) => ({
    day: d.day,
    expected: d.expected / 100,
    actual: d.actual / 100,
    avulso: d.avulso / 100,
  }));

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
        {weeks.map((w) =>
          w.weekend ? (
            <ReferenceArea
              key={`we-${w.index}`}
              x1={w.weekend.from - 0.5}
              x2={w.weekend.to + 0.5}
              fill={weekendFill}
              fillOpacity={isDark ? 0.08 : 0.06}
              strokeOpacity={0}
              ifOverflow="hidden"
            />
          ) : null
        )}
        {/* Week labels across the top; a hairline marks where each week starts. */}
        {weeks.map((w) => (
          <ReferenceArea
            key={`wk-${w.index}`}
            x1={w.from - 0.5}
            x2={w.to + 0.5}
            fillOpacity={0}
            strokeOpacity={0}
            ifOverflow="hidden"
            label={{ value: t('dash.weekShort', { n: w.index }), position: 'insideTop', fontSize: 10, fill: weekLabel }}
          />
        ))}
        {today !== null && (
          <ReferenceArea
            x1={today - 0.5}
            x2={today + 0.5}
            fill={todayColor}
            fillOpacity={isDark ? 0.16 : 0.1}
            stroke={todayColor}
            strokeOpacity={0.5}
            strokeDasharray="3 3"
            ifOverflow="hidden"
          />
        )}
        {weeks.slice(1).map((w) => (
          <ReferenceLine key={`ws-${w.index}`} x={w.from - 0.5} stroke={gridColor} strokeDasharray="2 3" />
        ))}
        <XAxis
          dataKey="day"
          type="number"
          domain={[0.5, numDays + 0.5]}
          ticks={data.map((d) => d.day)}
          interval={0}
          tick={(props) => {
            const day = Number(props.payload.value);
            const weekend = isWeekend(day);
            if (day === today) {
              const cy = Number(props.y) + 6;
              return (
                <g>
                  <title>{t('dash.today')}</title>
                  <rect x={Number(props.x) - 11} y={cy - 9} width={22} height={18} rx={9} fill={todayColor} />
                  <text x={props.x} y={cy + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">
                    {day}
                  </text>
                </g>
              );
            }
            return (
              <text
                x={props.x}
                y={Number(props.y) + 10}
                textAnchor="middle"
                fontSize={11}
                fontWeight={weekend ? 600 : 400}
                fill={weekend ? weekendTick : tickColor}
              >
                {day}
              </text>
            );
          }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          // i18n-ignore
          tickFormatter={(v) => (v >= 1000 ? `R$${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}k` : `R$${v}`)}
          tick={{ fontSize: 11, fill: tickColor }}
          axisLine={false}
          tickLine={false}
          width={48}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          labelStyle={labelStyle}
          formatter={(value) => formatBRL(Math.round(Number(value) * 100))}
          labelFormatter={(day) => {
            const d = Number(day);
            const week = weeks.find((w) => d >= w.from && d <= w.to);
            return `${t('dash.dayN', { n: d })} · ${weekdayShort(new Date(year, month - 1, d))}${week ? ` · ${t('dash.weekN', { n: week.index })}` : ''}${d === today ? ` · ${t('dash.todayLower')}` : ''}`;
          }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="expected" name={t('dash.lineExpected')} stroke="#8b5cf6" strokeWidth={2} strokeDasharray="4 3" dot={{ r: 2 }} />
        <Line type="monotone" dataKey="actual" name={t('dash.lineActual')} stroke="#3b82f6" strokeWidth={2} dot={{ r: 2 }} />
        <Line type="monotone" dataKey="avulso" name={t('dash.lineAvulso')} stroke="#f59e0b" strokeWidth={2} dot={{ r: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
