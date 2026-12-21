import type { CreditCard, MonthlyEntry } from '../../types';
import { formatBRL } from '../../utils/formatters';
import { firstInstallmentMonth, installmentAmount, MAX_INSTALLMENTS } from '../../store/cardPurchase';
import { shortMonthLabel, ymIndex } from '../../selectors/caixinhaSelectors';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { t } from '../../i18n';

interface Props {
  entry: MonthlyEntry;
  cards: CreditCard[];
  onCard: boolean;
  setOnCard: (v: boolean) => void;
  cardId: string;
  setCardId: (id: string) => void;
  installments: number;
  setInstallments: (n: number) => void;
  amount: number;
  date: string;
}

/**
 * PayModal's "Pago com: Conta | Cartão" — a planned lançamento paid on a card,
 * à vista or parcelado (store/cardPurchase.ts payEntryOnCard).
 */
export function CardPaymentFields({ entry, cards, onCard, setOnCard, cardId, setCardId, installments, setInstallments, amount, date }: Props) {
  const card = cards.find((c) => c.id === cardId);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const first = validDate ? firstInstallmentMonth(date, card) : undefined;
  const lastIdx = first ? ymIndex(first.year, first.month) + installments - 1 : 0;
  const last = { year: Math.floor(lastIdx / 12), month: (lastIdx % 12) + 1 };
  const reservedIn = useCaixinhaStore((s) => s.caixinhas).filter((c) =>
    !c.closedAt && c.movements.some((m) => m.type === 'deposit' && m.forEntryIds?.includes(entry.id)));

  const tab = (active: boolean) =>
    `flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      active ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200'
    }`;

  return (
    <div className="space-y-2.5">
      <div role="radiogroup" aria-label={t('budgetA.card.paidWith')} className="flex gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
        <button type="button" role="radio" aria-checked={!onCard} onClick={() => setOnCard(false)} className={tab(!onCard)}>{t('budgetA.card.account')}</button>
        <button type="button" role="radio" aria-checked={onCard} onClick={() => setOnCard(true)} className={tab(onCard)}>{t('budgetA.card.card')}</button>
      </div>

      {onCard && (
        <div className="rounded-xl border border-violet-100 dark:border-violet-400/20 bg-violet-50/60 dark:bg-violet-400/10 px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap gap-2">
            <label className="flex-1 min-w-[8rem]">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('budgetA.card.cardLabel')}</span>
              <select
                value={cardId}
                onChange={(e) => setCardId(e.target.value)}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800"
              >
                {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="w-28">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('budgetA.card.installments')}</span>
              <select
                value={installments}
                onChange={(e) => setInstallments(Number(e.target.value))}
                aria-label={t('budgetA.card.installments')}
                className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800"
              >
                {Array.from({ length: MAX_INSTALLMENTS }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n === 1 ? t('budgetA.card.upfront') : `${n}×`}</option>
                ))}
              </select>
            </label>
          </div>
          {first && amount > 0 && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {installments === 1
                ? t('budgetA.card.oneFatura', { month: shortMonthLabel(first.year, first.month), card: card?.name ?? '' })
                : t('budgetA.card.manyFaturas', { n: installments, amount: formatBRL(installmentAmount(amount, installments)), card: card?.name ?? '', from: shortMonthLabel(first.year, first.month), to: shortMonthLabel(last.year, last.month) })}
              {' '}{t('budgetA.card.leavesResto')}
            </p>
          )}
          {reservedIn.length > 0 && (
            <p className="text-[11px] text-sky-700/80 dark:text-sky-300/80 leading-snug">
              {t(installments === 1 ? 'budgetA.card.reservedOne' : 'budgetA.card.reservedMany', { names: reservedIn.map((c) => `«${c.name}»`).join(', ') })}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
