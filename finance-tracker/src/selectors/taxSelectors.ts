import type { MonthlyEntry, MonthConfig } from '../types';
import { normalizeName } from '../utils/normalizeName';
import { backtestRates, forecastRate, type RatePoint } from './taxForecast';

// "Simples Nacional" is paid under the same guia as "Receita Federal" in the
// user's setup — they're the same payment, not two separate taxes, so only
// one is tracked/predicted here (previously showing both double-counted the
// same money).
// i18n-ignore (the stored entry name of the guia, data)
export const TAX_TYPES = ['Receita Federal'] as const;
export type TaxType = (typeof TAX_TYPES)[number];

// Used only until real payments accumulate — rarely hit in practice since
// real history (Brasil Tax.xlsx) was imported for Jan–Jun 2026.
const FALLBACK_RATE: Record<TaxType, number> = {
  'Receita Federal': 0.05,
};

export function monthlyIncome(config: MonthConfig | undefined): number {
  return config?.actualSalary ?? config?.plannedSalary ?? 0;
}

function chronoKey(year: number, month: number): number {
  return year * 12 + month;
}

// The DAS (Simples Nacional / Receita Federal) for a given month's income is
// paid the *following* month — an entry dated (year, month) is the payment
// for the income earned in the month before it, not its own month's income.
export function incomeMonthFor(year: number, month: number): { year: number; month: number } {
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

// The inverse — given an income month, which month is the DAS for it actually paid in.
export function paymentMonthFor(year: number, month: number): { year: number; month: number } {
  return month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
}

export function taxEntriesOfType(entries: MonthlyEntry[], categoryId: string, taxType: TaxType): MonthlyEntry[] {
  const normalized = normalizeName(taxType);
  return entries.filter((e) => e.categoryId === categoryId && !e.refundOf && normalizeName(e.name) === normalized);
}

/**
 * Paid effective rates (tax ÷ the income it was based on), oldest first, keyed
 * by payment month. Months without income can't give a rate and are skipped.
 */
export function paidRateHistory(
  entries: MonthlyEntry[],
  monthConfigs: MonthConfig[],
  categoryId: string,
  taxType: TaxType
): (RatePoint & { entryId: string })[] {
  return taxEntriesOfType(entries, categoryId, taxType)
    .filter((e) => e.isPaid)
    .map((e) => {
      const inc = incomeMonthFor(e.year, e.month);
      const config = monthConfigs.find((c) => c.year === inc.year && c.month === inc.month);
      const income = monthlyIncome(config);
      return income > 0
        ? { entryId: e.id, at: chronoKey(e.year, e.month), rate: (e.actualAmount ?? e.plannedAmount) / income }
        : null;
    })
    .filter((r): r is RatePoint & { entryId: string } => r !== null)
    .sort((a, b) => a.at - b.at);
}

/**
 * Forecast effective rate for the guia paid in (year, month) — see
 * taxForecast.ts: never below the last paid rate, rising with the learned
 * trend, corrected by how far off recent forecasts were. Falls back to a fixed
 * rate only until there's any real payment history at all.
 */
export function taxRateForMonth(
  entries: MonthlyEntry[],
  monthConfigs: MonthConfig[],
  categoryId: string,
  taxType: TaxType,
  year: number,
  month: number
): number {
  const history = paidRateHistory(entries, monthConfigs, categoryId, taxType);
  return forecastRate(history, chronoKey(year, month))?.rate ?? FALLBACK_RATE[taxType];
}

export function predictTaxAmount(
  entries: MonthlyEntry[],
  monthConfigs: MonthConfig[],
  categoryId: string,
  taxType: TaxType,
  year: number,
  month: number
): number {
  const inc = incomeMonthFor(year, month);
  const config = monthConfigs.find((c) => c.year === inc.year && c.month === inc.month);
  const income = monthlyIncome(config);
  if (income <= 0) return 0;
  const rate = taxRateForMonth(entries, monthConfigs, categoryId, taxType, year, month);
  return Math.round(income * rate);
}

export interface TaxAmount {
  entryId: string;
  amount: number; // centavos
  isPaid: boolean;
  isPrediction: boolean;
  // The DAS is paid the month after the income it's based on — this is when
  // the actual planning entry (in Orçamento) is dated, for the "paga em X" hint.
  paidYear: number;
  paidMonth: number;
  /** Paid guias only: how close the forecast was — see taxPredictionAccuracy. */
  accuracy?: PredictionAccuracy;
}

export interface PredictionAccuracy {
  /** What the current model forecasts with only the guias paid before this one. */
  predicted: number; // centavos
  /** (predicted − actual) ÷ actual — negative means the forecast came in low. */
  error: number;
  /** The amount the app actually showed before payment, when it had generated one. */
  recordedPrediction?: number; // centavos
}

/**
 * Per paid guia (by entry id), a backtest of the forecast against what was
 * actually paid. The very first paid guia has nothing before it to learn from
 * and gets no entry.
 */
export function taxPredictionAccuracy(
  entries: MonthlyEntry[],
  monthConfigs: MonthConfig[],
  categoryId: string,
  taxType: TaxType
): Map<string, PredictionAccuracy> {
  const history = paidRateHistory(entries, monthConfigs, categoryId, taxType);
  const byAt = new Map(history.map((h) => [h.at, h]));
  const result = new Map<string, PredictionAccuracy>();
  for (const b of backtestRates(history)) {
    const point = byAt.get(b.at)!;
    const entry = entries.find((e) => e.id === point.entryId)!;
    const actual = entry.actualAmount ?? entry.plannedAmount;
    const income = actual / b.actual;
    // A generated prediction keeps its forecast in plannedAmount once paid
    // (the payment lands in actualAmount); predictedAmount is the engine's own
    // number when the user had overridden it by hand.
    const recorded = entry.isTaxPrediction ? entry.predictedAmount ?? entry.plannedAmount : undefined;
    result.set(point.entryId, {
      predicted: Math.round(income * b.predicted),
      error: b.error,
      recordedPrediction: recorded,
    });
  }
  return result;
}

/** Mean absolute error of the backtest over the last `limit` paid guias. */
export function meanPredictionError(accuracy: Iterable<PredictionAccuracy>, limit = 6): number | null {
  const errors = [...accuracy].slice(-limit).map((a) => Math.abs(a.error));
  return errors.length > 0 ? errors.reduce((s, e) => s + e, 0) / errors.length : null;
}

export interface MonthTaxSummary {
  year: number;
  month: number;
  income: number; // this row IS the income month — this is what `rate` divides by
  amounts: Partial<Record<TaxType, TaxAmount>>;
  total: number;
  rate: number; // total ÷ this month's own income
  // Read-only connection to the "Contador" entry already tracked under Dívidas
  // — shown for context, not counted toward the tax total/rate above (it's an
  // accounting fee, not a tax, and isn't paid a month in arrears like the DAS).
  contador?: TaxAmount;
}

const CONTADOR_NAME = normalizeName('Contador');

/**
 * One row per INCOME month (matching the user's own spreadsheet convention —
 * "Junho" means the tax on June's income), even though the actual planning
 * entry in Orçamento is dated the month after (paid in July for June's
 * income — see paymentMonthFor). Contador has no such lag, so it's looked up
 * directly by its own month.
 */
export function yearlyTaxSummary(
  entries: MonthlyEntry[],
  monthConfigs: MonthConfig[],
  categoryId: string,
  year: number
): MonthTaxSummary[] {
  const result: MonthTaxSummary[] = [];
  const accuracy = Object.fromEntries(
    TAX_TYPES.map((t) => [t, taxPredictionAccuracy(entries, monthConfigs, categoryId, t)])
  ) as Record<TaxType, Map<string, PredictionAccuracy>>;
  for (let month = 1; month <= 12; month++) {
    const config = monthConfigs.find((c) => c.year === year && c.month === month);
    const income = monthlyIncome(config);

    const pay = paymentMonthFor(year, month);
    const amounts: Partial<Record<TaxType, TaxAmount>> = {};
    let total = 0;
    for (const taxType of TAX_TYPES) {
      const entry = taxEntriesOfType(entries, categoryId, taxType).find(
        (e) => e.year === pay.year && e.month === pay.month
      );
      if (entry) {
        const amount = entry.actualAmount ?? entry.plannedAmount;
        amounts[taxType] = {
          entryId: entry.id,
          amount,
          isPaid: entry.isPaid,
          isPrediction: !!entry.isTaxPrediction,
          paidYear: pay.year,
          paidMonth: pay.month,
          accuracy: entry.isPaid ? accuracy[taxType].get(entry.id) : undefined,
        };
        total += amount;
      }
    }

    const contadorEntry = entries.find(
      (e) => e.year === year && e.month === month && !e.refundOf && normalizeName(e.name) === CONTADOR_NAME
    );
    const contador = contadorEntry
      ? {
          entryId: contadorEntry.id,
          amount: contadorEntry.actualAmount ?? contadorEntry.plannedAmount,
          isPaid: contadorEntry.isPaid,
          isPrediction: false,
          paidYear: contadorEntry.year,
          paidMonth: contadorEntry.month,
        }
      : undefined;

    result.push({ year, month, income, amounts, total, rate: income > 0 ? total / income : 0, contador });
  }
  return result;
}
