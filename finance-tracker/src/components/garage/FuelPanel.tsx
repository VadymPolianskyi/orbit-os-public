import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { Fuel } from 'lucide-react';
import type { FuelEconomy } from '../../selectors/vehicleSelectors';
import { formatBRL } from '../../utils/formatters';
import { FUEL_KINDS } from '../../utils/fuelKinds';
import { useChartTheme } from '../insights/chartTheme';
import { ChartTooltipCard } from '../insights/ChartTooltipCard';
import { fmtDate, fmtKm } from './format';
import { t } from '../../i18n';

const num = (n: number, d = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

const fmtKmL = (n: number) => `${num(n)} km/L`; // i18n-ignore (unit)

export function FuelPanel({ fuel, onAdd }: { fuel: FuelEconomy; onAdd: () => void }) {
  const ct = useChartTheme();
  const recent = [...fuel.fillUps].reverse().slice(0, 8);
  const measured = new Map(fuel.segments.map((s) => [s.fillId, s.kmPerL]));
  const rated = fuel.byKind.filter((k) => k.costPerKm !== null);
  const best = rated.length > 1 ? rated.reduce((a, b) => (b.costPerKm! < a.costPerKm! ? b : a)).kind : null;
  const data = fuel.segments.map((s) => ({ ...s, v: Number(s.kmPerL.toFixed(2)) }));

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-start justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <Fuel size={15} /> {t('garage.type.combustivel')}
          </h3>
          <p className="text-xs text-slate-400 dark:text-slate-500">{t('garage.fuel.sub')}</p>
        </div>
        <button onClick={onAdd} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-amber-600 transition hover:bg-amber-50 dark:text-amber-400 hover:dark:bg-amber-400/10">
          {t('garage.fuel.add')}
        </button>
      </div>

      {fuel.fillUps.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400 dark:border-slate-700 dark:text-slate-500">
          <p className="mb-1 text-2xl">⛽</p>
          {t('garage.fuel.empty')}
        </div>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 text-center">
            <Stat label={t('garage.fuel.average')} value={fuel.average ? fmtKmL(fuel.average) : '—'} />
            <Stat label={t('garage.fuel.avgPrice')} value={fuel.pricePerLiter ? `${formatBRL(Math.round(fuel.pricePerLiter))}/L` : '—'} />
            <Stat label={t('garage.fuel.costPerKm')} value={fuel.costPerKm ? `${formatBRL(Math.round(fuel.costPerKm))}/km` : '—'} />
            <Stat label={t('garage.fuel.fillUps')} value={String(fuel.fillUps.length)} />
          </div>
          {data.length >= 2 && (
            <div className="mb-3 h-20">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="fuelFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="1" stopColor="#f59e0b" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <YAxis hide domain={['dataMin - 1', 'dataMax + 1']} />
                  <Tooltip
                    cursor={{ stroke: ct.axis }}
                    content={({ active, payload }) => {
                      const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                      if (!active || !p) return null;
                      return (
                        <ChartTooltipCard
                          title={fmtDate(p.date)}
                          rows={[
                            { label: t('garage.fuel.consumption'), value: fmtKmL(p.kmPerL), emphasis: true },
                            { label: t('garage.fuel.distance'), value: fmtKm(p.distance) },
                            { label: t('garage.fuel.liters'), value: `${num(p.liters)} L` },
                          ]}
                        />
                      );
                    }}
                  />
                  <Area type="monotone" dataKey="v" stroke="#f59e0b" strokeWidth={2} fill="url(#fuelFill)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
          {fuel.byKind.length > 0 && (
            <div className="mb-3">
              <h4 className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{t('garage.fuel.compare')}</h4>
              <div className="overflow-x-auto">
                <table className="w-full whitespace-nowrap text-xs tabular-nums">
                  <thead className="text-left text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    <tr>
                      <th className="py-1 pr-3 font-medium">{t('garage.fuel.kind')}</th>
                      <th className="hidden sm:table-cell py-1 pr-3 text-right font-medium">{t('garage.fuel.avgPrice')}</th>
                      <th className="py-1 pr-3 text-right font-medium">{t('garage.fuel.consumption')}</th>
                      <th className="py-1 text-right font-medium">{t('garage.fuel.costPerKm')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700 dark:divide-slate-800 dark:text-slate-200">
                    {fuel.byKind.map((k) => (
                      <tr key={k.kind}>
                        <td className="whitespace-normal py-1.5 pr-3 sm:whitespace-nowrap">
                          <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: FUEL_KINDS[k.kind].color }} />
                          {FUEL_KINDS[k.kind].label}
                          <span className="text-slate-400 dark:text-slate-500"> · {k.fillUps}×</span>
                        </td>
                        <td className="hidden sm:table-cell py-1.5 pr-3 text-right">{k.pricePerLiter ? `${formatBRL(Math.round(k.pricePerLiter))}/L` : '—'}</td>
                        <td className="py-1.5 pr-3 text-right" title={k.distance ? t('garage.fuel.measuredOver', { km: fmtKm(k.distance) }) : undefined}>
                          {k.kmPerL ? fmtKmL(k.kmPerL) : '—'}
                        </td>
                        <td className={`py-1.5 text-right ${best === k.kind ? 'font-semibold text-emerald-600 dark:text-emerald-400' : ''}`} title={best === k.kind ? t('garage.fuel.best') : undefined}>
                          {k.costPerKm ? `${formatBRL(Math.round(k.costPerKm))}/km` : '—'}
                          {best === k.kind ? ' ✓' : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">{t('garage.fuel.compareHint')}</p>
            </div>
          )}
          <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {recent.map((f) => {
              const kmPerL = measured.get(f.id);
              return (
                <li key={f.id} className="flex items-center justify-between gap-3 py-1.5 text-slate-600 dark:text-slate-300">
                  <div className="min-w-0">
                    <p>
                      {fmtDate(f.date, { day: '2-digit', month: 'short' })}
                      {f.fuelKind && <span className="font-medium" style={{ color: FUEL_KINDS[f.fuelKind].color }}> · {FUEL_KINDS[f.fuelKind].label}</span>}
                    </p>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      {[
                        f.odometer ? fmtKm(f.odometer) : null,
                        f.liters ? `${num(f.liters)} L${f.fullTank ? ` (${t('garage.fuel.full')})` : ''}` : null,
                        f.liters && f.amount ? `${formatBRL(Math.round(f.amount / f.liters))}/L` : null,
                      ].filter(Boolean).join(' · ') || '—'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <p className="font-medium">{formatBRL(f.amount)}</p>
                    {kmPerL && <p className={`text-[11px] ${fuel.average && kmPerL >= fuel.average ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>{fmtKmL(kmPerL)}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-amber-50/60 px-2 py-2 dark:bg-amber-400/5">
      <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">{label}</p>
      <p className="text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">{value}</p>
    </div>
  );
}
