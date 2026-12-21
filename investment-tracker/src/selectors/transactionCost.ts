import type { Transaction } from '../types';
import { CURRENCY_SYMBOLS } from './portfolioSelectors';
import { LAND_TOTAL_BRL } from '../utils/land';

/** What the recent-transactions tables show in Cost/unit, Total cost and Commission. */
export interface CostBreakdown {
  totalCost: number;
  costPerUnit: number;
  commission: number;
  /** Total plus/minus the commission — the cash that actually crossed the wallet. */
  grossCash: number;
  /** Currency of `totalCost` / `costPerUnit`. */
  currency: string;
  /** USD value of the row, when `currency` isn't USD and it is known exactly. */
  usdTotal?: number;
  /** The exchange rate the row was booked at, as `currency` per USD (5.12 BRL per USD). */
  fxPerUsd?: number;
}

/**
 * What a transaction cost, in the currency it was actually paid in where that
 * is known exactly, else in USD (`rate` is always USD per unit, so
 * `amount × rate` is always exact).
 *
 * - A Buy/Sell with an auto-settled cash leg: the leg's amount IS the native
 *   total (exact, no FX guess); its commission leg is the fee.
 * - Land: an instalment is `paymentBRL / LAND_TOTAL_BRL` of the plot at a rate of
 *   `LAND_TOTAL_BRL / brlPerUsd` (see utils/land.ts), so the reais paid
 *   (`amount × LAND_TOTAL_BRL`) and the BRL/USD rate of that day both follow
 *   exactly — whatever `currency` older rows were stored with.
 * - Anything else with a price (`rate > 0`): USD per unit and USD total — a
 *   gold deposit, a crypto withdrawal, a staking reward, an older trade with no
 *   cash leg. Rows of a currency asset (a BRL deposit) other than Buy/Sell have
 *   no "cost per unit" worth showing, so they stay empty.
 */
export function transactionCost(t: Transaction, linked: Transaction[], symbol: string | undefined): CostBreakdown | null {
  const isTrade = t.transactionType === 'Buy' || t.transactionType === 'Sell';
  if (isTrade) {
    const cashLeg = linked.find((s) => s.id !== t.id && s.note?.startsWith('Auto: funds'));
    const commissionLeg = linked.find((s) => s.id !== t.id && s.note?.startsWith('Auto: commission'));
    if (cashLeg) {
      const commission = commissionLeg?.amount ?? 0;
      return {
        totalCost: cashLeg.amount,
        costPerUnit: t.amount > 0 ? cashLeg.amount / t.amount : 0,
        commission,
        // A Buy pays the fee on top (more cash out); a Sell has it taken from the
        // proceeds (less cash in). See CLAUDE.md § Commission is a separate ledger row.
        grossCash: t.transactionType === 'Buy' ? cashLeg.amount + commission : cashLeg.amount - commission,
        currency: cashLeg.currency,
      };
    }
  }
  if (!(t.rate > 0) || !(t.amount > 0)) return null;
  if (t.assetClass === 'Land') {
    const totalCost = t.amount * LAND_TOTAL_BRL;
    return {
      totalCost,
      costPerUnit: LAND_TOTAL_BRL,
      commission: 0,
      grossCash: totalCost,
      currency: 'BRL',
      usdTotal: t.amount * t.rate,
      fxPerUsd: LAND_TOTAL_BRL / t.rate,
    };
  }
  if (!isTrade && symbol && CURRENCY_SYMBOLS.has(symbol)) return null;
  const totalCost = t.amount * t.rate;
  return { totalCost, costPerUnit: t.rate, commission: 0, grossCash: totalCost, currency: 'USD' };
}
