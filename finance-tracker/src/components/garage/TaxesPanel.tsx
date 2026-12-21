import { Landmark } from 'lucide-react';
import type { Vehicle } from '../../types';
import type { TaxYearRow } from '../../selectors/vehicleSections';
import { formatBRL } from '../../utils/formatters';
import { useFipe } from '../../hooks/useFipe';
import { t } from '../../i18n';

interface Props {
  vehicle: Vehicle;
  rows: TaxYearRow[];
  nextYear: number;
  estimate: number | null;
}

/** The IPVA tab's top: next IPVA estimated from FIPE, then every year side by side. */
export function TaxesPanel({ vehicle, rows, nextYear, estimate }: Props) {
  const { quote } = useFipe(vehicle);
  const last = rows.find((r) => r.ipva > 0);
  const delta = estimate && last ? estimate - last.ipva : null;
  const cols = (['ipva', 'licenciamento', 'seguro', 'multa'] as const).filter((k) => k === 'ipva' || rows.some((r) => r[k] > 0));
  const label = { ipva: t('garage.type.ipva'), licenciamento: t('garage.type.licenciamento'), seguro: t('garage.type.seguro'), multa: t('garage.taxes.fines') };

  return (
    <div className="grid gap-5 lg:grid-cols-5">
      {!vehicle.sold && vehicle.ipva && (
        <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 p-5 dark:border-amber-400/20 dark:from-amber-400/10 dark:to-orange-400/5 lg:col-span-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100"><Landmark size={15} /> {t('garage.taxes.expected', { year: nextYear })}</p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-amber-700 dark:text-amber-400">{estimate ? formatBRL(estimate) : '—'}</p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            {estimate ? `${t('garage.taxes.quotas', { amount: formatBRL(Math.round(estimate / 3)) })} · ` : ''}
            {t('garage.taxes.rate', { state: vehicle.ipva.state, pct: (vehicle.ipva.rate * 100).toLocaleString('pt-BR'), fipe: quote ? formatBRL(quote.value) : '' })}
          </p>
          {delta !== null && last && (
            <p className={`mt-2 text-xs font-medium ${delta <= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {delta <= 0 ? '↓' : '↑'} {t('garage.taxes.vsLast', { amount: formatBRL(Math.abs(delta)), year: last.year, last: formatBRL(last.ipva) })}
            </p>
          )}
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">{t('garage.taxes.estimateNote', { state: vehicle.ipva.state })}</p>
        </div>
      )}

      <div className={`rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 ${!vehicle.sold && vehicle.ipva ? 'lg:col-span-3' : 'lg:col-span-5'}`}>
        <h3 className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">{t('garage.taxes.byYear')}</h3>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-400">{t('garage.taxes.none')}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                <th className="pb-2 font-medium">{t('flow.year')}</th>
                {cols.map((c) => <th key={c} className="pb-2 text-right font-medium">{label[c]}</th>)}
                <th className="pb-2 text-right font-medium">{t('budgetA.year.total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.year} className="tabular-nums">
                  <td className="py-2 font-semibold text-slate-700 dark:text-slate-200">{r.year}</td>
                  {cols.map((c) => (
                    <td key={c} className="py-2 text-right text-slate-600 dark:text-slate-300">
                      {r[c] ? formatBRL(r[c]) : <span className="text-slate-300 dark:text-slate-600">—</span>}
                      {c === 'ipva' && r.ipvaPayments > 1 && <span className="ml-1 text-[10px] text-slate-400">{r.ipvaPayments}×</span>}
                    </td>
                  ))}
                  <td className="py-2 text-right font-semibold text-slate-800 dark:text-slate-100">{formatBRL(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
