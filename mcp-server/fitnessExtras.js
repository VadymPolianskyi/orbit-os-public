// Supplements and recipes in a person's own Fitness document (supplementStore, recipeStore).

const { InputError, compact, round, sum, newId, slice, byId, patch, need } = require('./lib');

const supplements = (data) => slice(data, 'fitness-supplements', { entries: [] });
const recipes = (data) => slice(data, 'fitness-recipes', { recipes: [] });

function saveSupplement(data, { id, date, ...input }, today) {
  const s = supplements(data);
  let x;
  if (id) x = byId(s.entries, id, 'supplement', 'fitness_log');
  else {
    need(input, ['name', 'amount', 'unit'], 'supplement');
    s.entries.push((x = { id: newId(), date: date || today }));
  }
  return { [id ? 'updated' : 'added']: patch(x, { date, ...input, name: input.name?.trim() }, ['date', 'name', 'amount', 'unit']) };
}

function deleteSupplement(data, id) {
  const s = supplements(data);
  const x = byId(s.entries, id, 'supplement', 'fitness_log');
  s.entries = s.entries.filter((y) => y !== x);
  return { deleted: x };
}

function totals(r) {
  const of = (k) => sum(r.ingredients, (i) => ((i[k] || 0) * i.grams) / 100);
  return { grams: sum(r.ingredients, (i) => i.grams), calories: of('caloriesPer100g'), protein: of('proteinPer100g'), carbs: of('carbsPer100g'), fat: of('fatPer100g') };
}

const recipeView = (r) => ({ ...r, onePortion: Object.fromEntries(Object.entries(totals(r)).map(([k, v]) => [k, round(v, 1)])) });

/** Adds or edits a recipe; `ingredients` replaces the whole list. */
function saveRecipe(data, { id, name, servingName, note, ingredients }) {
  const s = recipes(data);
  let r;
  if (id) r = byId(s.recipes, id, 'recipe', 'fitness_profile');
  else {
    need({ name }, ['name'], 'recipe');
    if (!ingredients?.length) throw new InputError('a new recipe needs ingredients');
    s.recipes.push((r = { id: newId(), ingredients: [] }));
  }
  patch(r, {
    name: name?.trim(),
    servingName,
    note,
    ingredients: ingredients?.map((i) => ({ id: i.id || newId(), foodId: i.foodId || `custom-${newId()}`, foodName: i.name, grams: i.grams, caloriesPer100g: i.calories, proteinPer100g: i.protein, carbsPer100g: i.carbs, fatPer100g: i.fat })),
  }, ['name', 'ingredients']);
  return { [id ? 'updated' : 'added']: recipeView(r) };
}

function deleteRecipe(data, id) {
  const s = recipes(data);
  const r = byId(s.recipes, id, 'recipe', 'fitness_profile');
  s.recipes = s.recipes.filter((x) => x !== r);
  return { deleted: { id, name: r.name } };
}

/** Logs a recipe as food: a number of portions (the whole ingredient list) or grams of it. */
function logRecipe(data, { recipeId, portions, grams, meal, date, note }) {
  const r = byId(recipes(data).recipes, recipeId, 'recipe', 'fitness_profile');
  const t = totals(r);
  if (!(t.grams > 0)) throw new InputError(`"${r.name}" has no ingredients`);
  if (portions && grams) throw new InputError('give portions or grams, not both');
  const g = grams ?? (portions ?? 1) * t.grams;
  const per100g = Object.fromEntries(['calories', 'protein', 'carbs', 'fat'].map((k) => [k, round((t[k] / t.grams) * 100, 2)]));
  const of = (k, d) => round((t[k] * g) / t.grams, d);
  const e = compact({ id: newId(), date, meal, name: r.name, calories: of('calories', 0), protein: of('protein', 1), carbs: of('carbs', 1), fat: of('fat', 1), grams: round(g, 1), per100g, note });
  slice(data, 'fitness-food', { entries: [] }, 2).entries.push(e);
  return { added: e };
}

module.exports = { saveSupplement, deleteSupplement, recipeView, saveRecipe, deleteRecipe, logRecipe };
