// Plain-language reading of the macro figures — deterministic thresholds, no
// forecasting. Each line states what a number is, against a fixed yardstick
// (the BCB's 3% ± 1.5 target, the Fed's 2%), so it orients rather than advises.
import { isB3Symbol } from '../quoteFeeds';
import { CURRENCY_SYMBOLS } from '../../selectors/portfolioSelectors';
import type { BrazilMacro } from './brazil';
import type { UsMacro } from './us';
import { t } from '../../i18n';

export type Market = 'BR' | 'US';

export interface Signal {
  tone: 'neutral' | 'up' | 'down' | 'caution';
  text: string;
}

const pp = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)} pp`;
const pct = (n: number) => `${n.toFixed(2)}%`;
const bp = (n: number) => `${Math.round(Math.abs(n) * 100)} bp`;

/**
 * Which market a broker wallet trades, from what it holds (by value): B3
 * tickers and BRL cash count as Brazil; USD cash and every other listed ticker
 * (US shares, and the London-listed ETFs an international broker also holds)
 * count as the US. Other currencies say nothing either way.
 */
export function walletMarket(holdings: { symbol: string; currentValue: number }[]): Market | null {
  let br = 0;
  let us = 0;
  for (const h of holdings) {
    if (h.currentValue <= 0) continue;
    if (h.symbol === 'BRL' || (!CURRENCY_SYMBOLS.has(h.symbol) && isB3Symbol(h.symbol))) br += h.currentValue;
    else if (h.symbol === 'USD' || !CURRENCY_SYMBOLS.has(h.symbol)) us += h.currentValue;
  }
  if (br === 0 && us === 0) return null;
  return br >= us ? 'BR' : 'US';
}

export function brazilSignals(m: BrazilMacro): Signal[] {
  const out: Signal[] = [];
  if (m.selic && m.focusNextMeeting && m.nextCopom) {
    const delta = m.focusNextMeeting.median - m.selic.value;
    if (Math.abs(delta) < 0.125) out.push({ tone: 'neutral', text: t('b-signals.held', { v: pct(m.selic.value) }) });
    else if (delta < 0) out.push({ tone: 'down', text: t('b-signals.cut', { d: bp(delta), v: pct(m.focusNextMeeting.median) }) });
    else out.push({ tone: 'up', text: t('b-signals.hike', { d: bp(delta), v: pct(m.focusNextMeeting.median) }) });
  }
  const nextYear = m.focusYear?.[1];
  if (m.selic && nextYear?.selic !== undefined) {
    const delta = nextYear.selic - m.selic.value;
    if (delta <= -0.5) out.push({ tone: 'down', text: t('b-signals.easing', { v: pct(nextYear.selic), y: nextYear.year }) });
    else if (delta >= 0.5) out.push({ tone: 'up', text: t('b-signals.tight', { v: pct(nextYear.selic), y: nextYear.year }) });
  }
  if (m.realRate !== undefined) {
    const r = m.realRate;
    if (r >= 6) out.push({ tone: 'neutral', text: t('b-signals.realHigh', { v: pct(r) }) });
    else if (r >= 3) out.push({ tone: 'neutral', text: t('b-signals.realMid', { v: pct(r) }) });
    else out.push({ tone: 'neutral', text: t('b-signals.realLow', { v: pct(r) }) });
  }
  if (m.ipca12m) {
    const v = m.ipca12m.value;
    if (v > 4.5) out.push({ tone: 'caution', text: t('b-signals.ipcaHigh', { v: pct(v) }) });
    else if (v < 1.5) out.push({ tone: 'caution', text: t('b-signals.ipcaLow', { v: pct(v) }) });
    else out.push({ tone: 'neutral', text: t('b-signals.ipcaIn', { v: pct(v) }) });
  }
  return out;
}

export function usSignals(m: UsMacro): Signal[] {
  const out: Signal[] = [];
  const mid = m.fedFunds ? (m.fedFunds.from + m.fedFunds.to) / 2 : undefined;
  if (mid !== undefined && m.yields) {
    const gap = m.yields.y2 - mid;
    if (gap > 0.25) out.push({ tone: 'up', text: t('b-signals.y2Up', { v: pp(gap) }) });
    else if (gap < -0.25) out.push({ tone: 'down', text: t('b-signals.y2Down', { v: pp(gap) }) });
    else out.push({ tone: 'neutral', text: t('b-signals.y2Flat') });
  }
  if (m.yields) {
    const slope = m.yields.y10 - m.yields.y2;
    if (slope < 0) out.push({ tone: 'caution', text: t('b-signals.inverted', { v: pp(slope) }) });
    else out.push({ tone: 'neutral', text: t('b-signals.upward', { v: pp(slope) }) });
  }
  const infl = m.coreCpiYoY ?? m.cpiYoY;
  if (infl) {
    const label = m.coreCpiYoY ? t('b-signals.coreCpi') : 'CPI';
    if (infl.value > 2.5) out.push({ tone: 'caution', text: t('b-signals.cpiHigh', { label, v: pct(infl.value) }) });
    else out.push({ tone: 'neutral', text: t('b-signals.cpiOk', { label, v: pct(infl.value) }) });
  }
  if (m.unemployment?.prev !== undefined) {
    const d = m.unemployment.value - m.unemployment.prev;
    if (d >= 0.2) out.push({ tone: 'caution', text: t('b-signals.unemp', { v: m.unemployment.value.toFixed(1), d: pp(d) }) });
  }
  if (m.realRate !== undefined) out.push({ tone: 'neutral', text: t('b-signals.realUs', { v: pct(m.realRate) }) });
  return out;
}
