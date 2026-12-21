import { ArrowDownRight, ArrowUpRight, RefreshCw } from 'lucide-react';
import { useLiveFxQuotes } from '../../hooks/useLiveFxQuotes';
import type { FxPair, FxQuote } from '../../utils/liveFxQuotes';
import { t, locale } from '../../i18n';

const PAIRS: { pair: FxPair; label: string; digits: number }[] = [
  { pair: 'USDBRL', label: 'USD/BRL', digits: 4 }, // i18n-ignore
  { pair: 'USDUAH', label: 'USD/UAH', digits: 2 }, // i18n-ignore
];

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
}

function quoteTitle(label: string, quote: FxQuote): string {
  const when = quote.live ? t('dash.fx.quoted', { time: formatTime(quote.quotedAt) }) : t('dash.fx.reference', { date: formatDate(quote.quotedAt) });
  const change = quote.pctChange == null ? '' : ` · ${quote.pctChange > 0 ? '+' : ''}${quote.pctChange.toFixed(2)}% ${t('dash.fx.today')}`;
  return `${label} ${quote.rate}${change} · ${when}`;
}

function Change({ pct }: { pct: number | null }) {
  if (pct == null) return null;
  const flat = Math.abs(pct) < 0.005;
  const up = pct > 0;
  const tone = flat
    ? 'text-slate-400 dark:text-slate-500'
    : up
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-rose-600 dark:text-rose-400';
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`flex items-center text-[11px] font-medium tabular-nums ${tone}`}>
      {!flat && <Icon size={12} />}
      {pct > 0 ? '+' : ''}
      {pct.toFixed(2)}%
    </span>
  );
}

/**
 * Live USD/BRL and USD/UAH as a compact ticker for the Dashboard header row:
 * one pill per pair, a live dot and a refresh icon. The quote time and source
 * are in each pill's tooltip, so the ticker takes no row of its own.
 */
export function FxRatesStrip() {
  const { quotes, stale, loading, refresh } = useLiveFxQuotes();
  const allLive = !stale && PAIRS.every(({ pair }) => quotes[pair]?.live);

  return (
    <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
      <span
        className="pl-2 pr-1 flex items-center"
        title={allLive ? t('dash.fx.liveTitle') : t('dash.fx.lastKnown')}
      >
        <span className="relative flex h-2 w-2">
          {allLive && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 animate-ping" />}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${allLive ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'}`} />
        </span>
      </span>
      {PAIRS.map(({ pair, label, digits }) => {
        const quote = quotes[pair];
        return (
          <div
            key={pair}
            className="flex items-baseline gap-1.5 rounded-md px-2 py-1 bg-white dark:bg-slate-900 shadow-sm"
            title={quote ? quoteTitle(label, quote) : t('dash.fx.notLoaded', { pair: label })}
          >
            <span className="text-[11px] text-slate-400 dark:text-slate-500">{label}</span>
            <span className="text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">
              {quote ? quote.rate.toFixed(digits) : '—'}
            </span>
            {quote && <span className="hidden sm:inline-flex"><Change pct={quote.pctChange} /></span>}
          </div>
        );
      })}
      <button
        type="button"
        onClick={refresh}
        disabled={loading}
        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 disabled:opacity-50"
        title={t('dash.fx.refresh')}
        aria-label={t('dash.fx.refresh')}
      >
        <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
      </button>
    </div>
  );
}
