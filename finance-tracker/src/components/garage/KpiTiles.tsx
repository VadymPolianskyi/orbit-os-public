import { Wallet, CalendarClock, Route, Fuel } from 'lucide-react';
import type { CostSummary, FuelEconomy } from '../../selectors/vehicleSelectors';
import { formatBRL } from '../../utils/formatters';
import { useCountUp } from '../../hooks/useCountUp';
import { fmtKm } from './format';
import { t } from '../../i18n';

function Tile({
  icon,
  label,
  value,
  hint,
  accent,
  delay,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  accent: string;
  delay: number;
}) {
  return (
    <div
      className="garage-rise relative overflow-hidden rounded-2xl border border-slate-100 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
      style={{ animationDelay: `${delay}s` }}
    >
      <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-10" style={{ backgroundColor: accent }} />
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg text-white" style={{ backgroundColor: accent }}>
          {icon}
        </span>
        {label}
      </div>
      <p className="text-xl sm:text-2xl font-bold tabular-nums text-slate-800 dark:text-slate-100">{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">{hint}</p>
    </div>
  );
}

export function KpiTiles({ cost, fuel }: { cost: CostSummary; fuel: FuelEconomy }) {
  const total = useCountUp(cost.total);
  const perMonth = useCountUp(cost.perMonth);
  const perKm = useCountUp(cost.perKm ?? 0);
  const kmL = useCountUp(fuel.average ?? 0);
  const years = cost.monthsOwned / 12;

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile
        icon={<Wallet size={14} />}
        label={t('garage.kpi.total')}
        value={formatBRL(Math.round(total))}
        hint={`${t('garage.kpi.over', { span: years >= 1 ? t('garage.kpi.years', { n: years.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) }) : t('garage.kpi.months', { n: Math.round(cost.monthsOwned) }) })} · ${t('garage.kpi.last12', { amount: formatBRL(cost.last12Months) })}`}
        accent="#2563eb"
        delay={0.05}
      />
      <Tile
        icon={<CalendarClock size={14} />}
        label={t('garage.kpi.perMonth')}
        value={formatBRL(Math.round(perMonth))}
        hint={t('garage.kpi.sincePurchase')}
        accent="#7c3aed"
        delay={0.1}
      />
      <Tile
        icon={<Route size={14} />}
        label={t('garage.kpi.perKm')}
        value={cost.perKm === null ? '—' : formatBRL(Math.round(perKm))}
        hint={cost.kmDriven > 0 ? t('garage.kpi.driven', { km: fmtKm(cost.kmDriven) }) : t('garage.kpi.logKm')}
        accent="#0891b2"
        delay={0.15}
      />
      <Tile
        icon={<Fuel size={14} />}
        label={t('garage.kpi.consumption')}
        value={fuel.average === null ? '—' : `${kmL.toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km/L`}
        hint={
          fuel.average === null
            ? t('garage.kpi.fillToMeasure')
            : fuel.pricePerLiter
              ? t('garage.kpi.perLiter', { amount: formatBRL(Math.round(fuel.pricePerLiter)) })
              : t('garage.kpi.measurements', { count: fuel.segments.length })
        }
        accent="#f59e0b"
        delay={0.2}
      />
    </div>
  );
}
