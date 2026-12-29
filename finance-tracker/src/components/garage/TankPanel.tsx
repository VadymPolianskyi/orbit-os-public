import { useMemo, useState, type ReactNode } from 'react';
import { Fuel, Pencil } from 'lucide-react';
import type { Vehicle, VehicleExpense } from '../../types';
import type { FuelEconomy } from '../../selectors/vehicleSelectors';
import { tankCapacity, tankFills, tankHabits, tankNow, type TankFill } from '../../selectors/fuelTank';
import { FUEL_KINDS } from '../../utils/fuelKinds';
import { formatBRL } from '../../utils/formatters';
import { TankGraphic } from './TankGraphic';
import { TANK_ADDED, TANK_BEFORE, fmtLiters, pctOf } from './tankFormat';
import { fmtDate, fmtKm } from './format';
import { t } from '../../i18n';

const NOW = 'now';
const MAX_BARS = 24;

interface Props {
  vehicle: Vehicle;
  expenses: VehicleExpense[];
  fuel: FuelEconomy;
  today: string;
  onAdd: () => void;
  onEdit: (e: VehicleExpense) => void;
  onSetCapacity: () => void;
}

/** The tank at each fill-up (what was left, what went in) and, estimated, today. */
export function TankPanel({ vehicle, expenses, fuel, today, onAdd, onEdit, onSetCapacity }: Props) {
  const capacity = tankCapacity(vehicle);
  const data = useMemo(() => {
    if (!capacity) return null;
    const fills = tankFills(capacity, fuel);
    return { fills, now: tankNow(vehicle, expenses, fills, fuel, today), habits: tankHabits(capacity, fills, fuel) };
  }, [capacity, vehicle, expenses, fuel, today]);
  const [picked, setPicked] = useState<string | null>(null);

  if (fuel.fillUps.length === 0 || (!capacity && vehicle.sold)) return null;
  if (!capacity || !data) {
    return (
      <div className={CARD}>
        <h3 className={TITLE}><Fuel size={15} /> {t('garage.tank.title')}</h3>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('garage.tank.setSizeHint')}</p>
        <button onClick={onSetCapacity} className="mt-3 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
          {t('garage.tank.setSize')}
        </button>
      </div>
    );
  }

  const { fills, now, habits } = data;
  const showNow = picked === NOW && now !== null;
  const fill = fills.find((f) => f.expense.id === picked) ?? fills[fills.length - 1];

  return (
    <div className={CARD}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className={TITLE}><Fuel size={15} /> {t('garage.tank.title')}</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('garage.tank.holds', { liters: capacity.toLocaleString('pt-BR') })}</p>
        </div>
        <button onClick={onAdd} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-amber-700 transition hover:bg-amber-50 dark:text-amber-400 hover:dark:bg-amber-400/10">
          {t('garage.fuel.add')}
        </button>
      </div>

      <div className="grid items-center gap-5 md:grid-cols-2">
        <div className="mx-auto w-full max-w-sm">
          {showNow
            ? <TankGraphic key={NOW} capacity={capacity} before={null} after={now.liters} />
            : <TankGraphic key={fill.expense.id} capacity={capacity} before={fill.before} after={fill.before === null ? null : fill.after} />}
        </div>

        {showNow ? (
          <div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('garage.tank.nowTitle')}</p>
            <p className="my-1 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">≈ {pctOf(now.liters, capacity)}</p>
            <dl className={FACTS}>
              <Fact color={TANK_BEFORE} label={t('garage.tank.left')}>≈ {fmtLiters(now.liters)}</Fact>
              <Fact label={t('garage.tank.drivenNow')}>≈ {fmtKm(now.driven)}</Fact>
              <Fact label={t('garage.tank.range')} sub={now.daysLeft !== null && !now.ranOut ? t('garage.tank.daysLeft', { count: now.daysLeft }) : undefined}>≈ {fmtKm(now.rangeKm)}</Fact>
            </dl>
            <Note warn={now.ranOut}>{now.ranOut ? t('garage.tank.ranOut') : t('garage.tank.nowHint')}</Note>
          </div>
        ) : (
          <FillFacts fill={fill} capacity={capacity} onEdit={() => onEdit(fill.expense)} />
        )}
      </div>

      <div className="mt-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">{t('garage.tank.history')}</h4>
          <div className="flex gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span><Dot color={TANK_BEFORE} />{t('garage.tank.before')}</span>
            <span><Dot color={TANK_ADDED} />{t('garage.tank.added')}</span>
          </div>
        </div>
        {/* Newest first, so the latest ones are in view on a phone. */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {now && (
            <Bar active={showNow} onClick={() => setPicked(NOW)} label={t('garage.tank.now')} capacity={capacity} before={now.liters} after={now.liters} approx />
          )}
          {[...fills].reverse().slice(0, MAX_BARS).map((f) => (
            <Bar
              key={f.expense.id}
              active={!showNow && f === fill}
              onClick={() => setPicked(f.expense.id)}
              label={fmtDate(f.expense.date, { day: '2-digit', month: 'short' })}
              capacity={capacity}
              before={f.before}
              after={f.after}
              approx={f.basis !== 'measured'}
            />
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        <Habit label={t('garage.tank.usual')} value={habits.usualBefore === null ? '—' : `${Math.round(habits.usualBefore * 100)}%`} />
        <Habit label={t('garage.tank.lowest')} value={habits.lowest === null ? '—' : `${Math.round(habits.lowest * 100)}%`} />
        <Habit label={t('garage.tank.fullRange')} value={habits.fullRangeKm === null ? '—' : `≈ ${fmtKm(habits.fullRangeKm)}`} />
        <Habit label={t('garage.tank.fullCost')} value={habits.fullCost === null ? '—' : `≈ ${formatBRL(habits.fullCost)}`} />
      </div>
    </div>
  );
}

function FillFacts({ fill, capacity, onEdit }: { fill: TankFill; capacity: number; onEdit: () => void }) {
  const { expense: e, before, after, added, distance, basis, over } = fill;
  const approx = basis === 'measured' ? '' : '≈ ';
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {fmtDate(e.date)}
          {e.fuelKind && <span className="font-normal text-slate-500 dark:text-slate-400"> · {FUEL_KINDS[e.fuelKind].label}</span>}
        </p>
        <button onClick={onEdit} aria-label={t('garage.form.edit')} title={t('garage.form.edit')} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 hover:dark:bg-slate-800 hover:dark:text-slate-200">
          <Pencil size={14} />
        </button>
      </div>
      <p className="my-1 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
        {before !== null && after !== null ? `${approx}${pctOf(before, capacity)} → ${pctOf(after, capacity)}` : '—'}
      </p>
      <dl className={FACTS}>
        <Fact color={TANK_BEFORE} label={t('garage.tank.before')}>{before === null ? '—' : `${approx}${fmtLiters(before)}`}</Fact>
        <Fact color={TANK_ADDED} label={t('garage.tank.added')} sub={added !== null ? pctOf(added, capacity) : undefined}>
          {added === null ? '—' : `${e.liters ? '' : '≈ '}+${fmtLiters(added)}`}
        </Fact>
        {distance !== null && <Fact label={t('garage.tank.driven')}>{fmtKm(distance)}</Fact>}
        {e.amount > 0 && <Fact label={t('garage.tank.paid')} sub={e.liters ? `${formatBRL(Math.round(e.amount / e.liters))}/L` : undefined}>{formatBRL(e.amount)}</Fact>}
      </dl>
      <Note warn={over > 0}>
        {over > 0 ? t('garage.tank.over', { liters: over.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) }) : t(`garage.tank.basis.${basis}`)}
      </Note>
    </div>
  );
}

const CARD = 'rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900';
const TITLE = 'flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100';
const FACTS = 'divide-y divide-slate-100 text-sm dark:divide-slate-800';

function Dot({ color }: { color: string }) {
  return <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />;
}

function Fact({ label, sub, color, children }: { label: string; sub?: string; color?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-slate-500 dark:text-slate-400">{color && <Dot color={color} />}{label}</dt>
      <dd className="text-right font-semibold tabular-nums text-slate-800 dark:text-slate-100">
        {children}
        {sub && <span className="block text-[11px] font-normal text-slate-500 dark:text-slate-400">{sub}</span>}
      </dd>
    </div>
  );
}

function Note({ warn, children }: { warn: boolean; children: ReactNode }) {
  return <p className={`mt-2 text-[11px] ${warn ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>{warn ? '⚠ ' : ''}{children}</p>;
}

function Habit({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-amber-50/60 px-2 py-2 dark:bg-amber-400/5">
      <p className="text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">{value}</p>
    </div>
  );
}

interface BarProps {
  active: boolean;
  onClick: () => void;
  label: string;
  capacity: number;
  before: number | null;
  after: number | null;
  approx: boolean;
}

function Bar({ active, onClick, label, capacity, before, after, approx }: BarProps) {
  const known = before !== null && after !== null;
  const level = known ? `${approx ? '≈ ' : ''}${pctOf(before, capacity)}${after > before ? ` → ${pctOf(after, capacity)}` : ''}` : t('garage.tank.unknown');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={`${label}: ${level}`}
      title={`${label}: ${level}`}
      className={`flex w-14 shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-2 transition ${active ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
    >
      <span className="flex h-20 w-6 flex-col justify-end gap-0.5 overflow-hidden rounded-md bg-slate-200 dark:bg-slate-700">
        {known ? (
          <>
            {after > before && <span className="block w-full" style={{ height: `${((after - before) / capacity) * 100}%`, backgroundColor: TANK_ADDED }} />}
            <span className="block w-full" style={{ height: `${(before / capacity) * 100}%`, backgroundColor: TANK_BEFORE }} />
          </>
        ) : (
          <span className="m-auto text-xs text-slate-500 dark:text-slate-400">?</span>
        )}
      </span>
      <span className="text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">{known ? pctOf(before, capacity) : '—'}</span>
      <span className="whitespace-nowrap text-[10px] text-slate-500 dark:text-slate-400">{label}</span>
    </button>
  );
}
