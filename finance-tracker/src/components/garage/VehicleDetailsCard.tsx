import { useState } from 'react';
import { ChevronDown, Cog } from 'lucide-react';
import type { Vehicle } from '../../types';
import type { CatalogEntry } from '../../utils/vehicleCatalog';
import { daysBetween } from '../../selectors/vehicleSelectors';
import { fmtDate, fmtKm, fmtSpan } from './format';
import { t } from '../../i18n';

/** Identity + ficha técnica: plate, age, ownership, engine and the full spec sheet. */
export function VehicleDetailsCard({ vehicle, catalog, km, today }: { vehicle: Vehicle; catalog?: CatalogEntry; km: number; today: string }) {
  const [open, setOpen] = useState(false);
  const end = vehicle.sold && vehicle.soldDate ? vehicle.soldDate : today;
  const ageFrom = vehicle.firstRegistration ?? `${vehicle.year}-01-01`;
  const facts: [string, string][] = [
    [t('garage.details.plate'), vehicle.plate ?? '—'],
    [t('garage.details.age'), fmtSpan(daysBetween(ageFrom, today))],
    [vehicle.sold ? t('garage.details.ownedFor') : t('garage.details.ownedSince'), fmtSpan(daysBetween(vehicle.purchaseDate, end))],
    [t('garage.details.bought'), fmtDate(vehicle.purchaseDate, { month: 'short', year: 'numeric' })],
    [t('garage.details.kmAtPurchase'), fmtKm(vehicle.purchaseOdometer)],
    [t('garage.details.drivenByYou'), fmtKm(Math.max(0, km - vehicle.purchaseOdometer))],
  ];

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        <Cog size={15} /> {t('garage.details.title')}
      </h3>
      <p className="mb-4 text-xs text-slate-400 dark:text-slate-500">{catalog?.label ?? [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ')}</p>

      {catalog && (
        <div className="mb-4 grid grid-cols-2 gap-2">
          {catalog.headline.map((h, i) => (
            <div
              key={h.label}
              className="garage-rise rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 px-3 py-2.5 dark:from-blue-400/10 dark:to-indigo-400/5"
              style={{ animationDelay: `${i * 0.06}s` }}
            >
              <p className="text-[10px] font-medium uppercase tracking-wider text-blue-700/70 dark:text-blue-300/70">{h.label}</p>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{h.value}</p>
            </div>
          ))}
        </div>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
        {facts.map(([k, v], i) => (
          <div key={k}>
            <dt className="text-slate-400 dark:text-slate-500">{k}</dt>
            <dd className={`font-semibold text-slate-700 dark:text-slate-200 ${i === 0 ? 'font-mono tracking-widest' : ''}`}>{v}</dd>
          </div>
        ))}
      </dl>

      {catalog && (
        <>
          <button
            onClick={() => setOpen((o) => !o)}
            className="mt-4 flex w-full items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 dark:bg-slate-800/60 dark:text-slate-300 hover:dark:bg-slate-800"
          >
            {t('garage.details.fullSpecs')}
            <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          {open && (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {catalog.specs.map((g) => (
                <div key={g.title}>
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{g.title}</p>
                  <dl className="space-y-1 text-xs">
                    {g.rows.map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-3 border-b border-slate-50 pb-1 dark:border-slate-800">
                        <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                        <dd className="text-right font-medium text-slate-700 dark:text-slate-200">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
              <p className="text-[10px] text-slate-400 dark:text-slate-500 sm:col-span-2">{t('garage.details.catalogNote')}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
