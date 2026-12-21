const fp = require('../fitnessPlan');
const { InputError } = require('../data');

const doc = () => ({
  'fitness-body': { version: 2, state: { entries: [{ id: 'b1', date: '2026-12-01', weight: 90 }], profile: { height: 180, bodyGoal: 'muscle' }, goalTargets: [{ id: 'g0', date: '2000-01-01', calorieGoal: 2500, proteinGoal: 150 }] } },
  'fitness-goals': { version: 1, state: { goals: [{ id: 'c1', type: 'daily_carbs', target: 300, direction: 'max', startDate: '2026-01-01' }] } },
});

test('plan: text, targets from a date (past kept), carbs updated and fat added as daily goals', () => {
  const d = doc();
  fp.setPlan(d, { text: ' Cut: 2000 kcal ', from: '2026-12-21', calories: 2000, protein: 180, carbs: 200, fat: 60, by: 'chatgpt' }, new Date('2026-12-20T10:00:00Z'));
  const b = d['fitness-body'].state;
  expect(b.goalTargets).toEqual([b.goalTargets[0], expect.objectContaining({ date: '2026-12-21', calorieGoal: 2000, proteinGoal: 180 })]);
  expect(b.goalTargets[0]).toMatchObject({ calorieGoal: 2500 });
  const g = d['fitness-goals'].state;
  expect(g.goals.find((x) => x.type === 'daily_carbs')).toMatchObject({ id: 'c1', target: 200 });
  expect(g.goals.find((x) => x.type === 'daily_fat')).toMatchObject({ target: 60, direction: 'max' });
  expect(g.plan).toEqual({ text: 'Cut: 2000 kcal', updatedAt: '2026-12-20T10:00:00.000Z', by: 'chatgpt', calories: 2000, protein: 180, carbs: 200, fat: 60 });
  expect(d['fitness-goals'].version).toBe(1);
  fp.clearPlan(d);
  expect(g.plan).toBeUndefined();
  expect(b.goalTargets).toHaveLength(2);
});

test('targets on the same date update that row', () => {
  const d = doc();
  fp.setTargets(d, { from: '2000-01-01', protein: 170 });
  expect(d['fitness-body'].state.goalTargets).toEqual([{ id: 'g0', date: '2000-01-01', calorieGoal: 2500, proteinGoal: 170 }]);
  expect(() => fp.setTargets(d, { from: '2026-12-20' })).toThrow(InputError);
});

test('goals: default direction follows the app (calories with a muscle goal = at least), wrong direction refused', () => {
  const d = doc();
  expect(fp.addGoal(d, { type: 'daily_calories', target: 3000, startDate: '2026-12-20' }).added.direction).toBe('min');
  expect(fp.addGoal(d, { type: 'weight_target', target: 85, startDate: '2026-12-20' }).added.direction).toBe('reach');
  expect(() => fp.addGoal(d, { type: 'total_workouts', target: 100, direction: 'max', startDate: '2026-12-20' })).toThrow(/min/);
  const id = d['fitness-goals'].state.goals[1].id;
  fp.updateGoal(d, { goalId: id, target: 2800, note: 'bulk' });
  expect(d['fitness-goals'].state.goals[1]).toMatchObject({ target: 2800, note: 'bulk' });
  fp.deleteGoal(d, { goalId: id });
  expect(d['fitness-goals'].state.goals.map((g) => g.id)).not.toContain(id);
});

test('measurements: all fields, one entry per day, skinfolds merge; profile edits', () => {
  const d = doc();
  fp.logMeasurements(d, { date: '2026-12-01', waist: 85, arm: 38, skinfolds: { triceps: 10 } });
  fp.logMeasurements(d, { date: '2026-12-01', skinfolds: { abdominal: 20 } });
  expect(d['fitness-body'].state.entries).toEqual([{ id: 'b1', date: '2026-12-01', weight: 90, waist: 85, arm: 38, skinfolds: { triceps: 10, abdominal: 20 } }]);
  fp.updateMeasurement(d, { id: 'b1', arm: null, chest: 105 });
  expect(d['fitness-body'].state.entries[0]).not.toHaveProperty('arm');
  expect(() => fp.logMeasurements(d, { date: '2026-12-02' })).toThrow(InputError);
  fp.setProfile(d, { activityLevel: 'active', bodyGoal: null });
  expect(d['fitness-body'].state.profile).toEqual({ height: 180, activityLevel: 'active' });
  fp.deleteMeasurement(d, { id: 'b1' });
  expect(d['fitness-body'].state.entries).toEqual([]);
});
