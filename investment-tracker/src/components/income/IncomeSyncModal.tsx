import { useState, useEffect } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { useIncomeStore } from '../../store/incomeStore';
import { fetchFxRateToUSD } from '../../utils/fxRates';
import { postToHub, isFromHub } from '../../utils/orbitHub';
import { t } from '../../i18n';

interface FinanceMonth {
  year: number;
  month: number; // 1-based
  salary: number; // BRL centavos
  isActual: boolean;
  // Real USD total from Finance's own synced salary receipts, when available
  // (see SalaryModal's "Sincronizar" checkbox) — takes priority over any
  // estimated rate below since it's an actual historical conversion.
  amountUSD?: number;
}

interface Row {
  month: string; // YYYY-MM
  brl: string;
  rate: string;
  usdManual: string;
  selected: boolean;
  alreadyLogged: boolean;
  existingUSD: number;
}

interface Props {
  onClose: () => void;
}

function makeRows(
  financeData: FinanceMonth[],
  loggedMonths: Set<string>,
  existingByMonth: Map<string, number>
): Row[] {
  // Show all months from 2026-01 up to current month
  const now = new Date();
  const rows: Row[] = [];
  for (let y = 2026; y <= now.getFullYear(); y++) {
    const maxM = y < now.getFullYear() ? 12 : now.getMonth() + 1;
    for (let m = 1; m <= maxM; m++) {
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const fi = financeData.find((f) => f.year === y && f.month === m);
      rows.push({
        month: key,
        brl: fi ? (fi.salary / 100).toFixed(2) : '',
        rate: '',
        usdManual: fi?.amountUSD ? fi.amountUSD.toFixed(2) : '',
        selected: !loggedMonths.has(key),
        alreadyLogged: loggedMonths.has(key),
        existingUSD: existingByMonth.get(key) ?? 0,
      });
    }
  }
  return rows;
}

function computeUSD(row: Row): number {
  if (row.usdManual) return parseFloat(row.usdManual.replace(',', '.')) || 0;
  const brl = parseFloat(row.brl.replace(',', '.')) || 0;
  // row.rate is BRL per 1 USD (≈5.5) — the way the column is labeled and the
  // way people quote the dollar. It used to hold USD per BRL (≈0.18) under an
  // "R$/USD" label, so typing the familiar 5.5 gave a 30× too large result.
  const brlPerUsd = parseFloat(row.rate.replace(',', '.')) || 0;
  return brlPerUsd > 0 ? brl / brlPerUsd : 0;
}

function fmt(n: number) {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
}

export function IncomeSyncModal({ onClose }: Props) {
  const { records, addRecord } = useIncomeStore();
  const [financeData, setFinanceData] = useState<FinanceMonth[]>([]);
  // Standalone there's no hub to answer, so there's nothing to wait for.
  const [loading, setLoading] = useState(() => window.parent !== window);

  const loggedMonths = new Set(records.map((r) => r.month));
  const existingByMonth = new Map(records.map((r) => [r.month, r.amountUSD]));

  const [rows, setRows] = useState<Row[]>(() =>
    makeRows([], loggedMonths, existingByMonth)
  );

  // Request Finance income data via Hub bridge
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (!isFromHub(e)) return;
      if (e.data?.source === 'finance-tracker' && e.data?.type === 'income-history') {
        const data: FinanceMonth[] = e.data.payload ?? [];
        setFinanceData(data);
        setLoading(false);
        setRows((prev) =>
          prev.map((row) => {
            const [y, m] = row.month.split('-').map(Number);
            const fi = data.find((f) => f.year === y && f.month === m);
            if (!fi) return row;
            return {
              ...row,
              brl: (fi.salary / 100).toFixed(2),
              // A real synced USD total from Finance beats any estimated rate.
              usdManual: fi.amountUSD ? fi.amountUSD.toFixed(2) : row.usdManual,
            };
          })
        );
      }
    }
    window.addEventListener('message', onMessage);

    if (window.parent === window) return () => window.removeEventListener('message', onMessage);

    postToHub({ source: 'orbit-investment', type: 'request-income-data' });
    // Stop waiting if Finance never answers (e.g. its iframe isn't loaded).
    const t = setTimeout(() => setLoading(false), 2000);
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(t);
    };
  }, []);

  // For any month without a real synced USD total, look up that month's
  // actual BRL→USD rate (as of the 1st) instead of guessing a fixed number —
  // this used to be a hardcoded '0.1750' regardless of which month it was.
  useEffect(() => {
    let cancelled = false;
    async function loadRates() {
      const needsRate = rows.filter((r) => !r.usdManual && !r.rate);
      if (needsRate.length === 0) return;
      const results = await Promise.all(
        needsRate.map(async (r) => {
          try {
            return [r.month, await fetchFxRateToUSD('BRL', `${r.month}-01`)] as const;
          } catch {
            return [r.month, null] as const;
          }
        })
      );
      if (cancelled) return;
      setRows((prev) =>
        prev.map((row) => {
          if (row.usdManual || row.rate) return row;
          const found = results.find(([m]) => m === row.month);
          // fetchFxRateToUSD gives USD per 1 BRL — invert it for the BRL-per-USD column.
          return found && found[1] ? { ...row, rate: (1 / found[1]).toFixed(4) } : row;
        })
      );
    }
    loadRates();
    return () => {
      cancelled = true;
    };
    // Deliberately keyed on financeData only: this effect writes `rows`, so
    // depending on `rows` would re-run it after every rate it fills in (and on
    // every keystroke in the table). It only needs to run on mount and when
    // Finance's data arrives and changes which months still lack a rate.
  }, [financeData]); // eslint-disable-line react-hooks/exhaustive-deps

  function update(idx: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function handleApply() {
    for (const row of rows) {
      if (!row.selected || row.alreadyLogged) continue;
      const usd = computeUSD(row);
      if (usd > 0) {
        addRecord({ month: row.month, amountUSD: Math.round(usd * 100) / 100, note: row.brl ? 'Synced from Finance' : undefined /* i18n-ignore -- stored note */ });
      }
    }
    onClose();
  }

  const selectedCount = rows.filter((r) => r.selected && !r.alreadyLogged && computeUSD(r) > 0).length;

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 pt-8 px-4 pb-8 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl w-full max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{t('income.sync')}</h2>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {loading ? (
                <span className="flex items-center gap-1"><RefreshCw size={11} className="animate-spin" /> {t('income.syncLoading')}</span>
              ) : financeData.length > 0 ? (
                t('income.syncLoaded', { count: financeData.length })
              ) : (
                t('income.syncUnavailable')
              )}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
            <X size={16} />
          </button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800">
                <th className="text-left px-4 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500 w-8">
                  <input
                    type="checkbox"
                    checked={rows.filter((r) => !r.alreadyLogged).every((r) => r.selected)}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((r) => (r.alreadyLogged ? r : { ...r, selected: e.target.checked }))
                      )
                    }
                    className="rounded"
                  />
                </th>
                <th className="text-left px-3 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.month')}</th>
                <th className="text-right px-3 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.financeBrl')}</th>
                <th className="text-right px-3 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.rateBrlUsd')}</th>
                <th className="text-right px-3 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.usdAuto')}</th>
                <th className="text-right px-3 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.override')}</th>
                <th className="text-right px-3 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.final')}</th>
                <th className="text-right px-3 py-2.5 text-xs font-medium text-slate-400 dark:text-slate-500">{t('income.col.status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => {
                const usd = computeUSD(row);
                return (
                  <tr
                    key={row.month}
                    className={`border-b border-slate-50 dark:border-slate-800/60 last:border-0 ${
                      row.alreadyLogged ? 'opacity-50' : ''
                    }`}
                  >
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        disabled={row.alreadyLogged}
                        onChange={(e) => update(idx, { selected: e.target.checked })}
                        className="rounded"
                      />
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-700 dark:text-slate-200">{row.month}</td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="text"
                        value={row.brl}
                        disabled={row.alreadyLogged}
                        onChange={(e) => update(idx, { brl: e.target.value })}
                        placeholder="—"
                        className="w-24 text-right bg-transparent border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs outline-none focus:border-emerald-500 disabled:opacity-50"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="text"
                        value={row.rate}
                        disabled={row.alreadyLogged}
                        onChange={(e) => update(idx, { rate: e.target.value })}
                        placeholder={row.usdManual ? '—' : '…'}
                        className="w-20 text-right bg-transparent border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs outline-none focus:border-emerald-500 disabled:opacity-50"
                      />
                    </td>
                    <td className="px-3 py-2 text-right text-xs text-slate-500 dark:text-slate-400">
                      {row.brl && !row.usdManual ? fmt(usd) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="text"
                        value={row.usdManual}
                        disabled={row.alreadyLogged}
                        onChange={(e) => update(idx, { usdManual: e.target.value })}
                        placeholder={t('income.optional')}
                        className="w-24 text-right bg-transparent border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs outline-none focus:border-emerald-500 disabled:opacity-50"
                      />
                    </td>
                    <td className="px-3 py-2 text-right text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {usd > 0 ? fmt(usd) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {row.alreadyLogged ? (
                        <span className="text-xs text-emerald-600 dark:text-emerald-400">{t('income.logged', { amount: fmt(row.existingUSD) })}</span>
                      ) : usd > 0 ? (
                        <span className="text-xs text-slate-400 dark:text-slate-500">{t('income.ready')}</span>
                      ) : (
                        <span className="text-xs text-amber-500">{t('income.enterAmount')}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-4 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs text-slate-400 dark:text-slate-500">
            {selectedCount > 0 ? t('income.willAdd', { count: selectedCount }) : t('income.selectMonths')}
          </span>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={handleApply}
              disabled={selectedCount === 0}
              className="px-4 py-1.5 text-sm font-medium bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-40 transition-colors"
            >
              {t('income.addMonths', { count: selectedCount })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
