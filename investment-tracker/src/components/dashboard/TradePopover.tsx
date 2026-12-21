import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { TradeMarker } from '../../selectors/tradeMarkers';
import { useTooltipSurface } from '../../hooks/useTooltipSurface';
import { fetchFxRateToUSD } from '../../utils/fxRates';
import { formatUSD, formatQuantity } from '../../utils/formatters';
import { formatDateShort } from '../../utils/dateUtils';
import { t as tr } from '../../i18n';

const brl = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Price in reais on the trade's day (the stored rate is USD), looked up from the cached FX feed. */
function useBrlPerUsdOn(date: string, enabled: boolean): number | null {
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetchFxRateToUSD('BRL', date)
      .then((usdPerBrl) => {
        if (!cancelled) setRate(usdPerBrl > 0 ? 1 / usdPerBrl : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [date, enabled]);
  return rate;
}

function TradeRow({
  t,
  date,
  priceNowUSD,
  brlPerUsdNow,
  walletName,
  brlSegment,
}: {
  t: TradeMarker['trades'][number];
  /** The B3 line is measured in reais, so its trades are shown in reais whatever currency was stored. */
  brlSegment: boolean;
  date: string;
  priceNowUSD: number | undefined;
  brlPerUsdNow: number | undefined;
  walletName: string;
}) {
  const inBrl = brlSegment || t.currency === 'BRL';
  const brlPerUsd = useBrlPerUsdOn(date, inBrl);
  // Compare like with like: a reais purchase against today's price in reais, so FX drift doesn't pose as a gain.
  const price = inBrl ? (brlPerUsd ? t.rateUSD * brlPerUsd : null) : t.rateUSD;
  const now = priceNowUSD === undefined ? null : inBrl ? (brlPerUsdNow ? priceNowUSD * brlPerUsdNow : null) : priceNowUSD;
  const fmt = (v: number) => (inBrl ? brl(v) : formatUSD(v));
  const change = price && now ? (now / price - 1) * 100 : null;
  const good = change === null ? null : t.type === 'Buy' ? change >= 0 : change <= 0;
  return (
    <div className="py-1.5 border-t first:border-t-0 border-slate-400/20">
      <div className="flex items-center gap-2">
        <span className={`inline-block w-2 h-2 rounded-full ${t.type === 'Buy' ? 'bg-emerald-500' : 'bg-red-500'}`} />
        <span className="font-semibold">{t.type === 'Buy' ? tr('dash.trade.bought', { symbol: t.symbol }) : tr('dash.trade.sold', { symbol: t.symbol })}</span>
        <span className="ml-auto tabular-nums">{formatUSD(t.valueUSD)}</span>
      </div>
      <div className="pl-4 opacity-80">
        {tr('dash.trade.unitsAt', { qty: formatQuantity(t.amount), price: price !== null ? fmt(price) : formatUSD(t.rateUSD) })}
        {inBrl && price !== null ? ` (${formatUSD(t.rateUSD)})` : ''} · {walletName}
      </div>
      {now !== null && price !== null && (
        <div className={`pl-4 ${good === null ? '' : good ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}`}>
          {tr('dash.trade.now', { price: fmt(now) })} · {change! >= 0 ? '+' : ''}{change!.toFixed(1)}% {t.type === 'Buy' ? tr('dash.trade.sinceBought') : tr('dash.trade.sinceSold')}
        </div>
      )}
      {t.note && <div className="pl-4 italic opacity-70 truncate">{t.note}</div>}
    </div>
  );
}

/** Details of the buys/sells behind one dot on the performance chart. Esc or × closes it. */
export function TradePopover({
  marker,
  segmentLabel,
  priceNow,
  brlPerUsdNow,
  walletNames,
  onClose,
}: {
  marker: TradeMarker;
  segmentLabel: string;
  priceNow: Record<string, number>;
  brlPerUsdNow: number | undefined;
  walletNames: Record<string, string>;
  onClose: () => void;
}) {
  const { style, className } = useTooltipSurface();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className={`${className} w-72 max-h-72 overflow-y-auto`} style={{ ...style, pointerEvents: 'auto', backdropFilter: 'blur(6px)' }} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 mb-1">
        <span className="font-semibold">{formatDateShort(marker.date)}</span>
        <span className="opacity-60">{segmentLabel}</span>
        <button onClick={onClose} aria-label={tr('common.close')} className="ml-auto opacity-60 hover:opacity-100">
          <X size={14} />
        </button>
      </div>
      {marker.trades.map((t) => (
        <TradeRow
          key={t.id}
          t={t}
          date={marker.date}
          priceNowUSD={priceNow[t.symbol]}
          brlPerUsdNow={brlPerUsdNow}
          walletName={walletNames[t.walletId] ?? 'wallet'}
          brlSegment={marker.segmentId === 'brStocks'}
        />
      ))}
    </div>
  );
}
