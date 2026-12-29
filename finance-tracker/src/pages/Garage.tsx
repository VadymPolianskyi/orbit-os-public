import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, CarFront, Fuel } from 'lucide-react';
import type { Vehicle, VehicleExpense, VehicleExpenseType } from '../types';
import { useVehicleStore } from '../store/vehicleStore';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { allVehicleExpenses } from '../selectors/vehicleBudgetFeed';
import { catalogFor } from '../utils/vehicleCatalog';
import { VehicleDetailsCard } from '../components/garage/VehicleDetailsCard';
import { ValueCard } from '../components/garage/ValueCard';
import { MaintenanceGuide } from '../components/garage/MaintenanceGuide';
import { deleteVehicleExpense } from '../store/vehicleBudgetLink';
import {
  costSummary,
  currentOdometer,
  fuelEconomy,
  kmByYear,
  nextRevision,
  odometerPoints,
} from '../selectors/vehicleSelectors';
import { getTodayISO } from '../utils/dateUtils';
import { formatBRL } from '../utils/formatters';
import { VehicleHero } from '../components/garage/VehicleHero';
import { KpiTiles } from '../components/garage/KpiTiles';
import { NextRevisionCard } from '../components/garage/NextRevisionCard';
import { PlannedList } from '../components/garage/PlannedList';
import { ExpenseTimeline } from '../components/garage/ExpenseTimeline';
import { CostByYearChart } from '../components/garage/CostCharts';
import { GarageTabs } from '../components/garage/GarageTabs';
import { isGarageTab, type GarageTab } from '../components/garage/tabDefs';
import { AgendaCard } from '../components/garage/AgendaCard';
import { SectionCards } from '../components/garage/SectionCards';
import { SectionStats } from '../components/garage/SectionStats';
import { TaxesPanel } from '../components/garage/TaxesPanel';
import { useIpvaEstimate } from '../components/garage/useIpvaEstimate';
import { SECTIONS, agenda, nextIpvaYear, sectionSummary, taxYears, type SectionSummary } from '../selectors/vehicleSections';
import { TankPanel } from '../components/garage/TankPanel';
import { FuelPanel } from '../components/garage/FuelPanel';
import { VehicleExpenseForm } from '../components/garage/VehicleExpenseForm';
import { VehicleForm } from '../components/garage/VehicleForm';
import { OdometerModal } from '../components/garage/OdometerModal';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { EmptyState } from '../components/shared/EmptyState';
import { FloatingActions } from '../components/shared/FloatingActions';
import { fmtDate } from '../components/garage/format';
import { t } from '../i18n';

type ExpenseModal =
  | { mode: 'new'; initial?: Partial<Pick<VehicleExpense, 'type' | 'status'>> }
  | { mode: 'edit'; expense: VehicleExpense }
  | { mode: 'complete'; expense: VehicleExpense };

/**
 * Garagem: what each vehicle really costs, kept apart from the budget (see
 * § Garagem in CLAUDE.md). The selected vehicle lives in `?v=` so the hub's
 * route memory brings you back to the same one.
 */
export function Garage() {
  const vehicles = useVehicleStore((s) => s.vehicles);
  const ownExpenses = useVehicleStore((s) => s.expenses);
  const entries = useFinancialStore((s) => s.entries);
  const subcategories = useCategoryStore((s) => s.subcategories);
  // Garagem-own records + the connected budget category, read live (never copied).
  const expenses = useMemo(() => allVehicleExpenses(vehicles, ownExpenses, entries, subcategories), [vehicles, ownExpenses, entries, subcategories]);
  const [params, setParams] = useSearchParams();
  const today = getTodayISO();

  // Vehicles in use first, sold ones after.
  const ordered = useMemo(() => [...vehicles].sort((a, b) => Number(!!a.sold) - Number(!!b.sold)), [vehicles]);
  const vehicle = ordered.find((v) => v.id === params.get('v')) ?? ordered[0];

  const [expenseModal, setExpenseModal] = useState<ExpenseModal | null>(null);
  const [vehicleModal, setVehicleModal] = useState<'new' | 'edit' | null>(null);
  const [odometerOpen, setOdometerOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<VehicleExpense | null>(null);
  const catalog = catalogFor(vehicle?.catalogId);

  const data = useMemo(() => {
    if (!vehicle) return null;
    const own = expenses.filter((e) => e.vehicleId === vehicle.id);
    const points = odometerPoints(vehicle, expenses);
    return {
      own,
      km: currentOdometer(vehicle, expenses),
      rev: nextRevision(vehicle, expenses, today),
      cost: costSummary(vehicle, expenses, today),
      fuel: fuelEconomy(vehicle.id, expenses),
      kmYears: kmByYear(points),
      sections: SECTIONS.map((sec) => sectionSummary(sec, own, today)),
      taxRows: taxYears(own),
      ipvaYear: nextIpvaYear(own, today),
    };
  }, [vehicle, expenses, today]);
  const ipvaEstimate = useIpvaEstimate(vehicle ?? ({} as Vehicle));
  const agendaItems = useMemo(
    () => (vehicle && data ? agenda(vehicle, data.own, today, ipvaEstimate) : []),
    [vehicle, data, today, ipvaEstimate]
  );

  const rawTab = params.get('tab');
  const tab: GarageTab = isGarageTab(rawTab) ? rawTab : 'overview';
  const section = data && tab !== 'overview' && tab !== 'specs' ? data.sections.find((x) => x.section.id === tab) ?? null : null;
  const year = Number(today.slice(0, 4));
  const badges = Object.fromEntries((data?.sections ?? []).map((x) => [x.section.id, x.planned.length])) as Partial<Record<GarageTab, number>>;

  const selectTab = (t: GarageTab) => setParams((p) => {
    if (t === 'overview') p.delete('tab');
    else p.set('tab', t);
    return p;
  });
  const newExpense = (type?: VehicleExpenseType, status?: VehicleExpense['status']) =>
    setExpenseModal({ mode: 'new', initial: { type: type ?? section?.section.types[0], ...(status ? { status } : {}) } });
  const planned = (s: SectionSummary, title: string, emptyText: string) => (
    <PlannedList
      title={title}
      emptyText={emptyText}
      items={s.planned}
      onAdd={() => newExpense(s.section.types[0], 'planned')}
      onEdit={(e) => setExpenseModal({ mode: 'edit', expense: e })}
      onDone={(e) => setExpenseModal({ mode: 'complete', expense: e })}
    />
  );
  const timeline = (s: SectionSummary, title: string) => (
    <ExpenseTimeline
      title={title}
      emptyText={t('garage.page.emptyIn', { section: s.section.label.toLowerCase() })}
      expenses={s.done}
      onEdit={(e) => setExpenseModal({ mode: 'edit', expense: e })}
      onDelete={setPendingDelete}
    />
  );

  const select = (id: string) => setParams((p) => {
    p.set('v', id);
    return p;
  }, { replace: true });

  const header = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('layout.nav.garage')}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('garage.page.subtitle')}</p>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={() => setVehicleModal('new')}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-white dark:border-slate-700 dark:text-slate-200 hover:dark:bg-slate-800"
        >
          {t('garage.page.addVehicle')}
        </button>
        {vehicle && (
          <button
            onClick={() => newExpense()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            <Plus size={16} /> {t('garage.form.new')}
          </button>
        )}
      </div>
    </div>
  );

  if (!vehicle || !data) {
    return (
      <div>
        {header}
        <EmptyState
          icon="🚙"
          title={t('garage.page.emptyTitle')}
          description={t('garage.page.emptyDesc')}
          action={
            <button onClick={() => setVehicleModal('new')} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
              {t('garage.page.register')}
            </button>
          }
        />
        {vehicleModal && <VehicleForm onClose={() => setVehicleModal(null)} onCreated={select} />}
      </div>
    );
  }

  return (
    <div>
      {header}

      {/* vehicle switcher */}
      {ordered.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {ordered.map((v) => {
            const active = v.id === vehicle.id;
            return (
              <button
                key={v.id}
                onClick={() => select(v.id)}
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white shadow dark:bg-white dark:text-slate-900'
                    : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                } ${v.sold && !active ? 'opacity-60' : ''}`}
              >
                <span className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10" style={{ backgroundColor: v.color }} />
                {v.kind === 'moto' ? '🏍️' : '🚙'} {v.name}
                {v.sold && <span className="text-[10px] uppercase tracking-wider opacity-70">{t('garage.page.soldTag')}</span>}
              </button>
            );
          })}
        </div>
      )}

      <GarageTabs tab={tab} onChange={selectTab} badges={badges} />

      <div key={`${vehicle.id}-${tab}`} className="mt-5 space-y-5">
        {tab === 'overview' && (
          <>
            <VehicleHero vehicle={vehicle} km={data.km} onUpdateKm={() => setOdometerOpen(true)} onEdit={() => setVehicleModal('edit')} />
            {vehicle.sold && (
              <p className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                {vehicle.soldDate ? t('garage.page.soldOn', { date: fmtDate(vehicle.soldDate) }) : t('garage.hero.sold')}. {t('garage.page.soldNote')}{' '}
                <strong>{formatBRL(data.cost.total)}</strong> {t('garage.page.whileYours')}
              </p>
            )}
            <KpiTiles cost={data.cost} fuel={data.fuel} />
            <div className="grid gap-5 lg:grid-cols-3">
              {!vehicle.sold && (
                <div className="lg:col-span-1">
                  <AgendaCard rev={data.rev} items={agendaItems} today={today} onOpen={selectTab} />
                </div>
              )}
              <div className={vehicle.sold ? 'lg:col-span-3' : 'lg:col-span-2'}>
                <SectionCards sections={data.sections.filter((x) => x.count || x.planned.length)} grandTotal={data.cost.total} onOpen={selectTab} />
              </div>
            </div>
            <CostByYearChart cost={data.cost} kmYears={data.kmYears} />
          </>
        )}

        {section && (
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800 dark:text-slate-100"><span>{section.section.icon}</span>{section.section.label}</h2>
              <p className="text-xs text-slate-400 dark:text-slate-500">{section.section.hint} · {vehicle.name}</p>
            </div>
          </div>
        )}

        {tab === 'maintenance' && section && (
          <>
            <div className="grid gap-5 lg:grid-cols-2">
              {data.rev ? (
                <NextRevisionCard rev={data.rev} everyKm={vehicle.revisionEveryKm} everyMonths={vehicle.revisionEveryMonths} today={today} />
              ) : <SectionStats s={section} year={year} />}
              {!vehicle.sold ? planned(section, t('garage.page.plannedServices'), t('garage.page.plannedServicesHint')) : null}
            </div>
            {data.rev && <SectionStats s={section} year={year} />}
            {catalog && data.rev && (
              <MaintenanceGuide catalog={catalog} km={Math.max(data.km, data.rev.estimatedKm ?? 0)} nextDueKm={data.rev.dueKm} />
            )}
            {timeline(section, t('garage.page.maintHistory'))}
          </>
        )}

        {tab === 'fuel' && section && (
          <>
            <TankPanel
              vehicle={vehicle}
              expenses={data.own}
              fuel={data.fuel}
              today={today}
              onAdd={() => newExpense('combustivel')}
              onEdit={(e) => setExpenseModal({ mode: 'edit', expense: e })}
              onSetCapacity={() => setVehicleModal('edit')}
            />
            <SectionStats s={section} year={year} />
            <FuelPanel fuel={data.fuel} onAdd={() => newExpense('combustivel')} />
            {timeline(section, t('garage.page.fillUps'))}
          </>
        )}

        {tab === 'taxes' && section && (
          <>
            <TaxesPanel vehicle={vehicle} rows={data.taxRows} nextYear={data.ipvaYear} estimate={ipvaEstimate} />
            {section.planned.length > 0 && planned(section, t('garage.page.toPay'), '')}
            {timeline(section, t('garage.page.payments'))}
          </>
        )}

        {tab === 'purchases' && section && (
          <>
            <div className="grid gap-5 lg:grid-cols-2">
              {!vehicle.sold && planned(section, t('garage.page.shopping'), t('garage.page.shoppingHint'))}
              <SectionStats s={section} year={year} />
            </div>
            {timeline(section, t('garage.page.bought'))}
          </>
        )}

        {tab === 'daily' && section && (
          <>
            <SectionStats s={section} year={year} />
            {timeline(section, t('insights.cp.entries'))}
          </>
        )}

        {tab === 'specs' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <VehicleDetailsCard vehicle={vehicle} catalog={catalog} km={data.km} today={today} />
            <ValueCard vehicle={vehicle} totalSpent={data.cost.total} />
          </div>
        )}
      </div>

      <FloatingActions
        actions={[
          ...(tab !== 'fuel' ? [{ label: t('garage.page.fillUp'), icon: <Fuel size={18} />, onClick: () => newExpense('combustivel') }] : []),
          { label: section ? t('garage.page.newIn', { section: section.section.label }) : t('garage.form.new'), icon: <CarFront size={20} />, onClick: () => newExpense(), primary: true },
        ]}
      />

      {expenseModal && (
        <VehicleExpenseForm
          vehicle={vehicle}
          expenses={data.own}
          expense={expenseModal.mode === 'new' ? undefined : expenseModal.expense}
          initial={expenseModal.mode === 'new' ? expenseModal.initial : undefined}
          completing={expenseModal.mode === 'complete'}
          onClose={() => setExpenseModal(null)}
        />
      )}
      {vehicleModal && (
        <VehicleForm
          vehicle={vehicleModal === 'edit' ? vehicle : undefined}
          onClose={() => setVehicleModal(null)}
          onCreated={select}
          onDeleted={() => setParams({}, { replace: true })}
        />
      )}
      {odometerOpen && (
        <OdometerModal vehicle={vehicle} currentKm={data.km} estimatedKm={data.rev?.estimatedKm ?? null} onClose={() => setOdometerOpen(false)} />
      )}
      {pendingDelete && (
        <DeleteExpenseDialog expense={pendingDelete} onDone={() => setPendingDelete(null)} />
      )}
    </div>
  );
}

function DeleteExpenseDialog({ expense, onDone }: { expense: VehicleExpense; onDone: () => void }) {
  const [alsoEntry, setAlsoEntry] = useState(false);
  if (expense.source === 'budget') {
    return (
      <ConfirmDialog
        title={t('garage.page.removeTitle', { title: expense.title })}
        message={t('garage.page.removeMsg')}
        confirmLabel={t('garage.removeFromGarage')}
        onCancel={onDone}
        onConfirm={() => {
          const v = useVehicleStore.getState().vehicles.find((x) => x.id === expense.vehicleId);
          if (v && expense.linkedEntryId) {
            useVehicleStore.getState().updateVehicle(v.id, {
              budgetExcludedEntryIds: [...(v.budgetExcludedEntryIds ?? []), expense.linkedEntryId],
            });
          }
          onDone();
        }}
      />
    );
  }
  return (
    <ConfirmDialog
      title={t('garage.page.deleteTitle', { title: expense.title })}
      message={
        <div className="space-y-2">
          <p>{t('garage.page.deleteMsg')}</p>
          {expense.linkedEntryId && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={alsoEntry} onChange={(e) => setAlsoEntry(e.target.checked)} className="rounded border-slate-300 dark:border-slate-600" />
              {t('garage.page.alsoEntry')}
            </label>
          )}
        </div>
      }
      onCancel={onDone}
      onConfirm={() => {
        deleteVehicleExpense(expense.id, alsoEntry);
        onDone();
      }}
    />
  );
}
