// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { useFinancialStore } from './financialStore';
import { useCategoryStore } from './categoryStore';

const R = (reais: number) => Math.round(reais * 100);
const store = () => useFinancialStore.getState();
const CAT = 'cat-impostos';

beforeEach(() => {
  localStorage.clear();
  useFinancialStore.setState(useFinancialStore.getInitialState(), true);
  useCategoryStore.setState(
    { ...useCategoryStore.getInitialState(), categories: [{ id: CAT, name: 'Impostos', color: '#000', icon: '🧾' }], subcategories: [] },
    true
  );
});

/** Income for a month, i.e. what the DAS of the *following* month is based on. */
function income(month: number, reais: number) {
  store().setMonthConfig(2026, month, { plannedSalary: R(reais) });
}
/** The prediction shown on the Taxes page's row for `incomeMonth`. */
function predictionFor(incomeMonth: number) {
  const pay = incomeMonth === 12 ? { year: 2027, month: 1 } : { year: 2026, month: incomeMonth + 1 };
  return store().entries.find((e) => e.year === pay.year && e.month === pay.month && e.categoryId === CAT);
}
function generateYear() {
  for (let m = 1; m <= 12; m++) store().generateTaxEntries(2026, m);
  store().generateTaxEntries(2027, 1);
}

describe('generateTaxEntries', () => {
  it('predicts a different amount per month, scaled by that month own income', () => {
    income(9, 48441.56);
    income(10, 52000);
    income(11, 41000);
    generateYear();

    const amounts = [9, 10, 11].map((m) => predictionFor(m)!.plannedAmount);
    expect(new Set(amounts).size).toBe(3);
    expect(amounts).toEqual([R(2422.08), R(2600), R(2050)]); // 5% fallback, no history yet
  });

  it('re-forecasts a stale prediction when the income it was based on changes', () => {
    // The reported bug: the page generates all 12 months on open, so every month
    // was "already generated" within seconds and kept the income it was born with.
    income(10, 40000);
    generateYear();
    expect(predictionFor(10)!.plannedAmount).toBe(R(2000));

    income(10, 52000);
    generateYear();
    expect(predictionFor(10)!.plannedAmount).toBe(R(2600));
  });

  it('re-forecasts the months after a guia is paid at a different real rate', () => {
    income(8, 10000);
    income(9, 10000);
    income(10, 10000);
    generateYear();
    expect(predictionFor(9)!.plannedAmount).toBe(R(500)); // 5% fallback

    // August's guia came in at 8% of August income, not 5%.
    const august = predictionFor(8)!;
    store().togglePaid(august.id, R(800));
    generateYear();

    expect(predictionFor(9)!.plannedAmount).toBe(R(800));
    expect(predictionFor(10)!.plannedAmount).toBe(R(800));
  });

  it('never overwrites an amount the user corrected by hand', () => {
    income(10, 40000);
    generateYear();
    const id = predictionFor(10)!.id;

    store().updateEntry(id, { plannedAmount: R(3333) });
    income(10, 52000); // would otherwise re-forecast to 2.600
    generateYear();

    expect(predictionFor(10)!.plannedAmount).toBe(R(3333));
  });

  it('never rewrites a prediction that has been paid', () => {
    income(10, 40000);
    generateYear();
    const id = predictionFor(10)!.id;
    store().togglePaid(id, R(2100));

    income(10, 52000);
    generateYear();
    expect(predictionFor(10)).toMatchObject({ isPaid: true, actualAmount: R(2100), plannedAmount: R(2000) });
  });

  it('settles after one pass, so the effect that calls it cannot loop', () => {
    income(10, 52000);
    generateYear();
    const before = store().entries;
    generateYear();
    expect(store().entries).toBe(before); // same array identity — nothing was written
  });

  it('leaves a month the user deleted the prediction from alone', () => {
    income(10, 52000);
    generateYear();
    store().deleteEntry(predictionFor(10)!.id);
    generateYear();
    expect(predictionFor(10)).toBeUndefined();
  });
});
