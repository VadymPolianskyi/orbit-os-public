import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronDown, ChevronUp, Pencil, Plus, ShoppingCart } from 'lucide-react';
import { useCategoryStore } from '../../store/categoryStore';
import { nextLimitChange, ymKey, type PlanCategory, type PlanLine } from '../../selectors/categoryPlan';
import type { YearMonth } from '../../selectors/categorySpend';
import { formatBRL, formatMonthKey } from '../../utils/formatters';
import type { Category } from '../../types';
import { LimitBar } from './LimitBar';
import { STATUS_TEXT } from './planUi';
import { t } from '../../i18n';

interface Props {
  row: PlanCategory;
  category: Category;
  month: YearMonth;
  /** undefined in a finished month: it can't be changed. */
  onEdit?: (target: { categoryId: string; subcategoryId?: string }) => void;
}

/** One category of the plan page, with its subcategories folded under it. */
export function PlanRow({ row, category, month, onEdit }: Props) {
  const subcategories = useCategoryStore((s) => s.subcategories);
  const hasSubPlan = row.subs.some((s) => s.limit !== undefined);
  const [open, setOpen] = useState(hasSubPlan);
  const nameOf = (id?: string) => subcategories.find((s) => s.id === id)?.name ?? '';
  // With a plan or money first; the untouched ones after, by name as they are kept.
  const subs = [...row.subs].sort((a, b) => Number(b.limit !== undefined) - Number(a.limit !== undefined) || b.used - a.used || b.average - a.average);

  return (
    <li className="p-4">
      <Line line={row} name={`${category.icon ?? ''} ${category.name}`.trim()} month={month} onEdit={onEdit} />
      {row.limit === undefined && row.subsLimit > 0 && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('limits.subsOnly', { amount: formatBRL(row.subsLimit) })}</p>
      )}
      {row.limit !== undefined && row.subsLimit > row.limit && (
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
          <AlertTriangle size={13} className="shrink-0 mt-px" />
          {t('limits.subsOver', { subs: formatBRL(row.subsLimit), limit: formatBRL(row.limit) })}
        </p>
      )}
      {subs.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={t('limits.subsAria', { name: category.name })}
          className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200"
        >
          {open ? <ChevronUp size={13} /> : <ChevronDown size={13} />} {t('limits.subs')}
        </button>
      )}
      {open && (
        <ul className="mt-2 pl-3 sm:pl-5 border-l border-slate-100 dark:border-slate-800 space-y-3">
          {subs.map((s) => (
            <li key={s.subcategoryId}>
              <Line line={s} name={nameOf(s.subcategoryId)} month={month} onEdit={onEdit} small />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function Line({ line, name, month, onEdit, small }: { line: PlanLine; name: string; month: YearMonth; onEdit?: Props['onEdit']; small?: boolean }) {
  const limits = useCategoryStore((s) => s.categoryLimits);
  const has = line.limit !== undefined;
  const next = has && !line.row?.onlyMonth ? nextLimitChange(limits, line.categoryId, line.subcategoryId, ymKey(month)) : undefined;
  const afterShopping = has ? line.left! - line.shopping : 0;
  const target = { categoryId: line.categoryId, subcategoryId: line.subcategoryId };
  const facts = [
    line.spent !== 0 && t('limits.spent', { amount: formatBRL(line.spent) }),
    line.toPay > 0 && t('limits.toPay', { amount: formatBRL(line.toPay) }),
    line.average > 0 && t('limits.average', { amount: formatBRL(line.average) }),
    line.row?.onlyMonth && t('limits.onlyThisMonth'),
    next && (next.amount === null
      ? t('limits.ends', { month: formatMonthKey(next.from) })
      : t('limits.changesTo', { amount: formatBRL(next.amount), month: formatMonthKey(next.from) })),
  ].filter(Boolean);

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className={`min-w-0 truncate text-slate-700 dark:text-slate-200 ${small ? 'text-xs' : 'text-sm font-medium'}`}>{name}</span>
        <div className="flex items-center gap-2 shrink-0">
          {has && (
            <span className="text-right">
              <span className={`font-semibold tabular-nums ${small ? 'text-xs' : 'text-sm'} ${STATUS_TEXT[line.status]}`}>
                {line.left! < 0 ? t('limits.over', { amount: formatBRL(-line.left!) }) : t('limits.left', { amount: formatBRL(line.left!) })}
              </span>{' '}
              <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap">{t('limits.of', { amount: formatBRL(line.limit!) })}</span>
            </span>
          )}
          {onEdit && (has ? (
            <button
              type="button"
              onClick={() => onEdit(target)}
              aria-label={t('limits.editAria', { name })}
              className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-slate-100 hover:dark:bg-slate-800 transition-colors"
            >
              <Pencil size={13} />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onEdit(target)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 transition-colors"
            >
              <Plus size={12} /> {t('limits.set')}
            </button>
          ))}
        </div>
      </div>
      {has && <div className="mt-1.5"><LimitBar line={line} /></div>}
      {facts.length > 0 && <p className="mt-1 text-xs text-slate-400 dark:text-slate-500 tabular-nums">{facts.join(' · ')}</p>}
      {line.row?.note && <p className="mt-1 text-xs italic text-slate-500 dark:text-slate-400">{line.row.note}</p>}
      {line.shoppingCount > 0 && (
        <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <ShoppingCart size={12} className="shrink-0" />
          <span>
            <Link to="/shopping" className="hover:underline">{t('limits.shopping', { count: line.shoppingCount, amount: formatBRL(line.shopping) })}</Link>
            {has && line.shopping > 0 && (
              <span className={afterShopping < 0 ? 'text-red-600 dark:text-red-400' : ''}>
                {' · '}{afterShopping < 0 ? t('limits.shoppingOver', { amount: formatBRL(-afterShopping) }) : t('limits.shoppingLeft', { amount: formatBRL(afterShopping) })}
              </span>
            )}
          </span>
        </p>
      )}
    </div>
  );
}
