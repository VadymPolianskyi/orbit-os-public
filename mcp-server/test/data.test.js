const d = require('../data');
const { createBackends } = require('../backends');

describe('inRange', () => {
  test('mixes month and day bounds, inclusive', () => {
    expect(d.inRange('2026-03', '2026-03-15', '2026-04')).toBe(true);
    expect(d.inRange('2026-03-31', '2026-03', '2026-03')).toBe(true);
    expect(d.inRange('2026-04-01', '2026-03', '2026-03')).toBe(false);
    expect(d.inRange('2026-02-28', '2026-03', undefined)).toBe(false);
  });
});

describe('page', () => {
  test('caps the limit and reports the total', () => {
    const p = d.page([1, 2, 3, 4, 5], { limit: 2, offset: 4 });
    expect(p).toEqual({ total: 5, offset: 4, limit: 2, returned: 1, rows: [5] });
  });
});

describe('investmentHistory', () => {
  test('takes the last snapshot of each month per class', () => {
    const doc = {
      'investment-snapshots': {
        state: {
          snapshots: [
            { date: '2026-01-05', assetClass: 'Stock', totalValueUSD: 100 },
            { date: '2026-01-31', assetClass: 'Stock', totalValueUSD: 120 },
            { date: '2026-01-31', assetClass: 'Crypto', totalValueUSD: 30 },
            { date: '2026-02-10', assetClass: 'Stock', totalValueUSD: 130 },
          ],
        },
      },
    };
    expect(d.investmentHistory(doc)).toEqual([
      { period: '2026-01', totalUSD: 150, byClassUSD: { Stock: 120, Crypto: 30 } },
      { period: '2026-02', totalUSD: 130, byClassUSD: { Stock: 130 } },
    ]);
  });
});

describe('logBody', () => {
  test('a second log the same day updates that day', () => {
    const data = {};
    d.logBody(data, { date: '2026-12-18', weight: 80 });
    const r = d.logBody(data, { date: '2026-12-18', bodyFat: 18 });
    expect(r.updated).toMatchObject({ weight: 80, bodyFat: 18 });
    expect(data['fitness-body'].state.entries).toHaveLength(1);
  });

  test('needs at least one measurement', () => {
    expect(() => d.logBody({}, { date: '2026-12-18' })).toThrow(d.InputError);
  });
});

describe('habits and tasks', () => {
  const doc = () => ({
    'goals-habits': { version: 1, state: { habits: [{ id: 'h1', name: 'Run' }], logs: { '2026-12-17': { h1: 'success' } } } },
    'goals-roadmap': { version: 2, state: { tasks: [{ id: 't1', title: 'Book', status: 'completed', completedAt: 'x' }] } },
  });

  test('setHabit marks and clears; an empty day goes away', () => {
    const data = doc();
    d.setHabit(data, { date: '2026-12-18', habitId: 'h1', status: 'fail' });
    expect(data['goals-habits'].state.logs['2026-12-18']).toEqual({ h1: 'fail' });
    d.setHabit(data, { date: '2026-12-17', habitId: 'h1', status: 'clear' });
    expect(data['goals-habits'].state.logs).not.toHaveProperty('2026-12-17');
    expect(() => d.setHabit(data, { date: '2026-12-18', habitId: 'zz', status: 'fail' })).toThrow('unknown habitId');
  });

  test('goalsHabits counts successes and fails in the range', () => {
    const data = doc();
    d.setHabit(data, { date: '2026-12-18', habitId: 'h1', status: 'fail' });
    expect(d.goalsHabits(data, { from: '2026-12' }).habits[0]).toMatchObject({ success: 1, fail: 1 });
  });

  test('setTaskStatus keeps completedAt in step', () => {
    const data = doc();
    d.setTaskStatus(data, { taskId: 't1', status: 'in-progress' });
    expect(data['goals-roadmap'].state.tasks[0]).not.toHaveProperty('completedAt');
    d.setTaskStatus(data, { taskId: 't1', status: 'completed' }, new Date('2026-12-18T12:00:00Z'));
    expect(data['goals-roadmap'].state.tasks[0].completedAt).toBe('2026-12-18T12:00:00.000Z');
  });
});

describe('backends.updateDoc against sync-server', () => {
  function fakeSync() {
    let doc = { rev: 4, data: { k: { state: { entries: [1] }, version: 1 } } };
    const seen = [];
    let raced = false;
    const fetchImpl = async (url, opts) => {
      seen.push({ method: opts.method, user: opts.headers['Remote-User'], body: opts.body && JSON.parse(opts.body) });
      if (opts.method === 'PUT') {
        const body = JSON.parse(opts.body);
        if (!raced) {
          // someone else saves first
          raced = true;
          doc = { rev: 5, data: { k: { state: { entries: [1, 2] }, version: 1 } } };
        }
        if (body.baseRev !== doc.rev) return new Response(JSON.stringify({ error: 'stale', ...doc }), { status: 409 });
        doc = { rev: doc.rev + 1, data: body.data };
        return new Response(JSON.stringify({ rev: doc.rev }), { status: 200 });
      }
      return new Response(JSON.stringify(doc), { status: 200 });
    };
    return { fetchImpl, seen, current: () => doc };
  }

  test('asks as the person, never forces, and re-applies after a stale save', async () => {
    const sync = fakeSync();
    const b = createBackends({ syncUrl: 'http://sync', fetchImpl: sync.fetchImpl });
    const r = await b.updateDoc('joyce', 'finance', 'shared', (data) => {
      data.k.state.entries.push(3);
      return { ok: true };
    });
    expect(r).toEqual({ ok: true, rev: 6 });
    expect(sync.current().data.k.state.entries).toEqual([1, 2, 3]);
    expect(sync.seen.every((s) => s.user === 'joyce')).toBe(true);
    expect(sync.seen.filter((s) => s.method === 'PUT').every((s) => !('force' in s.body))).toBe(true);
  });

  test('a missing document reads as empty', async () => {
    const b = createBackends({
      syncUrl: 'http://sync',
      fetchImpl: async () => new Response(JSON.stringify({ error: 'no document yet', rev: 0 }), { status: 404 }),
    });
    expect(await b.readDoc('vadym', 'goals', 'vadym')).toEqual({ rev: 0, data: {} });
  });

  test('a refusal (shrunk, 403) is reported, not retried', async () => {
    let puts = 0;
    const b = createBackends({
      syncUrl: 'http://sync',
      fetchImpl: async (url, opts) => {
        if (opts.method === 'PUT') {
          puts++;
          return new Response(JSON.stringify({ error: 'shrunk' }), { status: 409 });
        }
        return new Response(JSON.stringify({ rev: 1, data: {} }), { status: 200 });
      },
    });
    await expect(b.updateDoc('vadym', 'finance', 'shared', () => ({}))).rejects.toThrow('shrunk');
    expect(puts).toBe(1);
  });
});
