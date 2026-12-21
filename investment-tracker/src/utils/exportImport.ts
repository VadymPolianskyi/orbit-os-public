import { getTodayISO } from './dateUtils';
import { ASSET_CLASSES, TRANSACTION_TYPES } from '../types';
import type { AssetDef, Snapshot, StakingPosition, Transaction, Wallet } from '../types';
import type { IncomeRecord } from '../store/incomeStore';
import type { SalaryReceipt, SyncTarget } from '../components/income/salaryReceiptQueue';
import { t as tr } from '../i18n';

// Full backup of every persisted user-data store. Deliberately NOT included:
// the FX rate cache (`investment-fx-rate-cache`, re-fetchable), live price hook
// state, the ephemeral liveValuationStore, the one-off migration guard flags,
// and `orbit-theme` (a per-browser preference, not portfolio data).
export const EXPORT_VERSION = 1;
export const EXPORT_APP = 'investment-tracker';

const CURRENCIES = ['USD', 'BRL', 'EUR', 'CHF', 'UAH'] as const;

export interface SyncSettingsSnapshot {
  salarySyncTarget: SyncTarget | null;
  pendingSalaryReceipts: SalaryReceipt[];
}

/** Everything a full backup carries — one field per persisted store slice. */
export interface ExportSections {
  transactions: Transaction[];
  assets: AssetDef[];
  wallets: Wallet[];
  income: IncomeRecord[];
  snapshots: Snapshot[];
  staking: StakingPosition[];
  syncSettings: SyncSettingsSnapshot;
}

export interface ExportData extends ExportSections {
  app: typeof EXPORT_APP;
  exportedAt: string;
  version: number;
}

const REQUIRED = ['transactions', 'assets', 'wallets'] as const;
type RequiredKey = (typeof REQUIRED)[number];

/**
 * What a validated file carries. transactions/assets/wallets are required; any
 * other section may be missing — a missing section means "leave that store as it is".
 */
export type ImportData = Pick<ExportSections, RequiredKey> & Partial<Omit<ExportSections, RequiredKey>>;

export type ImportResult = { ok: true; data: ImportData } | { ok: false; error: string };

export function buildExportPayload(data: ExportSections, now = new Date()): ExportData {
  return { app: EXPORT_APP, exportedAt: now.toISOString(), version: EXPORT_VERSION, ...data };
}

export function exportToJSON(data: ExportSections): void {
  const payload = buildExportPayload(data);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `investment-tracker-backup-${getTodayISO()}.json`;
  // Firefox (and some embedded/iframe contexts) ignore click() on a detached
  // anchor; revoking synchronously can also cancel the download before it starts.
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Reads and JSON-parses a file; rejects with a user-facing message. */
export async function readImportFile(file: File): Promise<unknown> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error('Could not read the file.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Invalid file: not valid JSON.');
  }
}

// ── Validation ───────────────────────────────────────────────────────────────
// Checks the fields every screen relies on (ids, enums, numeric amounts), not
// every optional field — enough to refuse a wrong or corrupted file before it
// replaces data.

type FieldKind = 'string' | 'number' | 'assetClass' | 'transactionType' | 'currency';
type Shape = Record<string, FieldKind>;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function fieldOk(value: unknown, kind: FieldKind): boolean {
  switch (kind) {
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'assetClass': return (ASSET_CLASSES as readonly unknown[]).includes(value);
    case 'transactionType': return (TRANSACTION_TYPES as readonly unknown[]).includes(value);
    case 'currency': return (CURRENCIES as readonly unknown[]).includes(value);
  }
}

const SHAPES = {
  transactions: {
    label: 'transaction',
    shape: {
      id: 'string', date: 'string', transactionType: 'transactionType', assetClass: 'assetClass',
      walletId: 'string', assetId: 'string', amount: 'number', rate: 'number', currency: 'currency',
    },
  },
  assets: { get label() { return tr('b-misc2.item.asset'); }, shape: { id: 'string', symbol: 'string', assetClass: 'assetClass' } },
  wallets: { get label() { return tr('b-misc2.item.wallet'); }, shape: { id: 'string', name: 'string' } },
  income: { get label() { return tr('b-misc2.item.income'); }, shape: { id: 'string', month: 'string', amountUSD: 'number' } },
  snapshots: { get label() { return tr('b-misc2.item.snapshot'); }, shape: { id: 'string', date: 'string', assetClass: 'assetClass', totalValueUSD: 'number' } },
  staking: {
    get label() { return tr('b-misc2.item.staking'); },
    shape: { id: 'string', assetId: 'string', stakedAmount: 'number', unlockDays: 'number', updatedAt: 'string' },
  },
} satisfies Record<string, { label: string; shape: Shape }>;

type ListKey = keyof typeof SHAPES;

function checkList(value: unknown, key: string, label: string, shape: Shape): string | null {
  if (!Array.isArray(value)) return tr('b-misc2.e.list', { key });
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (!isObject(item)) return tr('b-misc2.e.malformed', { label, n: i + 1 });
    const badField = Object.keys(shape).find((f) => !fieldOk(item[f], shape[f]));
    if (badField) return tr('b-misc2.e.field', { label, n: i + 1, field: badField });
  }
  return null;
}

function checkSyncSettings(v: unknown): string | null {
  const bad = tr('b-misc2.e.sync');
  if (!isObject(v)) return bad;
  const t = v.salarySyncTarget;
  if (t !== null && !(isObject(t) && typeof t.walletId === 'string' && typeof t.assetId === 'string')) return bad;
  const receiptShape: Shape = { id: 'string', date: 'string', amountUSD: 'number' };
  return checkList(v.pendingSalaryReceipts, 'syncSettings.pendingSalaryReceipts', 'pending salary receipt', receiptShape);
}

/**
 * Pure check of a parsed export file. Returns the typed sections it carries,
 * or an error message suitable for showing the user as-is.
 */
export function validateImport(json: unknown): ImportResult {
  if (!isObject(json)) return { ok: false, error: tr('b-misc2.e.notInv') };
  if (json.app !== undefined && json.app !== EXPORT_APP) {
    return { ok: false, error: tr('b-misc2.e.otherApp', { app: String(json.app) }) };
  }
  const missing = REQUIRED.filter((k) => !(k in json));
  if (missing.length > 0) {
    return { ok: false, error: tr('b-misc2.e.missing', { keys: missing.map((k) => `"${k}"`).join(', ') }) };
  }
  if (json.version !== undefined && (typeof json.version !== 'number' || json.version > EXPORT_VERSION)) {
    return { ok: false, error: `Unsupported backup version (${String(json.version)}). Update the app and try again.` };
  }

  for (const key of Object.keys(SHAPES) as ListKey[]) {
    const required = (REQUIRED as readonly string[]).includes(key);
    if (!required && json[key] === undefined) continue;
    const { label, shape } = SHAPES[key];
    const error = checkList(json[key], key, label, shape);
    if (error) return { ok: false, error };
  }
  if (json.syncSettings !== undefined) {
    const error = checkSyncSettings(json.syncSettings);
    if (error) return { ok: false, error };
  }

  const data: ImportData = {
    transactions: json.transactions as Transaction[],
    assets: json.assets as AssetDef[],
    wallets: json.wallets as Wallet[],
  };
  if (json.income !== undefined) data.income = json.income as IncomeRecord[];
  if (json.snapshots !== undefined) data.snapshots = json.snapshots as Snapshot[];
  if (json.staking !== undefined) data.staking = json.staking as StakingPosition[];
  if (json.syncSettings !== undefined) {
    const s = json.syncSettings as SyncSettingsSnapshot;
    data.syncSettings = { salarySyncTarget: s.salarySyncTarget, pendingSalaryReceipts: s.pendingSalaryReceipts };
  }
  return { ok: true, data };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface ImportSummary {
  /** What the import will overwrite, with counts from the file. */
  replaced: string[];
  /** Sections absent from the file — their stores are left untouched. */
  kept: string[];
}

export function describeImport(data: ImportData): ImportSummary {
  const replaced = [
    plural(data.transactions.length, 'transaction'),
    plural(data.assets.length, 'asset'),
    plural(data.wallets.length, 'wallet'),
  ];
  const kept: string[] = [];
  const section = (present: boolean, text: string, name: string) => (present ? replaced.push(text) : kept.push(name));
  section(!!data.income, plural(data.income?.length ?? 0, 'income record'), 'income records');
  section(!!data.snapshots, plural(data.snapshots?.length ?? 0, 'snapshot'), 'snapshots');
  section(!!data.staking, plural(data.staking?.length ?? 0, 'staking position'), 'staking positions');
  section(!!data.syncSettings, 'salary-sync settings', 'salary-sync settings');
  return { replaced, kept };
}
