import { Circle, CheckCircle2, Pencil, Ban, Trash2, ExternalLink, StickyNote } from 'lucide-react';
import { useCategoryStore } from '../../store/categoryStore';
import { useShoppingStore } from '../../store/shoppingStore';
import { PRIORITIES, daysBetween } from '../../selectors/shoppingSelectors';
import { formatBRL } from '../../utils/formatters';
import type { ShoppingItem } from '../../types';
import { PRIORITY_PILL, ageLabel, priorityLabel } from './shoppingUi';
import { t } from '../../i18n';

interface Props {
  item: ShoppingItem;
  today: string;
  inBasket: boolean;
  showCategory: boolean;
  onBuy: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** One open item. The priority pill cycles on click — the most common edit. */
export function OpenItemRow({ item, today, inBasket, showCategory, onBuy, onEdit, onDelete }: Props) {
  const { getCategoryById, subcategories } = useCategoryStore();
  const { updateItem, dropItem } = useShoppingStore();
  const cat = getCategoryById(item.categoryId);
  const sub = item.subcategoryId ? subcategories.find((s) => s.id === item.subcategoryId) : undefined;
  const age = daysBetween(item.createdAt, today);
  const nextPriority = PRIORITIES[(PRIORITIES.indexOf(item.priority) + 1) % PRIORITIES.length];

  return (
    <li
      className={`group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-slate-50 hover:dark:bg-slate-800/40 ${
        inBasket ? 'bg-blue-50/70 dark:bg-blue-500/10' : ''
      }`}
    >
      <button
        type="button"
        onClick={onBuy}
        aria-label={t('bshop.markBought', { name: item.name })}
        title={t('bshop.iBought')}
        className="group/buy shrink-0 text-slate-300 dark:text-slate-600 hover:text-emerald-500 focus-visible:text-emerald-500 transition-colors"
      >
        <Circle size={20} className="group-hover/buy:hidden" />
        <CheckCircle2 size={20} className="hidden group-hover/buy:block" />
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={onEdit} className="text-sm font-medium text-slate-800 dark:text-slate-100 hover:underline text-left min-w-0 break-words">
            {item.name}
          </button>
          <button
            type="button"
            onClick={() => updateItem(item.id, { priority: nextPriority })}
            title={t('bshop.priorityTitle', { current: priorityLabel(item.priority), next: priorityLabel(nextPriority).toLowerCase() })}
            className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${PRIORITY_PILL[item.priority]}`}
          >
            {priorityLabel(item.priority)}
          </button>
          {inBasket && <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-blue-600 text-white">{t('bshop.inBasket')}</span>}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5 min-w-0">
          {showCategory && cat && <span style={{ color: cat.color }} className="font-medium">{cat.icon ? `${cat.icon} ` : ''}{cat.name}</span>}
          {showCategory && cat && sub && <span>›</span>}
          {sub && <span>{sub.name}</span>}
          {(sub || (showCategory && cat)) && <span>·</span>}
          <span className={age > 30 ? 'text-amber-600 dark:text-amber-400' : ''} title={t('bshop.addedOn', { date: item.createdAt })}>{ageLabel(age)}</span>
          {item.note && (
            <span title={item.note} className="flex items-center gap-0.5 truncate">
              · <StickyNote size={11} /> <span className="truncate">{item.note}</span>
            </span>
          )}
          {item.link && (
            <a href={item.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-0.5 text-blue-600 dark:text-blue-400 hover:underline">
              · <ExternalLink size={11} /> {t('bshop.linkWord')}
            </a>
          )}
        </div>
      </div>

      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <IconBtn label={t('common.edit')} onClick={onEdit}><Pencil size={14} /></IconBtn>
        <IconBtn label={t('bshop.discard')} onClick={() => dropItem(item.id)}><Ban size={14} /></IconBtn>
        <IconBtn label={t('bshop.delete')} onClick={onDelete} danger><Trash2 size={14} /></IconBtn>
      </div>
      <div className={`w-24 text-right text-sm font-semibold tabular-nums ${item.estimate > 0 ? 'text-slate-700 dark:text-slate-200' : 'text-slate-300 dark:text-slate-600'}`}>
        {item.estimate > 0 ? formatBRL(item.estimate) : t('bshop.noValue')}
      </div>
    </li>
  );
}

export function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`p-1.5 rounded-lg text-slate-400 dark:text-slate-500 transition-colors ${
        danger ? 'hover:text-rose-600 hover:bg-rose-50 hover:dark:bg-rose-500/10' : 'hover:text-slate-700 hover:dark:text-slate-200 hover:bg-slate-100 hover:dark:bg-slate-800'
      }`}
    >
      {children}
    </button>
  );
}
