const gw = require('../goalsWrites');
const { InputError } = require('../data');

const fresh = () => ({ 'goals-habits': { version: 1, state: { habits: [{ id: 'h1', name: 'Read' }], logs: {} } } });
const st = (data) => data['goals-roadmap'].state;

describe('goals management', () => {
  test('a plan with nested sub-goals, tasks and sibling dependencies, placed on a path', () => {
    const data = fresh();
    const path = gw.createPath(data, { name: 'Career', icon: '💼' }).created;
    const { created } = gw.createPlan(data, {
      title: 'Become a staff engineer',
      description: 'Why: …\nMaterials: …',
      importance: 'high',
      pathId: path.id,
      subGoals: [
        { key: 'learn', title: 'Learn system design', tasks: [{ title: 'Read DDIA' }, { title: 'Course', status: 'completed' }],
          subGoals: [{ title: 'Distributed systems', measure: { done: 3, total: 12, unit: 'chapters' } }] },
        { title: 'Lead a project', dependsOn: ['learn'] },
      ],
    });
    expect(created).toMatchObject({ subGoals: 3, tasks: 2, pathId: path.id });
    expect(data['goals-roadmap'].version).toBe(2);
    const s = st(data);
    const learn = s.subGoals.find((x) => x.title === 'Learn system design');
    const lead = s.subGoals.find((x) => x.title === 'Lead a project');
    expect(lead.dependsOn).toEqual([learn.id]);
    expect(s.subGoals.find((x) => x.title === 'Distributed systems')).toMatchObject({ parentId: learn.id, goalId: created.goalId });
    expect(s.goals[0]).toMatchObject({ pathId: path.id, priority: 0 });

    const o = gw.outline(data);
    const g = o.paths[0].goals[0];
    expect(g).toMatchObject({ position: 1, title: 'Become a staff engineer', status: 'in-progress' });
    // 1 of 2 tasks + 3/12 of the measured leaf: (1 + 0.25) / 3
    expect(g.progressPct).toBe(42);
    expect(g.subGoals[1].dependsOn).toEqual([{ id: learn.id, title: 'Learn system design' }]);
  });

  test('goal dependencies across paths; loops and unknown ids are refused', () => {
    const data = fresh();
    const a = gw.createGoal(data, { title: 'A' }).created;
    const b = gw.createGoal(data, { title: 'B', dependsOn: [a.id] }).created;
    expect(() => gw.updateGoal(data, { id: a.id, dependsOn: [b.id] })).toThrow(/loop/);
    expect(() => gw.updateGoal(data, { id: a.id, dependsOn: ['nope'] })).toThrow(InputError);
    gw.updateGoal(data, { id: b.id, dependsOn: null });
    expect(st(data).goals[1].dependsOn).toBeUndefined();
  });

  test('a sub-goal can only depend on its siblings', () => {
    const data = fresh();
    const g = gw.createGoal(data, { title: 'G' }).created;
    const x = gw.createSubGoal(data, { goalId: g.id, title: 'X' }).created;
    const y = gw.createSubGoal(data, { parentId: x.id, title: 'Y' }).created;
    expect(() => gw.createSubGoal(data, { goalId: g.id, title: 'Z', dependsOn: [y.id] })).toThrow(/sibling/);
  });

  test('placing, reordering and unplacing goals on paths', () => {
    const data = fresh();
    const p = gw.createPath(data, { name: 'P' }).created;
    const q = gw.createPath(data, { name: 'Q' }).created;
    const [a, b, c] = ['A', 'B', 'C'].map((t) => gw.createGoal(data, { title: t, pathId: p.id }).created);
    gw.updateGoal(data, { id: c.id, position: 1 });
    const order = () => gw.outline(data).paths[0].goals.map((x) => x.title);
    expect(order()).toEqual(['C', 'A', 'B']);
    gw.updateGoal(data, { id: a.id, pathId: q.id });
    expect(order()).toEqual(['C', 'B']);
    gw.updateGoal(data, { id: b.id, pathId: null });
    expect(gw.outline(data).unplacedGoals.map((x) => x.title)).toEqual(['B']);
    gw.updatePath(data, { id: q.id, position: 1 });
    expect(gw.outline(data).paths.map((x) => x.name)).toEqual(['Q', 'P']);
    const r = gw.deletePath(data, { id: q.id });
    expect(r.goalsNowUnplaced).toEqual(['A']);
  });

  test('moving a sub-goal with its subtree to another goal; never into itself', () => {
    const data = fresh();
    const g1 = gw.createGoal(data, { title: 'G1' }).created;
    const g2 = gw.createGoal(data, { title: 'G2' }).created;
    const x = gw.createSubGoal(data, { goalId: g1.id, title: 'X' }).created;
    const y = gw.createSubGoal(data, { parentId: x.id, title: 'Y' }).created;
    expect(() => gw.updateSubGoal(data, { id: x.id, parentId: y.id })).toThrow(/inside itself/);
    gw.updateSubGoal(data, { id: x.id, goalId: g2.id });
    expect(st(data).subGoals.map((s) => [s.title, s.goalId])).toEqual([['X', g2.id], ['Y', g2.id]]);
    expect(st(data).subGoals[0].parentId).toBeUndefined();
  });

  test('deletes cascade and clean up links; links and habits', () => {
    const data = fresh();
    const g = gw.createGoal(data, { title: 'G' }).created;
    const other = gw.createGoal(data, { title: 'O', dependsOn: [g.id] }).created;
    const x = gw.createSubGoal(data, { goalId: g.id, title: 'X' }).created;
    const t = gw.createTask(data, { subGoalId: x.id, title: 'T' }).created;
    gw.logTime(data, { targetId: t.id, minutes: 30, date: '2026-12-18' });
    const link = gw.addLink(data, { goalId: g.id, url: 'https://example.com/course', name: 'Course' }).added;
    expect(() => gw.addLink(data, { goalId: g.id, url: 'javascript:alert(1)' })).toThrow(InputError);
    gw.linkHabit(data, { habitId: 'h1', goalId: g.id });
    expect(gw.outline(data).unplacedGoals[0]).toMatchObject({ linkedHabits: ['Read'], minutesLogged: 30, attachments: [expect.objectContaining({ id: link.id })] });
    gw.removeAttachment(data, { goalId: g.id, attachmentId: link.id });
    expect(gw.deleteGoal(data, { id: g.id })).toMatchObject({ subGoalsDeleted: 1, tasksDeleted: 1 });
    const s = st(data);
    expect([s.subGoals, s.tasks, s.timeEntries]).toEqual([[], [], []]);
    expect(s.goals.find((x) => x.id === other.id).dependsOn).toBeUndefined();
    expect(data['goals-habits'].state.habits[0].linkedGoalId).toBeUndefined();
  });

  test('task status keeps completedAt in step; statusOverride completes a goal', () => {
    const data = fresh();
    const g = gw.createGoal(data, { title: 'G' }).created;
    const x = gw.createSubGoal(data, { goalId: g.id, title: 'X' }).created;
    const t = gw.createTask(data, { subGoalId: x.id, title: 'T' }).created;
    gw.updateTask(data, { id: t.id, status: 'completed' });
    expect(st(data).tasks[0].completedAt).toBeDefined();
    gw.updateTask(data, { id: t.id, status: 'in-progress', note: null });
    expect(st(data).tasks[0].completedAt).toBeUndefined();
    gw.updateGoal(data, { id: g.id, statusOverride: 'completed' });
    expect(gw.outline(data).unplacedGoals[0].status).toBe('completed');
    expect(gw.outline(data, { includeCompleted: false }).unplacedGoals).toEqual([]);
  });

  test('a bad plan is refused before anything is half-written', () => {
    const data = fresh();
    expect(() => gw.createPlan(data, { title: 'G', subGoals: [{ title: 'A', tasks: [{}] }] })).toThrow(/needs a title/);
  });
});
