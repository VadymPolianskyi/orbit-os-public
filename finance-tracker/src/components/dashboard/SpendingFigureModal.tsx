import { Pencil } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { AddedByBadge } from '../shared/AddedByBadge';
import { RefundBadge } from '../refund/RefundBadge';
import { useEntryEditor } from '../budget/useEntryEditor';
import { useCategoryStore } from '../../store/categoryStore';
import { useCreditCardStore } from '../../store/creditCardStore';
import { useSavingsStore } from '../../store/savingsStore';
import type { FigureLine, FigureSection } from '../../selectors/spendingFigures';
import { formatBRL } from '../../utils/formatters';
import { t } from '../../i18n';

interface Props {
  title: string;
  monthLabel: string;
  sections: FigureSection[];
  onClose: () => void;
}

/** The transactions behind one of the figures at the top of Gastos avulsos. */
export function SpendingFigureModal({ title, monthLabel, sections, onClose }: Props) {
  const editor = useEntryEditor();
  const total = sections.reduce((s, x) => s + x.total, 0);
  const count = sections.reduce((s, x) => s + x.lines.length, 0);

  return (
    <>
      <Modal title={`${title} · ${monthLabel}`} onClose={onClose} size="lg">
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <span className="text-xl font-bold tabular-nums text-slate-800 dark:text-slate-100">{formatBRL(total)}</span>
          <span className="text-xs text-slate-400 dark:text-slate-500">{t('bspend.fig.lines', { count })}</span>
        </div>

        {sections.length === 0 && (
          <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-8">{t('bspend.fig.empty')}</p>
        )}

        {/* The sum, before lists that can be long. */}
        {sections.length > 1 && (
          <dl className="rounded-xl bg-slate-50 dark:bg-slate-800/50 px-4 py-2 mb-4 text-sm">
            {sections.map((s) => (
              <div key={s.id} className="flex justify-between gap-3 py-1">
                <dt className="text-slate-500 dark:text-slate-400">{t(`bspend.fig.${s.id}`)}</dt>
                <dd className="font-medium tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(s.total)}</dd>
              </div>
            ))}
          </dl>
        )}

        {sections.filter((s) => s.lines.length > 0).map((s) => (
          <section key={s.id} className="-mx-6 mb-3">
            {sections.length > 1 && (
              <h3 className="px-6 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-800/40">
                {t(`bspend.fig.${s.id}`)}
              </h3>
            )}
            <ul className="divide-y divide-slate-50 dark:divide-slate-800/60">
              {s.lines.map((l) => (
                <Line key={l.key} line={l} onEdit={editor.edit} />
              ))}
            </ul>
          </section>
        ))}
      </Modal>
      {editor.element}
    </>
  );
}

function Line({ line, onEdit }: { line: FigureLine; onEdit: ReturnType<typeof useEntryEditor>['edit'] }) {
  const { entry: e, amount } = line;
  const category = useCategoryStore((s) => s.categories.find((c) => c.id === e?.categoryId));
  const cardName = useCreditCardStore((s) => s.cards.find((c) => c.id === e?.creditCardId)?.name);
  const goalName = useSavingsStore((s) => s.goals.find((g) => g.id === line.goalId)?.name);
  const name = e?.name ?? (line.label ? t(`bspend.fig.${line.label}`) : (goalName ?? t('bspend.fig.saving')));
  const [, mm, dd] = line.date?.slice(0, 10).split('-') ?? [];
  const details = [category?.name, e?.creditCardId && `💳 ${cardName ?? t('bspend.card')}`, e && !e.isPaid && !e.creditCardId && t('bspend.fig.unpaid')];

  return (
    <li className="flex items-center gap-3 px-6 py-2.5 group">
      <span className="w-10 flex-shrink-0 text-xs tabular-nums text-slate-400 dark:text-slate-500">{dd && `${dd}/${mm}`}</span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">
          {category && <span className="flex-shrink-0">{category.icon}</span>}
          <span className="truncate">{name}</span>
          {e && <AddedByBadge personId={e.addedBy} size="xs" />}
          {e && <RefundBadge entry={e} />}
        </div>
        {e && <div className="text-xs truncate text-slate-400 dark:text-slate-500">{details.filter(Boolean).join(' · ')}</div>}
      </div>
      <span className="flex-shrink-0 text-sm font-medium tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(amount)}</span>
      {e ? (
        <button
          onClick={() => onEdit(e)}
          title={t('common.edit')}
          className="p-1 flex-shrink-0 rounded text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <Pencil size={13} />
        </button>
      ) : (
        <span className="w-[21px] flex-shrink-0" /> // the pencil's place, so amounts line up
      )}
    </li>
  );
}
