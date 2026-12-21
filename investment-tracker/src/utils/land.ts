/**
 * The MG-Caetanópolis plot is bought on a fixed instalment contract, so its
 * price is a constant in BRL rather than anything a market quotes.
 *
 * Payments are booked (see `saveLandPayment` in `AssetClassPage`) as a
 * `Deposit` of `paymentBRL / LAND_TOTAL_BRL` units — a fraction of the whole
 * plot — at a `rate` of `LAND_TOTAL_BRL / brlPerUsd`, i.e. what the WHOLE plot
 * was worth in USD that day. So `amount * rate` is the dollars actually paid
 * that month, and a holding's `quantity` is the fraction of the plot owned.
 */
export const LAND_TOTAL_BRL = 95_000;

/**
 * What the whole plot is worth in USD today, at a live BRL rate
 * (`fxRates.BRL` is USD per BRL). This is the contract price converted, not a
 * market appraisal — the land has never been valued by anyone but the seller,
 * so the only honest "current price" is what the remaining contract says it
 * costs, in today's dollars. Returns null when no FX rate has loaded yet,
 * rather than inventing one.
 */
export function landPlotValueUSD(fxRates: Record<string, number>): number | null {
  const brl = fxRates.BRL;
  if (!brl || brl <= 0) return null;
  return LAND_TOTAL_BRL * brl;
}
