import { useState } from 'react';
import { Plus, Pencil, Trash2, ChefHat, Search, X } from 'lucide-react';
import { nanoid } from 'nanoid';
import { useRecipeStore } from '../store/recipeStore';
import { Modal } from '../components/shared/Modal';
import { ConfirmDialog } from '../components/shared/ConfirmDialog';
import { searchFoods, calcRecipeTotals } from '../data/foodDatabase';
import type { FoodItem } from '../data/foodDatabase';
import type { Recipe, RecipeIngredient } from '../types';
import { t } from '../i18n';

const INPUT_CLS =
  'w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500';

export function Recipes() {
  const { recipes, addRecipe, updateRecipe, deleteRecipe } = useRecipeStore();
  const [editing, setEditing] = useState<Recipe | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Recipe | null>(null);

  // ── Recipe form fields ───────────────────────────────────────────────────────
  const [name, setName] = useState('');
  const [servingName, setServingName] = useState('');
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>([]);
  const [note, setNote] = useState('');

  // ── Ingredient picker ────────────────────────────────────────────────────────
  const [ingQuery, setIngQuery] = useState('');
  const [ingResults, setIngResults] = useState<FoodItem[]>([]);
  const [selFood, setSelFood] = useState<FoodItem | null>(null);
  const [ingQty, setIngQty] = useState('');
  const [ingUseUnits, setIngUseUnits] = useState(false);

  // ── Computed totals ──────────────────────────────────────────────────────────
  const totals = calcRecipeTotals(ingredients);

  // ── Helpers ──────────────────────────────────────────────────────────────────
  function openAdd() {
    setName(''); setServingName(''); setIngredients([]); setNote('');
    clearIngPicker();
    setEditing(null); setShowForm(true);
  }

  function openEdit(r: Recipe) {
    setName(r.name);
    setServingName(r.servingName ?? '');
    setIngredients(r.ingredients);
    setNote(r.note ?? '');
    clearIngPicker();
    setEditing(r); setShowForm(true);
  }

  function closeForm() { setShowForm(false); setEditing(null); }

  function clearIngPicker() {
    setIngQuery(''); setIngResults([]); setSelFood(null); setIngQty(''); setIngUseUnits(false);
  }

  function pickFood(food: FoodItem) {
    setSelFood(food);
    setIngQuery('');
    setIngResults([]);
    setIngUseUnits(!!food.unitName);
    setIngQty(food.unitName ? '1' : '100');
  }

  function addIngredient() {
    if (!selFood) return;
    const n = parseFloat(ingQty);
    if (!n || n <= 0) return;
    const grams = ingUseUnits && selFood.gramsPerUnit ? n * selFood.gramsPerUnit : n;
    setIngredients((prev) => [...prev, {
      id: nanoid(),
      foodId: selFood.id,
      foodName: selFood.name,
      grams,
      caloriesPer100g: selFood.caloriesPer100g,
      proteinPer100g:  selFood.proteinPer100g,
      carbsPer100g:    selFood.carbsPer100g,
      fatPer100g:      selFood.fatPer100g,
    }]);
    clearIngPicker();
  }

  function removeIngredient(id: string) {
    setIngredients((prev) => prev.filter((i) => i.id !== id));
  }

  function ingMacros(ing: RecipeIngredient) {
    const f = ing.grams / 100;
    return {
      cal:     Math.round(ing.caloriesPer100g * f),
      protein: Math.round(ing.proteinPer100g  * f * 10) / 10,
    };
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (ingredients.length === 0) return;
    const data: Omit<Recipe, 'id'> = {
      name: name.trim(),
      servingName: servingName.trim() || undefined,
      ingredients,
      note: note.trim() || undefined,
    };
    if (editing) updateRecipe(editing.id, data);
    else addRecipe(data);
    closeForm();
  }

  const unitLabel = selFood?.unitName ?? (selFood?.isLiquid ? 'ml' : 'g');
  const showUnitToggle = !!(selFood?.unitName && selFood?.gramsPerUnit);

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('food.recipes.title')}</h1>
        <button onClick={openAdd}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors">
          <Plus size={14} /> {t('food.recipes.new')}
        </button>
      </div>

      {recipes.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-12 flex flex-col items-center gap-3 text-center">
          <ChefHat size={40} className="text-slate-300 dark:text-slate-600" />
          <p className="text-slate-500 dark:text-slate-400 text-sm">
            {t('food.recipes.emptyTitle')}<br />
            {t('food.recipes.emptyBody')}
          </p>
          <button onClick={openAdd}
            className="mt-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium rounded-lg transition-colors">
            {t('food.recipes.createFirst')}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {recipes.map((r) => {
            const tot = calcRecipeTotals(r.ingredients);
            return (
              <div key={r.id}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800 px-5 py-4 group">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{r.name}</p>
                      <span className="text-xs font-medium px-2 py-0.5 bg-orange-50 dark:bg-orange-400/10 text-orange-600 dark:text-orange-400 rounded-full shrink-0">
                        {r.servingName || t('food.recipes.serving')} · {tot.grams}g
                      </span>
                    </div>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-200">{tot.calories} kcal</span>
                      {' · '}{t('food.recipes.macros', { p: tot.protein, c: tot.carbs, f: tot.fat })}
                    </p>
                    {r.ingredients.length > 0 && (
                      <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                        {r.ingredients.map((i) => `${i.foodName} (${i.grams}g)`).join(' · ')}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    <button onClick={() => openEdit(r)}
                      className="p-1.5 text-slate-400 hover:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-400/10 rounded-lg transition-colors" title={t('common.edit')}>
                      <Pencil size={14} />
                    </button>
                    <button onClick={() => setConfirmDelete(r)}
                      className="p-1.5 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-400/10 rounded-lg transition-colors" title={t('common.delete')}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <Modal title={editing ? t('food.recipes.edit') : t('food.recipes.new')} onClose={closeForm} wide>
          <form onSubmit={handleSubmit} className="space-y-5">

            {/* Name + serving unit */}
            <div className="grid grid-cols-2 gap-3">
              <label className="block col-span-2 sm:col-span-1">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('food.recipes.name')}</span>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                  required placeholder={t('food.recipes.namePlaceholder')} className={INPUT_CLS} />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('food.recipes.unit')}</span>
                <input type="text" value={servingName} onChange={(e) => setServingName(e.target.value)}
                  placeholder={t('food.recipes.unitPlaceholder')} className={INPUT_CLS} />
              </label>
            </div>

            {/* Ingredient list */}
            <div>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {t('food.recipes.ingredients')} {ingredients.length > 0 && <span className="font-normal text-slate-400">({ingredients.length})</span>}
              </p>

              {ingredients.length === 0 && (
                <p className="text-xs text-slate-400 dark:text-slate-500 italic py-2">{t('food.recipes.noIngredients')}</p>
              )}

              {ingredients.length > 0 && (
                <ul className="space-y-1.5 mb-3">
                  {ingredients.map((ing) => {
                    const m = ingMacros(ing);
                    return (
                      <li key={ing.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 dark:bg-slate-800/50 rounded-lg">
                        <div className="flex-1 min-w-0">
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{ing.foodName}</span>
                          <span className="text-xs text-slate-400 dark:text-slate-500 ml-2">{ing.grams}g</span>
                          <span className="text-xs text-slate-400 dark:text-slate-500 ml-2">· {m.cal} kcal · {t('food.gP', { g: m.protein })}</span>
                        </div>
                        <button type="button" onClick={() => removeIngredient(ing.id)}
                          className="p-1 text-slate-300 dark:text-slate-600 hover:text-rose-500 dark:hover:text-rose-400 rounded transition-colors shrink-0">
                          <X size={13} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Ingredient picker */}
              <div className="bg-slate-50 dark:bg-slate-800/40 rounded-xl p-3 space-y-3 border border-dashed border-slate-200 dark:border-slate-700">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('food.recipes.addIngredient')}</p>

                {selFood ? (
                  <div className="flex items-center gap-2">
                    <span className="flex-1 text-sm font-medium text-orange-700 dark:text-orange-400 truncate">{selFood.name}</span>
                    <button type="button" onClick={clearIngPicker} className="text-orange-400 hover:text-orange-600 dark:hover:text-orange-300">
                      <X size={13} />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input type="text" value={ingQuery}
                      onChange={(e) => { setIngQuery(e.target.value); setIngResults(searchFoods(e.target.value)); }}
                      onBlur={() => setTimeout(() => setIngResults([]), 150)}
                      placeholder={t('food.recipes.searchFood')}
                      className="w-full border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500" />
                    {ingResults.length > 0 && (
                      <div className="absolute z-10 mt-1 w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden">
                        {ingResults.map((food) => (
                          <button key={food.id} type="button"
                            onMouseDown={(e) => { e.preventDefault(); pickFood(food); }}
                            className="w-full px-3 py-2.5 text-left hover:bg-orange-50 dark:hover:bg-orange-400/10 flex items-center justify-between">
                            <span className="text-sm text-slate-700 dark:text-slate-200">{food.name}</span>
                            <span className="text-xs text-slate-400">{food.caloriesPer100g} kcal/100g</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {selFood && (
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 block">{t('food.quantity')}</label>
                      <div className="flex rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-orange-500">
                        <input type="number" value={ingQty} onChange={(e) => setIngQty(e.target.value)}
                          min={0.1} step="any"
                          className="flex-1 min-w-0 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none" />
                        <span className="flex items-center px-3 bg-slate-100 dark:bg-slate-700 text-sm font-medium text-slate-500 dark:text-slate-300 border-l border-slate-200 dark:border-slate-600 select-none">
                          {ingUseUnits ? unitLabel : 'g'}
                        </span>
                      </div>
                    </div>
                    {showUnitToggle && (
                      <div className="flex gap-1 pb-0.5">
                        <button type="button" onClick={() => setIngUseUnits(true)}
                          className={`px-2.5 py-1.5 text-xs rounded-lg font-medium transition-colors ${ingUseUnits ? 'bg-orange-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'}`}>
                          {unitLabel}
                        </button>
                        <button type="button" onClick={() => setIngUseUnits(false)}
                          className={`px-2.5 py-1.5 text-xs rounded-lg font-medium transition-colors ${!ingUseUnits ? 'bg-orange-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'}`}>
                          g
                        </button>
                      </div>
                    )}
                    <button type="button" onClick={addIngredient}
                      className="pb-0.5 px-3 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap">
                      {t('food.recipes.add')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Live totals */}
            {ingredients.length > 0 && (
              <div className="bg-orange-50 dark:bg-orange-400/10 rounded-xl px-4 py-3 space-y-1">
                <p className="text-xs font-semibold text-orange-700 dark:text-orange-400 uppercase tracking-wide">{t('food.recipes.total')}</p>
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                  {totals.calories} kcal · {t('food.recipes.macros', { p: totals.protein, c: totals.carbs, f: totals.fat })}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('food.recipes.totalWeight', { g: totals.grams })}
                  {totals.grams > 0 && ` · ${Math.round(totals.calories / totals.grams * 100)} kcal/100g`}
                </p>
              </div>
            )}

            {/* Note */}
            <label className="block">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('food.recipes.noteLabel')}</span>
              <input type="text" value={note} onChange={(e) => setNote(e.target.value)}
                placeholder={t('food.recipes.notePlaceholder')} className={INPUT_CLS} />
            </label>

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={closeForm}
                className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                {t('common.cancel')}
              </button>
              <button type="submit" disabled={ingredients.length === 0}
                className="flex-1 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-white text-sm font-medium transition-colors">
                {editing ? t('common.save') : t('food.recipes.create')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={t('food.recipes.deleteTitle')}
          message={t('food.recipes.deleteMessage', { name: confirmDelete.name })}
          confirmLabel={t('common.delete')}
          cancelLabel={t('common.cancel')}
          onConfirm={() => { deleteRecipe(confirmDelete.id); setConfirmDelete(null); }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
