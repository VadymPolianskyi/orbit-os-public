import { describe, expect, it } from 'vitest';
import { contributionPace, investFacts, investInsights, newsHoldings, type AdvisorInput } from './advisorSelectors';
import type { AssetHolding } from './portfolioSelectors';
import type { IncomeSummary } from './passiveIncome';

const holding = (symbol: string, assetClass: AssetHolding['assetClass'], currentValue: number, over: Partial<AssetHolding> = {}): AssetHolding => ({
  assetId: symbol, symbol, assetClass, quantity: 1, avgBuyPrice: currentValue, currentPrice: currentValue, currentValue, costBasis: currentValue, gainLoss: 0, gainLossPct: 0, hasPriceData: true, ...over,
});
const NO_INCOME: IncomeSummary = { total: 0, count: 0, sources: 0, ttm: 0, prevTtm: 0, ttmMonthlyAvg: 0, ytd: 0, ytdLastYear: 0, unvaluedCount: 0 };
const input = (holdings: AssetHolding[], over: Partial<AdvisorInput> = {}): AdvisorInput => ({ holdings, monthlyInvested: [], income: NO_INCOME, mood: null, today: '2026-09-25', ...over });
const ids = (i: AdvisorInput) => investInsights(i).map((x) => x.id);

describe('investInsights', () => {
  it('has nothing to say about an empty portfolio', () => {
    expect(investInsights(input([]))).toEqual([]);
  });

  it('warns about one heavy asset, but never calls cash or land a position', () => {
    expect(ids(input([holding('AAA', 'Stock', 300), holding('USD', 'Stock', 200), holding('BRL', 'Cash', 500)]))).toEqual(['one-AAA']);
    expect(ids(input([holding('PLOT', 'Land', 500), holding('BRL', 'Cash', 500)]))).toEqual([]);
  });

  it('spots a dominant class and a thin cushion', () => {
    expect(ids(input([...['A', 'B', 'C', 'D', 'E', 'F'].map((s) => holding(s, 'Crypto', 160)), holding('BRL', 'Cash', 40)]))).toEqual(['class', 'stable']);
  });

  it('lists big losers only when there is a real price behind them', () => {
    const base = [holding('BRL', 'Cash', 500), holding('X', 'Stock', 150), holding('Y', 'Stock', 150)];
    const down = { gainLossPct: -0.5, gainLoss: -50, costBasis: 100 };
    expect(ids(input([...base, holding('Z', 'Stock', 50, down)]))).toContain('losers');
    expect(ids(input([...base, holding('Z', 'Stock', 50, { ...down, hasPriceData: false })]))).not.toContain('losers');
  });

  it('mentions the crypto mood only at the extremes, and only to someone holding crypto', () => {
    const mood = (value: number) => ({ crypto: [{ date: '2026-09-25', value }], stocks: [] });
    const held = [holding('BTC', 'Crypto', 190), holding('BRL', 'Cash', 810)];
    expect(ids(input(held, { mood: mood(12) }))).toContain('mood');
    for (const v of [12, 90]) for (const i of investInsights(input(held, { mood: mood(v) }))) expect(`${i.title} ${i.text}`).not.toMatch(/\{\w+\}/);
    expect(ids(input(held, { mood: mood(50) }))).not.toContain('mood');
    expect(ids(input([holding('BRL', 'Cash', 100)], { mood: mood(12) }))).not.toContain('mood');
  });
});

describe('contributionPace', () => {
  it('counts empty months in the average', () => {
    expect(contributionPace([{ month: '2026-05', Stock: 400 }, { month: '2026-09', Stock: 50 }], '2026-09-25')).toEqual({ current: 50, average: 100 });
  });
  it('is unknown with a short history', () => {
    expect(contributionPace([{ month: '2026-08', Stock: 400 }], '2026-09-25')).toBeNull();
  });
});

describe('investFacts', () => {
  it('rounds, and marks assets valued at cost', () => {
    const facts = investFacts(input([holding('AAA', 'Stock', 100.4, { gainLossPct: 0.126 }), holding('BBB', 'Stock', 99.6, { hasPriceData: false })])) as { totalUsd: number; largestHoldings: object[] };
    expect(facts.totalUsd).toBe(200);
    expect(facts.largestHoldings).toEqual([
      { symbol: 'AAA', class: 'Stock', usd: 100, sharePct: 50.2, resultPct: 13 },
      { symbol: 'BBB', class: 'Stock', usd: 100, sharePct: 49.8, noLivePrice: true },
    ]);
  });
});

describe('newsHoldings', () => {
  it('takes the largest stocks and coins, no currencies', () => {
    expect(newsHoldings([holding('USD', 'Stock', 900), holding('XAU', 'Metals', 800), holding('A', 'Stock', 1), holding('BTC', 'Crypto', 5)]).map((h) => h.symbol)).toEqual(['BTC', 'A']);
  });
});
