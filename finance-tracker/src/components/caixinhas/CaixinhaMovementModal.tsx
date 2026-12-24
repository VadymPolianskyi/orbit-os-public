import { useMemo, useState } from 'react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { useFinancialStore } from '../../store/financialStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import type { Caixinha, CaixinhaMovement } from '../../types';
import { formatBRL } from '../../utils/formatters';
import { getTodayISO } from '../../utils/dateUtils';
import {
  caixinhaPlan, caixinhaTotals, faturaMonthFor, withdrawnFrom, NO_CARD_DAYS, reservationContext, reservationOf, nextMonthOf, owedOn, reservableEntries, reservableItems, shortMonthLabel, ymKey,
} from '../../selectors/caixinhaSelectors';
import { useCaixinhaPlan } from '../../hooks/useCaixinhaFlow';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { ReservationPicker, type PickerOption } from './ReservationPicker';
import { t } from '../../i18n';

const INPUT =
  'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500';

interface Props {
  caixinha: Caixinha;
  mode: 'deposit' | 'withdrawal';
  /** Pre-select what the deposit is for: 'fatura:2027-01', 'purchase:<id>', 'plan:<id>', 'entry:<id>' or 'free'. */
  target?: string;
  /** Edit this guardado/resgate instead of adding one. */
  movement?: CaixinhaMovement;
  onClose: () => void;
}

/** The picker key a saved deposit is reserved for. */
function targetOf(m: CaixinhaMovement): string {
  if (m.faturaYm) return `fatura:${m.faturaYm}`;
  if (m.purchaseEntryId) return `purchase:${m.purchaseEntryId}`;
  if (m.installmentPlanId) return `plan:${m.installmentPlanId}`;
  if (m.forEntryIds?.length) return `entry:${m.forEntryIds[0]}`;
  return 'free';
}

/** Guardar (account → caixinha, optionally reserved for a purchase or a fatura) or resgatar (caixinha → account). */
export function CaixinhaMovementModal({ caixinha, mode: initialMode, target: targetProp, movement, onClose }: Props) {
  const addMovement = useCaixinhaStore((s) => s.addMovement);
  const updateMovement = useCaixinhaStore((s) => s.updateMovement);
  const initialTarget = movement ? targetOf(movement) : targetProp;
  const caixinhas = useCaixinhaStore((s) => s.caixinhas);
  const entries = useFinancialStore((s) => s.entries);
  const updateEntry = useFinancialStore((s) => s.updateEntry);
  const cards = useCreditCardStore((s) => s.cards);
  const card = cards.find((c) => c.id === caixinha.cardId);
  const [mode, setMode] = useState(initialMode);
  // Editing a resgate: its own amount is back on the table.
  const balance = caixinhaTotals(caixinha).balance + (movement?.type === 'withdrawal' ? movement.amount : 0);
  const today = getTodayISO();
  const [date, setDate] = useState(movement?.date ?? today);
  const [note, setNote] = useState(movement?.note ?? '');

  // What a deposit can be reserved for: the next faturas, or a purchase/plan with parcelas to come.
  const faturaOptions = useMemo(() => {
    if (!card) return [];
    const first = faturaMonthFor(card, today);
    const second = nextMonthOf(first.year, first.month);
    const third = nextMonthOf(second.year, second.month);
    return [first, second, third].map((m) => ({ key: `fatura:${ymKey(m.year, m.month)}`, label: t('caixinha.faturaOf', { month: shortMonthLabel(m.year, m.month) }), ym: m }));
  }, [card, today]);
  // Card purchases still to be paid on a fatura — on every card, so a plain caixinha
  // (Compras no ML) can hold a Mercado Pago or Nubank purchase too. Newest first.
  const items = useMemo(
    () => reservableItems(undefined, entries, cards, caixinhas, today),
    [entries, cards, caixinhas, today],
  );
  // Planned lançamentos (Faxina, Banho do Ozzy…) paid from the account, this month and the next two.
  const { plan } = useCaixinhaPlan();
  const planned = useMemo(() => reservableEntries(entries, getCurrentYearMonth()), [entries]);
  const toReserve = (key: string) => {
    if (key.startsWith('entry:')) {
      const e = planned.find((x) => x.id === key.slice(6));
      return e ? Math.max(0, owedOn(e) - (plan.coverByEntry.get(e.id)?.total ?? 0)) : 0;
    }
    const it = items.find((i) => i.key === key);
    return it ? Math.max(0, it.remaining - it.alreadyReserved) : 0;
  };
  const [target, setTarget] = useState(initialTarget ?? faturaOptions[0]?.key ?? 'free');

  // Resgate: which guardado the money comes out of. Taking it from one releases that reservation.
  const sources = useMemo(() => {
    const ctx = reservationContext(entries, cards);
    return caixinha.movements
      .filter((m) => m.type === 'deposit')
      .map((m) => {
        const r = reservationOf(m, caixinha, ctx);
        const left = m.amount - withdrawnFrom(caixinha, m.id) + (movement?.fromDepositId === m.id ? movement.amount : 0);
        return { id: m.id, title: r?.orphan ? (m.note ?? r.title) : r?.title, left, date: m.date };
      })
      .filter((x) => x.title && (x.left > 0 || x.id === movement?.fromDepositId))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [caixinha, entries, cards, movement]);
  // Livre before this resgate: editing one, what it took doesn't count against itself.
  const freeNow = useMemo(() => {
    const before = movement?.type === 'withdrawal'
      ? caixinhaPlan(
          caixinhas.map((c) => (c.id === caixinha.id ? { ...c, movements: c.movements.filter((m) => m.id !== movement.id) } : c)),
          entries, cards, getCurrentYearMonth(),
        )
      : plan;
    return Math.max(0, balance - (before.reserved.get(caixinha.id) ?? 0));
  }, [movement, caixinhas, caixinha.id, entries, cards, plan, balance]);
  const [source, setSource] = useState(() =>
    movement ? movement.fromDepositId ?? 'free' : freeNow > 0 || sources.length === 0 ? 'free' : sources[0].id);
  // A resgate can't take more than its source holds: the rest would come out of money
  // still shown as reserved for something else. A move between caixinhas has no source.
  const limitOf = (key: string) =>
    movement?.transferId || sources.length === 0 ? balance
      : key === 'free' ? freeNow
      : Math.min(balance, sources.find((x) => x.id === key)?.left ?? 0);
  const limit = limitOf(source);
  const [amount, setAmount] = useState(() =>
    movement ? movement.amount : initialMode === 'withdrawal' ? limit : initialTarget ? toReserve(initialTarget) : 0);

  const isDeposit = mode === 'deposit';
  const tooMuch = !isDeposit && amount > limit;
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today;
  const item = items.find((i) => i.key === target);
  // An avulso logged without a card: which card it really went on (saved onto the purchase).
  const [chargeCardId, setChargeCardId] = useState(caixinha.cardId ?? '');
  const needsCard = isDeposit && !!item?.noCard;
  const can = amount > 0 && !tooMuch && dateValid && (!needsCard || !!chargeCardId);
  const plannedEntry = target.startsWith('entry:') ? planned.find((e) => e.id === target.slice(6)) : undefined;

  const pickerOptions = useMemo<PickerOption[]>(() => {
    const now = getCurrentYearMonth();
    const thisMonth = ymKey(now.year, now.month);
    const cardOf = (id: string) => cards.find((c) => c.id === id);
    const out: PickerOption[] = items.map((i) => {
      const ym = i.date.slice(0, 7);
      const c = cardOf(i.cardId);
      const day = Number(i.date.slice(8, 10));
      const held = i.alreadyReserved > 0 ? t('caixinha.alreadyHeld', { amount: formatBRL(i.alreadyReserved) }) : '';
      const when = `${day} ${shortMonthLabel(Number(ym.slice(0, 4)), Number(ym.slice(5))).split('/')[0]}`;
      if (i.noCard) {
        return {
          key: i.key,
          section: t('caixinha.secNoCard', { days: NO_CARD_DAYS }),
          title: i.title,
          detail: t('caixinha.loggedNoCard', { when, held }),
          amount: i.remaining,
          keywords: 'sem cartao debito pix conta',
        };
      }
      const how = i.avista
        ? t('caixinha.avistaFatura', { month: shortMonthLabel(Number(i.faturaYm!.slice(0, 4)), Number(i.faturaYm!.slice(5))) })
        : `${i.parcelas}× ${formatBRL(i.monthly)}`;
      return {
        key: i.key,
        section: ym === thisMonth ? t('caixinha.secCardThisMonth') : t('caixinha.secCardMonth', { month: shortMonthLabel(Number(ym.slice(0, 4)), Number(ym.slice(5))) }),
        title: i.title,
        detail: `${c?.name ?? t('caixinha.card')} · ${when} · ${how}${held}`,
        amount: i.remaining,
        keywords: `cartao ${i.avista ? 'a vista' : 'parcelado parcelas'}`,
        color: c?.color,
      };
    });
    for (const f of faturaOptions) out.push({ key: f.key, section: t('caixinha.secFatura', { card: card?.name ?? t('caixinha.cardLower') }), title: f.label, color: card?.color });
    for (const e of planned) {
      const held = plan.coverByEntry.get(e.id)?.total ?? 0;
      out.push({
        key: `entry:${e.id}`,
        section: t('caixinha.secPlanned'),
        title: e.name,
        detail: `${shortMonthLabel(e.year, e.month)}${held > 0 ? t('caixinha.alreadyHeld', { amount: formatBRL(held) }) : ''}`,
        amount: owedOn(e),
        keywords: 'planejado',
      });
    }
    if (movement && initialTarget && initialTarget !== 'free' && !out.some((o) => o.key === initialTarget)) {
      const r = reservationOf(movement, caixinha, reservationContext(entries, cards));
      out.unshift({ key: initialTarget, section: t('caixinha.secCurrent'), title: r?.title ?? movement.note ?? t('caixinha.currentReservation') });
    }
    out.push({ key: 'free', section: t('caixinha.secNoTarget'), title: t('caixinha.freeNoTarget'), detail: t('caixinha.decideOnPay') });
    return out;
  }, [items, faturaOptions, planned, plan, cards, card, movement, initialTarget, caixinha, entries]);

  function pickTarget(key: string) {
    setTarget(key);
    if (movement) return; // editing: the amount guardado is a fact, the purpose is what changes
    const rest = toReserve(key);
    if (rest > 0) setAmount(rest);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!can) return;
    const reservation: Partial<CaixinhaMovement> = {
      faturaYm: undefined, purchaseEntryId: undefined, installmentPlanId: undefined, forEntryIds: undefined,
    };
    if (movement && target === initialTarget) {
      // Purpose untouched: keep it exactly (Ozzy's deposit covers two lançamentos).
      reservation.faturaYm = movement.faturaYm;
      reservation.purchaseEntryId = movement.purchaseEntryId;
      reservation.installmentPlanId = movement.installmentPlanId;
      reservation.forEntryIds = movement.forEntryIds;
    } else if (isDeposit) {
      if (target.startsWith('fatura:')) reservation.faturaYm = target.slice(7);
      else if (target.startsWith('purchase:')) reservation.purchaseEntryId = target.slice(9);
      else if (target.startsWith('plan:')) reservation.installmentPlanId = target.slice(5);
      else if (target.startsWith('entry:')) reservation.forEntryIds = [target.slice(6)];
    }
    if (needsCard && item?.purchaseEntryId && target !== initialTarget) {
      // It was on a card after all: say so on the purchase, so its fatura counts it.
      updateEntry(item.purchaseEntryId, { creditCardId: chargeCardId });
    }
    if (movement) {
      updateMovement(caixinha.id, movement.id, {
        amount, date, note: note.trim() || undefined, ...reservation,
        ...(movement.type === 'withdrawal' ? { fromDepositId: source === 'free' ? undefined : source } : {}),
      });
      return onClose();
    }
    addMovement(caixinha.id, {
      type: mode, amount, date,
      note: note.trim() || item?.title || plannedEntry?.name,
      ...reservation,
      ...(mode === 'withdrawal' && source !== 'free' ? { fromDepositId: source } : {}),
    });
    onClose();
  }

  const chips = isDeposit
    // i18n-ignore (money chips)
    ? [{ label: 'R$ 50', value: 5000 }, { label: 'R$ 100', value: 10000 }, { label: 'R$ 200', value: 20000 }]
    : [{ label: t('caixinha.all', { amount: formatBRL(limit) }), value: limit }];

  return (
    <Modal title={movement ? t('caixinha.editTitle', { name: caixinha.name, what: isDeposit ? t('caixinha.whatDeposit') : t('caixinha.whatWithdrawal') }) : caixinha.name} onClose={onClose} size="sm">
      <form onSubmit={save} className="space-y-4">
        <div className={`${movement ? 'hidden' : 'flex'} rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden w-full`}>
          {(['deposit', 'withdrawal'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => { setMode(m); if (m === 'withdrawal' && amount > limit) setAmount(limit); }}
              className={`flex-1 py-1.5 text-xs font-medium ${mode === m ? (m === 'deposit' ? 'bg-sky-600 text-white' : 'bg-amber-500 text-white') : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'}`}
            >
              {m === 'deposit' ? t('caixinha.deposit') : t('caixinha.withdrawToAccount')}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t('caixinha.balanceNow')}<span className="font-semibold text-slate-700 dark:text-slate-200">{formatBRL(balance)}</span>
          {isDeposit ? t('caixinha.leavesResto') : t('caixinha.returnsResto')}
        </p>

        {isDeposit && pickerOptions.length > 1 && (
          <div>
            <label htmlFor="caixinha-target" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('caixinha.whatFor')}</label>
            <ReservationPicker options={pickerOptions} value={target} onChange={pickTarget} />
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {plannedEntry
                ? t('caixinha.hintPlanned', { name: plannedEntry.name })
                : item?.noCard
                ? t('caixinha.hintNoCard')
                : item
                ? item.avista
                  ? t('caixinha.hintAvista', { amount: formatBRL(item.remaining), month: shortMonthLabel(Number(item.faturaYm!.slice(0, 4)), Number(item.faturaYm!.slice(5))) })
                  : t('caixinha.hintParcelas', { amount: formatBRL(item.remaining), count: item.parcelas ?? 0 })
                : target.startsWith('fatura:')
                  ? t('caixinha.hintFatura')
                  : t('caixinha.hintFree')}
            </p>
            {needsCard && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label={t('caixinha.whichCard')}>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t('caixinha.whichCard')}</span>
                {cards.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setChargeCardId(c.id)}
                    aria-pressed={chargeCardId === c.id}
                    className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border ${chargeCardId === c.id
                      ? 'border-sky-400 bg-sky-50 dark:bg-sky-400/10 text-sky-800 dark:text-sky-200 font-medium'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-sky-300'}`}
                  >
                    <span className="w-2 h-2 rounded-full" style={{ background: c.color }} />{c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!isDeposit && sources.length > 0 && (
          <div>
            <label htmlFor="caixinha-source" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('caixinha.fromWhere')}</label>
            <select id="caixinha-source" value={source} onChange={(e) => setSource(e.target.value)} className={INPUT}>
              {(freeNow > 0 || source === 'free') && <option value="free">{t('caixinha.fromFree', { amount: formatBRL(freeNow) })}</option>}
              {sources.map((x) => (
                <option key={x.id} value={x.id}>{t('caixinha.fromDeposit', { title: x.title!, amount: formatBRL(x.left) })}</option>
              ))}
            </select>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {source === 'free' ? t('caixinha.fromFreeHint') : t('caixinha.fromDepositHint')}
            </p>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{isDeposit ? t('caixinha.howMuchDeposited') : t('caixinha.howMuchWithdrawn')}</label>
          <AmountInput value={amount} onChange={setAmount} className="w-full" autoFocus={!(isDeposit && pickerOptions.length > 1)} aria-label={t('caixinha.amountAria')} />
          <div className="flex flex-wrap gap-1.5 mt-2">
            {chips.map((c) => (
              <button key={c.label} type="button" onClick={() => setAmount(c.value)}
                className={`text-xs px-2 py-0.5 rounded-full border ${amount === c.value ? 'border-sky-400 text-sky-700 dark:text-sky-300' : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'} hover:border-sky-300`}>
                {c.label}
              </button>
            ))}
          </div>
          {tooMuch && <p className="text-xs text-red-500 dark:text-red-400 mt-1">{amount > balance ? t('caixinha.onlyHas', { amount: formatBRL(balance) }) : t('caixinha.sourceOnlyHas', { amount: formatBRL(limit) })}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="caixinha-date" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('caixinha.date')}</label>
            <input id="caixinha-date" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className={INPUT} />
          </div>
          <div>
            <label htmlFor="caixinha-note" className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1">{t('caixinha.note')}</label>
            <input id="caixinha-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('caixinha.notePlaceholder')} className={INPUT} />
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-xl py-2.5 text-sm font-medium hover:bg-slate-50 hover:dark:bg-slate-800/50">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!can} className={`flex-1 text-white rounded-xl py-2.5 text-sm font-medium disabled:opacity-50 ${isDeposit ? 'bg-sky-600 hover:bg-sky-700' : 'bg-amber-500 hover:bg-amber-600'}`}>
            {movement ? t('common.save') : isDeposit ? t('caixinha.deposit') : t('caixinha.withdraw')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
