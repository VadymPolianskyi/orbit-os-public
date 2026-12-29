import { ForeignEntryForm } from '../wallet/ForeignMoveForm';
import { useSyncExternalStore, useMemo, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { WalletMoveForm } from '../wallet/WalletMoveForm';
import { RefundModal } from '../refund/RefundModal';
import { canRefund, refundedAmount } from '../../selectors/refundSelectors';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { LimitHint } from '../plan/LimitHint';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { WhoSpentPicker } from '../shared/WhoSpentPicker';
import { currentPersonId, getMe, personName, subscribeMe } from '../../sync/people';
import { foreignWalletIdOf, isWalletReturn, walletPeople } from '../../selectors/walletSelectors';
import { useCreditCardStore } from '../../store/creditCardStore';
import { useInstallmentStore } from '../../store/installmentStore';
import { saveCardPurchase, firstInstallmentMonth, installmentAmount, MAX_INSTALLMENTS } from '../../store/cardPurchase';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import { nowTime } from '../../utils/entryTime';
import { descriptionSuggestions, exactDescriptionMatch, type DescriptionSuggestion } from '../../selectors/descriptionSuggestions';
import type { MonthlyEntry } from '../../types';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { caixinhaForCard, defaultCaixinhaName, faturaMonthFor } from '../../selectors/caixinhaSelectors';
import { t, locale, getLang } from '../../i18n';

/** Prefill for a NEW gasto (e.g. from a bought shopping-list item) — never edits anything. */
export interface QuickExpenseInitial {
  name?: string;
  categoryId?: string;
  subcategoryId?: string;
  amount?: number;
  date?: string;
}

interface Props {
  onClose: () => void;
  entry?: MonthlyEntry; // when provided = edit mode
  initial?: QuickExpenseInitial;
  /** Called with the saved entry's id, before onClose. */
  onSaved?: (entryId: string) => void;
}

// Fast, one-step logging for something you already paid — no planning ahead of
// time needed, unlike the regular "+ Gasto" flow which only creates a planned,
// not-yet-paid entry. This is what feeds the recurring-pattern detector (see
// selectors/recurringSuggestions.ts) — logging real spend here is what lets the
// app eventually notice "you've paid this 3 months running" and suggest turning
// it into a recurring template.
export function QuickExpenseForm({ onClose, entry, initial, onSaved }: Props) {
  const { categories, subcategories } = useCategoryStore();
  const { entries } = useFinancialStore();
  const plans = useInstallmentStore((st) => st.plans);
  const { cards } = useCreditCardStore();
  const isEdit = !!entry;
  const [refunding, setRefunding] = useState(false);
  // What already came back caps how low the purchase can go.
  const refunded = entry ? refundedAmount(entry.id, entries) : 0;
  const [addedBy, setAddedBy] = useState<string | undefined>(entry?.addedBy ?? currentPersonId() ?? undefined);
  const updateEntry = useFinancialStore((st) => st.updateEntry);

  const defaultDate = entry?.paidDate
    ?? (entry
      ? `${entry.year}-${String(entry.month).padStart(2, '0')}-${String(entry.dueDayOfMonth ?? 1).padStart(2, '0')}`
      : initial?.date ?? getTodayISO());

  const [name, setName] = useState(entry?.name ?? initial?.name ?? '');
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? initial?.categoryId ?? categories[0]?.id ?? '');
  const [subcategoryId, setSubcategoryId] = useState(entry?.subcategoryId ?? initial?.subcategoryId ?? '');
  const [amount, setAmount] = useState(entry ? (entry.actualAmount ?? entry.plannedAmount) : initial?.amount ?? 0);
  const [date, setDate] = useState(defaultDate);
  // New: the time the form was opened, while the date is today (another day's time isn't known).
  // Editing keeps the saved one. Typing in the field overrides both.
  const [openedAt] = useState(nowTime);
  const [typedTime, setTypedTime] = useState<string | null>(null);
  const time = typedTime ?? (entry ? entry.paidTime ?? '' : date === getTodayISO() ? openedAt : '');
  // '' = paid from the bank account (debit/pix/cash). Set to a card and this
  // becomes a card charge instead: it still shows in the category breakdown,
  // but every money-out total (Resto included) ignores it, because the real
  // debit happens when that card's bill is paid. See countableEntries().
  // Pago com: '' = account, a card id, or 'wallet:<person>' = out of the money sent to that person.
  const [paySource, setCreditCardId] = useState(entry?.paidFromWallet ? `wallet:${entry.paidFromWallet}` : entry?.creditCardId ?? '');
  const fromWallet = paySource.startsWith('wallet:') ? paySource.slice(7) : undefined;
  const creditCardId = fromWallet ? '' : paySource;
  const me = useSyncExternalStore(subscribeMe, getMe);
  const wallets = walletPeople(me?.people.map((p) => p.id) ?? []);
  // Parcelas on the card: 1 = à vista. ≥2 also creates an installment plan
  // whose first parcela is on next month's fatura — see store/cardPurchase.ts.
  const [installments, setInstallments] = useState(() => {
    const plan = entry?.purchaseInstallmentPlanId
      ? plans.find((p) => p.id === entry.purchaseInstallmentPlanId)
      : undefined;
    return plan?.numberOfMonths ?? 1;
  });
  const parcelado = !!creditCardId && installments >= 2;
  const firstParcel = date ? firstInstallmentMonth(date, cards.find((c) => c.id === creditCardId)) : null;
  const lastParcel = firstParcel
    ? (() => {
        const idx = firstParcel.year * 12 + (firstParcel.month - 1) + installments - 1;
        return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
      })()
    : null;
  const ym = (p: { year: number; month: number }) => {
    const name = monthNameFull(p.month);
    return `${getLang() === 'pt' ? name.toLowerCase() : name}/${p.year}`;
  };

  // Caixinha de fatura: a new card purchase can guardar its amount in the card's
  // caixinha, reserved for this purchase — each fatura then shows the parcela it
  // carries as "tirar da caixinha". Card purchases only: a débito/pix gasto
  // already left the account, and guardar for it too would take it out of Resto twice.
  const caixinhas = useCaixinhaStore((st) => st.caixinhas);
  const addCaixinhaMovement = useCaixinhaStore((st) => st.addMovement);
  const addCaixinha = useCaixinhaStore((st) => st.addCaixinha);
  const purchaseCard = cards.find((c) => c.id === creditCardId);
  const guardCaixinha = !isEdit && purchaseCard ? caixinhaForCard(caixinhas, purchaseCard.id) : undefined;
  const canGuard = !isEdit && !!purchaseCard;
  // Ticked by default when the card already has a caixinha; creating one is opt-in.
  const [guardChoice, setGuardChoice] = useState<boolean | null>(null);
  const guardOn = canGuard && (guardChoice ?? !!guardCaixinha);
  const [guardTyped, setGuardTyped] = useState<number | null>(null);
  const guardAmount = Math.min(guardTyped ?? amount, amount);
  const willGuard = guardOn && guardAmount > 0;
  const parcela = installmentAmount(amount, installments);
  const guardFatura = date && purchaseCard ? faturaMonthFor(purchaseCard, date) : null;
  const coveredParcelas = parcelado && parcela > 0 ? Math.min(installments, Math.ceil(guardAmount / parcela)) : 0;

  // Description autocomplete: past descriptions remember the category/subcategory/card they
  // were filed under, so picking (or fully typing) one fills the rest of the form. Once the
  // user touches category or subcategory by hand, typing no longer overrides their choice.
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(0);
  // A prefilled category (from `initial`) counts as chosen: typing mustn't override it.
  const touchedRef = useRef(isEdit || !!initial?.categoryId);
  const suggestions = useMemo(
    () => (isEdit || !focused ? [] : descriptionSuggestions(entries, name)),
    [entries, name, focused, isEdit],
  );

  function applySuggestion(s: Pick<DescriptionSuggestion, 'categoryId' | 'subcategoryId' | 'creditCardId'>) {
    if (!categories.some((c) => c.id === s.categoryId)) return;
    setCategoryId(s.categoryId);
    setSubcategoryId(subcategories.some((x) => x.id === s.subcategoryId && x.categoryId === s.categoryId) ? s.subcategoryId! : '');
    setCreditCardId(s.creditCardId && cards.some((c) => c.id === s.creditCardId) ? s.creditCardId : '');
  }

  function pickSuggestion(s: DescriptionSuggestion) {
    setName(s.name);
    applySuggestion(s);
    touchedRef.current = false;
    setFocused(false);
  }

  function handleNameChange(value: string) {
    setName(value);
    setHighlight(0);
    if (touchedRef.current) return;
    const hit = exactDescriptionMatch(entries, value);
    if (hit) applySuggestion(hit);
  }

  function handleNameKeyDown(e: React.KeyboardEvent) {
    if (suggestions.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight((h) => (h + 1) % suggestions.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length); }
    else if (e.key === 'Enter') { e.preventDefault(); pickSuggestion(suggestions[highlight] ?? suggestions[0]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setFocused(false); }
  }

  const availableSubs = subcategories.filter((s) => s.categoryId === categoryId);

  // Recent monthly average for the selected category — a quick reference point
  // while logging, and directly useful when planning next month's budget.
  const categoryAverage = useMemo(() => {
    const byMonth = new Map<string, number>();
    for (const e of entries) {
      if (e.categoryId !== categoryId || !e.isPaid) continue;
      const key = `${e.year}-${e.month}`;
      byMonth.set(key, (byMonth.get(key) ?? 0) + (e.actualAmount ?? e.plannedAmount));
    }
    const recentMonths = [...byMonth.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 3);
    if (recentMonths.length === 0) return null;
    return Math.round(recentMonths.reduce((s, [, v]) => s + v, 0) / recentMonths.length);
  }, [entries, categoryId]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || amount <= 0 || !date || amount < refunded) return;
    const id = saveCardPurchase(
      { name, categoryId, subcategoryId, amount, date, time: time || undefined, creditCardId, installments: creditCardId ? installments : 1 },
      entry,
    );
    updateEntry(id, { addedBy, paidFromWallet: fromWallet });
    if (willGuard && purchaseCard) {
      const caixinhaId = guardCaixinha?.id
        ?? addCaixinha({ name: defaultCaixinhaName(purchaseCard), color: purchaseCard.color, cardId: purchaseCard.id });
      addCaixinhaMovement(caixinhaId, { type: 'deposit', amount: guardAmount, date, note: name.trim(), purchaseEntryId: id });
    }
    onSaved?.(id);
    onClose();
  }

  if (entry && foreignWalletIdOf(entry)) return <ForeignEntryForm entry={entry} onClose={onClose} />;
  if (entry && isWalletReturn(entry)) return <WalletMoveForm person={entry.walletTransferTo!} back entry={entry} onClose={onClose} />;
  if (entry && (entry.refundOf || refunding)) return <RefundModal entry={entry} onClose={onClose} />;

  return (
    <Modal title={isEdit ? t('dash.editExpense') : t('dash.logExpense')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {!isEdit && (
          <p className="text-xs text-slate-400 dark:text-slate-500 -mt-2">
            {t('dash.quickHint')}
          </p>
        )}

        <div className="relative">
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('dash.whatFor')} *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={handleNameKeyDown}
            autoComplete="off"
            placeholder={t('dash.whatForPlaceholder')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            autoFocus
          />
          {suggestions.length > 0 && (
            <ul
              role="listbox"
              className="absolute z-10 left-0 right-0 mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-lg overflow-hidden"
            >
              {suggestions.map((s, i) => {
                const cat = categories.find((c) => c.id === s.categoryId);
                const sub = subcategories.find((x) => x.id === s.subcategoryId);
                return (
                  <li
                    key={`${s.name}::${s.categoryId}`}
                    role="option"
                    aria-selected={i === highlight}
                    // mouseDown, not click: the input's blur would close the list first.
                    onMouseDown={(e) => { e.preventDefault(); pickSuggestion(s); }}
                    onMouseEnter={() => setHighlight(i)}
                    className={`flex items-center justify-between gap-3 px-3 py-2 text-sm cursor-pointer ${
                      i === highlight ? 'bg-blue-50 dark:bg-slate-700' : ''
                    }`}
                  >
                    <span className="truncate text-slate-900 dark:text-slate-100">{s.name}</span>
                    <span className="shrink-0 text-xs text-slate-400 dark:text-slate-400">
                      {cat ? `${cat.icon} ${cat.name}` : ''}{sub ? ` › ${sub.name}` : ''}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="col-span-2 sm:col-span-1">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('dash.amount')} *</label>
            <AmountInput value={amount} onChange={setAmount} className="w-full" />
            {amount < refunded && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400 mt-1">{t('refund.belowRefunded', { amount: formatBRL(refunded) })}</p>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('dash.date')} *</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="expense-time" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('dash.time')}</label>
            <input
              id="expense-time"
              type="time"
              value={time}
              onChange={(e) => setTypedTime(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('dash.category')} *</label>
            <select
              value={categoryId}
              onChange={(e) => { touchedRef.current = true; setCategoryId(e.target.value); setSubcategoryId(''); }}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('dash.subcategory')}</label>
            <select
              value={subcategoryId}
              onChange={(e) => { touchedRef.current = true; setSubcategoryId(e.target.value); }}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              <option value="">{t('dash.none')}</option>
              {availableSubs.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </div>

        {date && (
          // In parcelas nothing counts today: each fatura carries one, from the first on.
          <LimitHint
            month={parcelado && firstParcel ? firstParcel : { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) }}
            categoryId={categoryId}
            subcategoryId={subcategoryId}
            amount={parcelado ? parcela : amount}
            entry={entry}
          />
        )}

        <WhoSpentPicker value={addedBy} onChange={setAddedBy} />

        {(cards.length > 0 || wallets.length > 0) && (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('dash.howPaid')}</label>
            <select
              value={paySource}
              onChange={(e) => setCreditCardId(e.target.value)}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
            >
              <option value="">{t('dash.accountDebit')}</option>
              {cards.map((c) => (
                <option key={c.id} value={c.id}>
                  💳 {c.name}{c.lastFour ? ` ••${c.lastFour}` : ''}
                </option>
              ))}
              {wallets.map((p) => (
                <option key={p} value={`wallet:${p}`}>👛 {t('dash.walletOf', { name: personName(p).split(' ')[0] })}</option>
              ))}
            </select>
            {creditCardId && (
              <div className="mt-3">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('dash.installments')}</label>
                <select
                  value={installments}
                  onChange={(e) => setInstallments(Number(e.target.value))}
                  aria-label={t('dash.installments')}
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-slate-900"
                >
                  <option value={1}>{t('dash.upfront')}</option>
                  {Array.from({ length: MAX_INSTALLMENTS - 1 }, (_, i) => i + 2).map((n) => (
                    <option key={n} value={n}>
                      {n}× {amount > 0 ? t('dash.ofAmount', { amount: formatBRL(installmentAmount(amount, n)) }) : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {parcelado && firstParcel && lastParcel
                ? t('dash.parceladoHint', {
                    n: installments,
                    amount: formatBRL(installmentAmount(amount, installments)),
                    first: ym(firstParcel),
                    last: ym(lastParcel),
                    day: new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' }),
                  })
                : fromWallet
                  ? t('dash.walletHint', { name: personName(fromWallet).split(' ')[0] })
                  : creditCardId
                  ? t('dash.cardChargeHint')
                  : t('dash.accountHint')}
            </p>
            {canGuard && (
              <div className="mt-3 rounded-lg border border-sky-100 dark:border-sky-400/20 bg-sky-50/60 dark:bg-sky-400/10 px-3 py-2 text-sm text-slate-700 dark:text-slate-200">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={guardOn}
                    onChange={(e) => setGuardChoice(e.target.checked)}
                    className="mt-0.5 accent-sky-600"
                  />
                  <span>
                    {guardCaixinha
                      ? t('dash.guardIn', { name: guardCaixinha.name })
                      : t('dash.guardCreate', { name: defaultCaixinhaName(purchaseCard) })}
                    <span className="block text-xs text-slate-400 dark:text-slate-500">
                      {t('dash.guardHint')}
                    </span>
                  </span>
                </label>
                {guardOn && (
                  <div className="mt-2 pl-6 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400 w-16 flex-shrink-0">{t('dash.guard')}</span>
                      <AmountInput value={guardAmount} onChange={setGuardTyped} className="flex-1" aria-label={t('dash.guardAmount')} />
                    </div>
                    {guardAmount > 0 && (
                      <p className="text-xs text-sky-700 dark:text-sky-300">
                        {parcelado && firstParcel && lastParcel
                          ? coveredParcelas >= installments
                            ? t('dash.guardEach', { amount: formatBRL(parcela), first: ym(firstParcel), last: ym(lastParcel) })
                            : t('dash.guardCovers', { covered: coveredParcelas, n: installments, amount: formatBRL(parcela), first: ym(firstParcel) })
                          : guardFatura ? t('dash.guardOne', { amount: formatBRL(guardAmount), fatura: ym(guardFatura) }) : null}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {categoryAverage !== null && (
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {t('dash.recentAvg')} <span className="text-slate-600 dark:text-slate-300 font-medium">{formatBRL(categoryAverage)}</span>{t('dash.perMonth')}
          </p>
        )}

        {entry && canRefund(entry, entries, getTodayISO()) && (
          <button
            type="button"
            onClick={() => setRefunding(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 border border-emerald-200 dark:border-emerald-400/30 text-emerald-700 dark:text-emerald-400 rounded-xl py-2 text-sm font-medium hover:bg-emerald-50 hover:dark:bg-emerald-400/10 transition-colors"
          >
            <Undo2 size={14} /> {t('refund.actionTitle')}
          </button>
        )}

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={!name.trim() || amount <= 0 || !date || amount < refunded}
            className="flex-1 bg-emerald-600 text-white rounded-xl py-2.5 text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition-colors"
          >
            {isEdit ? t('common.save') : t('dash.register')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
