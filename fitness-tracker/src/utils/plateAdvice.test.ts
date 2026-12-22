import { describe, expect, it } from 'vitest';
import { coachFacts, coachInsights, loggedDays, plateAdvice, type PlateInput } from './plateAdvice';
import type { FoodCategory, FoodEntry, WorkoutSession } from '../types';

const TODAY = '2026-09-15';
let seq = 0;
const food = (date: string, category: FoodCategory, grams: number, kcalPer100: number, proteinPer100 = 0, over: Partial<FoodEntry> = {}): FoodEntry => ({
  id: `f${seq++}`, date, meal: 'lunch', name: category, category, grams, calories: (grams * kcalPer100) / 100, protein: (grams * proteinPer100) / 100, ...over,
});
/** A day of 2000 kcal: 300 g protein food (90 g protein), 700 g carbs, 200 g sweets, almost no plants. */
const day = (n: number) => {
  const d = `2026-09-${String(n).padStart(2, '0')}`;
  return [food(d, 'protein', 300, 180, 30), food(d, 'carb', 510, 130, 0), food(d, 'sweet', 200, 385), food(d, 'vegetable', 90, 30)];
};
const input = (entries: FoodEntry[], over: Partial<PlateInput> = {}): PlateInput => ({ entries, goalTargets: [{ id: 'g', date: '2026-01-01', calorieGoal: 2000, proteinGoal: 120 }], today: TODAY, ...over });
const get = (i: PlateInput) => Object.fromEntries(plateAdvice(i)!.portions.map((p) => [p.group, p]));

describe('loggedDays', () => {
  it('leaves out today, half-logged days and anything older than two weeks', () => {
    const entries = [...day(10), food('2026-09-11', 'fruit', 100, 50), ...day(15), food('2026-08-20', 'carb', 1000, 130)];
    expect(loggedDays(entries, TODAY).days).toEqual(['2026-09-10']);
  });
});

describe('plateAdvice', () => {
  const entries = [10, 11, 12, 13].flatMap(day);

  it('needs three full days', () => {
    expect(plateAdvice(input(entries.slice(0, 8)))).toBeNull();
  });

  it('asks for more plants and protein and fewer sweets', () => {
    const p = get(input(entries));
    expect(p.vegetable).toEqual({ group: 'vegetable', now: 90, target: 240, change: 'up' });
    expect(p.fruit).toMatchObject({ now: 0, target: 160, change: 'up' });
    expect(p.protein).toMatchObject({ now: 300, target: 410, change: 'up' }); // 30 g short ÷ 0.27
    expect(p.sweet).toMatchObject({ now: 200, target: 50, change: 'down' }); // 10% of 2000 kcal
  });

  it('gives the calories freed from sweets back, or takes an excess out of carbs', () => {
    const small = [food('', 'protein', 250, 180, 48), food('', 'carb', 900, 130), food('', 'vegetable', 300, 30), food('', 'fruit', 200, 50)];
    const days = [10, 11, 12].flatMap((n) => small.map((e) => ({ ...e, id: `x${n}${e.name}`, date: `2026-09-${n}` })));
    const at = (calorieGoal: number, over = {}) => get(input(days, { goalTargets: [{ id: 'g', date: '2026-01-01', calorieGoal, proteinGoal: 120 }], ...over })).carb.change;
    expect(at(1550)).toBe('down');
    expect(at(2200)).toBe('up');
    expect(at(1800)).toBe('ok');
    expect(at(1550, { underweight: true })).toBe('ok'); // never less food for someone underweight
    expect(at(1200)).toBe('ok'); // nor on an already very low goal
  });

  it('splits a mixed dish by what it is made of, not by its calories', () => {
    const salad: FoodEntry = { id: 's', date: '', meal: 'lunch', name: 'Salad with oil', grams: 330, calories: 230, categoryBreakdown: { vegetable: 45, fat: 55 } };
    const p = get(input([10, 11, 12].flatMap((n) => [{ ...salad, id: `s${n}`, date: `2026-09-${n}` }, food(`2026-09-${n}`, 'carb', 900, 130)])));
    expect(p.vegetable.now).toBeGreaterThan(280);
    expect(p.fat.now).toBeLessThan(30);
  });
});

describe('coachInsights', () => {
  it('turns a protein gap into food, and notices a training pause', () => {
    const i = input([10, 11, 12, 13].flatMap(day));
    const session = { id: 'w', date: '2026-09-05', type: 'gym', name: 'Gym', durationMin: 60 } as WorkoutSession;
    const list = coachInsights(plateAdvice(i), i, [session]);
    expect(list.map((x) => x.id)).toEqual(expect.arrayContaining(['protein', 'idle', 'log']));
    expect(list.find((x) => x.id === 'protein')?.text).toContain('110');
  });
});

describe('coachFacts', () => {
  it('sends no name and says what is left of today', () => {
    const facts = coachFacts({ ...input([...[10, 11, 12].flatMap(day), food(TODAY, 'protein', 100, 200, 30)]), profile: { height: 170, name: 'Someone', birthYear: 1990 }, body: [], sessions: [], goals: [] });
    expect(JSON.stringify(facts)).not.toContain('Someone');
    expect(facts).toMatchObject({ leftToday: { kcal: 1800, proteinG: 90 } });
  });
});
