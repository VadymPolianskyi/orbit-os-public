import type { MonthlyEntry, Subcategory, Vehicle, VehicleExpense, VehicleExpenseType } from '../types';
import { fuelKindFromText } from '../utils/fuelKinds';
import { refundedByEntry } from './refundSelectors';
import { normalizeName } from '../utils/normalizeName';

/**
 * The budget's car category read as Garagem expenses: a lens, never a copy.
 * Each lançamento of `vehicle.budgetCategoryId` becomes a VehicleExpense with
 * `source: 'budget'` and id `budget:<entryId>`, so fuel, IPVA, licenciamento,
 * revision parcelas… logged in the budget appear here and are counted exactly
 * once. Garagem-only details (km, litres, a type override) live in
 * `vehicle.budgetExtras`; amount and date always come from the lançamento.
 */

const RULES: [RegExp, VehicleExpenseType][] = [
  [/gasolin|etanol|alcool|combust|diesel|posto|abastec/, 'combustivel'],
  [/ipva/, 'ipva'],
  [/licenc|detran|crlv/, 'licenciamento'],
  [/revis/, 'revisao'],
  [/bateria/, 'bateria'],
  [/pneu|roda|alinhamento|balanceamento/, 'pneus'],
  [/multa|infra/, 'multa'],
  [/lavag|lava jato|lavar/, 'lavagem'],
  [/estacion/, 'estacionamento'],
  [/pedag/, 'pedagio'],
  [/seguro/, 'seguro'],
  [/oleo|filtro|pastilha|freio|amortec|mecanic|oficina|manuten/, 'manutencao'],
  [/acessor|capa|tapete|suporte/, 'acessorios'],
];

/** Entry name first (it's more specific: "Bateria" under Acessórios), then the subcategory. */
export function budgetExpenseType(entryName: string, subcategoryName?: string): VehicleExpenseType {
  for (const text of [entryName, subcategoryName ?? '']) {
    const n = normalizeName(text);
    for (const [re, type] of RULES) if (re.test(n)) return type;
  }
  return 'outro';
}

/** "Gasolina aditivada 44L" → 44; "40,5 litros" → 40.5. */
export function litersFromText(text: string): number | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*(?:l|lt|lts|litros?)\b/i.exec(text);
  const v = m ? Number(m[1].replace(',', '.')) : NaN;
  return v > 0 && v < 200 ? v : undefined;
}

export function budgetVehicleExpenses(
  vehicle: Vehicle,
  entries: MonthlyEntry[],
  subcategories: Subcategory[],
  /** Entries already linked to a Garagem-own expense ("Também lançar no orçamento"). */
  linkedEntryIds: Set<string>
): VehicleExpense[] {
  const catId = vehicle.budgetCategoryId;
  if (!catId) return [];
  const excludedSubs = new Set(vehicle.budgetExcludedSubcategoryIds ?? []);
  const excludedEntries = new Set(vehicle.budgetExcludedEntryIds ?? []);
  const subName = new Map(subcategories.map((s) => [s.id, s.name]));
  // A parcelado card purchase counts once, on the day it was bought — its parcelas would repeat it.
  const purchasePlans = new Set(entries.map((e) => e.purchaseInstallmentPlanId).filter(Boolean));

  // An estorno comes off its purchase's cost; a purchase fully returned cost nothing.
  const refunded = refundedByEntry(entries);

  const out: VehicleExpense[] = [];
  for (const e of entries) {
    if (e.categoryId !== catId) continue;
    if (e.subcategoryId && excludedSubs.has(e.subcategoryId)) continue;
    if (excludedEntries.has(e.id) || linkedEntryIds.has(e.id)) continue;
    if (e.linkedCreditCardId || e.refundOf) continue;
    if (e.installmentPlanId && purchasePlans.has(e.installmentPlanId)) continue;

    const paid = e.isPaid || (e.actualAmount ?? 0) > 0;
    const back = refunded.get(e.id) ?? 0;
    const cost = (paid ? (e.actualAmount ?? e.plannedAmount) : e.plannedAmount) - back;
    if (back > 0 && cost <= 0) continue;
    const extras = vehicle.budgetExtras?.[e.id] ?? {};
    const day = String(Math.min(e.dueDayOfMonth ?? 1, 28)).padStart(2, '0');
    const date = e.paidDate ?? `${e.year}-${String(e.month).padStart(2, '0')}-${day}`;
    const isFuel = (extras.type ?? budgetExpenseType(e.name, subName.get(e.subcategoryId ?? ''))) === 'combustivel';
    out.push({
      id: `budget:${e.id}`,
      vehicleId: vehicle.id,
      date,
      type: extras.type ?? budgetExpenseType(e.name, subName.get(e.subcategoryId ?? '')),
      title: e.name,
      amount: cost,
      odometer: extras.odometer,
      liters: extras.liters ?? (isFuel ? litersFromText(`${e.name} ${e.comment ?? ''}`) : undefined),
      fullTank: extras.fullTank,
      fuelKind: extras.fuelKind ?? (isFuel ? fuelKindFromText(`${e.name} ${e.comment ?? ''}`) : undefined),
      note: e.comment,
      status: paid ? 'done' : 'planned',
      linkedEntryId: e.id,
      source: 'budget',
    });
  }
  return out;
}

/** Garagem-own expenses plus every vehicle's live budget feed. */
export function allVehicleExpenses(
  vehicles: Vehicle[],
  own: VehicleExpense[],
  entries: MonthlyEntry[],
  subcategories: Subcategory[]
): VehicleExpense[] {
  const linked = new Set(own.map((e) => e.linkedEntryId).filter((x): x is string => !!x));
  return [...own, ...vehicles.flatMap((v) => budgetVehicleExpenses(v, entries, subcategories, linked))];
}
