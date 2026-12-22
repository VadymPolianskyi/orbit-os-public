import { t, locale } from '../../i18n';

/** One chip per series: click to include/exclude it from the chart. */
export function SeriesToggles({
  series,
  hidden,
  onToggle,
}: {
  series: { id: string; label: string; color: string; kind: 'segment' | 'benchmark' }[];
  hidden: Set<string>;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {series.map((s) => {
        const off = hidden.has(s.id);
        return (
          <button
            key={s.id}
            onClick={() => onToggle(s.id)}
            aria-pressed={!off}
            title={off ? t('dash.bench.show', { name: s.label }) : t('dash.bench.hide', { name: s.label })}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-medium transition-colors ${
              off
                ? 'border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800'
            }`}
          >
            <span
              className="w-3 h-0 border-t-2"
              style={{ borderColor: off ? '#94a3b8' : s.color, borderStyle: s.kind === 'benchmark' ? 'dashed' : 'solid', opacity: off ? 0.5 : 1 }}
            />
            <span className={off ? 'line-through' : ''}>{s.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function formatUpdated(ms: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`;
}

/** Green "Live" when the benchmark was fetched in the last 30 min; amber "Cached" with the time of the copy on screen otherwise. */
export function BenchmarkStatusBadge({
  b,
}: {
  b: { status: 'live' | 'cached' | 'none'; loading: boolean; updatedAt: number | null; refresh: () => void };
}) {
  const base = 'inline-flex items-center gap-1.5 text-[11px] font-medium';
  if (b.status === 'live') {
    return (
      <span className={`${base} text-emerald-600 dark:text-emerald-400`} title={b.updatedAt ? t('dash.bench.updated', { when: formatUpdated(b.updatedAt) }) : undefined}>
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 animate-ping" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
        </span>
        {t('dash.bench.live')}
      </span>
    );
  }
  if (b.status === 'cached') {
    return (
      <span className={`${base} text-amber-600 dark:text-amber-400`} title={t('dash.bench.cachedTitle')}>
        <span className="h-2 w-2 rounded-full bg-amber-500" />
        {b.loading ? t('dash.bench.updating') : t('dash.bench.cached', { when: b.updatedAt ? formatUpdated(b.updatedAt) : '' })}
        {!b.loading && (
          <button onClick={b.refresh} className="underline decoration-dotted underline-offset-2 ml-0.5">
            {t('dash.bench.refresh')}
          </button>
        )}
      </span>
    );
  }
  return <span className={`${base} text-slate-400 dark:text-slate-500`}>{b.loading ? t('dash.loading') : t('dash.noData')}</span>;
}

/** Two-way switch: what 0% means on the chart. */
export function BaseSwitch({ value, onChange }: { value: 'period' | 'beginning'; onChange: (v: 'period' | 'beginning') => void }) {
  const opts: { id: 'period' | 'beginning'; label: string; title: string }[] = [
    { id: 'period', label: t('dash.bench.sincePeriod'), title: t('dash.bench.sincePeriodTitle') },
    { id: 'beginning', label: t('dash.bench.sinceStart'), title: t('dash.bench.sinceStartTitle') },
  ];
  return (
    <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-medium">
      {opts.map((o) => (
        <button
          key={o.id}
          title={o.title}
          onClick={() => onChange(o.id)}
          className={`px-2 py-0.5 rounded-md transition-colors ${
            value === o.id ? 'bg-white dark:bg-slate-600 text-slate-800 dark:text-slate-100 shadow-sm' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
