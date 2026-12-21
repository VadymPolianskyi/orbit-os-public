import { LineChart, Line, XAxis, YAxis, Tooltip, ReferenceArea, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../../hooks/useTheme';
import { formatLabValue, type LabSeries } from '../../utils/trends';
import { useT } from '../../i18n';
import { formatDay } from '../../utils/dates';

/** Lab value over time with the reference band shaded. Colours follow the theme. */
export function LabChart({ series, height = 220, mini = false }: { series: LabSeries; height?: number; mini?: boolean }) {
  const { theme } = useTheme();
  const { locale } = useT();
  const navigate = useNavigate();
  const dark = theme === 'dark';
  const grid = dark ? '#1e293b' : '#f1f5f9';
  const axis = dark ? '#94a3b8' : '#64748b';
  const line = dark ? '#2dd4bf' : '#0d9488';
  const band = dark ? 'rgba(45,212,191,0.10)' : 'rgba(13,148,136,0.08)';
  const tooltipStyle = { backgroundColor: dark ? '#0f172a' : '#ffffff', border: `1px solid ${dark ? '#334155' : '#e2e8f0'}`, borderRadius: 12, color: dark ? '#e2e8f0' : '#1e293b', fontSize: 12 };
  const values = series.points.map((p) => p.value);
  const lo = Math.min(...values, series.refLow ?? Infinity);
  const hi = Math.max(...values, series.refHigh ?? -Infinity);
  const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.1 || 1;
  const data = series.points.map((p) => ({ ...p, label: formatDay(p.date) }));

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={mini ? { top: 4, right: 4, left: 4, bottom: 4 } : { top: 10, right: 16, left: 0, bottom: 0 }}>
        {!mini && <CartesianGrid stroke={grid} vertical={false} />}
        {!mini && <XAxis dataKey="label" tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} />}
        <YAxis hide={mini} domain={[Math.floor(lo - pad), Math.ceil(hi + pad)]} tick={{ fill: axis, fontSize: 11 }} axisLine={false} tickLine={false} width={40} />
        {(series.refLow != null || series.refHigh != null) && <ReferenceArea y1={series.refLow ?? lo - pad} y2={series.refHigh ?? hi + pad} fill={band} ifOverflow="extendDomain" />}
        {!mini && <Tooltip contentStyle={tooltipStyle} separator="" formatter={(v) => [`${formatLabValue(v as number, locale)} ${series.unit ?? ''}`, '']} labelStyle={{ color: axis }} />}
        <Line
          type="monotone"
          dataKey="value"
          stroke={line}
          strokeWidth={mini ? 2 : 2.5}
          dot={(props) => {
            const { cx, cy, payload } = props as { cx: number; cy: number; payload: { flag?: string; docId: string } };
            const off = payload.flag === 'high' || payload.flag === 'low';
            return <circle key={payload.docId + cx} cx={cx} cy={cy} r={mini ? 2.5 : 4.5} fill={off ? '#ef4444' : line} stroke={dark ? '#0f172a' : '#fff'} strokeWidth={1.5} style={{ cursor: mini ? 'default' : 'pointer' }} onClick={() => !mini && navigate(`/exames/${payload.docId}`)} />;
          }}
          isAnimationActive={!mini}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
