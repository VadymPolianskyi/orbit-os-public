const fw = require('../fitnessWrites');
const { InputError } = require('../data');

const foodDoc = () => ({
  'fitness-food': {
    version: 2,
    state: {
      entries: [
        { id: 'rice', date: '2026-12-18', meal: 'lunch', name: 'Arroz', grams: 150, calories: 195, protein: 4, carbs: 42, fat: 0.5, per100g: { calories: 130, protein: 2.7, carbs: 28, fat: 0.3 }, category: 'carb' },
        { id: 'typo', date: '2026-12-18', meal: 'lunch', name: 'Frango', grams: 100, calories: 1650, protein: 31, carbs: 0, fat: 3.6 },
        { id: 'mix', date: '2026-12-17', meal: 'dinner', name: 'Lasanha', calories: 600, categoryBreakdown: { massa: 60, protein: 40 } },
      ],
    },
  },
});

describe('food', () => {
  test('changing grams of a catalog food rescales calories and macros', () => {
    const data = foodDoc();
    const r = fw.updateFood(data, { id: 'rice', grams: 200 });
    expect(r.before.calories).toBe(195);
    expect(data['fitness-food'].state.entries[0]).toMatchObject({ grams: 200, calories: 260, protein: 5.4, carbs: 56, fat: 0.6 });
    expect(data['fitness-food'].version).toBe(2);
  });

  test('per100g corrects the product values and recomputes the entry; explicit calories win', () => {
    const data = foodDoc();
    fw.updateFood(data, { id: 'rice', per100g: { calories: 120, protein: 2.5, carbs: 26, fat: 0.2 } });
    expect(data['fitness-food'].state.entries[0]).toMatchObject({ calories: 180, protein: 3.8, per100g: { calories: 120 } });
    fw.updateFood(data, { id: 'rice', grams: 100, calories: 111 });
    expect(data['fitness-food'].state.entries[0]).toMatchObject({ grams: 100, calories: 111, protein: 2.5 });
  });

  test('a plain fix, a cleared field, and a new category drops the mixed split', () => {
    const data = foodDoc();
    fw.updateFood(data, { id: 'typo', calories: 165, note: 'fixed' });
    fw.updateFood(data, { id: 'typo', note: null });
    fw.updateFood(data, { id: 'mix', category: 'massa' });
    const [, typo, mix] = data['fitness-food'].state.entries;
    expect(typo.calories).toBe(165);
    expect(typo.note).toBeUndefined();
    expect(mix).toMatchObject({ category: 'massa' });
    expect(mix.categoryBreakdown).toBeUndefined();
  });

  test('unknown id and clearing calories are refused', () => {
    expect(() => fw.updateFood(foodDoc(), { id: 'nope', calories: 1 })).toThrow(InputError);
    expect(() => fw.updateFood(foodDoc(), { id: 'rice', calories: null })).toThrow(InputError);
  });

  test('delete removes only that entry', () => {
    const data = foodDoc();
    expect(fw.deleteFood(data, { id: 'typo' }).deleted.name).toBe('Frango');
    expect(data['fitness-food'].state.entries.map((e) => e.id)).toEqual(['rice', 'mix']);
  });

  test('check flags calories that do not match grams or macros, and leaves good entries alone', () => {
    const r = fw.checkFood(foodDoc(), {});
    expect(r.checked).toBe(3);
    expect(r.issues.map((i) => i.id)).toEqual(['typo']);
    expect(r.issues[0].problems.join(' ')).toMatch(/macros give 156/);
    expect(r.issues[0].problems.join(' ')).toMatch(/more than pure fat/);
  });
});

describe('workouts', () => {
  test('log, edit and delete a workout with exercises', () => {
    const data = {};
    const { added } = fw.logWorkout(data, {
      type: 'gym', name: ' Upper ', durationMin: 60.4, date: '2026-12-18',
      exercises: [{ name: 'Supino', sets: [{ reps: 10, weight: 60 }, { reps: 8, weight: 65 }] }],
    });
    expect(data['fitness-workouts']).toMatchObject({ version: 1, state: { sessions: [{ name: 'Upper', durationMin: 60, type: 'gym' }] } });
    const s = data['fitness-workouts'].state.sessions[0];
    s.caloriesBurned = 300;
    s.caloriesEstimated = true;
    fw.updateWorkout(data, { id: added.id, caloriesBurned: 410, durationMin: 75 });
    expect(s).toMatchObject({ caloriesBurned: 410, durationMin: 75 });
    expect(s.caloriesEstimated).toBeUndefined();
    fw.deleteWorkout(data, { id: added.id });
    expect(data['fitness-workouts'].state.sessions).toEqual([]);
  });
});
