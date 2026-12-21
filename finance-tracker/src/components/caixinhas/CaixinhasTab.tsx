import { useState } from 'react';
import { PiggyBank, Plus, ChevronDown, ChevronRight } from 'lucide-react';
import { useCaixinhaStore } from '../../store/caixinhaStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { formatBRL } from '../../utils/formatters';
import { caixinhaTotals, defaultCaixinhaName, shortMonthLabel } from '../../selectors/caixinhaSelectors';
import { useCaixinhaPlan } from '../../hooks/useCaixinhaFlow';
import { FloatingActions } from '../shared/FloatingActions';
import { CaixinhaCard } from './CaixinhaCard';
import { useCaixinhaActions } from './useCaixinhaActions';
import { t } from '../../i18n';

/**
 * Pagamentos → Caixinhas: where money for card faturas is set aside. Guardado
 * can be reserved for a purchase (its parcelas) or a fatura, so each fatura
 * knows how much to take out.
 */
export function CaixinhasTab() {
  const caixinhas = useCaixinhaStore((s) => s.caixinhas);
  const cards = useCreditCardStore((s) => s.cards);
  const { plan } = useCaixinhaPlan();
  const actions = useCaixinhaActions();
  const [showClosed, setShowClosed] = useState(false);
  const [showHow, setShowHow] = useState(false);

  const open = caixinhas.filter((c) => !c.closedAt);
  const closed = caixinhas.filter((c) => c.closedAt);
  const held = open.reduce((s, c) => s + caixinhaTotals(c).balance, 0);
  const reserved = open.reduce((s, c) => s + Math.min(caixinhaTotals(c).balance, plan.reserved.get(c.id) ?? 0), 0);
  const nextTakes = open.map((c) => plan.takes.get(c.id)?.[0]).filter(Boolean);
  const soonest = nextTakes.sort((a, b) => a!.year * 12 + a!.month - (b!.year * 12 + b!.month))[0];
  const soonestTotal = soonest ? nextTakes.filter((t) => t!.year === soonest.year && t!.month === soonest.month).reduce((s, t) => s + t!.amount, 0) : 0;

  const mainCard = cards.find((c) => c.id === 'card-nubank') ?? cards[0];
  const cardsWithout = cards.filter((card) => !open.some((c) => c.cardId === card.id));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Stat label={t('caixinha.heldNow')} value={formatBRL(held)} hint={t('caixinha.openCount', { count: open.length })} />
          {held > 0 && <Stat label={t('caixinha.reserved')} value={formatBRL(reserved)} hint={t('caixinha.freeHint', { amount: formatBRL(held - reserved) })} />}
          {soonest && <Stat label={t('caixinha.takeIn', { month: shortMonthLabel(soonest.year, soonest.month) })} value={formatBRL(soonestTotal)} tone="sky" />}
        </div>
        <button onClick={() => actions.create(cardsWithout[0] ? { cardId: cardsWithout[0].id } : undefined)} className="flex items-center gap-2 bg-sky-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-sky-700">
          <Plus size={15} />{t('caixinha.newPot')}
        </button>
      </div>

      <div className="text-xs text-slate-500 dark:text-slate-400">
        <button onClick={() => setShowHow((v) => !v)} className="flex items-center gap-1 hover:text-slate-700 hover:dark:text-slate-200">
          {showHow ? <ChevronDown size={13} /> : <ChevronRight size={13} />}{t('caixinha.howItWorks')}
        </button>
        {showHow && (
          <ol className="mt-2 ml-5 list-decimal space-y-1 max-w-2xl">
            <li>{t('caixinha.how1')}</li>
            <li>{t('caixinha.how2')}</li>
            <li>{t('caixinha.how3')}</li>
            <li>{t('caixinha.how4')}</li>
            <li>{t('caixinha.how5')}</li>
          </ol>
        )}
      </div>

      {open.length === 0 ? (
        <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl p-8 text-center">
          <PiggyBank size={32} className="mx-auto text-sky-400 mb-2" />
          <p className="text-sm text-slate-600 dark:text-slate-300 font-medium">{t('caixinha.noneOpen')}</p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 mb-4">{t('caixinha.noneOpenHint')}</p>
          <button
            onClick={() => actions.create({ cardId: mainCard?.id })}
            className="inline-flex items-center gap-2 bg-sky-600 text-white px-4 py-2 rounded-xl text-sm font-medium hover:bg-sky-700"
          >
            <Plus size={15} />{t('caixinha.create', { name: defaultCaixinhaName(mainCard) })}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {open.map((c) => <CaixinhaCard key={c.id} caixinha={c} plan={plan} actions={actions} />)}
        </div>
      )}

      {closed.length > 0 && (
        <div>
          <button onClick={() => setShowClosed((v) => !v)} className="flex items-center gap-1 text-sm font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200">
            {showClosed ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            {t('caixinha.closedList', { count: closed.length, amount: formatBRL(closed.reduce((s, c) => s + caixinhaTotals(c).paid, 0)) })}
          </button>
          {showClosed && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 mt-3">
              {closed.map((c) => <CaixinhaCard key={c.id} caixinha={c} plan={plan} actions={actions} />)}
            </div>
          )}
        </div>
      )}

      <FloatingActions actions={[{ label: t('caixinha.newPot'), icon: <Plus size={18} />, onClick: () => actions.create(), primary: true }]} />
      {actions.modals}
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'sky' }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl px-4 py-3 shadow-sm">
      <div className="text-xs text-slate-400 dark:text-slate-500">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${tone === 'sky' ? 'text-sky-700 dark:text-sky-300' : 'text-slate-800 dark:text-slate-100'}`}>{value}</div>
      {hint && <div className="text-[11px] text-slate-400 dark:text-slate-500">{hint}</div>}
    </div>
  );
}
