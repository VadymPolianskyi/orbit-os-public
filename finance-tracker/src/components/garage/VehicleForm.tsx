import { useState } from 'react';
import type { Vehicle } from '../../types';
import { Modal } from '../shared/Modal';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useVehicleStore } from '../../store/vehicleStore';
import { useCategoryStore } from '../../store/categoryStore';
import { AmountInput } from '../shared/AmountInput';
import { catalogFor } from '../../utils/vehicleCatalog';
import { getTodayISO } from '../../utils/dateUtils';
import { field, label, btnCancel, btnPrimary } from './styles';
import { t } from '../../i18n';

const COLORS = [
  // i18n-ignore (colour names are stored as the vehicle's colorName)
  { name: 'Azul Cósmico', hex: '#1e3a8a' },
  { name: 'Branco', hex: '#e2e8f0' },
  { name: 'Prata', hex: '#94a3b8' },
  { name: 'Cinza', hex: '#475569' },
  { name: 'Preto', hex: '#111827' },
  { name: 'Vermelho', hex: '#b91c1c' },
];

interface Props {
  vehicle?: Vehicle;
  onClose: () => void;
  onDeleted?: () => void;
  onCreated?: (id: string) => void;
}

export function VehicleForm({ vehicle, onClose, onDeleted, onCreated }: Props) {
  const { addVehicle, updateVehicle, deleteVehicle } = useVehicleStore.getState();
  const [kind, setKind] = useState<Vehicle['kind']>(vehicle?.kind ?? 'car');
  const [name, setName] = useState(vehicle?.name ?? '');
  const [make, setMake] = useState(vehicle?.make ?? '');
  const [model, setModel] = useState(vehicle?.model ?? '');
  const [year, setYear] = useState(String(vehicle?.year ?? new Date().getFullYear()));
  const [color, setColor] = useState(vehicle?.color ?? COLORS[0].hex);
  const [colorName, setColorName] = useState(vehicle?.colorName ?? COLORS[0].name);
  const [plate, setPlate] = useState(vehicle?.plate ?? '');
  const [purchaseDate, setPurchaseDate] = useState(vehicle?.purchaseDate ?? getTodayISO());
  const [purchaseOdometer, setPurchaseOdometer] = useState(String(vehicle?.purchaseOdometer ?? 0));
  const [everyKm, setEveryKm] = useState(String(vehicle?.revisionEveryKm ?? (kind === 'moto' ? 4000 : 10000)));
  const [everyMonths, setEveryMonths] = useState(String(vehicle?.revisionEveryMonths ?? 12));
  const [tankLiters, setTankLiters] = useState(vehicle?.tankLiters ? String(vehicle.tankLiters).replace('.', ',') : '');
  const [sold, setSold] = useState(!!vehicle?.sold);
  const [soldDate, setSoldDate] = useState(vehicle?.soldDate ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [purchasePrice, setPurchasePrice] = useState(vehicle?.purchasePrice ?? 0);
  const [salePrice, setSalePrice] = useState(vehicle?.salePrice ?? 0);
  const [firstRegistration, setFirstRegistration] = useState(vehicle?.firstRegistration ?? '');
  const [ipvaState, setIpvaState] = useState(vehicle?.ipva?.state ?? '');
  const [ipvaRate, setIpvaRate] = useState(vehicle?.ipva ? String(vehicle.ipva.rate * 100).replace('.', ',') : '');
  const [budgetCategoryId, setBudgetCategoryId] = useState(vehicle?.budgetCategoryId ?? '');
  const [excludedSubs, setExcludedSubs] = useState<string[]>(vehicle?.budgetExcludedSubcategoryIds ?? []);
  const categories = useCategoryStore((s) => s.categories);
  const allSubs = useCategoryStore((s) => s.subcategories);
  const budgetSubs = allSubs.filter((x) => x.categoryId === budgetCategoryId);

  const num = (s: string) => Number(s.replace(/\D/g, '')) || 0;
  const canSave = name.trim() && purchaseDate && num(everyKm) > 0 && num(everyMonths) > 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    const data = {
      kind,
      name: name.trim(),
      make: make.trim(),
      model: model.trim() || name.trim(),
      year: num(year),
      color,
      colorName: colorName.trim() || undefined,
      plate: plate.trim().toUpperCase() || undefined,
      purchaseDate,
      purchaseOdometer: num(purchaseOdometer),
      revisionEveryKm: num(everyKm),
      revisionEveryMonths: num(everyMonths),
      tankLiters: Number(tankLiters.replace(',', '.')) > 0 ? Number(tankLiters.replace(',', '.')) : undefined,
      sold,
      soldDate: sold && soldDate ? soldDate : undefined,
      purchasePrice: purchasePrice || undefined,
      salePrice: sold && salePrice ? salePrice : undefined,
      firstRegistration: firstRegistration || undefined,
      ipva: ipvaState && Number(ipvaRate.replace(',', '.')) > 0 ? { state: ipvaState.toUpperCase(), rate: Number(ipvaRate.replace(',', '.')) / 100 } : undefined,
      budgetCategoryId: budgetCategoryId || undefined,
      budgetExcludedSubcategoryIds: excludedSubs.filter((id) => budgetSubs.some((x) => x.id === id)),
    };
    if (vehicle) updateVehicle(vehicle.id, data);
    else onCreated?.(addVehicle({ ...data, odometerLog: [] }));
    onClose();
  }

  return (
    <Modal title={vehicle ? t('garage.vf.edit', { name: vehicle.name }) : t('garage.vf.new')} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {(['car', 'moto'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                kind === k ? 'bg-white text-slate-800 shadow-sm dark:bg-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {k === 'car' ? `🚙 ${t('garage.vf.car')}` : `🏍️ ${t('garage.moto')}`}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>{t('garage.vf.nickname')}</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="HR-V" className={field} required />
          </div>
          <div>
            <label className={label}>{t('garage.details.plate')}</label>
            <input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="ABC1D23" className={`${field} uppercase`} />
          </div>
          <div>
            <label className={label}>{t('garage.vf.make')}</label>
            <input value={make} onChange={(e) => setMake(e.target.value)} placeholder="Honda" className={field} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={label}>{t('garage.vf.model')}</label>
              <input value={model} onChange={(e) => setModel(e.target.value)} className={field} />
            </div>
            <div>
              <label className={label}>{t('flow.year')}</label>
              <input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} className={field} />
            </div>
          </div>
        </div>

        <div>
          <label className={label}>{t('caixinha.formColor')}</label>
          <div className="flex flex-wrap items-center gap-2">
            {COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.name}
                onClick={() => {
                  setColor(c.hex);
                  setColorName(c.name);
                }}
                className={`h-8 w-8 rounded-full ring-offset-2 transition dark:ring-offset-slate-900 ${color === c.hex ? 'ring-2 ring-blue-500' : 'ring-1 ring-black/10'}`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent" />
            <input value={colorName} onChange={(e) => setColorName(e.target.value)} placeholder={t('garage.vf.colorName')} className={`${field} w-40 flex-none`} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>{t('garage.vf.bought')}</label>
            <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className={field} required />
          </div>
          <div>
            <label className={label}>{t('garage.details.kmAtPurchase')}</label>
            <input inputMode="numeric" value={purchaseOdometer} onChange={(e) => setPurchaseOdometer(e.target.value)} className={field} />
          </div>
          <div>
            <label className={label}>{t('garage.vf.everyKm')}</label>
            <input inputMode="numeric" value={everyKm} onChange={(e) => setEveryKm(e.target.value)} className={field} />
          </div>
          <div>
            <label className={label}>{t('garage.vf.everyMonths')}</label>
            <input inputMode="numeric" value={everyMonths} onChange={(e) => setEveryMonths(e.target.value)} className={field} />
          </div>
          <div>
            <label className={label}>{t('garage.vf.tank')}</label>
            <input
              inputMode="decimal"
              value={tankLiters}
              onChange={(e) => setTankLiters(e.target.value.replace(/[^\d,.]/g, ''))}
              placeholder={String(catalogFor(vehicle?.catalogId)?.tankLiters ?? 50)}
              className={field}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>{t('garage.vf.price')}</label>
            <AmountInput value={purchasePrice} onChange={setPurchasePrice} className="w-full" />
          </div>
          <div>
            <label className={label}>{t('garage.vf.firstReg')}</label>
            <input type="date" value={firstRegistration} onChange={(e) => setFirstRegistration(e.target.value)} className={field} />
          </div>
          <div>
            <label className={label}>{t('garage.vf.ipvaState')}</label>
            <input value={ipvaState} onChange={(e) => setIpvaState(e.target.value)} placeholder="SC" maxLength={2} className={`${field} uppercase`} />
          </div>
          <div>
            <label className={label}>{t('garage.vf.ipvaRate')}</label>
            <input inputMode="decimal" value={ipvaRate} onChange={(e) => setIpvaRate(e.target.value)} placeholder="2" className={field} />
          </div>
        </div>

        <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <label className={label}>{t('garage.vf.budgetCat')}</label>
          <select value={budgetCategoryId} onChange={(e) => setBudgetCategoryId(e.target.value)} className={field}>
            <option value="">{t('garage.vf.noCat')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-400 dark:text-slate-500">
            {t('garage.vf.catHint')}
          </p>
          {budgetSubs.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {budgetSubs.map((x) => {
                const on = !excludedSubs.includes(x.id);
                return (
                  <button
                    key={x.id}
                    type="button"
                    onClick={() => setExcludedSubs(on ? [...excludedSubs, x.id] : excludedSubs.filter((id) => id !== x.id))}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                      on ? 'bg-blue-600 text-white' : 'bg-white text-slate-400 line-through ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700'
                    }`}
                  >
                    {x.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
            <input type="checkbox" checked={sold} onChange={(e) => setSold(e.target.checked)} className="rounded border-slate-300 dark:border-slate-600" />
            {t('garage.vf.sold')}
          </label>
          {sold && <input type="date" value={soldDate} onChange={(e) => setSoldDate(e.target.value)} className={`${field} w-44`} />}
          {sold && <AmountInput value={salePrice} onChange={setSalePrice} className="w-36" placeholder={t('garage.vf.soldFor')} />}
        </div>

        <div className="flex gap-3 pt-1">
          {vehicle && (
            <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-xl px-3 text-sm font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 hover:dark:bg-rose-400/10">
              {t('common.delete')}
            </button>
          )}
          <button type="button" onClick={onClose} className={btnCancel}>
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!canSave} className={btnPrimary}>
            {t('common.save')}
          </button>
        </div>
      </form>
      {confirmDelete && vehicle && (
        <ConfirmDialog
          title={t('garage.vf.deleteTitle', { name: vehicle.name })}
          message={t('garage.vf.deleteMsg')}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            deleteVehicle(vehicle.id);
            setConfirmDelete(false);
            onDeleted?.();
            onClose();
          }}
        />
      )}
    </Modal>
  );
}
