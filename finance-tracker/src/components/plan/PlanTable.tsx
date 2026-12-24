import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { useCategoryStore } from '../../store/categoryStore';
import { categorySummary, ymKey, type CategoryPlan, type PlanCategory, type PlanLine } from '../../selectors/categoryPlan';
import type { YearMonth } from '../../selectors/categorySpend';
import { formatPercent } from '../../utils/formatters';
import { LimitBar } from './LimitBar';
import { LimitCell } from './LimitCell';
import { formatWhole, STATUS_TEXT } from './planUi';
import { t } from '../../i18n';

export type LimitTarget = { categoryId: string; subcategoryId?: string };

interface Props {
  plan: CategoryPlan;
  month: YearMonth;
  /** A finished month can't be changed. */
  readOnly: boolean;
  onOptions: (target: LimitTarget) => void;
}

const weight = (r: PlanCategory) => categorySummary(r).limit ?? -1;

/** One line per category, which opens into its subcategories. Remount it per month (`key`). */
export function PlanTable({ plan, month, readOnly, onOptions }: Props) {
  const { categories, subcategories } = useCategoryStore();
  // Biggest limits first, then what costs the most. Fixed while the month is open, so a line
  // doesn't jump away when its limit is typed.
  const [order] = useState(() =>
    [...plan.rows].sort((a, b) => weight(b) - weight(a) || b.used - a.used || b.average - a.average).map((r) => r.categoryId));
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const at = (r: PlanCategory) => { const i = order.indexOf(r.categoryId); return i < 0 ? order.length : i; };
  const rows = [...plan.rows].sort((a, b) => at(a) - at(b));
  const expandable = rows.filter((r) => r.subs.length > 0);
  const allOpen = expandable.length > 0 && expandable.every((r) => open.has(r.categoryId));

  const toggle = (id: string) => setOpen((s) => {
    const next = new Set(s);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm">
      <div className="flex items-center justify-between gap-3 px-3 sm:px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('limits.categories')}</h2>
        {expandable.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(allOpen ? new Set() : new Set(expandable.map((r) => r.categoryId)))}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
          >
            {allOpen ? t('limits.collapseAll') : t('limits.expandAll')}
          </button>
        )}
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => {
          const cat = categories.find((c) => c.id === r.categoryId);
          const isOpen = open.has(r.categoryId);
          const subs = r.subs;
          const subOver = subs.some((s) => s.status === 'over') && categorySummary(r).status !== 'over';
          const facts = r.average > 0 || r.shoppingCount > 0 || (r.limit !== undefined && r.subsLimit > r.limit);
          return (
            <li key={r.categoryId}>
              <Row
                line={r}
                shown={categorySummary(r)}
                name={cat?.name ?? ''}
                icon={cat?.icon}
                month={ymKey(month)}
                readOnly={readOnly}
                onOptions={onOptions}
                open={isOpen}
                onToggle={subs.length > 0 || facts ? () => toggle(r.categoryId) : undefined}
                warning={subOver ? t('limits.subOver') : undefined}
              />
              {isOpen && (
                <div className="pb-2 bg-slate-50/70 dark:bg-slate-800/20">
                  <ul>
                    {subs.map((s) => (
                      <li key={s.subcategoryId}>
                        <Row line={s} shown={s} name={subcategories.find((x) => x.id === s.subcategoryId)?.name ?? ''} month={ymKey(month)} readOnly={readOnly} onOptions={onOptions} small />
                      </li>
                    ))}
                  </ul>
                  {facts && <Facts row={r} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What helps to choose the limit; only in the opened category. */
function Facts({ row }: { row: PlanCategory }) {
  return (
    <div className="pt-1 pr-3 sm:pr-4 pl-8 sm:pl-9 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
      {row.limit !== undefined && row.subsLimit > row.limit && (
        <span className="text-amber-600 dark:text-amber-400">{t('limits.subsOver', { subs: formatWhole(row.subsLimit), limit: formatWhole(row.limit) })}</span>
      )}
      {row.average > 0 && <span>{t('limits.average', { amount: formatWhole(row.average) })}</span>}
      {row.shoppingCount > 0 && (
        <Link to="/shopping" className="hover:underline">{t('limits.shopping', { count: row.shoppingCount, amount: formatWhole(row.shopping) })}</Link>
      )}
    </div>
  );
}

interface RowProps {
  line: PlanLine;
  /** The figures to show: a category can stand for its subcategories' limits. */
  shown: PlanLine;
  name: string;
  icon?: string;
  month: string;
  readOnly: boolean;
  onOptions: Props['onOptions'];
  open?: boolean;
  onToggle?: () => void;
  warning?: string;
  small?: boolean;
}

/**
 * name · bar · % · used / limit · left. On a phone the bar and what is left go to a second line.
 */
function Row({ line, shown, name, icon, month, readOnly, onOptions, open, onToggle, warning, small }: RowProps) {
  const has = shown.limit !== undefined;
  const label = (
    <>
      {warning && <span title={warning} className="shrink-0 text-red-500 dark:text-red-400"><AlertTriangle size={13} aria-label={warning} /></span>}
      <span className="truncate">{icon && <span className="mr-1.5">{icon}</span>}{name}</span>
    </>
  );
  const nameCls = `min-w-0 flex items-center gap-1.5 text-left text-slate-700 dark:text-slate-200 ${small ? 'text-xs' : 'text-sm font-medium'}`;
  return (
    <div
      className={`grid items-center gap-x-3 gap-y-1.5 px-3 sm:px-4 text-xs grid-cols-[minmax(0,1fr)_auto_1.75rem] sm:grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_2.5rem_10.5rem_6rem_1.75rem] ${small ? 'py-1.5' : 'py-2.5'}`}
    >
      {onToggle ? (
        <button type="button" onClick={onToggle} aria-expanded={open} aria-label={t('limits.subsAria', { name })} className={nameCls}>
          <ChevronRight size={14} className={`shrink-0 text-slate-400 dark:text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`} />
          {label}
        </button>
      ) : (
        <span className={`${nameCls} pl-5`}>{label}</span>
      )}
      {/* Phone: one line of its own, so every bar has the same length. */}
      <div className={`order-4 col-span-3 pl-5 items-center gap-3 sm:contents ${has ? 'flex' : 'hidden'}`}>
        <div className="flex-1 min-w-0 sm:order-2" onClick={onToggle}>
          {has && <LimitBar line={shown} className={small ? 'h-1.5' : 'h-2.5'} />}
        </div>
        <span className={`hidden sm:block sm:order-3 text-right font-semibold tabular-nums ${STATUS_TEXT[shown.status]}`}>
          {has && (shown.limit! > 0 ? formatPercent(shown.used, shown.limit!) : '—')}
        </span>
        <span className={`w-24 sm:w-auto sm:order-5 text-right font-semibold tabular-nums whitespace-nowrap ${STATUS_TEXT[shown.status]}`}>
          {has && (shown.left! < 0 ? t('limits.over', { amount: formatWhole(-shown.left!) }) : t('limits.left', { amount: formatWhole(shown.left!) }))}
        </span>
      </div>
      <div className="order-2 sm:order-4 flex items-center justify-end gap-1.5 tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
        {(has || shown.used !== 0) && <span>{formatWhole(shown.used)}</span>}
        {has && <span className="text-slate-300 dark:text-slate-600">/</span>}
        <LimitCell line={line} name={name} month={month} fromSubs={has ? shown.limit : undefined} readOnly={readOnly} />
      </div>
      <span className="order-3 sm:order-6 flex justify-end">
        {!readOnly && line.limit !== undefined && (
          <button
            type="button"
            onClick={() => onOptions({ categoryId: line.categoryId, subcategoryId: line.subcategoryId })}
            aria-label={t('limits.editAria', { name })}
            title={t('limits.options')}
            className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
          >
            <SlidersHorizontal size={13} />
          </button>
        )}
      </span>
    </div>
  );
}
