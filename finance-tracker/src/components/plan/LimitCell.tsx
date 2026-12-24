import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { AmountInput } from '../shared/AmountInput';
import { useCategoryStore } from '../../store/categoryStore';
import type { PlanLine } from '../../selectors/categoryPlan';
import { formatWhole } from './planUi';
import { t } from '../../i18n';

interface Props {
  line: PlanLine;
  name: string;
  /** 'YYYY-MM' */
  month: string;
  /** What the subcategories add up to, shown while the category has no limit of its own. */
  fromSubs?: number;
  readOnly: boolean;
}

/** The limit itself: click it, type, Enter. It keeps the note and "only this month" it had. */
export function LimitCell({ line, name, month, fromSubs, readOnly }: Props) {
  const setCategoryLimit = useCategoryStore((s) => s.setCategoryLimit);
  const [draft, setDraft] = useState<number | null>(null);
  const done = useRef(false);

  function finish(amount: number | null) {
    if (done.current) return; // Enter and Escape close the field, which may blur it too
    done.current = true;
    setDraft(null);
    if (!amount || amount === line.limit) return;
    setCategoryLimit({ categoryId: line.categoryId, subcategoryId: line.subcategoryId, month, amount, onlyMonth: line.row?.onlyMonth, note: line.row?.note });
  }

  if (draft !== null) {
    return (
      <form
        className="relative w-28"
        onSubmit={(e) => { e.preventDefault(); finish(draft); }}
        onBlur={() => finish(draft)}
        onKeyDown={(e) => { if (e.key === 'Escape') finish(null); }}
      >
        <AmountInput value={draft} onChange={setDraft} autoFocus aria-label={t('limits.limitOf', { name })} className="w-full !px-2 !py-1 text-right tabular-nums" />
        {line.average > 0 && line.average !== draft && (
          <button
            type="button"
            // Keeps the focus in the field, whose blur would save what was typed.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => finish(line.average)}
            className="absolute right-0 top-full mt-1 z-10 whitespace-nowrap rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-blue-600 dark:text-blue-400 shadow-md"
          >
            {t('limits.useAverage', { amount: formatWhole(line.average) })}
          </button>
        )}
      </form>
    );
  }

  const start = () => { done.current = false; setDraft(line.limit ?? 0); };
  const shown = line.limit ?? fromSubs;
  if (readOnly) return <span className="tabular-nums text-slate-700 dark:text-slate-200">{shown === undefined ? '—' : formatWhole(shown)}</span>;
  if (shown === undefined) {
    return (
      <button type="button" onClick={start} aria-label={t('limits.setAria', { name })} className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 transition-colors">
        <Plus size={12} /> {t('limits.set')}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={start}
      aria-label={t('limits.changeAria', { name })}
      title={line.limit === undefined ? t('limits.fromSubs') : undefined}
      className={`whitespace-nowrap rounded-lg px-2 py-1 tabular-nums border border-dashed border-slate-300 dark:border-slate-600 hover:border-blue-500 hover:dark:border-blue-400 transition-colors ${
        line.limit === undefined ? 'text-slate-400 dark:text-slate-500' : 'font-medium text-slate-700 dark:text-slate-200'
      }`}
    >
      {formatWhole(shown)}
    </button>
  );
}
