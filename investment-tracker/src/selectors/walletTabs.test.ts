import { describe, it, expect } from 'vitest';
import { isWalletFolded, EMPTY_WALLET_THRESHOLD } from './walletTabs';

const fold = (over: Partial<Parameters<typeof isWalletFolded>[0]>) =>
  isWalletFolded({ value: 100, explicitlyHidden: false, isSelected: false, ...over });

describe('isWalletFolded', () => {
  it('keeps a wallet that holds something', () => {
    expect(fold({})).toBe(false);
  });

  it('folds a wallet emptied to zero', () => {
    expect(fold({ value: 0 })).toBe(true);
  });

  it('folds a wallet left with float-crumb dust rather than a clean zero', () => {
    expect(fold({ value: -3.637978807091713e-12 })).toBe(true);
    expect(fold({ value: 1e-8 })).toBe(true);
  });

  it('folds a negative balance that rounds to nothing, but keeps a real one', () => {
    expect(fold({ value: -0.004 })).toBe(true);
    expect(fold({ value: -250 })).toBe(false);
  });

  it('keeps a balance at the threshold itself', () => {
    expect(fold({ value: EMPTY_WALLET_THRESHOLD })).toBe(false);
  });

  it('folds a wallet the user hid explicitly, however much it holds', () => {
    expect(fold({ explicitlyHidden: true })).toBe(true);
  });

  it('never folds the selected wallet — neither emptied nor explicitly hidden', () => {
    expect(fold({ value: 0, isSelected: true })).toBe(false);
    expect(fold({ explicitlyHidden: true, isSelected: true })).toBe(false);
  });
});
