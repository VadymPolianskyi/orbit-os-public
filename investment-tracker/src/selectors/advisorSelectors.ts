import type { AssetClass } from '../types';
import type { Insight } from '../ai/InsightList';
import { allocationByClass, CURRENCY_SYMBOLS, type AssetHolding, type MonthlyByClassPoint } from './portfolioSelectors';
import { monthNet } from './monthlyStats';
import type { IncomeSummary } from './passiveIncome';
import { moodAgo, moodBand, type MarketMood, type MoodPoint } from '../utils/marketMood';
import { assetClassLabel } from '../utils/labels';
import { formatPercent, formatUSD } from '../utils/formatters';
import { t } from '../i18n';

/**
 * The Advisor page's findings: plain rules over the holdings, free and computed here.
 * They describe the portfolio (concentration, balance, losers); they never say buy or sell.
 */
export interface AdvisorInput {
  holdings: AssetHolding[];
  /** Net money put in per month (monthlyInvestedByClass), oldest first. */
  monthlyInvested: MonthlyByClassPoint[];
  income: IncomeSummary;
  mood: MarketMood | null;
  today: string; // YYYY-MM-DD
}

const STABLE: AssetClass[] = ['Cash', 'Metals'];
const pct = (x: number) => formatPercent(x, 0);
/** Something with its own price risk: a stock, a coin, a metal. Not cash, land or a money balance. */
const isPosition = (h: AssetHolding) => (h.assetClass === 'Stock' || h.assetClass === 'Crypto' || h.assetClass === 'Metals') && !CURRENCY_SYMBOLS.has(h.symbol);

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}

/** Net invested this month, and the monthly average of the twelve before it. */
export function contributionPace(rows: MonthlyByClassPoint[], today: string): { current: number; average: number } | null {
  const month = today.slice(0, 7);
  const net = new Map(rows.map((r) => [r.month, monthNet(r)]));
  const first = rows[0]?.month;
  if (!first || first > shiftMonth(month, -3)) return null; // too short a history for an average
  const past = Array.from({ length: 12 }, (_, i) => shiftMonth(month, -1 - i)).filter((m) => m >= first);
  return { current: net.get(month) ?? 0, average: past.reduce((s, m) => s + (net.get(m) ?? 0), 0) / past.length };
}

const RANK = { warning: 0, tip: 1, info: 2, good: 3 } as const;

export function investInsights({ holdings, monthlyInvested, income, mood, today }: AdvisorInput): Insight[] {
  const held = holdings.filter((h) => h.currentValue > 0);
  const total = held.reduce((s, h) => s + h.currentValue, 0);
  if (total <= 0) return [];
  const out: Insight[] = [];
  const share = (v: number) => v / total;
  const positions = held.filter(isPosition).sort((a, b) => b.currentValue - a.currentValue);

  for (const h of positions.filter((p) => share(p.currentValue) >= 0.2).slice(0, 2)) {
    out.push({
      id: `one-${h.assetId}`, kind: 'warning', to: `/asset/${h.assetId}`,
      title: t('advisor.concentrated.title', { name: h.symbol, share: pct(share(h.currentValue)) }),
      text: t('advisor.concentrated.text', { loss: formatUSD(h.currentValue * 0.3), portfolio: pct(share(h.currentValue) * 0.3) }),
    });
  }

  const classes = allocationByClass(held).sort((a, b) => b.value - a.value);
  if (classes[0] && share(classes[0].value) >= 0.6 && !STABLE.includes(classes[0].assetClass)) {
    out.push({
      id: 'class', kind: 'warning', to: '/',
      title: t('advisor.class.title', { name: assetClassLabel(classes[0].assetClass), share: pct(share(classes[0].value)) }),
      text: t('advisor.class.text'),
    });
  }

  const stable = held.filter((h) => STABLE.includes(h.assetClass)).reduce((s, h) => s + h.currentValue, 0);
  if (share(stable) < 0.1) {
    out.push({ id: 'stable', kind: 'tip', to: '/cash', title: t('advisor.lowStable.title', { share: pct(share(stable)) }), text: t('advisor.lowStable.text', { amount: formatUSD(stable) }) });
  } else if (share(stable) > 0.6) {
    out.push({ id: 'stable', kind: 'info', to: '/cash', title: t('advisor.highStable.title', { share: pct(share(stable)) }), text: t('advisor.highStable.text', { amount: formatUSD(stable) }) });
  }

  // Only priced positions: without a price, gain/loss is 0 by construction.
  const losers = positions.filter((h) => h.hasPriceData && h.gainLossPct <= -0.3 && share(h.costBasis) >= 0.02).sort((a, b) => a.gainLoss - b.gainLoss);
  if (losers.length) {
    out.push({
      id: 'losers', kind: 'tip', to: `/asset/${losers[0].assetId}`,
      title: t('advisor.losers.title', { n: losers.length }),
      text: t('advisor.losers.text', { list: losers.slice(0, 4).map((h) => `${h.symbol} ${pct(h.gainLossPct)}`).join(', ') }),
    });
  }
  const winner = positions.filter((h) => h.hasPriceData && h.gainLossPct >= 1 && share(h.currentValue) >= 0.05).sort((a, b) => b.gainLoss - a.gainLoss)[0];
  if (winner) {
    out.push({
      id: 'winner', kind: 'good', to: `/asset/${winner.assetId}`,
      title: t('advisor.winner.title', { name: winner.symbol, gain: pct(winner.gainLossPct) }),
      text: t('advisor.winner.text', { gain: formatUSD(winner.gainLoss), share: pct(share(winner.currentValue)) }),
    });
  }

  const tiny = positions.filter((h) => share(h.currentValue) < 0.005);
  if (tiny.length >= 8) {
    out.push({
      id: 'tiny', kind: 'info', to: '/settings',
      title: t('advisor.tiny.title', { n: tiny.length }),
      text: t('advisor.tiny.text', { amount: formatUSD(tiny.reduce((s, h) => s + h.currentValue, 0)) }),
    });
  }

  const pace = contributionPace(monthlyInvested, today);
  if (pace && pace.average > 0) {
    // Late in the month a lower figure means something; early on it is just early.
    const late = Number(today.slice(8, 10)) >= 20;
    if (pace.current >= pace.average) {
      out.push({ id: 'pace', kind: 'good', to: '/log', title: t('advisor.paceUp.title'), text: t('advisor.pace.text', { now: formatUSD(pace.current), avg: formatUSD(pace.average) }) });
    } else if (late && pace.current < pace.average * 0.5) {
      out.push({ id: 'pace', kind: 'tip', to: '/log', title: t('advisor.paceDown.title'), text: t('advisor.pace.text', { now: formatUSD(pace.current), avg: formatUSD(pace.average) }) });
    }
  }

  if (income.ttm > 0) {
    const grew = income.prevTtm > 0 ? income.ttm / income.prevTtm - 1 : null;
    out.push({
      id: 'income', kind: grew !== null && grew < -0.1 ? 'info' : 'good', to: '/dividends',
      title: t('advisor.income.title', { amount: formatUSD(income.ttmMonthlyAvg) }),
      text: t('advisor.income.text', { total: formatUSD(income.ttm), yield: formatPercent(income.ttm / total) })
        + (grew === null ? '' : ` ${t(grew >= 0 ? 'advisor.income.up' : 'advisor.income.down', { change: pct(Math.abs(grew)) })}`),
    });
  }

  const unpriced = positions.filter((h) => !h.hasPriceData && share(h.currentValue) >= 0.01);
  if (unpriced.length) {
    out.push({
      id: 'unpriced', kind: 'info', to: `/asset/${unpriced[0].assetId}`,
      title: t('advisor.unpriced.title', { n: unpriced.length }),
      text: t('advisor.unpriced.text', { list: unpriced.slice(0, 5).map((h) => h.symbol).join(', ') }),
    });
  }

  const cryptoShare = share(held.filter((h) => h.assetClass === 'Crypto').reduce((s, h) => s + h.currentValue, 0));
  const cryptoMood = mood?.crypto[mood.crypto.length - 1]?.value;
  if (cryptoMood !== undefined && cryptoShare >= 0.05) {
    const band = moodBand(cryptoMood);
    if (band === 'extremeFear' || band === 'extremeGreed') {
      out.push({ id: 'mood', kind: 'info', to: '/crypto', title: t(`advisor.mood.${band}.title`, { value: cryptoMood }), text: t(`advisor.mood.${band}.text`, { share: pct(cryptoShare) }) });
    }
  }
  return out.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
}

const moodFacts = (points: MoodPoint[]) =>
  points.length ? { now: points[points.length - 1].value, weekAgo: moodAgo(points, 7), monthAgo: moodAgo(points, 30) } : null;

/** What the AI gets: weights, results and moods. No wallet, bank or person. US$, rounded. */
export function investFacts(input: AdvisorInput): object {
  const { holdings, income, mood, today } = input;
  const held = holdings.filter((h) => h.currentValue > 0).sort((a, b) => b.currentValue - a.currentValue);
  const total = held.reduce((s, h) => s + h.currentValue, 0);
  const share = (v: number) => (total > 0 ? Math.round((v / total) * 1000) / 10 : 0);
  const pace = contributionPace(input.monthlyInvested, today);
  return {
    today,
    totalUsd: Math.round(total),
    classes: allocationByClass(held).map((c) => ({ class: c.assetClass, usd: Math.round(c.value), sharePct: share(c.value) })),
    largestHoldings: held.slice(0, 25).map((h) => ({
      symbol: h.symbol, class: h.assetClass, usd: Math.round(h.currentValue), sharePct: share(h.currentValue),
      ...(isPosition(h) ? (h.hasPriceData ? { resultPct: Math.round(h.gainLossPct * 100) } : { noLivePrice: true }) : {}),
    })),
    otherHoldings: Math.max(0, held.length - 25),
    netInvested: pace && { thisMonthUsd: Math.round(pace.current), monthlyAverageUsd: Math.round(pace.average) },
    passiveIncome: { last12MonthsUsd: Math.round(income.ttm), previous12MonthsUsd: Math.round(income.prevTtm) },
    mood: mood && { scale: '0 extreme fear – 100 extreme greed', crypto: moodFacts(mood.crypto), stocksOwnEstimate: moodFacts(mood.stocks) }, // i18n-ignore (sent to the AI)
    alreadyShown: investInsights(input).map((i) => i.title),
  };
}

/** The assets worth reading news about: the largest stocks and coins. */
export function newsHoldings(holdings: AssetHolding[], count = 6): AssetHolding[] {
  return holdings
    .filter((h) => h.currentValue > 0 && (h.assetClass === 'Stock' || h.assetClass === 'Crypto') && !CURRENCY_SYMBOLS.has(h.symbol))
    .sort((a, b) => b.currentValue - a.currentValue)
    .slice(0, count);
}
