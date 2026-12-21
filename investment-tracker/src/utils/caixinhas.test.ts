import { describe, it, expect } from 'vitest';
import { foldCaixinhaWallets, shortCaixinhaName, walletLabel } from './caixinhas';
import type { Transaction, Wallet } from '../types';

const tx = (id: string, walletId: string, extra: Partial<Transaction> = {}): Transaction => ({
  id, date: '2026-01-01', transactionType: 'Deposit', assetClass: 'Cash', walletId,
  assetId: 'brl', amount: 100, rate: 0.2, currency: 'BRL', ...extra,
});

describe('shortCaixinhaName', () => {
  it('drops the bank name and its brackets', () => {
    expect(shortCaixinhaName('NuBank (Carro)', 'NuBank')).toBe('Carro');
    expect(shortCaixinhaName('NuBank Casamento', 'NuBank')).toBe('Casamento');
    expect(shortCaixinhaName('nubank - Viagem', 'NuBank')).toBe('Viagem');
  });
  it('falls back to "Caixinha" when nothing is left', () => {
    expect(shortCaixinhaName('Mercado Pago', 'Mercado Pago')).toBe('Caixinha');
  });
  it('keeps a name that does not start with the bank', () => {
    expect(shortCaixinhaName('Reserva', 'NuBank')).toBe('Reserva');
  });
});

describe('foldCaixinhaWallets', () => {
  const wallets: Wallet[] = [
    { id: 'w19', name: 'NuBank' },
    { id: 'w20', name: 'NuBank (Carro)', parentId: 'w19' },
    { id: 'w21', name: 'NuBank (Casamento)', parentId: 'w19', hidden: true },
    { id: 'w5', name: 'XP' },
  ];

  it('moves sub-wallet transactions into the parent, tagged with the caixinha', () => {
    const r = foldCaixinhaWallets({ wallets, transactions: [tx('a', 'w19'), tx('b', 'w20'), tx('c', 'w21'), tx('d', 'w5')] });
    expect(r.folded).toBe(2);
    expect(r.wallets.map((w) => w.id)).toEqual(['w19', 'w5']);
    expect(r.wallets[0].caixinhas).toEqual([{ id: 'w20', name: 'Carro' }, { id: 'w21', name: 'Casamento' }]);
    expect(r.transactions.map((t) => [t.walletId, t.caixinhaId])).toEqual([
      ['w19', undefined], ['w19', 'w20'], ['w19', 'w21'], ['w5', undefined],
    ]);
  });

  it('keeps the old wallet id as the caixinha id', () => {
    const r = foldCaixinhaWallets({ wallets, transactions: [tx('b', 'w20')] });
    expect(r.transactions[0].caixinhaId).toBe('w20');
  });

  it('repoints staking positions', () => {
    const r = foldCaixinhaWallets({
      wallets, transactions: [],
      staking: [{ id: 's', assetId: 'x', stakedAmount: 1, unlockDays: 0, walletId: 'w20', updatedAt: '2026-01-01' }],
    });
    expect(r.staking[0].walletId).toBe('w19');
  });

  it('is idempotent', () => {
    const once = foldCaixinhaWallets({ wallets, transactions: [tx('b', 'w20')] });
    const twice = foldCaixinhaWallets(once);
    expect(twice.folded).toBe(0);
    expect(twice.wallets).toEqual(once.wallets);
    expect(twice.transactions).toEqual(once.transactions);
  });

  it('leaves a wallet whose parent is missing as a wallet', () => {
    const r = foldCaixinhaWallets({ wallets: [{ id: 'x', name: 'Orphan', parentId: 'gone' }], transactions: [tx('a', 'x')] });
    expect(r.folded).toBe(0);
    expect(r.wallets).toEqual([{ id: 'x', name: 'Orphan' }]);
    expect(r.transactions[0].walletId).toBe('x');
  });

  it('does not duplicate a caixinha already listed on the parent', () => {
    const r = foldCaixinhaWallets({
      wallets: [{ id: 'p', name: 'Bank', caixinhas: [{ id: 'c', name: 'Car' }] }, { id: 'c', name: 'Bank Car', parentId: 'p' }],
      transactions: [],
    });
    expect(r.wallets[0].caixinhas).toEqual([{ id: 'c', name: 'Car' }]);
  });
});

describe('walletLabel', () => {
  const ws: Wallet[] = [{ id: 'n', name: 'NuBank', caixinhas: [{ id: 'c', name: 'Car' }] }];
  it('names the caixinha when there is one', () => {
    expect(walletLabel({ walletId: 'n', caixinhaId: 'c' }, ws)).toBe('NuBank · Car');
    expect(walletLabel({ walletId: 'n' }, ws)).toBe('NuBank');
    expect(walletLabel({ walletId: 'n', caixinhaId: 'gone' }, ws)).toBe('NuBank');
    expect(walletLabel({ walletId: 'zz' }, ws)).toBe('—');
  });
});
