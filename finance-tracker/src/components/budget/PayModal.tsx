import { useEffect, useState, useSyncExternalStore } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import type { MonthlyEntry } from '../../types';
import { formatBRL, formatCurrency } from '../../utils/formatters';
import { useFxRates } from '../../hooks/useFxRates';
import { isBRLCorrection, suggestedBRL } from '../../utils/fxRates';
import { getTodayISO } from '../../utils/dateUtils';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { useFinancialStore } from '../../store/financialStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { useTemplateStore } from '../../store/templateStore';
import { advanceTargets, caixinhaTotals, faturaCardOf, nextMonthOf, shortMonthLabel, faturaCharges, faturaKnownTotal, isOpen, isPayableFromCaixinha } from '../../selectors/caixinhaSelectors';
import { useCaixinhaPlan } from '../../hooks/useCaixinhaFlow';
import { FaturaChargesList } from '../caixinhas/FaturaChargesList';
import { t } from '../../i18n';
import { CardPaymentFields } from './CardPaymentFields';
import { payEntryOnCard, MAX_INSTALLMENTS } from '../../store/cardPurchase';
import { useForeignWalletStore } from '../../store/foreignWalletStore';
import { PayWithForeignCard } from '../wallet/PayWithForeignCard';
import { caixinhaPrefill } from './payFromCaixinha';
import { getMe, personName, subscribeMe } from '../../sync/people';
import { isForeignWalletId, walletPeople, walletSummary } from '../../selectors/walletSelectors';

interface Props {
  entry: MonthlyEntry;
  /** `nativeNow` is set only for a foreign-currency entry (`entry.currency`): the amount paid in it. */
  onConfirm: (amountNow: number, markComplete: boolean, paidDate: string, nativeNow?: number) => void;
  onReset: () => void;
  onClose: () => void;
  /** Opened from a caixinha's "Pagar fatura": pay from it by default. */
  preferCaixinhaId?: string;
}

export function PayModal({ entry, onConfirm, onReset, onClose, preferCaixinhaId }: Props) {
  const alreadyPaid = entry.actualAmount ?? 0;
  const remaining = Math.max(0, entry.plannedAmount - alreadyPaid);
  const hasProgress = alreadyPaid > 0;

  // A bill owed in dollars (a debt to someone abroad) is settled by the
  // dollars; the reais are what it cost that day. Two independent facts, same
  // rule as a foreign savings movement: the quote only suggests the BRL side.
  const currency = entry.currency;
  const { rates } = useFxRates();
  const rate = currency ? (rates[currency] ?? 0) : 0;
  const nativePlanned = entry.nativePlannedAmount ?? 0;
  const nativeAlready = entry.nativePaidAmount ?? 0;
  const nativeRemaining = Math.max(0, nativePlanned - nativeAlready);
  const [native, setNative] = useState(nativeRemaining > 0 ? nativeRemaining : nativePlanned);
  const [brlEdited, setBrlEdited] = useState(false);

  const [amount, setAmount] = useState(() => {
    const fallback = remaining > 0 ? remaining : entry.plannedAmount;
    if (!currency) return fallback;
    return suggestedBRL(native, rate, { brlEdited: false, currentBRL: 0 }) ?? fallback;
  });

  function changeNative(next: number) {
    setNative(next);
    const brl = suggestedBRL(next, rate, { brlEdited, currentBRL: amount });
    if (brl !== null) setAmount(brl);
  }
  function changeBRL(next: number) {
    setAmount(next);
    if (isBRLCorrection(next, native, rate)) setBrlEdited(true);
  }
  // When the money actually left — often not today (bill paid yesterday,
  // logged now). Future dates aren't a completed payment, so they're capped.
  const today = getTodayISO();
  const [paidDate, setPaidDate] = useState(today);
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(paidDate) && paidDate <= today;

  const willComplete = currency && nativePlanned > 0
    ? nativeAlready + native >= nativePlanned
    : alreadyPaid + amount >= entry.plannedAmount;
  // Whether pressing the single action button below would leave this partly
  // unpaid — drives its label/color directly instead of swapping buttons in
  // and out, so the "partial" option never seems to disappear.
  // Paid on a card instead of from the account (only a planned account payment,
  // before any of it was paid): à vista or in parcelas, see payEntryOnCard.
  const cardsForPay = useCreditCardStore((s) => s.cards);
  const canPayOnCard = !currency && !hasProgress && isPayableFromCaixinha(entry) && !faturaCardOf(entry, cardsForPay) && cardsForPay.length > 0;
  const [onCard, setOnCard] = useState(false);
  const [cardId, setCardId] = useState(() => cardsForPay[0]?.id ?? '');
  const [installments, setInstallments] = useState(1);
  // Paid out of the money already sent to someone (their own card): it left the account with
  // the transfer, so it doesn't count in Resto again. Whole payments only, in reais.
  const me = useSyncExternalStore(subscribeMe, getMe);
  const walletsForPay = !currency && !hasProgress ? walletPeople(me?.people.map((p) => p.id) ?? []) : [];
  const [walletPerson, setWalletPerson] = useState('');
  // Or charged to a card in another currency (Wallets), where a recurring payment may already be connected.
  const foreignWallets = useForeignWalletStore((s) => s.wallets);
  const foreignForPay = !hasProgress && isPayableFromCaixinha(entry) && !faturaCardOf(entry, cardsForPay)
    ? foreignWallets.filter((w) => !currency || w.currency === currency) : [];
  const [foreignId, setForeignId] = useState(entry.paidFromWallet ?? '');
  const foreignCard = foreignForPay.find((w) => w.id === foreignId);
  const payingOnCard = canPayOnCard && onCard && !walletPerson;
  const isPartial = !payingOnCard && (currency ? native : amount) > 0 && !willComplete;
  const canConfirm = amount > 0 && (!currency || native > 0);
  const nativeArg = currency ? native : undefined;

  // A card's fatura: what the app knows is in it (parcelas, recurring charges,
  // à vista purchases). The rest of the statement isn't logged — the amount
  // typed above is the truth, this is the part that can be explained.
  const allEntries = useFinancialStore((s) => s.entries);
  const walletEarnings = useFinancialStore((st) => st.walletEarnings);
  const updateEntry = useFinancialStore((s) => s.updateEntry);
  const walletBalance = walletPerson ? walletSummary(allEntries, walletPerson, walletEarnings).balance : 0;
  const cards = useCreditCardStore((s) => s.cards);
  const faturaCardId = currency ? undefined : faturaCardOf(entry, cards);
  const charges = faturaCardId ? faturaCharges(faturaCardId, entry.year, entry.month, allEntries, cards) : [];
  const known = faturaKnownTotal(charges);
  const faturaCard = cards.find((c) => c.id === faturaCardId);

  // Paid more than the plan: either the fatura really was bigger (charges not
  // logged), or it was paid adiantado and the extra comes off the next fatura(s).
  const recordAdvance = useFinancialStore((s) => s.recordAdvance);
  const generateFromTemplates = useFinancialStore((s) => s.generateFromTemplates);
  const templates = useTemplateStore((s) => s.templates);
  useEffect(() => {
    // The next fatura may come from a template whose month isn't open yet.
    if (!faturaCardId) return;
    const next = nextMonthOf(entry.year, entry.month);
    // Only the templates scheduled for that month: passing them all created a copy of
    // every recurring bill there (IPVA Cotas 2026 in jan/27, for one).
    generateFromTemplates(next.year, next.month, useTemplateStore.getState().getTemplatesForMonth(next.year, next.month));
  }, [faturaCardId, entry.year, entry.month, generateFromTemplates, templates]);
  const extra = faturaCardId && !onCard ? Math.max(0, alreadyPaid + amount - entry.plannedAmount) : 0;
  const [advance, setAdvance] = useState(false);
  const adv = extra > 0 && faturaCardId ? advanceTargets(entry, faturaCardId, extra, allEntries, cards) : { targets: [], left: 0 };
  const credit = (entry.advanceCredits ?? []).reduce((s, c) => s + c.amount, 0);
  const creditFrom = (entry.advanceCredits ?? []).map((c) => allEntries.find((e) => e.id === c.fromEntryId)).filter((e): e is MonthlyEntry => !!e);

  // Caixinhas: part (or all) of this payment comes out of money already
  // guardado — recorded as `payment` movements so Resto doesn't count it twice.
  // Each caixinha starts at what's reserved for this fatura (caixinhaPlan).
  const caixinhas = useCaixinhaStore((s) => s.caixinhas);
  const addCaixinhaMovement = useCaixinhaStore((s) => s.addMovement);
  const { plan } = useCaixinhaPlan();
  const usable = !currency && !onCard && !walletPerson && isPayableFromCaixinha(entry)
    ? caixinhas.filter((c) => isOpen(c) && caixinhaTotals(c).balance > 0)
        .sort((a, b) => Number(b.cardId === faturaCardId) - Number(a.cardId === faturaCardId))
    : [];
  const cover = plan.coverByEntry.get(entry.id);
  const [typed, setTyped] = useState<Record<string, number>>({});
  // Each caixinha starts at its suggestion, capped by what earlier rows left of the amount.
  const rows = usable.reduce<{ c: (typeof usable)[number]; balance: number; value: number; reservedHere: number; why: { title: string; label: string; amount: number; entryId?: string }[] }[]>((acc, c) => {
    const left = amount - acc.reduce((s, r) => s + r.value, 0);
    const balance = caixinhaTotals(c).balance;
    const reservedHere = cover?.byCaixinha.get(c.id) ?? 0;
    const value = typed[c.id] ?? caixinhaPrefill({ reservedHere, balance, left, preferred: c.id === preferCaixinhaId, settlesBill: willComplete });
    const take = plan.takes.get(c.id)?.find((tk) => tk.entry?.id === entry.id);
    return [...acc, { c, balance, value, reservedHere, why: take?.slices ?? [] }];
  }, []);
  const fromCaixinha = rows.reduce((s, r) => s + r.value, 0);
  const caixinhaError = rows.find((r) => r.value > r.balance)
    ? t('budgetA.pay.caixinhaShort', { name: rows.find((r) => r.value > r.balance)!.c.name, balance: formatBRL(rows.find((r) => r.value > r.balance)!.balance) })
    : fromCaixinha > amount ? t('budgetA.pay.caixinhaOver') : null;

  function confirm(markComplete: boolean) {
    if (payingOnCard) {
      payEntryOnCard(entry.id, { creditCardId: cardId, installments, amount, date: paidDate });
      onClose();
      return;
    }
    onConfirm(amount, walletPerson ? true : markComplete, paidDate, nativeArg);
    if (walletPerson) updateEntry(entry.id, { paidFromWallet: walletPerson });
    else if (isForeignWalletId(entry.paidFromWallet)) updateEntry(entry.id, { paidFromWallet: undefined }); // this month from the account
    if (advance && adv.targets.length > 0) {
      recordAdvance(entry.id, adv.targets.map((tg) => ({ entryId: tg.entry.id, amount: tg.amount })));
    }
    for (const r of rows) {
      if (r.value > 0) addCaixinhaMovement(r.c.id, { type: 'payment', amount: r.value, date: paidDate, entryId: entry.id, note: entry.name });
    }
    onClose();
  }

  return (
    <Modal title={t('budgetA.pay.title')} onClose={onClose} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          <span className="font-semibold">{entry.name}</span>
          <span className="text-slate-400 dark:text-slate-500">
            {' '}· {t('budgetA.pay.planned')} {currency && nativePlanned > 0 ? `${formatCurrency(nativePlanned, currency)} (~${formatBRL(entry.plannedAmount)})` : formatBRL(entry.plannedAmount)}
          </span>
        </p>

        {hasProgress && (
          <div className="bg-amber-50 dark:bg-amber-400/10 border border-amber-100 dark:border-amber-400/20 rounded-xl px-3 py-2 text-xs">
            {currency && nativePlanned > 0 ? (
              <>
                <span className="text-amber-700 dark:text-amber-400 font-medium">{t('budgetA.pay.alreadyPaid')} {formatCurrency(nativeAlready, currency)} ({formatBRL(alreadyPaid)})</span>
                <span className="text-amber-500 dark:text-amber-500/80"> · {t('budgetA.pay.remaining')} {formatCurrency(nativeRemaining, currency)}</span>
              </>
            ) : (
              <>
                <span className="text-amber-700 dark:text-amber-400 font-medium">{t('budgetA.pay.alreadyPaid')} {formatBRL(alreadyPaid)}</span>
                <span className="text-amber-500 dark:text-amber-500/80"> · {t('budgetA.pay.remaining')} {formatBRL(remaining)}</span>
              </>
            )}
          </div>
        )}

        {walletsForPay.length + foreignForPay.length > 0 && (
          <div>
            <label htmlFor="pay-from" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('budgetA.pay.paidWith')}</label>
            <select
              id="pay-from"
              value={foreignCard?.id ?? walletPerson}
              onChange={(e) => {
                const foreign = isForeignWalletId(e.target.value);
                setForeignId(foreign ? e.target.value : '');
                setWalletPerson(foreign ? '' : e.target.value);
                if (e.target.value) setOnCard(false);
              }}
              className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('budgetA.pay.myAccount')}</option>
              {walletsForPay.map((p) => (
                <option key={p} value={p}>👛 {t('dash.walletOf', { name: personName(p).split(' ')[0] })}</option>
              ))}
              {foreignForPay.map((w) => <option key={w.id} value={w.id}>💳 {w.name}</option>)}
            </select>
            {walletPerson && (
              <p className={`text-xs mt-1 ${walletBalance < amount ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400 dark:text-slate-500'}`}>
                {t('budgetA.pay.walletHint', { name: personName(walletPerson).split(' ')[0], balance: formatBRL(walletBalance) })}
              </p>
            )}
          </div>
        )}

        {foreignCard ? <PayWithForeignCard key={foreignCard.id} entry={entry} wallet={foreignCard} onClose={onClose} /> : <>
        {canPayOnCard && !walletPerson && (
          <CardPaymentFields
            entry={entry}
            cards={cardsForPay}
            onCard={onCard}
            setOnCard={setOnCard}
            cardId={cardId}
            setCardId={setCardId}
            installments={installments}
            setInstallments={(n) => setInstallments(Math.min(MAX_INSTALLMENTS, Math.max(1, n)))}
            amount={amount}
            date={paidDate}
          />
        )}

        {currency && (
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
              {hasProgress ? t('budgetA.pay.paidNowIn', { currency }) : t('budgetA.pay.howMuchIn', { currency })}
            </label>
            <AmountInput value={native} onChange={changeNative} currency={currency} placeholder={formatCurrency(0, currency)} className="w-full" autoFocus />
            {native > 0 && isPartial && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 font-medium">
                {t('budgetA.pay.partialLeft')} {formatCurrency(nativePlanned - (nativeAlready + native), currency)}
              </p>
            )}
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">
            {currency ? t('budgetA.pay.fromAccount') : payingOnCard ? t('budgetA.pay.cardAmount') : hasProgress ? t('budgetA.pay.paidNow') : t('budgetA.pay.howMuch')}
          </label>
          <AmountInput value={amount} onChange={currency ? changeBRL : setAmount} className="w-full" autoFocus={!currency} />
          {currency && native > 0 && amount > 0 && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t('budgetA.pay.effectiveRate')} R$ {(amount / native).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
              {rate > 0 && <> · {t('budgetA.pay.todayRate')} R$ {rate.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</>}
            </p>
          )}
          {!currency && amount > 0 && isPartial && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 font-medium">
              {t('budgetA.pay.partialLeft')} {formatBRL(entry.plannedAmount - (alreadyPaid + amount))}
            </p>
          )}
          {!currency && !payingOnCard && amount > 0 && !isPartial && alreadyPaid + amount !== entry.plannedAmount && extra === 0 && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t('budgetA.pay.difference', { amount: formatBRL(Math.abs(alreadyPaid + amount - entry.plannedAmount)) })}
            </p>
          )}
        </div>

        {credit > 0 && (
          <p className="text-xs text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-400/10 rounded-lg px-3 py-2">
            {t('budgetA.pay.alreadyDiscounted', { amount: formatBRL(credit) })}
            {creditFrom.length > 0 && ` ${t('budgetA.pay.inBillOf', { months: creditFrom.map((e) => shortMonthLabel(e.year, e.month)).join(', ') })}`}.
          </p>
        )}

        {extra > 0 && (
          <fieldset className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2.5 space-y-2">
            <legend className="px-1 text-xs font-medium text-slate-600 dark:text-slate-300">{t('budgetA.pay.abovePlan', { amount: formatBRL(extra) })}</legend>
            <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input type="radio" name="pay-extra" checked={!advance} onChange={() => setAdvance(false)} className="mt-0.5 accent-sky-600" />
              <span>{t('budgetA.pay.billBigger')}<span className="block text-xs text-slate-400 dark:text-slate-500">{t('budgetA.pay.billBiggerHint')}</span></span>
            </label>
            <label className={`flex items-start gap-2 text-sm cursor-pointer ${adv.targets.length ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400 dark:text-slate-500 cursor-not-allowed'}`}>
              <input type="radio" name="pay-extra" checked={advance} disabled={adv.targets.length === 0} onChange={() => setAdvance(true)} className="mt-0.5 accent-sky-600" />
              <span>
                {t('budgetA.pay.paidAhead')}
                <span className="block text-xs text-slate-400 dark:text-slate-500">
                  {adv.targets.length === 0
                    ? t('budgetA.pay.noNextBill', { card: faturaCard?.name ?? t('budgetA.pay.cardFallback') })
                    : adv.targets.map((tg) => t('budgetA.pay.fromBillOf', { amount: formatBRL(tg.amount), month: shortMonthLabel(tg.entry.year, tg.entry.month) })).join(' + ')}
                  {adv.targets.length > 0 && adv.left > 0 && ` · ${t('budgetA.pay.doesNotFit', { amount: formatBRL(adv.left) })}`}
                </span>
              </span>
            </label>
          </fieldset>
        )}

        {faturaCardId && (
          <FaturaChargesList
            charges={charges}
            cardName={faturaCard?.name ?? t('budgetA.pay.cardFallback')}
            paying={alreadyPaid + amount + credit - (advance ? extra - adv.left : 0)}
            onUseKnown={known > 0 && known !== amount + alreadyPaid ? () => setAmount(Math.max(0, known - alreadyPaid)) : undefined}
          />
        )}

        {rows.length > 0 && (
          <div className="rounded-xl border border-sky-100 dark:border-sky-400/20 bg-sky-50/60 dark:bg-sky-400/10 px-3 py-2.5 space-y-2.5">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {cover?.total ? t('budgetA.pay.takeFromCaixinha', { amount: formatBRL(cover.total) }) : t('budgetA.pay.payWithCaixinha')}
            </p>
            {rows.map((r) => (
              <div key={r.c.id} className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-600 dark:text-slate-300 flex-1 min-w-0 truncate">
                    <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ background: r.c.color }} />
                    {r.c.name} <span className="text-slate-400 dark:text-slate-500">· {t('budgetA.pay.has', { amount: formatBRL(r.balance) })}</span>
                  </span>
                  <AmountInput
                    value={r.value}
                    onChange={(v) => setTyped((prev) => ({ ...prev, [r.c.id]: v }))}
                    className="w-32"
                    showZero
                    aria-label={t('budgetA.pay.fromCaixinhaNamed', { name: r.c.name })}
                  />
                </div>
                {r.why.length > 0 && (
                  <p className="text-[11px] text-sky-700/80 dark:text-sky-300/80 leading-snug">
                    {faturaCardId ? t('budgetA.pay.reservedBill') : t('budgetA.pay.reservedEntry')}: {r.why.map((w) => (w.entryId ? formatBRL(w.amount) : `${w.title} ${w.label} ${formatBRL(w.amount)}`)).join(' · ')}
                    {r.reservedHere > r.why.reduce((s, w) => s + w.amount, 0) && ` · ${t('budgetA.pay.plusEarlier')}`}
                  </p>
                )}
              </div>
            ))}
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('budgetA.pay.fromCaixinha')} <span className="font-semibold text-slate-700 dark:text-slate-200">{formatBRL(fromCaixinha)}</span>
              {' '}· {t('budgetA.pay.fromAccountShort')} <span className="font-semibold text-slate-700 dark:text-slate-200">{formatBRL(Math.max(0, amount - fromCaixinha))}</span>
            </p>
            {caixinhaError && <p className="text-xs text-red-500 dark:text-red-400">{caixinhaError}</p>}
          </div>
        )}

        <div>
          <label htmlFor="pay-date" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{payingOnCard ? t('budgetA.pay.purchaseDate') : t('budgetA.form.paidDate')}</label>
          <input
            id="pay-date"
            type="date"
            value={paidDate}
            max={today}
            onChange={(e) => setPaidDate(e.target.value)}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {!dateValid && (
            <p className="text-xs text-red-500 dark:text-red-400 mt-1">{t('budgetA.pay.invalidDate')}</p>
          )}
        </div>

        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50 transition-colors">
            {t('common.cancel')}
          </button>
          <button
            onClick={() => confirm(willComplete)}
            disabled={!canConfirm || !dateValid || !!caixinhaError || (payingOnCard && !cardId)}
            className={`flex-1 text-white rounded-xl py-2.5 text-sm font-medium transition-colors disabled:opacity-50 ${
              isPartial ? 'bg-amber-500 hover:bg-amber-600' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {payingOnCard ? t('budgetA.pay.confirmCard') : isPartial ? t('budgetA.pay.registerPartial') : t('budgetA.pay.confirmPaid')}
          </button>
        </div>

        {isPartial && (
          <button
            onClick={() => { if (dateValid && !caixinhaError) confirm(true); }}
            className="w-full text-center text-xs text-slate-400 dark:text-slate-500 hover:text-slate-600 hover:dark:text-slate-300 transition-colors"
          >
            {t('budgetA.pay.completeAnyway')}
          </button>
        )}

        {hasProgress && (
          <button
            onClick={() => { onReset(); onClose(); }}
            className="w-full text-center text-xs text-slate-400 dark:text-slate-500 hover:text-red-500 hover:dark:text-red-400 transition-colors"
          >
            {t('budgetA.pay.removePayment')}
          </button>
        )}
        </>}
      </div>
    </Modal>
  );
}
