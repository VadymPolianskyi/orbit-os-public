import { describe, it, expect } from 'vitest';
import { salaryFlow } from './salaryFlow';
import type { MonthResto } from './monthSelectors';

const base: MonthResto = {
  plannedSalary: 1_000_000, actualSalary: undefined, salaryStillExpected: 0, effectiveSalary: 1_000_000,
  planned: 500_000, paid: 0, paidOrPlanned: 500_000, quickSpent: 50_000,
  plannedSavings: 300_000, paidSavings: 0, paidOrPlannedSavings: 300_000, caixinhaNet: 0,
  projectedResto: 150_000, realResto: 150_000, resto: 150_000, hasSalary: true,
};

describe('salaryFlow', () => {
  it('received salary comes first, not the plan (regression: showed planned 52k with 48k received)', () => {
    const f = salaryFlow({ ...base, actualSalary: 900_000, salaryStillExpected: 100_000, effectiveSalary: 1_000_000 });
    expect(f.actual).toBe(true);
    expect(f.salary).toBe(900_000);
  });

  it('unpaid spending and savings not made are "still to pay", never spent or saved (regression: false overspent)', () => {
    const f = salaryFlow({ ...base, actualSalary: 900_000, paid: 200_000, paidOrPlanned: 500_000, paidSavings: 100_000, paidOrPlannedSavings: 300_000 });
    expect(f.spent).toBe(200_000);
    expect(f.saved).toBe(100_000);
    expect(f.due).toBe(300_000 + 200_000);
    expect(f.overspent).toBe(0);
    expect(f.left).toBe(900_000 - 200_000 - 50_000 - 100_000 - 500_000);
  });

  it('overspent only by real money out beyond what was received', () => {
    const f = salaryFlow({ ...base, actualSalary: 100_000, paid: 120_000, paidOrPlanned: 120_000, paidOrPlannedSavings: 0, plannedSavings: 0 });
    expect(f.overspent).toBe(70_000);
  });

  it('before salary arrives the month is the plan', () => {
    const f = salaryFlow(base);
    expect(f).toMatchObject({ actual: false, salary: 1_000_000, spent: 500_000, saved: 300_000, due: 0, left: 150_000 });
  });

  it('a fatura a caixinha already covered is not spending this month', () => {
    const f = salaryFlow({ ...base, actualSalary: 900_000, paid: 200_000, caixinhaNet: -50_000 });
    expect(f.spent).toBe(150_000);
    expect(f.caixinha).toBe(0);
  });

  it('money sent to Joyce and not spent yet is leftover, not spending', () => {
    const r = { ...base, actualSalary: 900_000, paid: 200_000, quickSpent: 150_000, paidOrPlanned: 200_000, paidOrPlannedSavings: 0, plannedSavings: 0 };
    const f = salaryFlow(r, [{ person: 'joyce', left: 80_000, inQuick: 80_000 }]);
    expect(f.quick).toBe(70_000);
    expect(f.wallets).toEqual([{ person: 'joyce', left: 80_000 }]);
    expect(f.left).toBe(900_000 - 200_000 - 70_000 - 80_000);
    expect(f.totalLeft).toBe(f.left + 80_000);
  });

  it('what Joyce earned and has not spent adds to what is left, without touching the salary', () => {
    const r = { ...base, actualSalary: 900_000, paid: 200_000, quickSpent: 150_000, paidOrPlanned: 200_000, paidOrPlannedSavings: 0, plannedSavings: 0 };
    const f = salaryFlow(r, [{ person: 'joyce', left: 80_000, inQuick: 80_000, earnedLeft: 30_000 }]);
    expect(f.salary).toBe(900_000);
    expect(f.left).toBe(900_000 - 200_000 - 70_000 - 80_000);
    expect(f.wallets).toEqual([{ person: 'joyce', left: 110_000 }]);
    expect(f.totalLeft).toBe(f.left + 110_000);
  });
});
