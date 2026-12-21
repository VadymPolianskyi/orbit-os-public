import { useState } from 'react';
import { Pencil, Trash2, Plus } from 'lucide-react';
import { useFoodStore } from '../../store/foodStore';
import { FoodEntryForm } from './FoodEntryForm';
import { PlateBreakdown } from './PlateBreakdown';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { CATEGORY_COLORS, categoryLabel, describeBreakdown, mealLabel } from '../../data/foodCategories';
import type { FoodEntry, MealType } from '../../types';
import { t } from '../../i18n';

interface Props {
  meal: MealType;
  entries: FoodEntry[];
  date: string;
}

const INDULGENT: Set<MealType> = new Set(['dessert', 'alcohol']);

export function MealGroup({ meal, entries, date }: Props) {
  const { deleteEntry } = useFoodStore();
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<FoodEntry | null>(null);
  const total = entries.reduce((s, e) => s + e.calories, 0);
  const isIndulgent = INDULGENT.has(meal);

  return (
    <div className={`bg-white dark:bg-slate-900 rounded-xl border ${
      isIndulgent
        ? 'border-rose-200 dark:border-rose-900/60'
        : 'border-slate-100 dark:border-slate-800'
    }`}>
      <div className={`flex items-center justify-between px-4 py-3 border-b ${
        isIndulgent
          ? 'border-rose-100 dark:border-rose-900/40'
          : 'border-slate-100 dark:border-slate-800'
      }`}>
        <div className="flex items-center gap-2">
          <span className={`font-semibold text-sm ${
            isIndulgent
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-700 dark:text-slate-200'
          }`}>{mealLabel(meal)}</span>
          {entries.length > 0 && (
            <span className={`text-xs ${
              isIndulgent
                ? 'text-rose-400 dark:text-rose-500'
                : 'text-slate-400 dark:text-slate-500'
            }`}>{total} kcal</span>
          )}
        </div>
        <button
          onClick={() => setAdding(true)}
          className="flex items-center gap-1 text-xs text-orange-600 dark:text-orange-400 hover:text-orange-700 dark:hover:text-orange-300 font-medium transition-colors"
        >
          <Plus size={13} /> {t('food.add')}
        </button>
      </div>

      {entries.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-400 dark:text-slate-500 italic">{t('food.nothingLogged')}</p>
      ) : (
        <>
        <div className="px-4 pt-3">
          <PlateBreakdown entries={entries} compact />
        </div>
        <ul className={`divide-y ${isIndulgent ? 'divide-rose-50 dark:divide-rose-950/30' : 'divide-slate-50 dark:divide-slate-800/50'}`}>
          {entries.map((entry) => (
            <li key={entry.id} className={`flex items-center justify-between px-4 py-2.5 group ${isIndulgent ? 'bg-rose-50/20 dark:bg-rose-950/10' : ''}`}>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200 truncate flex items-center gap-1.5">
                  <span
                    className="inline-block w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: CATEGORY_COLORS[entry.category ?? 'other'] }}
                    title={entry.categoryBreakdown ? describeBreakdown(entry.categoryBreakdown) : categoryLabel(entry.category ?? 'other')}
                  />
                  {entry.name}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  <span className={isIndulgent ? 'text-rose-500 dark:text-rose-400 font-medium' : ''}>{entry.calories} kcal</span>
                  {entry.protein != null && ` · ${t('food.gP', { g: entry.protein })}`}
                  {entry.carbs != null && ` · ${t('food.gC', { g: entry.carbs })}`}
                  {entry.fat != null && ` · ${t('food.gF', { g: entry.fat })}`}
                </p>
              </div>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={() => setEditing(entry)}
                  className="p-1.5 text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-400/10 rounded-lg transition-colors"
                >
                  <Pencil size={13} />
                </button>
                <button
                  onClick={() => setConfirmDelete(entry)}
                  aria-label={t('food.deleteEntry')}
                  className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-400/10 rounded-lg transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </li>
          ))}
        </ul>
        </>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={t('food.deleteEntryTitle')}
          message={t('food.deleteEntryMessage', { name: confirmDelete.name, kcal: confirmDelete.calories, meal: mealLabel(meal).toLowerCase() })}
          onConfirm={() => { deleteEntry(confirmDelete.id); setConfirmDelete(null); }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {(adding || editing) && (
        <FoodEntryForm
          initial={editing ?? undefined}
          defaultDate={date}
          defaultMeal={meal}
          onClose={() => { setAdding(false); setEditing(null); }}
        />
      )}
    </div>
  );
}
