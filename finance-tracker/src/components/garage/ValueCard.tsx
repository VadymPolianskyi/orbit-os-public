import { BadgeDollarSign, TrendingDown, TrendingUp } from 'lucide-react';
import type { Vehicle } from '../../types';
import { formatBRL } from '../../utils/formatters';
import { useFipe } from '../../hooks/useFipe';
import { t } from '../../i18n';

interface Props {
  vehicle: Vehicle;
  totalSpent: number;
}

/**
 * What the vehicle is worth and what it costs to own: FIPE (live), the price
 * paid and depreciation (IPVA lives in the IPVA tab). For a sold vehicle: what it sold for and the real net cost.
 */
export function ValueCard({ vehicle, totalSpent }: Props) {
  const { quote, failed } = useFipe(vehicle);
  const paid = vehicle.purchasePrice;
  const fipe = quote?.value;
  const depreciation = paid && fipe ? fipe - paid : null;

  const sale = vehicle.sold ? vehicle.salePrice : undefined;
  const netCost = sale !== undefined && paid ? paid - sale + totalSpent : null;

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        <BadgeDollarSign size={15} /> {t('garage.value.title')}
      </h3>
      <p className="mb-4 text-xs text-slate-400 dark:text-slate-500">
        {quote ? t('garage.value.table', { code: quote.code, ref: quote.reference }) : failed ? t('garage.value.failed') : vehicle.fipe ? t('garage.value.loading') : t('garage.value.noCode')}
      </p>

      <div className="grid grid-cols-2 gap-3">
        {!vehicle.sold && (
          <Box label={t('garage.value.fipeToday')} value={fipe ? formatBRL(fipe) : '—'} accent="from-emerald-50 to-teal-50 dark:from-emerald-400/10 dark:to-teal-400/5" />
        )}
        <Box label={t('garage.value.paid')} value={paid ? formatBRL(paid) : '—'} accent="from-slate-50 to-slate-100 dark:from-slate-800/60 dark:to-slate-800/30" />
        {sale !== undefined && <Box label={t('garage.value.soldFor')} value={formatBRL(sale)} accent="from-emerald-50 to-teal-50 dark:from-emerald-400/10 dark:to-teal-400/5" />}
        {netCost !== null && <Box label={t('garage.value.netCost')} value={formatBRL(netCost)} accent="from-rose-50 to-orange-50 dark:from-rose-400/10 dark:to-orange-400/5" hint={t('garage.value.netHint')} />}
      </div>

      {!vehicle.sold && depreciation !== null && (
        <p className={`mt-3 flex items-center gap-1.5 text-xs ${depreciation < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
          {depreciation < 0 ? <TrendingDown size={14} /> : <TrendingUp size={14} />}
          {t(depreciation < 0 ? 'garage.value.down' : 'garage.value.up', { amount: formatBRL(Math.abs(depreciation)), pct: ((depreciation / paid!) * 100).toFixed(1).replace('.', ',') })}
        </p>
      )}
      {sale === undefined && vehicle.sold && <p className="mt-3 text-xs text-slate-400">{t('garage.value.enterSale')}</p>}

    </div>
  );
}

function Box({ label, value, accent, hint }: { label: string; value: string; accent: string; hint?: string }) {
  return (
    <div className={`rounded-xl bg-gradient-to-br px-3 py-2.5 ${accent}`}>
      <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-lg font-bold tabular-nums text-slate-800 dark:text-slate-100">{value}</p>
      {hint && <p className="text-[10px] text-slate-400 dark:text-slate-500">{hint}</p>}
    </div>
  );
}
