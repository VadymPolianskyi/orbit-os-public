import { useState } from 'react';
import { formatUSD, monthShort } from '../../utils/home';
import { t, type TKey } from '../../i18n';

// An asset class keeps its color however many classes are held (color follows the entity).
const CLASS_ORDER = ['Stock', 'Crypto', 'Cash', 'Metals', 'Land', 'UA'];
const CLASS_LABEL: Record<string, TKey> = { Stock: 'asset.Stock', Crypto: 'asset.Crypto', Cash: 'asset.Cash', Metals: 'asset.Metals', Land: 'asset.Land', UA: 'asset.UA' };

function classColor(assetClass: string): string {
  const i = CLASS_ORDER.indexOf(assetClass);
  return i >= 0 ? `var(--series-${i + 1})` : 'var(--chart-muted)';
}
const classLabel = (c: string) => (CLASS_LABEL[c] ? t(CLASS_LABEL[c]) : c);

const W = 360;
const H = 120;

/** Portfolio value at each month's close — area line, hover for the month's value. */
export function PortfolioTrend({ history }: { history: { month: string; value: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (history.length < 2) return null;
  const values = history.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => (i / (history.length - 1)) * W;
  const y = (v: number) => 8 + (1 - (v - min) / span) * (H - 24);
  const line = history.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join(' ');
  const area = `${line} L${W},${H} L0,${H} Z`;
  const active = hover ?? history.length - 1;
  const p = history[active];

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={t('portfolio.aria')}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (history.length - 1));
          setHover(Math.min(history.length - 1, Math.max(0, i)));
        }}
      >
        <defs>
          <linearGradient id="portfolio-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#portfolio-fill)" />
        <path d={line} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <line x1={x(active)} x2={x(active)} y1={0} y2={H} stroke="var(--chart-axis)" strokeDasharray="3 3" />
        <circle cx={x(active)} cy={y(p.value)} r={4.5} fill="var(--series-1)" className="stroke-white dark:stroke-slate-900" strokeWidth={2} />
      </svg>
      <div className="flex justify-between text-[11px] text-slate-400 dark:text-slate-500 mt-1">
        <span className="capitalize">{monthShort(Number(history[0].month.slice(5)))}/{history[0].month.slice(2, 4)}</span>
        <span className="text-slate-600 dark:text-slate-300 font-medium">
          <span className="capitalize">{monthShort(Number(p.month.slice(5)))}</span>/{p.month.slice(2, 4)}: {formatUSD(p.value)}
        </span>
        <span>{t('portfolio.today')}</span>
      </div>
    </div>
  );
}

/** Allocation as one segmented bar plus a legend with values — identity never by color alone. */
export function AllocationBar({ allocation }: { allocation: { assetClass: string; value: number }[] }) {
  const total = allocation.reduce((s, a) => s + a.value, 0);
  if (total <= 0) return null;
  return (
    <div className="space-y-3">
      <div className="flex h-3 w-full overflow-hidden rounded-full gap-[2px]" role="img" aria-label={t('portfolio.allocAria')}>
        {allocation.map((a) => (
          <div key={a.assetClass} style={{ width: `${(a.value / total) * 100}%`, background: classColor(a.assetClass) }} title={`${classLabel(a.assetClass)}: ${formatUSD(a.value)}`} />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        {allocation.map((a) => (
          <li key={a.assetClass} className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: classColor(a.assetClass) }} />
            <span className="text-slate-600 dark:text-slate-300 truncate">{classLabel(a.assetClass)}</span>
            <span className="ml-auto text-slate-500 dark:text-slate-400 tabular-nums">{Math.round((a.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
