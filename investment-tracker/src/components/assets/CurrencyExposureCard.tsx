import { DistributionPieChart } from '../dashboard/DistributionPieChart';
import type { CurrencyExposure } from '../../selectors/portfolioSelectors';
import { formatCurrency, formatPercent, formatQuantity, formatUSD } from '../../utils/formatters';
import { t } from '../../i18n';

// One fixed colour per currency, so BRL is the same colour on every visit
// whatever its rank. Anything unlisted falls back to the chart's palette order.
const CURRENCY_COLORS: Record<string, string> = {
  USD: '#059669',
  BRL: '#f59e0b',
  EUR: '#3b82f6',
  UAH: '#a855f7',
  CHF: '#ef4444',
  USDT: '#14b8a6',
};
const FALLBACK = ['#06b6d4', '#84cc16', '#ec4899', '#f97316'];

function colorFor(currency: string, index: number): string {
  return CURRENCY_COLORS[currency] ?? FALLBACK[index % FALLBACK.length];
}

/** Native amount — `toLocaleString` throws on a non-ISO code like USDT, so those get a plain number. */
function formatNative(quantity: number, currency: string): string {
  try {
    return formatCurrency(quantity, currency);
  } catch {
    return `${formatQuantity(quantity, 2)} ${currency}`;
  }
}

interface Props {
  data: CurrencyExposure[];
}

/** /cash "All" tab: how the cash across every wallet splits by currency. */
export function CurrencyExposureCard({ data }: Props) {
  if (data.length === 0) return null;
  const slices = data.map((d) => ({ id: d.currency, symbol: d.currency, value: d.value }));
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
      <div className="flex items-baseline justify-between mb-2">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('assets.currency.title')}</h2>
        <span className="text-[11px] text-slate-400 dark:text-slate-500">
          {t('assets.currency.subtitle', { count: data.length })}
        </span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-center">
        <DistributionPieChart data={slices} colorOf={(s, i) => colorFor(s.symbol, i)} />
        <ul className="space-y-2">
          {data.map((d, i) => (
            <li key={d.currency} className="rounded-xl px-3 py-2 bg-slate-50 dark:bg-slate-800/40">
              <div className="flex items-center gap-3">
                <span className="w-2.5 h-8 rounded-full shrink-0" style={{ backgroundColor: colorFor(d.currency, i) }} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200">{d.currency}</span>
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{formatNative(d.quantity, d.currency)}</span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-bold text-slate-800 dark:text-slate-100 tabular-nums">{formatUSD(d.value)}</span>
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">{formatPercent(d.share)}</span>
                </span>
              </div>
              <div className="mt-1.5 h-1 rounded-full bg-slate-200/70 dark:bg-slate-700/60 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${d.share * 100}%`, backgroundColor: colorFor(d.currency, i) }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
