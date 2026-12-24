import { useState } from 'react';
import { Trash2, RefreshCw, CheckCircle2 } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { AmountInput } from '../shared/AmountInput';
import { useFinancialStore } from '../../store/financialStore';
import { monthNameFull, formatBRL } from '../../utils/formatters';
import { getTodayISO, getCurrentYearMonth } from '../../utils/dateUtils';
import { useInvestmentSavingsStore } from '../../store/investmentSavingsStore';
import { isUsableRate, usdToBRLCentavos } from '../../utils/usdSalary';
import { formatCurrency } from '../../utils/formatters';
import { postToHub } from '../../utils/orbitHub';
import { salarySyncError } from '../../utils/salarySync';
import type { SalaryReceipt } from '../../types';
import { t } from '../../i18n';
import { locale } from '../../i18n/lang';

interface Props {
  year: number;
  month: number;
  onClose: () => void;
}

export function SalaryModal({ year, month, onClose }: Props) {
  const { getMonthConfig, setMonthConfig, addSalaryReceipt, deleteSalaryReceipt } = useFinancialStore();
  const config = getMonthConfig(year, month);
  const receipts = config?.receipts ?? [];

  const [planned, setPlanned] = useState(config?.plannedSalary ?? 0);
  const usdRate = useInvestmentSavingsStore((s) => s.usdRate);
  const [salaryUSD, setSalaryUSDDraft] = useState(config?.plannedSalaryUSD ?? 0);
  const now = getCurrentYearMonth();
  const notPast = year * 12 + month >= now.year * 12 + now.month;
  // This month was set in dollars: its expected salary is worked out, not typed.
  const followsUSD = salaryUSD > 0 && notPast && isUsableRate(usdRate);
  const plannedFromUSD = followsUSD ? usdToBRLCentavos(salaryUSD, usdRate!.brlPerUsd) : planned;

  const [newAmount, setNewAmount] = useState(0);
  const [newDate, setNewDate] = useState(getTodayISO());
  const [sync, setSync] = useState(false);
  const [usdAmount, setUsdAmount] = useState(0);
  const [rate, setRate] = useState<number | null>(null);
  const [rateLoading, setRateLoading] = useState(false);
  const [rateError, setRateError] = useState(false);
  const [justSynced, setJustSynced] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SalaryReceipt | null>(null);

  async function fetchRate() {
    setRateLoading(true);
    setRateError(false);
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(8_000) });
      const data = await res.json();
      const r = data?.rates?.BRL;
      if (typeof r === 'number' && r > 0) {
        setRate(r);
        if (newAmount > 0) setUsdAmount(Math.round((newAmount / 100 / r) * 100) / 100);
      } else {
        setRateError(true);
      }
    } catch {
      setRateError(true);
    } finally {
      setRateLoading(false);
    }
  }

  // Fetch the rate from the checkbox handler rather than an effect on `sync` —
  // same behavior, without a setState cascade from inside an effect.
  function handleSyncChange(checked: boolean) {
    setSync(checked);
    setSyncError(null);
    if (checked && rate === null && !rateLoading) fetchRate();
  }

  function handleSavePlanned() {
    // A finished month is typed in reais; left as it was, it keeps the dollars behind it.
    if (!notPast && planned === (config?.plannedSalary ?? 0)) return;
    setMonthConfig(year, month, {
      plannedSalary: plannedFromUSD,
      plannedSalaryUSD: notPast && salaryUSD > 0 ? salaryUSD : undefined,
      // Without a rate yet, UsdSalarySync works the reais out when one arrives.
      plannedRate: followsUSD ? usdRate!.brlPerUsd : undefined,
    });
  }

  function handleAddReceipt() {
    if (newAmount <= 0) return;
    // Never save a receipt as synced (or post it) without a real USD amount.
    const error = salarySyncError(sync, usdAmount);
    if (error) {
      setSyncError(error);
      return;
    }
    setSyncError(null);
    const receipt = addSalaryReceipt(year, month, {
      date: newDate,
      amountBRL: newAmount,
      amountUSD: sync ? usdAmount : undefined,
      rate: sync ? rate ?? undefined : undefined,
      syncedToInvestment: sync,
    });

    if (sync && window.parent !== window) {
      postToHub({
          source: 'finance-tracker',
          type: 'salary-receipt',
          payload: {
            id: receipt.id,
            date: receipt.date,
            amountUSD: receipt.amountUSD,
            rate: receipt.rate,
          },
        });
      setJustSynced(true);
      setTimeout(() => setJustSynced(false), 3000);
    }

    setNewAmount(0);
    setUsdAmount(0);
    setSync(false);
    setRate(null);
    setNewDate(getTodayISO());
  }

  const totalReceived = receipts.reduce((sum, r) => sum + r.amountBRL, 0);

  return (
    <Modal title={t('dash.salaryModalTitle', { month: monthNameFull(month), year })} onClose={onClose} size="sm">
      <div className="space-y-5">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            {t('dash.expectedSalary')}
          </label>
          {followsUSD ? (
            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2">
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">{formatBRL(plannedFromUSD)}</div>
              <div className="text-xs text-slate-400 dark:text-slate-500">
                {t('dash.expectedFromUsd', {
                  usd: formatCurrency(salaryUSD, 'USD'),
                  rate: usdRate!.brlPerUsd.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }),
                  date: new Date(usdRate!.asOf).toLocaleDateString(locale()),
                })}
              </div>
            </div>
          ) : (
            <>
              <AmountInput value={planned} onChange={setPlanned} className="w-full" autoFocus />
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{t('dash.expectedSalaryHint')}</p>
            </>
          )}
        </div>

        {notPast && (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              {t('dash.salaryUsd')}
            </label>
            <AmountInput value={salaryUSD} onChange={setSalaryUSDDraft} currency="USD" placeholder={formatCurrency(0, 'USD')} className="w-full" aria-label={t('dash.salaryUsd')} />
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {salaryUSD > 0 && !isUsableRate(usdRate) ? t('dash.salaryUsdNoRate') : t('dash.salaryUsdHint')}
            </p>
          </div>
        )}

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">{t('dash.receipts')}</label>
            {receipts.length > 0 && (
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {t('dash.total', { amount: formatBRL(totalReceived) })}
              </span>
            )}
          </div>

          {receipts.length > 0 && (
            <div className="space-y-1.5 mb-3 max-h-40 overflow-y-auto">
              {receipts.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/50 rounded-lg px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-700 dark:text-slate-200">{formatBRL(r.amountBRL)}</div>
                    <div className="text-xs text-slate-400 dark:text-slate-500 flex items-center gap-1">
                      {r.date}
                      {r.amountUSD !== undefined && (
                        <span className="text-blue-500 dark:text-blue-400">
                          · {t('dash.usdSynced', { usd: r.amountUSD.toFixed(2) })}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => setPendingDelete(r)}
                    title={t('dash.deleteReceipt')}
                    className="flex-shrink-0 p-1 text-slate-400 dark:text-slate-500 hover:text-red-500 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 rounded transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-3">
            <div className="flex gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('dash.amountReceived')}</label>
                <AmountInput
                  value={newAmount}
                  onChange={(v) => {
                    setNewAmount(v);
                    if (sync && rate) setUsdAmount(Math.round((v / 100 / rate) * 100) / 100);
                  }}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('dash.date')}</label>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                id="sync-investment"
                type="checkbox"
                checked={sync}
                onChange={(e) => handleSyncChange(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 dark:text-blue-400 focus:ring-blue-500"
              />
              <label htmlFor="sync-investment" className="text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                {t('dash.syncInvestments')}
              </label>
            </div>

            {sync && (
              <div className="bg-blue-50 dark:bg-blue-400/10 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {rateLoading
                      ? t('dash.rateLoading')
                      : rate
                      ? t('dash.rate', { rate: rate.toFixed(4) })
                      : rateError
                      ? t('dash.rateError')
                      : ''}
                  </span>
                  <button
                    onClick={fetchRate}
                    disabled={rateLoading}
                    className="text-blue-600 dark:text-blue-400 hover:text-blue-700 hover:dark:text-blue-300 disabled:opacity-50"
                    title={t('dash.refreshRate')}
                  >
                    <RefreshCw size={13} className={rateLoading ? 'animate-spin' : ''} />
                  </button>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">{t('dash.usdAmount')}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={usdAmount || ''}
                    onChange={(e) => { setUsdAmount(parseFloat(e.target.value) || 0); setSyncError(null); }}
                    className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 rounded-lg px-2 py-2 text-sm"
                    placeholder="0.00"
                  />
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                    {t('dash.usdHint')}
                  </p>
                </div>
              </div>
            )}

            <button
              onClick={handleAddReceipt}
              disabled={newAmount <= 0}
              className="w-full bg-blue-600 text-white rounded-lg py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {t('dash.addReceiptBtn')}
            </button>

            {syncError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {syncError}
              </p>
            )}

            {justSynced && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={13} />
                {t('dash.sentToInvestments')}
              </div>
            )}
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            onClick={() => {
              handleSavePlanned();
              onClose();
            }}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 transition-colors"
          >
            {t('dash.saveAndClose')}
          </button>
        </div>
      </div>

      {pendingDelete && (
        <ConfirmDialog
          title={t('dash.deleteReceiptQ')}
          message={
            <>
              <p>
                {t('dash.deleteReceiptMsg', {
                  amount: formatBRL(pendingDelete.amountBRL),
                  date: pendingDelete.date,
                  month: monthNameFull(month),
                  total: formatBRL(receipts.filter((r) => r.id !== pendingDelete.id).reduce((s, r) => s + r.amountBRL, 0)),
                })}
              </p>
              {pendingDelete.amountUSD !== undefined && (
                <p className="mt-2">
                  {t('dash.deleteUsdBefore', { usd: pendingDelete.amountUSD.toFixed(2) })}{' '}
                  <strong>{t('dash.deleteUsdNot')}</strong> {t('dash.deleteUsdAfter')}
                </p>
              )}
            </>
          }
          onConfirm={() => { deleteSalaryReceipt(year, month, pendingDelete.id); setPendingDelete(null); }}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </Modal>
  );
}
