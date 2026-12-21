import { describe, it, expect, beforeEach } from 'vitest';
import { fixCryptoWalletDefaultCurrency } from './fixCryptoWalletDefaultCurrency';

// Minimal in-memory localStorage — see fixRebalanceCostBasis.test.ts for why.
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string) { return this.store.has(key) ? this.store.get(key)! : null; }
  setItem(key: string, value: string) { this.store.set(key, value); }
  removeItem(key: string) { this.store.delete(key); }
  clear() { this.store.clear(); }
}

beforeEach(() => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
});

function seed(wallets: unknown[], transactions: unknown[]) {
  localStorage.setItem('investment-wallets', JSON.stringify({ state: { wallets } }));
  localStorage.setItem('investment-transactions', JSON.stringify({ state: { transactions } }));
}

function readWallets(): Array<{ id: string; defaultCurrency?: string }> {
  return JSON.parse(localStorage.getItem('investment-wallets')!).state.wallets;
}

describe('fixCryptoWalletDefaultCurrency', () => {
  it('clears defaultCurrency on a wallet that actually holds Crypto transactions', () => {
    seed(
      [{ id: 'rabby', name: 'Rabby', defaultCurrency: 'USD' }],
      [{ walletId: 'rabby', assetClass: 'Crypto' }]
    );

    fixCryptoWalletDefaultCurrency();

    expect(readWallets().find((w) => w.id === 'rabby')!.defaultCurrency).toBeUndefined();
  });

  it('leaves a genuinely fiat-only wallet\'s defaultCurrency untouched', () => {
    seed(
      [{ id: 'nubank', name: 'NuBank', defaultCurrency: 'BRL' }],
      [{ walletId: 'nubank', assetClass: 'Cash' }]
    );

    fixCryptoWalletDefaultCurrency();

    expect(readWallets().find((w) => w.id === 'nubank')!.defaultCurrency).toBe('BRL');
  });

  it('leaves a wallet without defaultCurrency untouched either way', () => {
    seed(
      [{ id: 'trust', name: 'Trust' }],
      [{ walletId: 'trust', assetClass: 'Crypto' }]
    );

    fixCryptoWalletDefaultCurrency();

    expect(readWallets().find((w) => w.id === 'trust')!.defaultCurrency).toBeUndefined();
  });

  it('is idempotent', () => {
    seed(
      [{ id: 'rabby', name: 'Rabby', defaultCurrency: 'USD' }],
      [{ walletId: 'rabby', assetClass: 'Crypto' }]
    );

    fixCryptoWalletDefaultCurrency();
    const first = readWallets();
    fixCryptoWalletDefaultCurrency();
    const second = readWallets();

    expect(second).toEqual(first);
  });
});
