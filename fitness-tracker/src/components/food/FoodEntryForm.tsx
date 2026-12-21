import { useState } from 'react';
import { Search, X } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { NumberInput } from '../shared/NumberInput';
import { DatePicker } from '../shared/DatePicker';
import { useFoodStore } from '../../store/foodStore';
import { useRecipeStore } from '../../store/recipeStore';
import { today } from '../../utils/dates';
import { searchFoods, calcNutrition, recipeToFoodItem, foodMatchScore, normalize } from '../../data/foodDatabase';
import { recentFoodMatches } from '../../utils/foodHistory';
import { CATEGORY_ORDER, categoryLabel, describeBreakdown, mealLabel } from '../../data/foodCategories';
import { t } from '../../i18n';
import type { FoodItem } from '../../data/foodDatabase';
import type { FoodEntry, MealType, FoodPer100g, FoodCategory } from '../../types';

interface Props {
  initial?: FoodEntry;
  defaultDate?: string;
  defaultMeal?: MealType;
  onClose: () => void;
}

const MEALS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'alcohol', 'other'];

export function FoodEntryForm({ initial, defaultDate, defaultMeal, onClose }: Props) {
  const { addEntry, updateEntry } = useFoodStore();
  const foodEntries = useFoodStore((s) => s.entries);
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? today());
  const [meal, setMeal] = useState<MealType>(initial?.meal ?? defaultMeal ?? 'breakfast');
  const [category, setCategory] = useState<FoodCategory>(initial?.category ?? 'other');
  const [categoryBreakdown, setCategoryBreakdown] = useState<Partial<Record<FoodCategory, number>> | undefined>(initial?.categoryBreakdown);
  const [name, setName] = useState(initial?.name ?? '');
  const [calories, setCalories] = useState(String(initial?.calories ?? ''));
  const [protein, setProtein] = useState(String(initial?.protein ?? ''));
  const [carbs, setCarbs] = useState(String(initial?.carbs ?? ''));
  const [fat, setFat] = useState(String(initial?.fat ?? ''));
  const [note, setNote] = useState(initial?.note ?? '');

  // Edit-mode: live grams recalculation
  const [editGrams, setEditGrams] = useState(String(initial?.grams ?? ''));

  function handleEditGramsChange(val: string) {
    setEditGrams(val);
    const g = parseFloat(val);
    if (!initial?.per100g || !g || g <= 0) return;
    const p = initial.per100g;
    const factor = g / 100;
    setCalories(String(Math.round(p.calories * factor)));
    setProtein(String(Math.round(p.protein * factor * 10) / 10));
    setCarbs(String(Math.round(p.carbs * factor * 10) / 10));
    setFat(String(Math.round(p.fat * factor * 10) / 10));
  }

  // Food catalog + recipes search
  const allRecipes = useRecipeStore((s) => s.recipes);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodItem[]>([]);
  const [recentResults, setRecentResults] = useState<FoodEntry[]>([]);
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [quantity, setQuantity] = useState('');
  const [useUnits, setUseUnits] = useState(false);

  // Searched from the input's onChange (not an effect on `query`), so typing
  // updates the list in the same render instead of a cascading one.
  function searchCatalog(q: string): FoodItem[] {
    if (!q.trim()) return [];
    const recipeItems = allRecipes.map(recipeToFoodItem);
    const dbResults = searchFoods(q);
    const recipeResults = recipeItems.filter((r) => foodMatchScore(r.name, q) > 0);
    // recipes first, then database, dedup by id, max 8
    return [...recipeResults, ...dbResults.filter((d) => !recipeResults.find((r) => r.id === d.id))].slice(0, 8);
  }

  function handleQueryChange(q: string) {
    setQuery(q);
    const catalog = searchCatalog(q);
    setResults(catalog);
    // Foods logged before (incl. ones typed in by hand) that the catalog
    // doesn't already offer under the same name.
    setRecentResults(recentFoodMatches(foodEntries, q, new Set(catalog.map((f) => normalize(f.name)))));
  }

  // Re-log a previous entry. With a per-100g snapshot it behaves like a
  // catalog pick (quantity scales, defaulting to last time's amount);
  // otherwise it copies last time's name, calories and macros as-is.
  function pickRecent(entry: FoodEntry) {
    if (entry.per100g) {
      const food: FoodItem = {
        id: `history-${entry.id}`,
        name: entry.name,
        caloriesPer100g: entry.per100g.calories,
        proteinPer100g: entry.per100g.protein,
        carbsPer100g: entry.per100g.carbs,
        fatPer100g: entry.per100g.fat,
        category: entry.category ?? 'other',
        categoryBreakdown: entry.categoryBreakdown,
      };
      pickFood(food);
      if (entry.grams) {
        setQuantity(String(entry.grams));
        applyCalc(food, String(entry.grams), false);
      }
    } else {
      setName(entry.name);
      setCalories(String(entry.calories));
      setProtein(entry.protein != null ? String(entry.protein) : '');
      setCarbs(entry.carbs != null ? String(entry.carbs) : '');
      setFat(entry.fat != null ? String(entry.fat) : '');
      setCategory(entry.category ?? 'other');
      setCategoryBreakdown(entry.categoryBreakdown);
      setQuery('');
    }
    setResults([]);
    setRecentResults([]);
  }

  function pickFood(food: FoodItem) {
    setSelectedFood(food);
    setName(food.name);
    setCategory(food.category);
    setCategoryBreakdown(food.categoryBreakdown);
    setQuery('');
    setResults([]);
    setUseUnits(!!food.unitName);
    // Default quantity: 1 unit or 100g
    const defaultQty = food.unitName ? '1' : '100';
    setQuantity(defaultQty);
    applyCalc(food, defaultQty, !!food.unitName);
  }

  function applyCalc(food: FoodItem, qty: string, units: boolean) {
    const n = parseFloat(qty);
    if (!n || n <= 0) return;
    const grams = units && food.gramsPerUnit ? n * food.gramsPerUnit : n;
    const result = calcNutrition(food, grams);
    setCalories(String(result.calories));
    setProtein(String(result.protein));
    setCarbs(String(result.carbs));
    setFat(String(result.fat));
  }

  function handleQuantityChange(qty: string) {
    setQuantity(qty);
    if (selectedFood) applyCalc(selectedFood, qty, useUnits);
  }

  function toggleUseUnits(units: boolean) {
    setUseUnits(units);
    if (selectedFood && quantity) applyCalc(selectedFood, quantity, units);
  }

  function clearFood() {
    setSelectedFood(null);
    setQuery('');
    setQuantity('');
    setName('');
    setCalories('');
    setProtein('');
    setCarbs('');
    setFat('');
    setCategory('other');
    setCategoryBreakdown(undefined);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    // Compute grams + per100g for catalog picks (new entries only)
    let grams: number | undefined;
    let per100g: FoodPer100g | undefined;
    if (!initial && selectedFood) {
      const n = parseFloat(quantity);
      if (n > 0) {
        grams = useUnits && selectedFood.gramsPerUnit ? n * selectedFood.gramsPerUnit : n;
      }
      per100g = {
        calories: selectedFood.caloriesPer100g,
        protein: selectedFood.proteinPer100g,
        carbs: selectedFood.carbsPer100g,
        fat: selectedFood.fatPer100g,
      };
    }

    // In edit mode, carry forward updated grams
    const updatedGrams = initial?.per100g && editGrams ? parseFloat(editGrams) || undefined : initial?.grams;

    const data = {
      date,
      meal,
      category,
      categoryBreakdown,
      name: name.trim(),
      calories: Number(calories),
      protein: protein ? Number(protein) : undefined,
      carbs: carbs ? Number(carbs) : undefined,
      fat: fat ? Number(fat) : undefined,
      note: note.trim() || undefined,
      grams: initial ? updatedGrams : grams,
      per100g: initial ? initial.per100g : per100g,
    };
    if (initial) {
      updateEntry(initial.id, data);
    } else {
      addEntry(data);
    }
    onClose();
  }

  const unitLabel = selectedFood?.unitName ?? (selectedFood?.isLiquid ? 'ml' : 'g');
  const showToggle = selectedFood?.unitName && selectedFood?.gramsPerUnit;

  return (
    <Modal title={initial ? t('food.editFood') : t('food.logFood')} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <DatePicker label={t('food.date')} value={date} onChange={setDate} required />

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('food.mealLabel')}</span>
          <select
            value={meal}
            onChange={(e) => setMeal(e.target.value as MealType)}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            {MEALS.map((m) => (
              <option key={m} value={m}>{mealLabel(m)}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">
            {t('food.category')} <span className="text-slate-400 dark:text-slate-500 font-normal">{t('food.categoryHint')}</span>
          </span>
          <select
            value={category}
            onChange={(e) => { setCategory(e.target.value as FoodCategory); setCategoryBreakdown(undefined); }}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
          >
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>{categoryLabel(c)}</option>
            ))}
          </select>
          {categoryBreakdown && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {t('food.mixedDish', { breakdown: describeBreakdown(categoryBreakdown) })}
            </p>
          )}
        </label>

        {/* Food catalog search */}
        {!initial && (
          <div className="relative">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">
              {t('food.searchCatalog')}
            </span>
            {selectedFood ? (
              <div className="flex items-center gap-2 px-3 py-2 bg-orange-50 dark:bg-orange-400/10 border border-orange-200 dark:border-orange-400/30 rounded-lg">
                <span className="flex-1 text-sm font-medium text-orange-700 dark:text-orange-400">{selectedFood.name}</span>
                <button type="button" onClick={clearFood} className="text-orange-400 hover:text-orange-600 dark:hover:text-orange-300">
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => handleQueryChange(e.target.value)}
                  onBlur={() => setTimeout(() => { setResults([]); setRecentResults([]); }, 150)}
                  placeholder={t('food.searchPlaceholder')}
                  className="w-full border border-slate-200 dark:border-slate-700 rounded-lg pl-8 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            )}
            {(results.length > 0 || recentResults.length > 0) && (
              <div className="absolute z-10 mt-1 w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden">
                {results.map((food) => (
                  <button
                    key={food.id}
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); pickFood(food); }}
                    className="w-full px-3 py-2.5 text-left hover:bg-orange-50 dark:hover:bg-orange-400/10 flex items-center justify-between group"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="text-sm text-slate-700 dark:text-slate-200">{food.name}</span>
                      {food.id.startsWith('recipe-') && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-orange-100 dark:bg-orange-400/15 text-orange-600 dark:text-orange-400 rounded-full">{t('food.recipeBadge')}</span>
                      )}
                    </span>
                    <span className="text-xs text-slate-400 dark:text-slate-500 group-hover:text-orange-500">
                      {food.caloriesPer100g} kcal/100g
                    </span>
                  </button>
                ))}
                {recentResults.map((entry) => (
                  <button
                    key={`recent-${entry.id}`}
                    type="button"
                    onMouseDown={(e) => { e.preventDefault(); pickRecent(entry); }}
                    className="w-full px-3 py-2.5 text-left hover:bg-orange-50 dark:hover:bg-orange-400/10 flex items-center justify-between group border-t border-slate-100 dark:border-slate-700/60"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="text-sm text-slate-700 dark:text-slate-200">{entry.name}</span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300 rounded-full">{t('food.recentBadge')}</span>
                    </span>
                    <span className="text-xs text-slate-400 dark:text-slate-500 group-hover:text-orange-500">
                      {entry.calories} kcal{entry.grams ? ` · ${entry.grams}g` : ''}{/* i18n-ignore */}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Quantity row — shown when a food is selected */}
        {selectedFood && (
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-3">
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <label className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">
                  {t('food.quantity')}
                </label>
                <div className="flex rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-orange-500">
                  <input
                    type="number"
                    value={quantity}
                    onChange={(e) => handleQuantityChange(e.target.value)}
                    min={0.1}
                    step="any"
                    className="flex-1 min-w-0 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none"
                  />
                  <span className="flex items-center px-3 bg-slate-100 dark:bg-slate-700 text-sm font-medium text-slate-500 dark:text-slate-300 border-l border-slate-200 dark:border-slate-600 select-none">
                    {unitLabel}
                  </span>
                </div>
              </div>
              {showToggle && (
                <div className="flex gap-1 pb-0.5">
                  <button
                    type="button"
                    onClick={() => toggleUseUnits(true)}
                    className={`px-2.5 py-1.5 text-xs rounded-lg font-medium transition-colors ${useUnits ? 'bg-orange-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'}`}
                  >
                    {unitLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleUseUnits(false)}
                    className={`px-2.5 py-1.5 text-xs rounded-lg font-medium transition-colors ${!useUnits ? 'bg-orange-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'}`}
                  >
                    g
                  </button>
                </div>
              )}
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {t('food.per100g', { kcal: selectedFood.caloriesPer100g, p: selectedFood.proteinPer100g, c: selectedFood.carbsPer100g, f: selectedFood.fatPer100g })}
            </p>
          </div>
        )}

        {/* Food name (manual or auto-filled) */}
        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('food.foodName')}</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder={t('food.foodNamePlaceholder')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </label>

        {/* Edit-mode grams field — live macro recalc */}
        {initial?.per100g && (
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3 space-y-2">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">
              {t('food.quantityGrams')}
            </label>
            <div className="flex rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 focus-within:ring-2 focus-within:ring-orange-500">
              <input
                type="number"
                value={editGrams}
                onChange={(e) => handleEditGramsChange(e.target.value)}
                min={0.1}
                step="any"
                className="flex-1 min-w-0 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 focus:outline-none"
              />
              <span className="flex items-center px-3 bg-slate-100 dark:bg-slate-700 text-sm font-medium text-slate-500 dark:text-slate-300 border-l border-slate-200 dark:border-slate-600 select-none">g</span>
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {t('food.per100g', { kcal: initial.per100g.calories, p: initial.per100g.protein, c: initial.per100g.carbs, f: initial.per100g.fat })}
            </p>
          </div>
        )}

        <NumberInput label={t('food.calories')} value={calories} onChange={setCalories} unit="kcal" placeholder="0" min={0} required />

        <div className="grid grid-cols-3 gap-3">
          <NumberInput label={t('food.protein')} value={protein} onChange={setProtein} unit="g" placeholder="0" min={0} step={0.1} />
          <NumberInput label={t('food.carbs')} value={carbs} onChange={setCarbs} unit="g" placeholder="0" min={0} step={0.1} />
          <NumberInput label={t('food.fat')} value={fat} onChange={setFat} unit="g" placeholder="0" min={0} step={0.1} />
        </div>

        <label className="block">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-1 block">{t('food.note')}</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('food.notePlaceholder')}
            className="w-full border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-800 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </label>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onClose} className="flex-1 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {t('common.cancel')}
          </button>
          <button type="submit" className="flex-1 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium transition-colors">
            {initial ? t('common.save') : t('food.add')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
