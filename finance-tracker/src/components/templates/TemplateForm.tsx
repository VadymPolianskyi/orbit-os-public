import { useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { formatBRL, formatCurrency, monthName } from '../../utils/formatters';
import { yearRange } from '../../utils/dateUtils';
import { isOneTimeTemplate } from '../../selectors/recurringDebtSelectors';
import type { SpendingTemplate } from '../../types';
import { useForeignWalletStore } from '../../store/foreignWalletStore';
import { useFxRates } from '../../hooks/useFxRates';
import { FOREIGN_CURRENCIES, suggestedBRL, type ForeignCurrency } from '../../utils/fxRates';
import { t } from '../../i18n';


interface Props {
  template?: SpendingTemplate;
  /** Category a new template starts in (e.g. Dívidas when created from that page). */
  defaultCategoryId?: string;
  /** A new template opened from Pagamentos → Pontuais starts as a one-time payment in this year. */
  defaultOneTime?: boolean;
  /** A new template charged to this card in another currency (opened from the card on Wallets). */
  defaultWalletId?: string;
  onSave: (data: Omit<SpendingTemplate, 'id'>) => void;
  onClose: () => void;
}

export function TemplateForm({ template, defaultCategoryId, defaultOneTime, defaultWalletId, onSave, onClose }: Props) {
  const MONTH_LABELS = Array.from({ length: 12 }, (_, i) => monthName(i + 1));
  const { categories, subcategories } = useCategoryStore();
  const { cards } = useCreditCardStore();
  const [name, setName] = useState(template?.name ?? '');
  const [categoryId, setCategoryId] = useState(template?.categoryId ?? defaultCategoryId ?? categories[0]?.id ?? '');
  const [subcategoryId, setSubcategoryId] = useState(template?.subcategoryId ?? '');
  const [plannedAmount, setPlannedAmount] = useState(template?.plannedAmount ?? 0);
  const [recurringMonths, setRecurringMonths] = useState<number[]>(template?.recurringMonths ?? []);
  // Per-year exceptions to recurringMonths — same pattern as monthlyAmounts:
  // a year with an entry here uses ITS OWN month list instead of the default
  // above, so excluding a month in 2026 never silently excludes it in 2027 too.
  const [recurringMonthsByYear, setRecurringMonthsByYear] = useState<Record<number, number[]>>(
    template?.recurringMonthsByYear ?? {}
  );
  const [recurringYears, setRecurringYears] = useState<number[]>(template?.recurringYears ?? (defaultOneTime ? [new Date().getFullYear()] : []));
  const [kind, setKind] = useState<'monthly' | 'oneTime' | 'lessons'>(
    template?.lessons ? 'lessons' : (template ? isOneTimeTemplate(template) : defaultOneTime) ? 'oneTime' : 'monthly',
  );
  const yearOptions = yearRange(2024, new Date().getFullYear() + 3);
  const [dueDayOfMonth, setDueDayOfMonth] = useState<string>(template?.dueDayOfMonth?.toString() ?? '');
  const [comment, setComment] = useState(template?.comment ?? '');
  const [creditCardId, setCreditCardId] = useState(template?.creditCardId ?? template?.paidFromWallet ?? defaultWalletId ?? '');
  // The same choice also offers the cards in another currency (`paidFromWallet`), which set the currency.
  const foreignWallets = useForeignWalletStore((s) => s.wallets);
  const foreignCard = foreignWallets.find((w) => w.id === creditCardId);
  const { rates } = useFxRates();
  const [brlTyped, setBrlTyped] = useState(!!template);
  // "Esta é a fatura de": the account payment of that card's fatura (`paysCardId`). Counts in
  // Resto like any bill; a legacy display-only `linkedCreditCardId` is converted on save.
  const [linkedCreditCardId, setLinkedCreditCardId] = useState(template?.paysCardId ?? template?.linkedCreditCardId ?? '');
  // Paid in another currency (a debt owed in dollars) — see SpendingTemplate.currency.
  const [ownCurrency, setCurrency] = useState<'' | ForeignCurrency>(template?.currency ?? '');
  const currency = foreignCard?.currency ?? ownCurrency;
  const [nativePlannedAmount, setNativePlannedAmount] = useState(template?.nativePlannedAmount ?? 0);

  // Per-month amounts — scoped per year, so a custom value in one year never
  // leaks into the same month in another year.
  const hasExistingMonthlyAmounts = template?.monthlyAmounts && Object.keys(template.monthlyAmounts).length > 0;
  const [variableMode, setVariableMode] = useState(hasExistingMonthlyAmounts ?? false);
  const [monthlyAmounts, setMonthlyAmounts] = useState<Record<number, Record<number, number>>>(
    template?.monthlyAmounts ?? {}
  );
  const yearsWithOverrides = Object.keys(monthlyAmounts).map(Number).sort((a, b) => a - b);
  const [selectedYear, setSelectedYear] = useState<number>(yearsWithOverrides[0] ?? new Date().getFullYear());
  const yearOverrides = monthlyAmounts[selectedYear] ?? {};

  const allMonths = recurringMonths.length === 0;
  const allYears = recurringYears.length === 0;
  const availableSubs = subcategories.filter((s) => s.categoryId === categoryId);

  function toggleMonth(m: number) {
    setRecurringMonths((prev) => {
      if (prev.length === 0) {
        // "Todos" mode (every month active) — clicking one month means "exclude just
        // this one", not "select only this one" (which is what appending to an empty
        // array would otherwise do).
        return Array.from({ length: 12 }, (_, i) => i + 1).filter((x) => x !== m);
      }
      return prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m].sort((a, b) => a - b);
    });
  }

  function toggleYear(y: number) {
    setRecurringYears((prev) =>
      prev.includes(y) ? prev.filter((x) => x !== y) : [...prev, y].sort((a, b) => a - b)
    );
  }

  // The months actually in effect for `selectedYear` — that year's own
  // override if it has one, otherwise the default `recurringMonths` above.
  const yearsWithMonthOverrides = Object.keys(recurringMonthsByYear).map(Number).sort((a, b) => a - b);
  const effectiveMonthsForYear = recurringMonthsByYear[selectedYear] ?? recurringMonths;
  const allMonthsForYear = effectiveMonthsForYear.length === 0;

  function toggleMonthForYear(m: number) {
    setRecurringMonthsByYear((prev) => {
      const current = prev[selectedYear] ?? recurringMonths;
      const next = current.length === 0
        ? Array.from({ length: 12 }, (_, i) => i + 1).filter((x) => x !== m)
        : current.includes(m) ? current.filter((x) => x !== m) : [...current, m].sort((a, b) => a - b);
      return { ...prev, [selectedYear]: next };
    });
  }

  function setAllMonthsForYear() {
    setRecurringMonthsByYear((prev) => ({ ...prev, [selectedYear]: [] }));
  }

  function clearMonthsOverrideForYear() {
    setRecurringMonthsByYear((prev) => {
      const next = { ...prev };
      delete next[selectedYear];
      return next;
    });
  }

  // Explicit-zero-safe: an override is now identified by the month KEY being
  // present at all, never by its value — typing 0 for a month (e.g. a
  // subscription paused that month but not cancelled) has to stick instead
  // of silently falling back to the default amount, same as any other value.
  function setMonthAmount(month: number, value: number) {
    setMonthlyAmounts((prev) => ({
      ...prev,
      [selectedYear]: { ...(prev[selectedYear] ?? {}), [month]: value },
    }));
  }

  function clearMonthAmount(month: number) {
    setMonthlyAmounts((prev) => {
      const yearMap = { ...(prev[selectedYear] ?? {}) };
      delete yearMap[month];
      const next = { ...prev };
      if (Object.keys(yearMap).length > 0) next[selectedYear] = yearMap;
      else delete next[selectedYear];
      return next;
    });
  }

  function clearYearOverrides() {
    setMonthlyAmounts((prev) => {
      const next = { ...prev };
      delete next[selectedYear];
      return next;
    });
  }

  function fillYearWithDefault() {
    setMonthlyAmounts((prev) => {
      const yearMap: Record<number, number> = {};
      activeMonthsForYear.forEach((m) => { yearMap[m] = plannedAmount; });
      return { ...prev, [selectedYear]: yearMap };
    });
  }

  // When switching from variable to fixed, clear per-month overrides for all years
  function handleVariableToggle(on: boolean) {
    setVariableMode(on);
    if (!on) setMonthlyAmounts({});
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || (plannedAmount <= 0 && kind !== 'lessons')) return;
    const lessons = kind === 'lessons'
      ? template?.lessons ?? { rates: [{ from: `${new Date().getFullYear()}-01`, rate: plannedAmount || 10000 }], people: [] }
      : undefined;
    onSave({
      oneTime: kind === 'oneTime',
      ...(kind === 'lessons' || template?.lessons ? { lessons } : {}),
      name: name.trim(),
      categoryId,
      subcategoryId: subcategoryId || undefined,
      plannedAmount,
      monthlyAmounts: variableMode && Object.keys(monthlyAmounts).length > 0 ? monthlyAmounts : undefined,
      isRecurring: true,
      recurringMonths,
      recurringMonthsByYear: Object.keys(recurringMonthsByYear).length > 0 ? recurringMonthsByYear : undefined,
      recurringYears,
      dueDayOfMonth: dueDayOfMonth ? parseInt(dueDayOfMonth) : undefined,
      comment: comment.trim() || undefined,
      creditCardId: foreignCard ? undefined : creditCardId || undefined,
      paidFromWallet: foreignCard?.id,
      paysCardId: linkedCreditCardId || undefined,
      linkedCreditCardId: undefined,
      currency: currency || undefined,
      nativePlannedAmount: currency && nativePlannedAmount > 0 ? nativePlannedAmount : undefined,
    });
    onClose();
  }

  // Summary stats for variable mode — for the currently selected year,
  // respecting that year's own month exceptions if it has any
  const activeMonthsForYear = allMonthsForYear ? Array.from({ length: 12 }, (_, i) => i + 1) : effectiveMonthsForYear;
  const variableValues = activeMonthsForYear.map((m) => yearOverrides[m] ?? plannedAmount);
  const minAmt = Math.min(...variableValues);
  const maxAmt = Math.max(...variableValues);
  const totalYear = variableValues.reduce((s, v) => s + v, 0);
  const isActuallyVariable = variableMode && Object.keys(yearOverrides).length > 0 && minAmt !== maxAmt;

  return (
    <Modal title={template ? t('btpl.editTitle') : t('btpl.newTitle')} onClose={onClose} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Kind: every month, once or a few times, or counted per lesson */}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('plan.kind')}</label>
          <div className="grid grid-cols-3 gap-2">
            {([
              ['monthly', t('plan.kindMonthly'), t('plan.kindMonthlyHint')],
              ['oneTime', t('plan.kindOneTime'), t('plan.kindOneTimeHint')],
              ['lessons', t('plan.kindLessons'), t('plan.kindLessonsHint')],
            ] as const).map(([id, label, hint]) => (
              <button key={id} type="button" onClick={() => setKind(id)} aria-pressed={kind === id}
                className={`rounded-xl border px-3 py-2 text-left transition-colors ${kind === id ? 'border-blue-500 bg-blue-50 dark:bg-blue-400/10' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}>
                <div className={`text-sm font-medium ${kind === id ? 'text-blue-700 dark:text-blue-300' : 'text-slate-700 dark:text-slate-200'}`}>{label}</div>
                <div className="text-[11px] text-slate-400 dark:text-slate-500 leading-tight">{hint}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Name */}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('btpl.name')}</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('btpl.namePh')}
            autoFocus
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Category + subcategory */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('btpl.category')}</label>
            <select
              value={categoryId}
              onChange={(e) => { setCategoryId(e.target.value); setSubcategoryId(''); }}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('btpl.subcategory')}</label>
            <select
              value={subcategoryId}
              onChange={(e) => setSubcategoryId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              <option value="">{t('btpl.none')}</option>
              {availableSubs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
        </div>

        {/* Due day */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              {t('btpl.defaultAmount')} {variableMode && <span className="text-slate-400 dark:text-slate-500 font-normal">{t('btpl.fallback')}</span>} *
            </label>
            <AmountInput value={plannedAmount} onChange={(v) => { setPlannedAmount(v); setBrlTyped(v > 0); }} className="w-full" />
            {variableMode && (
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{t('btpl.usedWhenNoValue')}</p>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('btpl.dueDay')}</label>
            <input
              type="number"
              min={1}
              max={31}
              value={dueDayOfMonth}
              onChange={(e) => setDueDayOfMonth(e.target.value)}
              placeholder={t('btpl.dueDayPh')}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Foreign currency */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('btpl.otherCurrency')}</label>
            <select
              value={currency}
              disabled={!!foreignCard}
              onChange={(e) => setCurrency(e.target.value as typeof currency)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('btpl.onlyBRL')}</option>
              {FOREIGN_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {currency && (
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('btpl.monthlyIn', { currency })}</label>
              <AmountInput value={nativePlannedAmount} onChange={(v) => {
                setNativePlannedAmount(v);
                const brl = suggestedBRL(v, rates[currency] ?? 0, { brlEdited: brlTyped, currentBRL: plannedAmount });
                if (brl !== null) setPlannedAmount(brl);
              }} currency={currency} placeholder={formatCurrency(0, currency)} className="w-full" />
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{t('btpl.payBoth', { currency })}</p>
            </div>
          )}
        </div>

        {/* Variable vs fixed toggle */}
        <div className="flex items-center gap-3 py-1">
          <button
            type="button"
            onClick={() => handleVariableToggle(false)}
            className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${!variableMode ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
          >
            {t('btpl.fixed')}
          </button>
          <button
            type="button"
            onClick={() => handleVariableToggle(true)}
            className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${variableMode ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
          >
            {t('btpl.perMonth')}
          </button>
          {isActuallyVariable && (
            <span className="text-xs text-slate-400 dark:text-slate-500">
              {t('btpl.rangeTotal', { min: formatBRL(minAmt), max: formatBRL(maxAmt), total: formatBRL(totalYear) })}
            </span>
          )}
        </div>

        {/* Per-month amount grid — scoped to one year at a time */}
        {variableMode && (
          <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-slate-50/50 dark:bg-slate-800/50">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('btpl.valuesOf')} <span className="font-medium text-slate-600 dark:text-slate-300">{selectedYear}</span>. {t('btpl.leaveBlank', { amount: plannedAmount > 0 ? formatBRL(plannedAmount) : '—' })}
              </p>
              <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1">
                <button
                  type="button"
                  onClick={() => setSelectedYear((y) => y - 1)}
                  className="p-0.5 hover:bg-slate-100 hover:dark:bg-slate-800 rounded transition-colors"
                >
                  <ChevronLeft size={14} className="text-slate-500 dark:text-slate-400" />
                </button>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200 min-w-[36px] text-center">{selectedYear}</span>
                <button
                  type="button"
                  onClick={() => setSelectedYear((y) => y + 1)}
                  className="p-0.5 hover:bg-slate-100 hover:dark:bg-slate-800 rounded transition-colors"
                >
                  <ChevronRight size={14} className="text-slate-500 dark:text-slate-400" />
                </button>
              </div>
            </div>
            {yearsWithOverrides.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap mb-3">
                <span className="text-xs text-slate-400 dark:text-slate-500">{t('btpl.yearsWithValues')}</span>
                {yearsWithOverrides.map((y) => (
                  <button
                    key={y}
                    type="button"
                    onClick={() => setSelectedYear(y)}
                    className={`text-xs px-2 py-0.5 rounded-full border font-medium transition-colors ${y === selectedYear ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
                  >
                    {y}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {Array.from({ length: 12 }, (_, i) => {
                const m = i + 1;
                const isActive = activeMonthsForYear.includes(m);
                const hasOverride = yearOverrides[m] !== undefined;
                const override = yearOverrides[m];
                return (
                  <div key={m} className={`relative ${!isActive ? 'opacity-35' : ''}`}>
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 text-center">{MONTH_LABELS[i]}</div>
                    <AmountInput
                      value={override ?? 0}
                      onChange={(v) => setMonthAmount(m, v)}
                      showZero={hasOverride}
                      className={`w-full text-center text-xs ${hasOverride && override !== plannedAmount ? 'border-blue-300 dark:border-blue-600 bg-blue-50 dark:bg-blue-400/10' : ''}`}
                      placeholder={plannedAmount > 0 ? (plannedAmount / 100).toFixed(2).replace('.', ',') : '0,00'}
                    />
                    {hasOverride && (
                      <button
                        type="button"
                        onClick={() => clearMonthAmount(m)}
                        title={t('btpl.useDefault')}
                        className="absolute top-6 right-1.5 p-0.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">{t('btpl.zeroHint')}</p>
            {/* Quick fill — applies only to the selected year */}
            <div className="mt-3 flex gap-2 flex-wrap">
              <button
                type="button"
                onClick={clearYearOverrides}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 underline"
              >
                {t('btpl.clearYear', { year: selectedYear })}
              </button>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <button
                type="button"
                onClick={fillYearWithDefault}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 underline"
              >
                {t('btpl.fillYear', { year: selectedYear })}
              </button>
            </div>
          </div>
        )}

        {/* Applicable months — default for every year unless overridden below */}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('btpl.months')}</label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setRecurringMonths([])}
              className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${allMonths ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
            >
              {t('btpl.all')}
            </button>
            {MONTH_LABELS.map((label, i) => {
              const m = i + 1;
              const active = allMonths || recurringMonths.includes(m);
              const hasOverride = variableMode && yearOverrides[m] !== undefined;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMonth(m)}
                  className={`relative text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${active ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
                >
                  {label}
                  {hasOverride && (
                    <span className="absolute -top-1 -right-1 w-2 h-2 bg-amber-400 rounded-full" title={t('btpl.customValue')} />
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {allMonths ? t('btpl.everyMonth') : t('btpl.selectedMonths')} {t('btpl.usedInYears')}
          </p>
        </div>

        {/* Per-year exceptions to the applicable months — never leaks into other years */}
        <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-slate-50/50 dark:bg-slate-800/50">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('btpl.exceptionFor')} <span className="font-medium text-slate-600 dark:text-slate-300">{selectedYear}</span> {t('btpl.noOtherYears')}
            </p>
            <div className="flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-1.5 py-1">
              <button
                type="button"
                onClick={() => setSelectedYear((y) => y - 1)}
                className="p-0.5 hover:bg-slate-100 hover:dark:bg-slate-800 rounded transition-colors"
              >
                <ChevronLeft size={14} className="text-slate-500 dark:text-slate-400" />
              </button>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200 min-w-[36px] text-center">{selectedYear}</span>
              <button
                type="button"
                onClick={() => setSelectedYear((y) => y + 1)}
                className="p-0.5 hover:bg-slate-100 hover:dark:bg-slate-800 rounded transition-colors"
              >
                <ChevronRight size={14} className="text-slate-500 dark:text-slate-400" />
              </button>
            </div>
          </div>
          {yearsWithMonthOverrides.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap mb-3">
              <span className="text-xs text-slate-400 dark:text-slate-500">{t('btpl.yearsWithMonths')}</span>
              {yearsWithMonthOverrides.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setSelectedYear(y)}
                  className={`text-xs px-2 py-0.5 rounded-full border font-medium transition-colors ${y === selectedYear ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
                >
                  {y}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={setAllMonthsForYear}
              className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${allMonthsForYear ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
            >
              {t('btpl.all')}
            </button>
            {MONTH_LABELS.map((label, i) => {
              const m = i + 1;
              const active = allMonthsForYear || effectiveMonthsForYear.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleMonthForYear(m)}
                  className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${active ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {recurringMonthsByYear[selectedYear] !== undefined && (
            <button
              type="button"
              onClick={clearMonthsOverrideForYear}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200 underline mt-2"
            >
              {t('btpl.useDefaultMonths', { year: selectedYear })}
            </button>
          )}
        </div>

        {/* Applicable years */}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">{t('btpl.years')}</label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setRecurringYears([])}
              className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${allYears ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
            >
              {t('btpl.all')}
            </button>
            {yearOptions.map((y) => {
              const active = recurringYears.includes(y);
              return (
                <button
                  key={y}
                  type="button"
                  onClick={() => toggleYear(y)}
                  className={`text-xs px-3 py-1.5 rounded-full border font-medium transition-colors ${active ? 'bg-blue-600 text-white border-blue-600' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
                >
                  {y}
                </button>
              );
            })}
          </div>
          {allYears ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{t('btpl.everyYear')}</p>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{t('btpl.selectedYears')}</p>
          )}
        </div>

        {/* Comment */}
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('btpl.comment')}</label>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          />
        </div>

        {/* Credit card section */}
        {cards.length + foreignWallets.length > 0 && (
          <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-3 bg-slate-50/50 dark:bg-slate-800/50">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">{t('btpl.creditCard')}</div>

            {/* Option A: this template IS the bill */}
            {cards.length > 0 && <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('btpl.isBillOf')}</label>
              <select
                value={linkedCreditCardId}
                onChange={(e) => { setLinkedCreditCardId(e.target.value); if (e.target.value) setCreditCardId(''); }}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-400 bg-white dark:bg-slate-900"
              >
                <option value="">{t('btpl.notBill')}</option>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>{t('btpl.billOf', { name: c.name })}{c.lastFour ? ` •••• ${c.lastFour}` : ''}</option>
                ))}
              </select>
              {linkedCreditCardId && (
                <p className="text-xs text-violet-500 dark:text-violet-400 mt-1">{t('btpl.billHint')}</p>
              )}
            </div>}

            {/* Option B: this template charges to a card */}
            {!linkedCreditCardId && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('btpl.chargedTo')}</label>
                <select
                  value={creditCardId}
                  onChange={(e) => { setCreditCardId(e.target.value); if (foreignCard && !foreignWallets.some((w) => w.id === e.target.value)) setCurrency(''); }}
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
                >
                  <option value="">{t('btpl.direct')}</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>💳 {c.name}{c.lastFour ? ` •••• ${c.lastFour}` : ''}</option>
                  ))}
                  {foreignWallets.map((w) => <option key={w.id} value={w.id}>💳 {w.name} ({w.currency})</option>)}
                </select>
                {creditCardId && <p className="text-xs text-violet-500 dark:text-violet-400 mt-1">{foreignCard ? t('fxw.connectHint') : t('btpl.inBill')}</p>}
              </div>
            )}
          </div>
        )}

        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim() || (plannedAmount <= 0 && kind !== 'lessons')}
            className="flex-1 bg-blue-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
          >
            {template ? t('common.save') : t('btpl.create')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
