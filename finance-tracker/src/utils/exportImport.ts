import { getTodayISO } from './dateUtils';
import { downloadBlob } from './downloadBlob';
import { t, type TKey } from '../i18n';
import type {
  Category,
  CategoryLimit,
  Subcategory,
  SpendingTemplate,
  MonthlyEntry,
  MonthConfig,
  SavingGoal,
  SavingsTarget,
  MonthlySaving,
  InstallmentPlan,
  CreditCard,
  Debt,
  ShoppingItem,
  Vehicle,
  VehicleExpense,
  Caixinha,
  SyncedMonthSavings,
  SyncedWallet,
  WalletEarning,
} from '../types';
import type { Project } from '../types/projects';
import type { ForeignWallet } from '../types/foreignWallet';

// v1 exported categories/subcategories/templates/entries/monthConfigs/savings
// (but only entries, monthConfigs and savings were ever imported back).
// v2 adds every other persisted store, so an export is a full backup.
export const EXPORT_VERSION = 2;

export interface InvestmentSavingsSnapshot {
  months: Record<string, SyncedMonthSavings>;
  wallets: SyncedWallet[];
  lastSyncedAt: string | null;
  /** Investment's last USD rate (absent from backups made before the dollar salary). */
  usdRate?: { brlPerUsd: number; asOf: string } | null;
}

/** Everything a full backup carries — one field per persisted store slice. */
export interface ExportSections {
  categories: Category[];
  subcategories: Subcategory[];
  /** Plano por categoria. */
  categoryLimits: CategoryLimit[];
  templates: SpendingTemplate[];
  entries: MonthlyEntry[];
  monthConfigs: MonthConfig[];
  skippedTaxMonths: Record<number, number[]>;
  savingGoals: SavingGoal[];
  savingsTargets: SavingsTarget[];
  monthlySavings: MonthlySaving[];
  installmentPlans: InstallmentPlan[];
  creditCards: CreditCard[];
  debts: Debt[];
  investmentSavings: InvestmentSavingsSnapshot;
  dismissedSuggestions: string[];
  shoppingItems: ShoppingItem[];
  vehicles: Vehicle[];
  vehicleExpenses: VehicleExpense[];
  caixinhas: Caixinha[];
  walletEarnings: WalletEarning[];
  /** Big plans; their pictures are on the server, not in the file. */
  projects: Project[];
  /** Cards in another currency. */
  foreignWallets: ForeignWallet[];
}

export interface ExportData extends ExportSections {
  exportedAt: string;
  version: number;
}

/**
 * What a validated file carries. `entries` and `monthConfigs` are the only
 * sections every export version has ever had; anything else may be missing
 * (older files) — a missing section means "leave that store as it is".
 */
export type ImportData = Pick<ExportSections, 'entries' | 'monthConfigs'> &
  Partial<Omit<ExportSections, 'entries' | 'monthConfigs'>> & {
    /** Older backups only: one salary in US cents for every month (now MonthConfig.plannedSalaryUSD). */
    salaryUSD?: number;
  };

export type ImportResult = { ok: true; data: ImportData } | { ok: false; error: string };

export function buildExportPayload(data: ExportSections, now = new Date()): ExportData {
  return { ...data, exportedAt: now.toISOString(), version: EXPORT_VERSION };
}

export function exportToJSON(data: ExportSections): void {
  const payload = buildExportPayload(data);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `finance-tracker-${getTodayISO()}.json`);
}

/** Reads and JSON-parses a file; rejects with a user-facing message in the person's language. */
export async function readImportFile(file: File): Promise<unknown> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error(t('bbackup.cantRead'));
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(t('bbackup.notJson'));
  }
}

// ── Validation ───────────────────────────────────────────────────────────────
// Deliberately shallow: checks the fields every screen relies on being there
// with the right type (ids, names, amounts, year/month), not every optional
// field — enough to refuse a wrong or corrupted file before it replaces data.

type FieldKind = 'string' | 'number' | 'boolean' | 'month' | 'array';
type Shape = Record<string, FieldKind>;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function fieldOk(value: unknown, kind: FieldKind): boolean {
  switch (kind) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'month': return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 12;
    case 'array': return Array.isArray(value);
  }
}

const SHAPES = {
  entries: { shape: { id: 'string', year: 'number', month: 'month', categoryId: 'string', name: 'string', plannedAmount: 'number', isPaid: 'boolean' } },
  monthConfigs: { shape: { year: 'number', month: 'month', plannedSalary: 'number' } },
  categories: { shape: { id: 'string', name: 'string', color: 'string' } },
  subcategories: { shape: { id: 'string', categoryId: 'string', name: 'string' } },
  categoryLimits: { shape: { id: 'string', categoryId: 'string', from: 'string' } },
  templates: { shape: { id: 'string', categoryId: 'string', name: 'string', plannedAmount: 'number', isRecurring: 'boolean', recurringMonths: 'array' } },
  savingGoals: { shape: { id: 'string', name: 'string', color: 'string' } },
  savingsTargets: { shape: { id: 'string', name: 'string', color: 'string', targetAmount: 'number', walletIds: 'array' } },
  monthlySavings: { shape: { id: 'string', year: 'number', month: 'month', goalId: 'string', plannedAmount: 'number', isPaid: 'boolean' } },
  installmentPlans: { shape: { id: 'string', name: 'string', categoryId: 'string', monthlyAmount: 'number', startYear: 'number', startMonth: 'month', numberOfMonths: 'number' } },
  creditCards: { shape: { id: 'string', name: 'string', color: 'string' } },
  debts: { shape: { id: 'string', name: 'string', color: 'string', totalAmount: 'number' } },
  shoppingItems: { shape: { id: 'string', name: 'string', categoryId: 'string', estimate: 'number', priority: 'string', status: 'string' } },
  vehicles: { shape: { id: 'string', name: 'string', kind: 'string', purchaseDate: 'string', purchaseOdometer: 'number', revisionEveryKm: 'number' } },
  caixinhas: { shape: { id: 'string', name: 'string', movements: 'array' } },
  walletEarnings: { shape: { id: 'string', person: 'string', date: 'string', amount: 'number', note: 'string' } },
  projects: { shape: { id: 'string', name: 'string', color: 'string', sources: 'array', stages: 'array', notes: 'array', lists: 'array', links: 'array', files: 'array' } },
  foreignWallets: { shape: { id: 'string', name: 'string', color: 'string', currency: 'string', openingBalance: 'number', openingDate: 'string', topUps: 'array' } },
  vehicleExpenses: { shape: { id: 'string', vehicleId: 'string', date: 'string', type: 'string', title: 'string', amount: 'number', status: 'string' } },
} satisfies Record<string, { shape: Shape }>;

type ListKey = keyof typeof SHAPES;

function checkList(json: Record<string, unknown>, key: ListKey): string | null {
  const value = json[key];
  const { shape } = SHAPES[key];
  const label = t(`bbackup.item.${key}` as TKey);
  if (!Array.isArray(value)) return t('bbackup.notList', { key });
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (!isObject(item)) return t('bbackup.malformed', { label, n: i + 1 });
    const badField = Object.keys(shape).find((f) => !fieldOk(item[f], (shape as Shape)[f]));
    if (badField) return t('bbackup.malformedField', { label, n: i + 1, field: badField });
  }
  return null;
}

function isYearMonthsRecord(v: unknown): v is Record<number, number[]> {
  return isObject(v) && Object.values(v).every((months) => Array.isArray(months) && months.every((m) => fieldOk(m, 'month')));
}

function isInvestmentSnapshot(v: unknown): v is InvestmentSavingsSnapshot {
  return (
    isObject(v) &&
    isObject(v.months) &&
    Array.isArray(v.wallets) &&
    v.wallets.every((w) => isObject(w) && typeof w.id === 'string' && typeof w.name === 'string') &&
    (v.lastSyncedAt === null || v.lastSyncedAt === undefined || typeof v.lastSyncedAt === 'string')
  );
}

/**
 * Pure check of a parsed export file. Returns the typed sections it carries,
 * or an error message (in the person's language) suitable for showing as-is.
 */
export function validateImport(json: unknown): ImportResult {
  if (!isObject(json)) return { ok: false, error: t('bbackup.notBackup') };
  if (!('entries' in json) || !('monthConfigs' in json)) {
    return { ok: false, error: t('bbackup.notBackupMissing') };
  }
  if (json.version !== undefined && (typeof json.version !== 'number' || json.version > EXPORT_VERSION)) {
    return { ok: false, error: t('bbackup.badVersion', { version: String(json.version) }) };
  }

  for (const key of Object.keys(SHAPES) as ListKey[]) {
    const required = key === 'entries' || key === 'monthConfigs';
    if (!required && json[key] === undefined) continue;
    const error = checkList(json, key);
    if (error) return { ok: false, error };
  }
  if (json.skippedTaxMonths !== undefined && !isYearMonthsRecord(json.skippedTaxMonths)) {
    return { ok: false, error: t('bbackup.malformedKey', { key: 'skippedTaxMonths' }) };
  }
  if (
    json.salaryUSD !== undefined &&
    !(typeof json.salaryUSD === 'number' && Number.isFinite(json.salaryUSD) && json.salaryUSD >= 0)
  ) {
    return { ok: false, error: t('bbackup.malformedKey', { key: 'salaryUSD' }) };
  }
  if (json.investmentSavings !== undefined && !isInvestmentSnapshot(json.investmentSavings)) {
    return { ok: false, error: t('bbackup.malformedKey', { key: 'investmentSavings' }) };
  }
  if (
    json.dismissedSuggestions !== undefined &&
    !(Array.isArray(json.dismissedSuggestions) && json.dismissedSuggestions.every((s) => typeof s === 'string'))
  ) {
    return { ok: false, error: t('bbackup.malformedKey', { key: 'dismissedSuggestions' }) };
  }

  const pick = <K extends keyof ExportSections>(k: K) => json[k] as ExportSections[K] | undefined;
  const data: ImportData = {
    entries: json.entries as MonthlyEntry[],
    monthConfigs: json.monthConfigs as MonthConfig[],
  };
  for (const k of [
    'categories', 'subcategories', 'templates', 'skippedTaxMonths', 'savingGoals', 'savingsTargets', 'monthlySavings',
    'installmentPlans', 'creditCards', 'debts', 'investmentSavings', 'dismissedSuggestions', 'shoppingItems',
    'vehicles', 'vehicleExpenses', 'caixinhas', 'walletEarnings', 'categoryLimits', 'projects', 'foreignWallets',
  ] as const) {
    const v = pick(k);
    if (v !== undefined) (data as Record<string, unknown>)[k] = v;
  }
  if (json.salaryUSD !== undefined) data.salaryUSD = json.salaryUSD;
  return { ok: true, data };
}

type Section = Exclude<ListKey, 'entries' | 'monthConfigs'>;
const OPTIONAL_SECTIONS: Section[] = [
  'categories', 'subcategories', 'templates', 'savingGoals', 'savingsTargets', 'monthlySavings', 'installmentPlans',
  'creditCards', 'debts', 'shoppingItems', 'vehicles', 'vehicleExpenses', 'caixinhas', 'walletEarnings', 'categoryLimits', 'projects', 'foreignWallets',
];

/** Confirmation text: what the import is about to overwrite, and what it keeps. */
export function describeImport(data: ImportData): string {
  const replaced: string[] = [
    t('bbackup.count.entries', { count: data.entries.length }),
    t('bbackup.count.monthConfigs', { count: data.monthConfigs.length }),
  ];
  const kept: string[] = [];
  for (const key of OPTIONAL_SECTIONS) {
    const list = data[key];
    if (list) replaced.push(t(`bbackup.count.${key}` as 'bbackup.count.categories', { count: list.length }));
    else kept.push(t(`bbackup.kept.${key}` as TKey));
  }

  let text = t('bbackup.replace', { list: replaced.join(', ') });
  if (kept.length > 0) text += `\n\n${t('bbackup.keep', { list: kept.join(', ') })}`;
  return `${text}\n\n${t('bbackup.cannotUndo')}`;
}

