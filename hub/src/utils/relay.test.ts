import { describe, expect, it } from 'vitest';
import { routeMessage, type RelayCache } from './relay';

const TRUSTED = 'http://localhost:5174';
const EMPTY: RelayCache = { incomeHistory: null, savingsContributions: null, bodyProfile: null, financeBills: null };

describe('routeMessage — trust boundary', () => {
  it('drops everything from an untrusted origin', () => {
    const msg = { source: 'finance-tracker', type: 'income-history', payload: [] };
    expect(routeMessage(msg, 'http://evil.com', EMPTY)).toEqual([]);
    expect(routeMessage({ source: 'orbit-investment', type: 'orbit:navigate', path: '/' }, 'https://localhost:5177', EMPTY)).toEqual([]);
    expect(routeMessage({ source: 'finance-tracker', type: 'salary-receipt', id: 'r' }, 'http://localhost:9999', EMPTY)).toEqual([]);
  });

  it.each([null, undefined, 'income-history', 42])('ignores non-object data (%s)', (data) => {
    expect(routeMessage(data, TRUSTED, EMPTY)).toEqual([]);
  });
});

describe('routeMessage — income history (finance → investment)', () => {
  it('caches and forwards income-history to investment', () => {
    const msg = { source: 'finance-tracker', type: 'income-history', payload: [{ year: 2026, month: 9 }] };
    expect(routeMessage(msg, TRUSTED, EMPTY)).toEqual([
      { kind: 'cache-income', message: msg },
      { kind: 'forward', to: 'investment', message: msg },
    ]);
  });

  it('ignores income-history under the wrong source string', () => {
    expect(routeMessage({ source: 'orbit-finance', type: 'income-history' }, TRUSTED, EMPTY)).toEqual([]);
  });

  it('answers request-income-data from the cache when one exists', () => {
    const cached = { source: 'finance-tracker', type: 'income-history', payload: [] };
    const actions = routeMessage({ source: 'orbit-investment', type: 'request-income-data' }, TRUSTED, { ...EMPTY, incomeHistory: cached });
    expect(actions).toEqual([{ kind: 'forward', to: 'investment', message: cached }]);
  });

  it('falls back to asking finance when nothing is cached', () => {
    const actions = routeMessage({ source: 'orbit-investment', type: 'request-income-data' }, TRUSTED, EMPTY);
    expect(actions).toEqual([{ kind: 'forward', to: 'finance', message: { source: 'orbit-hub', type: 'request-income-data' } }]);
  });

  it('forwards salary-receipt to investment verbatim', () => {
    const msg = { source: 'finance-tracker', type: 'salary-receipt', id: 'r1', date: '2026-09-05', amountUSD: 1000, rate: 5.4 };
    expect(routeMessage(msg, TRUSTED, EMPTY)).toEqual([{ kind: 'forward', to: 'investment', message: msg }]);
  });
});

describe('routeMessage — savings contributions (investment → finance)', () => {
  it('caches and forwards savings-contributions to finance', () => {
    const msg = { source: 'orbit-investment', type: 'savings-contributions', payload: [] };
    expect(routeMessage(msg, TRUSTED, EMPTY)).toEqual([
      { kind: 'cache-savings', message: msg },
      { kind: 'forward', to: 'finance', message: msg },
    ]);
  });

  it('answers request-savings-data from the cache when one exists', () => {
    const cached = { source: 'orbit-investment', type: 'savings-contributions', payload: [1] };
    const actions = routeMessage({ source: 'finance-tracker', type: 'request-savings-data' }, TRUSTED, { ...EMPTY, savingsContributions: cached });
    expect(actions).toEqual([{ kind: 'forward', to: 'finance', message: cached }]);
  });

  it('falls back to asking investment when nothing is cached', () => {
    const actions = routeMessage({ source: 'finance-tracker', type: 'request-savings-data' }, TRUSTED, EMPTY);
    expect(actions).toEqual([{ kind: 'forward', to: 'investment', message: { source: 'orbit-hub', type: 'request-savings-data' } }]);
  });

  it('keeps the income and savings caches independent', () => {
    const cache = { incomeHistory: { x: 1 }, savingsContributions: null, bodyProfile: null, financeBills: null };
    expect(routeMessage({ source: 'finance-tracker', type: 'request-savings-data' }, TRUSTED, cache)[0]).toMatchObject({ to: 'investment' });
  });
});

describe('routeMessage — body profile (fitness → saude)', () => {
  const profile = { source: 'orbit-fitness', type: 'body-profile', payload: { weightKg: 82.4, weightDate: '2026-12-10', heightCm: 180, birthYear: 1990, gender: 'male' } };

  it('caches and forwards body-profile to saude', () => {
    expect(routeMessage(profile, 'http://localhost:5178', EMPTY)).toEqual([
      { kind: 'cache-body-profile', message: profile },
      { kind: 'forward', to: 'saude', message: profile },
    ]);
  });

  it('ignores body-profile from any source but fitness', () => {
    expect(routeMessage({ ...profile, source: 'orbit-saude' }, TRUSTED, EMPTY)).toEqual([]);
    expect(routeMessage({ ...profile, source: 'orbit-hub' }, TRUSTED, EMPTY)).toEqual([]);
  });

  it('answers request-body-profile from the cache when one exists', () => {
    const actions = routeMessage({ source: 'orbit-saude', type: 'request-body-profile' }, 'http://localhost:5180', { ...EMPTY, bodyProfile: profile });
    expect(actions).toEqual([{ kind: 'forward', to: 'saude', message: profile }]);
  });

  it('falls back to asking fitness when nothing is cached', () => {
    const actions = routeMessage({ source: 'orbit-saude', type: 'request-body-profile' }, 'http://localhost:5180', EMPTY);
    expect(actions).toEqual([{ kind: 'forward', to: 'fitness', message: { source: 'orbit-hub', type: 'request-body-profile' } }]);
  });

  it('ignores request-body-profile from any source but saude', () => {
    expect(routeMessage({ source: 'orbit-investment', type: 'request-body-profile' }, TRUSTED, EMPTY)).toEqual([]);
  });

  it('keeps the body-profile cache independent of the others', () => {
    const cache = { incomeHistory: { x: 1 }, savingsContributions: { y: 2 }, bodyProfile: null, financeBills: null };
    expect(routeMessage({ source: 'orbit-saude', type: 'request-body-profile' }, TRUSTED, cache)[0]).toMatchObject({ to: 'fitness' });
  });

  it('drops both from an untrusted origin', () => {
    expect(routeMessage(profile, 'http://evil.com', EMPTY)).toEqual([]);
    expect(routeMessage({ source: 'orbit-saude', type: 'request-body-profile' }, 'http://localhost:8748', EMPTY)).toEqual([]);
  });
});

describe('routeMessage — hobby bills (goals ↔ finance)', () => {
  const GOALS = 'http://localhost:5179';
  const bills = { source: 'finance-tracker', type: 'finance-bills', payload: { bills: [], categories: [] } };
  const order = { source: 'orbit-goals', type: 'hobby-bill', payload: { op: 'save' } };
  const done = { source: 'finance-tracker', type: 'hobby-bill-done', payload: { id: 'b' } };

  it('caches the payments and passes them, the changes and the answers along', () => {
    expect(routeMessage(bills, TRUSTED, EMPTY)).toEqual([
      { kind: 'cache-finance-bills', message: bills },
      { kind: 'forward', to: 'goals', message: bills },
    ]);
    expect(routeMessage(order, GOALS, EMPTY)).toEqual([{ kind: 'forward', to: 'finance', message: order }]);
    expect(routeMessage(done, TRUSTED, EMPTY)).toEqual([{ kind: 'forward', to: 'goals', message: done }]);
  });

  it('answers a request from the cache, or else asks finance', () => {
    const ask = { source: 'orbit-goals', type: 'request-finance-bills' };
    expect(routeMessage(ask, GOALS, { ...EMPTY, financeBills: bills })).toEqual([{ kind: 'forward', to: 'goals', message: bills }]);
    expect(routeMessage(ask, GOALS, EMPTY)).toEqual([{ kind: 'forward', to: 'finance', message: { source: 'orbit-hub', type: 'request-finance-bills' } }]);
  });

  it('takes a change to a payment only from goals', () => {
    expect(routeMessage({ ...order, source: 'orbit-fitness' }, 'http://localhost:5178', EMPTY)).toEqual([]);
    expect(routeMessage(order, 'http://evil.com', EMPTY)).toEqual([]);
  });
});

describe('routeMessage — orbit:navigate', () => {
  it.each(['orbit-investment', 'orbit-fitness', 'orbit-goals', 'orbit-saude'])('navigates the hub for %s', (source) => {
    expect(routeMessage({ source, type: 'orbit:navigate', path: '/' }, TRUSTED, EMPTY)).toEqual([{ kind: 'navigate', path: '/' }]);
  });

  it('defaults a missing path to /', () => {
    expect(routeMessage({ source: 'orbit-goals', type: 'orbit:navigate' }, TRUSTED, EMPTY)).toEqual([{ kind: 'navigate', path: '/' }]);
  });

  it('passes a sub-path through', () => {
    expect(routeMessage({ source: 'orbit-fitness', type: 'orbit:navigate', path: '/finance' }, TRUSTED, EMPTY)).toEqual([
      { kind: 'navigate', path: '/finance' },
    ]);
  });

  it.each(['finance-tracker', 'orbit-finance', 'orbit-events', 'orbit-hub'])('ignores navigate from %s', (source) => {
    expect(routeMessage({ source, type: 'orbit:navigate', path: '/' }, TRUSTED, EMPTY)).toEqual([]);
  });
});

describe('routeMessage — orbit:attention', () => {
  it('reports investment pending count', () => {
    expect(routeMessage({ source: 'orbit-investment', type: 'orbit:attention', pending: 2 }, TRUSTED, EMPTY)).toEqual([
      { kind: 'attention', app: 'investment', pending: 2 },
    ]);
  });

  it('passes a zero count through so the badge clears', () => {
    expect(routeMessage({ source: 'orbit-investment', type: 'orbit:attention', pending: 0 }, TRUSTED, EMPTY)).toEqual([
      { kind: 'attention', app: 'investment', pending: 0 },
    ]);
  });

  it('is generic per app, including finance-tracker\'s data source string', () => {
    expect(routeMessage({ source: 'orbit-goals', type: 'orbit:attention', pending: 1 }, TRUSTED, EMPTY)[0]).toMatchObject({ app: 'goals' });
    expect(routeMessage({ source: 'finance-tracker', type: 'orbit:attention', pending: 1 }, TRUSTED, EMPTY)[0]).toMatchObject({ app: 'finance' });
  });

  it('reports saude pending count (expired + awaiting review)', () => {
    expect(routeMessage({ source: 'orbit-saude', type: 'orbit:attention', pending: 3 }, 'http://localhost:5180', EMPTY)).toEqual([
      { kind: 'attention', app: 'saude', pending: 3 },
    ]);
  });

  it('clamps negatives to 0 and floors fractions', () => {
    expect(routeMessage({ source: 'orbit-investment', type: 'orbit:attention', pending: -3 }, TRUSTED, EMPTY)[0]).toMatchObject({ pending: 0 });
    expect(routeMessage({ source: 'orbit-investment', type: 'orbit:attention', pending: 2.7 }, TRUSTED, EMPTY)[0]).toMatchObject({ pending: 2 });
  });

  it.each([undefined, '3', NaN, Infinity])('ignores a non-numeric pending (%s)', (pending) => {
    expect(routeMessage({ source: 'orbit-investment', type: 'orbit:attention', pending }, TRUSTED, EMPTY)).toEqual([]);
  });

  it('ignores unknown sources', () => {
    expect(routeMessage({ source: 'orbit-hub', type: 'orbit:attention', pending: 1 }, TRUSTED, EMPTY)).toEqual([]);
    expect(routeMessage({ source: 'someone', type: 'orbit:attention', pending: 1 }, TRUSTED, EMPTY)).toEqual([]);
  });
});

describe('routeMessage — families consumed elsewhere', () => {
  it.each([
    { source: 'orbit-finance', type: 'orbit:theme', theme: 'dark' }, // §1 → useTheme
    { source: 'orbit-investment', type: 'orbit:route', path: '/wallets' }, // §2 → routes.ts
    { source: 'finance-tracker', type: 'summary', payload: {} }, // §5 → use*Bridge
    { source: 'orbit-investment', type: 'summary', payload: {} },
    { source: 'orbit-fitness', type: 'summary', payload: {} },
    { source: 'orbit-goals', type: 'summary', payload: {} },
    { source: 'orbit-saude', type: 'summary', payload: {} },
    { source: 'orbit-saude', type: 'orbit:route', path: '/cabinet' },
  ])('produces no relay action for $type from $source', (msg) => {
    expect(routeMessage(msg, TRUSTED, EMPTY)).toEqual([]);
  });
});
