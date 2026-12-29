import { useMemo, useState } from 'react';
import type { FuelKind, Vehicle, VehicleExpense, VehicleExpenseType } from '../../types';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { useVehicleStore } from '../../store/vehicleStore';
import { useFinancialStore } from '../../store/financialStore';
import { defaultBudgetTarget, saveVehicleExpense } from '../../store/vehicleBudgetLink';
import { EXPENSE_TYPES, EXPENSE_TYPE_ORDER } from '../../utils/vehicleExpenseTypes';
import { FUEL_KINDS, FUEL_KIND_ORDER, isAutoFuelTitle } from '../../utils/fuelKinds';
import { previewFill, tankCapacity } from '../../selectors/fuelTank';
import { TankPreview } from './TankPreview';
import { getTodayISO } from '../../utils/dateUtils';
import { formatBRL } from '../../utils/formatters';
import { field, label, smallLabel, btnCancel, btnPrimary } from './styles';
import { t } from '../../i18n';

interface Props {
  vehicle: Vehicle;
  /** Every expense of the vehicle: the tank preview needs the fill-ups before this one. */
  expenses: VehicleExpense[];
  /** Editing an existing one. */
  expense?: VehicleExpense;
  /** Prefill for a new one (e.g. type 'combustivel', status 'planned'). */
  initial?: Partial<Pick<VehicleExpense, 'type' | 'status'>>;
  /** Opening a planned expense to mark it done: status 'done', date today. */
  completing?: boolean;
  onClose: () => void;
}

export function VehicleExpenseForm({ vehicle, expenses, expense, initial, completing, onClose }: Props) {
  const categories = useCategoryStore((s) => s.categories);
  const subcategories = useCategoryStore((s) => s.subcategories);
  const entries = useFinancialStore((s) => s.entries);
  const linkedEntry = expense?.linkedEntryId ? entries.find((e) => e.id === expense.linkedEntryId) : undefined;

  const [type, setType] = useState<VehicleExpenseType>(expense?.type ?? initial?.type ?? 'revisao');
  const [title, setTitle] = useState(expense && !(expense.type === 'combustivel' && isAutoFuelTitle(expense.title)) ? expense.title : '');
  const [date, setDate] = useState(completing ? getTodayISO() : (expense?.date ?? getTodayISO()));
  const [amount, setAmount] = useState(expense?.amount ?? 0);
  const [odometer, setOdometer] = useState(expense?.odometer ? String(expense.odometer) : '');
  const [liters, setLiters] = useState(expense?.liters ? String(expense.liters).replace('.', ',') : '');
  const [fullTank, setFullTank] = useState(expense?.fullTank ?? true);
  const [fuelKind, setFuelKind] = useState<FuelKind | undefined>(expense?.fuelKind);
  const [note, setNote] = useState(expense?.note ?? '');
  const [status, setStatus] = useState<'done' | 'planned'>(completing ? 'done' : (expense?.status ?? initial?.status ?? 'done'));
  // Fuel of a vehicle fed by a budget category is budget money: ticked by default there.
  const linksByDefault = (ty?: VehicleExpenseType) => !expense && ty === 'combustivel' && !!vehicle.budgetCategoryId;
  const [link, setLink] = useState(!!linkedEntry || linksByDefault(initial?.type));
  const [linkTouched, setLinkTouched] = useState(false);
  const [target, setTarget] = useState(() =>
    linkedEntry
      ? { categoryId: linkedEntry.categoryId, subcategoryId: linkedEntry.subcategoryId }
      : defaultBudgetTarget(expense?.type ?? initial?.type ?? 'revisao', categories, subcategories, vehicle)
  );
  const [targetTouched, setTargetTouched] = useState(!!linkedEntry);

  const subs = useMemo(() => subcategories.filter((s) => s.categoryId === target?.categoryId), [subcategories, target?.categoryId]);
  const meta = EXPENSE_TYPES[type];
  const isFuel = type === 'combustivel';
  const effectiveTitle = title.trim() || (isFuel && fuelKind ? FUEL_KINDS[fuelKind].label : meta.label);
  const parsedLiters = Number(liters.replace(',', '.'));
  const tankPreview = useMemo(() => {
    if (!isFuel || status !== 'done' || !(parsedLiters > 0) || !date) return null;
    const km = Number(odometer.replace(/\D/g, ''));
    return previewFill(vehicle, expenses, {
      id: expense?.id ?? 'draft', vehicleId: vehicle.id, type: 'combustivel', title: '', status: 'done',
      amount, date, odometer: km > 0 ? km : undefined, liters: parsedLiters, fullTank, fuelKind,
    });
  }, [isFuel, status, parsedLiters, date, odometer, vehicle, expenses, expense?.id, amount, fullTank, fuelKind]);
  const canSave = !!date && (status === 'planned' || amount >= 0) && (!link || status === 'planned' || (!!target && amount > 0));

  function pickType(t: VehicleExpenseType) {
    setType(t);
    if (!targetTouched) setTarget(defaultBudgetTarget(t, categories, subcategories, vehicle));
    if (!expense && !linkTouched) setLink(linksByDefault(t));
  }

  const fromBudget = expense?.source === 'budget';

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const km = Number(odometer.replace(/\D/g, ''));
    if (fromBudget && expense?.linkedEntryId) {
      // Amount/date belong to the lançamento; only Garagem details are stored here.
      const extras = { ...(vehicle.budgetExtras ?? {}) };
      extras[expense.linkedEntryId] = {
        type,
        odometer: km > 0 ? km : undefined,
        liters: isFuel && parsedLiters > 0 ? parsedLiters : undefined,
        fullTank: isFuel ? fullTank : undefined,
        fuelKind: isFuel ? fuelKind : undefined,
      };
      useVehicleStore.getState().updateVehicle(vehicle.id, { budgetExtras: extras });
      onClose();
      return;
    }
    if (!canSave) return;
    saveVehicleExpense(
      {
        vehicleId: vehicle.id,
        date,
        type,
        title: effectiveTitle,
        amount,
        odometer: km > 0 ? km : undefined,
        liters: isFuel && parsedLiters > 0 ? parsedLiters : undefined,
        fullTank: isFuel ? fullTank : undefined,
        fuelKind: isFuel ? fuelKind : undefined,
        note: note.trim() || undefined,
        status,
      },
      { linkToBudget: link, target },
      expense?.id
    );
    onClose();
  }

  const heading = completing ? t('garage.planned.markDone') : expense ? t('garage.form.edit') : status === 'planned' ? t('garage.form.plan') : t('garage.form.new');

  return (
    <Modal title={`${heading} · ${vehicle.name}`} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <span className={label}>{t('garage.form.type')}</span>
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {EXPENSE_TYPE_ORDER.map((ty) => {
              const m = EXPENSE_TYPES[ty];
              const active = ty === type;
              return (
                <button
                  key={ty}
                  type="button"
                  onClick={() => pickType(ty)}
                  className={`flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2 text-[10px] font-medium transition ${
                    active
                      ? 'border-transparent text-white shadow-md'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300 hover:dark:border-slate-600'
                  }`}
                  style={active ? { backgroundColor: m.color } : undefined}
                >
                  <span className="text-lg leading-none">{m.icon}</span>
                  <span className="truncate w-full text-center">{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {fromBudget && (
          <p className="rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:bg-blue-400/10 dark:text-blue-300">
            {t('garage.form.fromBudget', { amount: formatBRL(amount), date: date.split('-').reverse().join('/') })}
          </p>
        )}
        <div className={`flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800 ${fromBudget ? 'hidden' : ''}`}>
          {(['done', 'planned'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                status === s ? 'bg-white text-slate-800 shadow-sm dark:bg-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {s === 'done' ? `✓ ${t('garage.planned.done')}` : `🗓 ${t('budgetA.md.planned')}`}
            </button>
          ))}
        </div>

        {isFuel && (
          <div>
            <span className={label}>{t('garage.form.fuelKind')}</span>
            <div className="flex flex-wrap gap-1.5">
              {FUEL_KIND_ORDER.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={fuelKind === k}
                  onClick={() => setFuelKind(fuelKind === k ? undefined : k)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    fuelKind === k
                      ? 'border-transparent text-white shadow'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300 hover:dark:border-slate-600'
                  }`}
                  style={fuelKind === k ? { backgroundColor: FUEL_KINDS[k].color } : undefined}
                >
                  {FUEL_KINDS[k].label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className={`col-span-2 ${fromBudget ? 'hidden' : ''}`}>
            <label className={label}>{t('garage.form.description')}</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isFuel && fuelKind ? FUEL_KINDS[fuelKind].label : meta.label} className={field} />
          </div>
          <div className={fromBudget ? 'hidden' : ''}>
            <label className={label}>{status === 'planned' ? t('garage.form.dueOn') : t('savings.date')}</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} required />
          </div>
          <div className={fromBudget ? 'hidden' : ''}>
            <label className={label}>{status === 'planned' ? t('garage.form.estimated') : t('caixinha.amountAria')}</label>
            <AmountInput value={amount} onChange={setAmount} className="w-full" />
          </div>
          <div>
            <label className={label}>{t('garage.form.odometer')}</label>
            <input
              inputMode="numeric"
              value={odometer}
              onChange={(e) => setOdometer(e.target.value.replace(/[^\d.]/g, ''))}
              placeholder={t('garage.form.odoPh')}
              className={field}
            />
          </div>
          {isFuel && (
            <div>
              <label className={label}>{t('garage.form.liters')}</label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input inputMode="decimal" value={liters} onChange={(e) => setLiters(e.target.value.replace(/[^\d,.]/g, ''))} placeholder="40,5" className={field} />
                <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={fullTank} onChange={(e) => setFullTank(e.target.checked)} className="rounded border-slate-300 dark:border-slate-600" />
                  {t('garage.form.fullTank')}
                </label>
              </div>
              {parsedLiters > 0 && amount > 0 && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{t('garage.form.perLiter', { price: formatBRL(Math.round(amount / parsedLiters)) })}</p>
              )}
            </div>
          )}
          {tankPreview && (
            <div className="col-span-2">
              <TankPreview fill={tankPreview} capacity={tankCapacity(vehicle)!} />
            </div>
          )}
          <div className={`${isFuel ? 'col-span-2' : ''} ${fromBudget ? 'hidden' : ''}`}>
            <label className={label}>{t('garage.form.note')}</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('garage.form.notePh')} className={field} />
          </div>
        </div>

        {status === 'done' && !fromBudget && (
          <div className="space-y-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
            <label className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={link} onChange={(e) => { setLinkTouched(true); setLink(e.target.checked); }} className="mt-0.5 rounded border-slate-300 dark:border-slate-600" />
              <span>
                <span className="font-medium">{t('garage.form.alsoBudget')}</span>
                <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                  {linkedEntry
                    ? t('garage.form.linked')
                    : t('garage.form.willCreate')}
                </span>
              </span>
            </label>
            {link && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={smallLabel}>{t('garage.form.category')}</label>
                  <select
                    value={target?.categoryId ?? ''}
                    onChange={(e) => {
                      setTargetTouched(true);
                      setTarget(e.target.value ? { categoryId: e.target.value } : null);
                    }}
                    className={field}
                  >
                    <option value="">{t('garage.form.choose')}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.icon} {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={smallLabel}>{t('garage.form.subcategory')}</label>
                  <select
                    value={target?.subcategoryId ?? ''}
                    disabled={!target || subs.length === 0}
                    onChange={(e) => {
                      setTargetTouched(true);
                      setTarget(target ? { categoryId: target.categoryId, subcategoryId: e.target.value || undefined } : null);
                    }}
                    className={`${field} disabled:opacity-40`}
                  >
                    <option value="">—</option>
                    {subs.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                {amount <= 0 && <p className="col-span-2 text-[11px] text-amber-600 dark:text-amber-400">{t('garage.form.needAmount')}</p>}
              </div>
            )}
          </div>
        )}

        <div className="flex gap-3 pt-1">
          <button type="button" onClick={onClose} className={btnCancel}>
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!canSave && !fromBudget} className={btnPrimary}>
            {completing ? t('garage.planned.markDone') : t('common.save')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
