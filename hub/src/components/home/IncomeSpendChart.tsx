import { useId, useState } from 'react';
import type { FinanceMonthPoint } from '../../types';
import { t } from '../../i18n';
import { formatBRL, monthShort } from '../../utils/home';

const W = 360;
const H = 180;
const PAD_L = 44;
const PAD_B = 22;
const PAD_T = 8;

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

const SERIES = [
  { key: 'income', label: 'chart.received', color: 'var(--series-1)' },
  { key: 'spent', label: 'chart.spent', color: 'var(--series-2)' },
  { key: 'saved', label: 'chart.saved', color: 'var(--series-3)' },
] as const;

/**
 * Received vs. spent vs. saved, last six months: three bars a month, all real money. The
 * month still running is drawn striped, with a dashed outline where its whole salary will reach.
 */
export function IncomeSpendChart({ history }: { history: FinanceMonthPoint[] }) {
  const uid = useId().replace(/:/g, '');
  const [hover, setHover] = useState<number | null>(null);
  const value = (p: FinanceMonthPoint, k: (typeof SERIES)[number]['key']) => Math.max(0, k === 'saved' ? p.saved ?? 0 : p[k]);
  const max = niceMax(Math.max(...history.map((p) => Math.max(p.income, p.spent, p.saved ?? 0, p.inProgress ? p.expectedIncome ?? 0 : 0)), 0));
  const plotH = H - PAD_B - PAD_T;
  const slot = (W - PAD_L) / Math.max(1, history.length);
  const barW = Math.min(12, (slot - 10) / 3);
  const y = (v: number) => PAD_T + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];
  const active = hover != null ? history[hover] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 min-h-[1rem]">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: s.color }} /> {t(s.label)}
          </span>
        ))}
        {active && (
          <span className="ml-auto text-slate-600 dark:text-slate-300 tabular-nums">
            <span className="font-medium capitalize">{monthShort(active.month)}</span>{' '}
            {SERIES.map((s) => formatBRL(value(active, s.key), { compact: true })).join(' · ')}
          </span>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={t('chart.aria')} onMouseLeave={() => setHover(null)}>
        <defs>
          {SERIES.map((s) => (
            <pattern key={s.key} id={`${uid}-${s.key}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="5" height="5" fill={s.color} opacity={0.35} />
              <rect width="2.5" height="5" fill={s.color} />
            </pattern>
          ))}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD_L} x2={W} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--chart-axis)' : 'var(--chart-grid)'} strokeWidth={1} />
            <text x={PAD_L - 6} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize="10" className="fill-slate-400 dark:fill-slate-500" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {t === 0 ? '0' : formatBRL(t, { compact: true }).replace('R$ ', '')}
            </text>
          </g>
        ))}
        {history.map((p, i) => {
          const cx = PAD_L + slot * i + slot / 2;
          const dim = hover != null && hover !== i;
          const x0 = cx - (barW * 3 + 2) / 2;
          const live = !!p.inProgress;
          return (
            <g key={`${p.year}-${p.month}`} onMouseEnter={() => setHover(i)} opacity={dim ? 0.4 : 1} className="transition-opacity">
              <rect x={cx - slot / 2} y={PAD_T} width={slot} height={plotH + PAD_B} fill="transparent" />
              {live && (p.expectedIncome ?? 0) > p.income && (
                <rect
                  x={x0} y={y(p.expectedIncome!)} width={barW} height={Math.max(0, y(0) - y(p.expectedIncome!))} rx={3}
                  fill="none" stroke="var(--series-1)" strokeWidth={1} strokeDasharray="3 2" opacity={0.7}
                />
              )}
              {SERIES.map((s, k) => {
                const v = value(p, s.key);
                return (
                  <rect
                    key={s.key}
                    x={x0 + k * (barW + 1)} y={y(v)} width={barW} height={Math.max(0, y(0) - y(v))} rx={3}
                    fill={live ? `url(#${uid}-${s.key})` : s.color}
                  />
                );
              })}
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="11" className={i === history.length - 1 ? 'fill-slate-700 dark:fill-slate-200 font-semibold' : 'fill-slate-400 dark:fill-slate-500'}>
                {monthShort(p.month)}
              </text>
              <title>
                {monthShort(p.month)}/{p.year}
                {live ? t('chart.inProgress') : ''}
                {t('chart.tipReceived', { amount: formatBRL(p.income) })}
                {live && (p.expectedIncome ?? 0) > p.income ? t('chart.tipOf', { amount: formatBRL(p.expectedIncome!) }) : ''}
                {t('chart.tipSpent', { amount: formatBRL(p.spent) })}
                {t('chart.tipSaved', { amount: formatBRL(p.saved ?? 0) })}
              </title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
