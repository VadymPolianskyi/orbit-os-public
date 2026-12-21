// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildExportPayload,
  describeImport,
  exportToJSON,
  readImportFile,
  validateImport,
  EXPORT_VERSION,
  type ExportSections,
} from './exportImport';

const sections = (): ExportSections => ({
  transactions: [
    { id: 't1', date: '2026-09-01', transactionType: 'Buy', assetClass: 'Stock', walletId: 'w1', assetId: 'a1', amount: 2, rate: 10, currency: 'USD', note: 'n', linkGroupId: 'g' },
  ],
  assets: [{ id: 'a1', symbol: 'AAPL', assetClass: 'Stock', currentPrice: 12 }],
  wallets: [{ id: 'w1', name: 'IBKR' }, { id: 'w2', name: 'Caixinha', parentId: 'w1', hidden: true }],
  income: [{ id: 'i1', month: '2026-08', amountUSD: 5000 }],
  snapshots: [{ id: 's1', date: '2026-08-31', assetClass: 'Stock', totalValueUSD: 20 }],
  staking: [{ id: 'p1', assetId: 'a1', stakedAmount: 1, unlockDays: 21, updatedAt: '2026-09-01' }],
  syncSettings: { salarySyncTarget: { walletId: 'w1', assetId: 'a1' }, pendingSalaryReceipts: [{ id: 'r1', date: '2026-09-05', amountUSD: 100 }] },
});

const roundTrip = (s: ExportSections) => JSON.parse(JSON.stringify(buildExportPayload(s)));

describe('buildExportPayload / validateImport round trip', () => {
  it('returns every section unchanged', () => {
    const payload = roundTrip(sections());
    expect(payload.version).toBe(EXPORT_VERSION);
    expect(payload.app).toBe('investment-tracker');
    const result = validateImport(payload);
    expect(result).toEqual({ ok: true, data: sections() });
  });

  it('treats absent optional sections as "leave alone" (not present in data)', () => {
    const { transactions, assets, wallets } = sections();
    const result = validateImport({ transactions, assets, wallets });
    if (!result.ok) throw new Error(result.error);
    expect(Object.keys(result.data).sort()).toEqual(['assets', 'transactions', 'wallets']);
    expect(describeImport(result.data)).toEqual({
      replaced: ['1 transaction', '1 asset', '2 wallets'],
      kept: ['income records', 'snapshots', 'staking positions', 'salary-sync settings'],
    });
  });
});

describe('validateImport rejections', () => {
  const base = () => roundTrip(sections());
  const error = (json: unknown) => {
    const r = validateImport(json);
    return r.ok ? null : r.error;
  };

  it('rejects non-objects', () => {
    expect(error(null)).toMatch(/not an Investment Tracker backup/);
    expect(error([])).toMatch(/not an Investment Tracker backup/);
    expect(error('x')).toMatch(/not an Investment Tracker backup/);
  });

  it('rejects files missing a required section', () => {
    const f = base();
    delete f.wallets;
    expect(error(f)).toMatch(/missing "wallets"/);
  });

  it('rejects another app’s backup and newer versions', () => {
    expect(error({ ...base(), app: 'finance-tracker' })).toMatch(/finance-tracker/);
    expect(error({ ...base(), version: EXPORT_VERSION + 1 })).toMatch(/Unsupported backup version/);
  });

  it('rejects non-array sections, required or optional', () => {
    expect(error({ ...base(), transactions: {} })).toMatch(/"transactions" must be a list/);
    expect(error({ ...base(), snapshots: 'nope' })).toMatch(/"snapshots" must be a list/);
  });

  it('rejects wrong item shapes for transactions, assets and wallets', () => {
    const f1 = base();
    f1.transactions[0].amount = '2';
    expect(error(f1)).toMatch(/transaction #1 is malformed \(field "amount"\)/);
    const f2 = base();
    f2.transactions[0].transactionType = 'Gift';
    expect(error(f2)).toMatch(/field "transactionType"/);
    const f3 = base();
    f3.assets[0].assetClass = 'Bonds';
    expect(error(f3)).toMatch(/asset #1 is malformed \(field "assetClass"\)/);
    const f4 = base();
    f4.wallets[1] = 42;
    expect(error(f4)).toMatch(/wallet #2 is malformed/);
    const f5 = base();
    delete f5.wallets[0].name;
    expect(error(f5)).toMatch(/wallet #1 is malformed \(field "name"\)/);
  });

  it('rejects malformed optional sections when present', () => {
    expect(error({ ...base(), staking: [{ id: 'p' }] })).toMatch(/staking position #1/);
    expect(error({ ...base(), syncSettings: { salarySyncTarget: 'w1', pendingSalaryReceipts: [] } })).toMatch(/syncSettings/);
    expect(error({ ...base(), syncSettings: { salarySyncTarget: null } })).toMatch(/pendingSalaryReceipts/);
  });
});

describe('readImportFile', () => {
  it('parses JSON and rejects garbage with a friendly message', async () => {
    // jsdom's File has no .text(), so use a minimal file-like stub.
    const file = (text: () => Promise<string>) => ({ text }) as unknown as File;
    await expect(readImportFile(file(async () => '{"a":1}'))).resolves.toEqual({ a: 1 });
    await expect(readImportFile(file(async () => 'not json'))).rejects.toThrow(/not valid JSON/);
    await expect(readImportFile(file(() => Promise.reject(new Error('io'))))).rejects.toThrow(/Could not read/);
  });
});

describe('exportToJSON', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('clicks an attached anchor and revokes the blob URL only afterwards', () => {
    vi.useFakeTimers();
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    let attached = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      attached = document.body.contains(this);
      expect(this.download).toMatch(/^investment-tracker-backup-\d{4}-\d{2}-\d{2}\.json$/);
    });
    exportToJSON(sections());
    expect(click).toHaveBeenCalledOnce();
    expect(attached).toBe(true);
    expect(document.body.querySelector('a')).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });
});
