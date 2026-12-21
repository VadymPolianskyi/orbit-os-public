import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarClock, RefreshCw } from 'lucide-react';
import { PlanAhead } from '../components/plan/PlanAhead';
import { InfoTip } from '../components/shared/InfoTip';
import { useWalletPlanStore } from '../store/walletPlanStore';
import { formatCurrency, formatUSD } from '../utils/formatters';
import { formatDateShort, getTodayISO } from '../utils/dateUtils';
import { readJSON, writeJSON } from '../utils/localJson';
import { t } from '../i18n';

const CURRENCY_KEY = 'investment-wallet-return-currency';
const SCOPE_KEY = 'investment-plan-scope';

/**
 * `/plan` — project a wallet forward. Its inputs (live value, usual deposit,
 * the wallet's own return) are published by the wallet's return card on its
 * class page (`walletPlanStore`), so a wallet appears here once it has been
 * opened there. See CLAUDE.md § Wallet return & plan.
 */
export function PlanPage() {
  const byScope = useWalletPlanStore((s) => s.byScope);
  const wallets = Object.values(byScope).sort((a, b) => a.label.localeCompare(b.label));
  const [params, setParams] = useSearchParams();
  const today = getTodayISO();

  const requested = params.get('scope') ?? readJSON<string | null>(SCOPE_KEY, null);
  const selected = wallets.find((w) => w.scopeKey === requested) ?? wallets[0];

  const [preferNative, setPreferNative] = useState<boolean>(() => readJSON<string>(CURRENCY_KEY, 'USD') === 'native');
  const native = selected?.nativeCurrency && selected.byCurrency[selected.nativeCurrency] ? selected.nativeCurrency : null;
  const currency = preferNative && native ? native : 'USD';
  const inputs = selected?.byCurrency[currency];
  const fmt = (v: number) => (currency === 'USD' ? formatUSD(v) : formatCurrency(v, currency));

  const pick = (scopeKey: string) => {
    writeJSON(SCOPE_KEY, scopeKey);
    setParams({ scope: scopeKey }, { replace: true });
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-2">
          <CalendarClock size={22} className="text-indigo-500" />
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('plan.title')}</h1>
          <InfoTip>
            {t('plan.info')}
          </InfoTip>
        </div>
        {native && (
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 text-xs">
            {['USD', native].map((c) => (
              <button
                key={c}
                onClick={() => {
                  const isNative = c !== 'USD';
                  setPreferNative(isNative);
                  writeJSON(CURRENCY_KEY, isNative ? 'native' : 'USD');
                }}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  currency === c
                    ? 'bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        )}
      </div>

      {wallets.length === 0 || !selected || !inputs ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-8 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-1">{t('plan.empty')}</p>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {t('plan.emptyHintBefore')}{' '}
            <Link to="/stocks" className="underline decoration-dotted underline-offset-2">{t('layout.nav.stocks')}</Link> {t('plan.emptyHintAfter')}
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            {wallets.map((w) => (
              <button
                key={w.scopeKey}
                onClick={() => pick(w.scopeKey)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                  w.scopeKey === selected.scopeKey
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {w.label}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {t('plan.startingFrom')} <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{fmt(inputs.currentValue)}</span> {t('plan.inWallet', { wallet: selected.label })}
              </span>
              <span className="inline-flex items-center gap-1.5">
                {selected.updatedAt === today ? t('plan.figuresToday') : t('plan.figuresFrom', { date: formatDateShort(selected.updatedAt) })}
                <Link
                  to={selected.sourceHref}
                  className="inline-flex items-center gap-1 underline decoration-dotted underline-offset-2 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <RefreshCw size={11} /> {t('plan.openToRefresh', { wallet: selected.label })}
                </Link>
              </span>
            </div>
            <PlanAhead key={`${selected.scopeKey}|${currency}`} scopeKey={selected.scopeKey} currency={currency} inputs={inputs} today={today} />
          </div>
        </>
      )}
    </div>
  );
}
