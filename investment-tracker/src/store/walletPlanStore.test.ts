// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { useWalletPlanStore, type WalletPlanInputs } from './walletPlanStore';

const inputs = (scopeKey: string, currentValue: number): WalletPlanInputs => ({
  scopeKey,
  label: scopeKey,
  sourceHref: `/stocks?wallet=${scopeKey}`,
  updatedAt: '2026-12-09',
  nativeCurrency: 'BRL',
  byCurrency: {
    USD: { currentValue, monthly: 100, annualRate: 0.1, timeWeighted: 0.09, spread: 0.03, fullYears: 1, shortHistory: false },
  },
});

describe('walletPlanStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useWalletPlanStore.setState({ byScope: {} });
  });

  it('keeps one entry per wallet scope, replacing it on republish', () => {
    const { publish } = useWalletPlanStore.getState();
    publish(inputs('xp', 1000));
    publish(inputs('ibkr', 500));
    publish(inputs('xp', 1200));
    const { byScope } = useWalletPlanStore.getState();
    expect(Object.keys(byScope).sort()).toEqual(['ibkr', 'xp']);
    expect(byScope.xp.byCurrency.USD.currentValue).toBe(1200);
  });

  it('persists under its own key', () => {
    useWalletPlanStore.getState().publish(inputs('xp', 1000));
    expect(localStorage.getItem('investment-wallet-plan-inputs')).toContain('"xp"');
  });
});
