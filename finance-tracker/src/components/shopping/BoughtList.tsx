import { useMemo, useState } from 'react';
import { CheckCircle2, Link2, RotateCcw, Trash2, Unlink } from 'lucide-react';
import { useCategoryStore } from '../../store/categoryStore';
import { useFinancialStore } from '../../store/financialStore';
import { useShoppingStore } from '../../store/shoppingStore';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import type { MonthlyEntry, ShoppingItem } from '../../types';
import { EmptyState } from '../shared/EmptyState';
import { IconBtn } from './OpenItemRow';
import { shortDate, signedPct } from './shoppingUi';
import { t } from '../../i18n';

interface Props {
  items: ShoppingItem[]; // already filtered by the page (category / search)
  onLink: (item: ShoppingItem) => void;
  onOpenEntry: (entry: MonthlyEntry) => void;
  onDelete: (item: ShoppingItem) => void;
}

/**
 * Comprados, by month of purchase. Each row shows estimate → real and the
 * lançamento that paid for it; an unlinked one gets an amber "Vincular".
 */
export function BoughtList({ items, onLink, onOpenEntry, onDelete }: Props) {
  const [showDropped, setShowDropped] = useState(false);
  const { reopen } = useShoppingStore();
  const entries = useFinancialStore((s) => s.entries);
  const entryById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries]);

  const bought = items.filter((i) => i.status === 'bought').sort((a, b) => (b.boughtDate ?? '').localeCompare(a.boughtDate ?? ''));
  const dropped = items.filter((i) => i.status === 'dropped');
  const months = useMemo(() => {
    const map = new Map<string, ShoppingItem[]>();
    for (const i of bought) {
      const key = (i.boughtDate ?? '').slice(0, 7) || 'sem data';
      map.set(key, [...(map.get(key) ?? []), i]);
    }
    return [...map.entries()];
  }, [bought]);

  return (
    <div className="space-y-4">
      {bought.length === 0 && <EmptyState icon="🧾" title={t('bshop.nothingBought')} description={t('bshop.nothingBoughtDesc')} />}
      {months.map(([ym, list]) => {
        const real = list.reduce((n, i) => n + (i.actualAmount ?? i.estimate), 0);
        const est = list.reduce((n, i) => n + i.estimate, 0);
        const [y, m] = ym.split('-').map(Number);
        return (
          <section key={ym} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <header className="flex items-baseline justify-between px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{m ? `${monthNameFull(m)} ${y}` : ym}</h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">{formatBRL(real)}</span> · {t('bshop.estimated', { amount: formatBRL(est) })}
              </span>
            </header>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {list.map((i) => (
                <BoughtRow key={i.id} item={i} entry={i.linkedEntryId ? entryById.get(i.linkedEntryId) : undefined} onLink={() => onLink(i)} onOpenEntry={onOpenEntry} onReopen={() => reopen(i.id)} onDelete={() => onDelete(i)} />
              ))}
            </ul>
          </section>
        );
      })}

      {dropped.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowDropped((v) => !v)} className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 hover:dark:text-slate-200">
            {showDropped ? t('bshop.hideDropped', { n: dropped.length }) : t('bshop.showDropped', { n: dropped.length })}
          </button>
          {showDropped && (
            <ul className="mt-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm divide-y divide-slate-100 dark:divide-slate-800">
              {dropped.map((i) => (
                <li key={i.id} className="group flex items-center gap-3 px-4 py-2">
                  <span className="flex-1 text-sm text-slate-400 dark:text-slate-500 line-through truncate">{i.name}</span>
                  <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">{formatBRL(i.estimate)}</span>
                  <IconBtn label={t('bshop.backToList')} onClick={() => reopen(i.id)}><RotateCcw size={14} /></IconBtn>
                  <IconBtn label={t('bshop.delete')} onClick={() => onDelete(i)} danger><Trash2 size={14} /></IconBtn>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function BoughtRow({
  item, entry, onLink, onOpenEntry, onReopen, onDelete,
}: {
  item: ShoppingItem;
  entry: MonthlyEntry | undefined;
  onLink: () => void;
  onOpenEntry: (e: MonthlyEntry) => void;
  onReopen: () => void;
  onDelete: () => void;
}) {
  const { getCategoryById } = useCategoryStore();
  const { unlinkEntry } = useShoppingStore();
  const cat = getCategoryById(item.categoryId);
  const real = item.actualAmount ?? item.estimate;
  const diff = item.estimate > 0 ? (real - item.estimate) / item.estimate : null;

  return (
    <li className="group flex items-center gap-3 px-4 py-2.5">
      <CheckCircle2 size={18} className="shrink-0 text-emerald-500" />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">{item.name}</div>
        <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {cat && <span style={{ color: cat.color }} className="font-medium">{cat.icon ? `${cat.icon} ` : ''}{cat.name}</span>}
          {item.boughtDate && <span>· {shortDate(item.boughtDate)}</span>}
          <span>·</span>
          {entry ? (
            <button
              type="button"
              onClick={() => onOpenEntry(entry)}
              title={t('bshop.openEntry')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 hover:dark:bg-slate-700 max-w-[220px]"
            >
              <Link2 size={11} /> <span className="truncate">{entry.name}</span> <span className="tabular-nums">{formatBRL(entry.actualAmount ?? entry.plannedAmount)}</span>
            </button>
          ) : (
            <button type="button" onClick={onLink} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 hover:bg-amber-200 hover:dark:bg-amber-500/25 font-medium">
              <Link2 size={11} /> {t('bshop.linkEntry')}
            </button>
          )}
        </div>
      </div>
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        {entry && <IconBtn label={t('bshop.changeEntry')} onClick={onLink}><Link2 size={14} /></IconBtn>}
        {entry && <IconBtn label={t('bshop.unlink')} onClick={() => unlinkEntry(item.id)}><Unlink size={14} /></IconBtn>}
        <IconBtn label={t('bshop.backToList')} onClick={onReopen}><RotateCcw size={14} /></IconBtn>
        <IconBtn label={t('bshop.delete')} onClick={onDelete} danger><Trash2 size={14} /></IconBtn>
      </div>
      <div className="w-28 text-right">
        <div className="text-sm font-semibold tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(real)}</div>
        {diff !== null && Math.abs(diff) >= 0.005 && (
          <div className={`text-[11px] tabular-nums ${diff > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {t('bshop.vs', { pct: signedPct(diff), amount: formatBRL(item.estimate) })}
          </div>
        )}
      </div>
    </li>
  );
}
