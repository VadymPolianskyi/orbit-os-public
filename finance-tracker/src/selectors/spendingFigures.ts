import type { MonthConfig, MonthlyEntry, MonthlySaving } from '../types';
import type { CaixinhaMonthFlow } from './caixinhaSelectors';
import { plannedBoardEntries, quickSpentEntries, type AvulsoBudget, type MonthResto } from './monthSelectors';
import { installmentsDueEntries, paymentMethodOf, quickExpenseEntries } from './quickExpenseSelectors';
import { newestFirst } from '../utils/entryTime';

/** The figures at the top of Gastos avulsos; each opens the transactions it is made of. */
export type SpendingFigure =
  | 'available' | 'spent' | 'free' | 'over' | 'untracked' // the budget strip
  | 'total' | 'cash' | 'credit' | 'due'; // the summary cards

export type FigureSectionId =
  | 'salary' | 'planned' | 'savings' | 'caixinhas'
  | 'available' | 'spent' | 'kept'
  | 'cash' | 'card' | 'installments'
  | 'fromPurchase' | 'fromPlan';

export type FigureLineLabel =
  | 'salaryReceived' | 'salaryPlanned' | 'salaryExpected'
  | 'deposited' | 'withdrawn' | 'paidFromPot' | 'pendingCover';

export interface FigureLine {
  key: string;
  /** centavos, already signed the way it counts in the figure. */
  amount: number;
  entry?: MonthlyEntry;
  /** A line that is a saving, not a lançamento. */
  goalId?: string;
  label?: FigureLineLabel;
  date?: string; // ISO
}

export interface FigureSection {
  id: FigureSectionId;
  total: number;
  /** Empty for a section that is only a number (e.g. what was left, in "Ainda livre"). */
  lines: FigureLine[];
}

export interface FigureContext {
  /** Every month's: a parcela's purchase was logged in an earlier one. */
  entries: MonthlyEntry[];
  year: number;
  month: number;
  config: MonthConfig | undefined;
  /** This month's, resolved (useResolvedSavings). */
  savings: MonthlySaving[];
  flow: CaixinhaMonthFlow;
  resto: MonthResto;
  budget: AvulsoBudget;
  covered: Map<string, number>;
}

const paidAmount = (e: MonthlyEntry) => e.actualAmount ?? e.plannedAmount;

function section(id: FigureSectionId, lines: FigureLine[]): FigureSection {
  const kept = lines.filter((l) => l.amount !== 0);
  return { id, lines: kept, total: kept.reduce((s, l) => s + l.amount, 0) };
}

const entryLines = (entries: MonthlyEntry[], amountOf: (e: MonthlyEntry) => number): FigureLine[] =>
  newestFirst(entries, (e) => ({ date: e.paidDate ?? '', time: e.paidTime }))
    .map((entry) => ({ key: entry.id, entry, date: entry.paidDate, amount: amountOf(entry) }));

/** Salary − planned spending − savings − caixinhas: the same terms monthResto() uses. */
function availableSections({ config, savings, flow, resto }: FigureContext, monthEntries: MonthlyEntry[]): FigureSection[] {
  const received = resto.actualSalary !== undefined;
  // Until salary arrives Resto is the plan (projectedResto); then paid items count for what they cost.
  const real = (x: { isPaid: boolean; actualAmount?: number; plannedAmount: number }) =>
    received && x.isPaid ? (x.actualAmount ?? x.plannedAmount) : x.plannedAmount;

  const salary: FigureLine[] = [];
  if (received) {
    const receipts = config?.receipts ?? [];
    for (const r of receipts) salary.push({ key: r.id, label: 'salaryReceived', date: r.date, amount: r.amountBRL });
    // A salary typed as one number, before receipts existed.
    const rest = resto.actualSalary! - receipts.reduce((s, r) => s + r.amountBRL, 0);
    salary.push({ key: 'received', label: 'salaryReceived', amount: rest });
    salary.push({ key: 'expected', label: 'salaryExpected', amount: resto.salaryStillExpected });
  } else {
    salary.push({ key: 'planned', label: 'salaryPlanned', amount: resto.plannedSalary });
  }

  return [
    section('salary', salary),
    section('planned', entryLines(plannedBoardEntries(monthEntries), (e) => -real(e))),
    section('savings', savings.map((s) => ({ key: s.id, goalId: s.goalId, amount: -real(s) }))),
    section('caixinhas', [
      { key: 'deposited', label: 'deposited', amount: -flow.deposited },
      { key: 'withdrawn', label: 'withdrawn', amount: flow.withdrawn },
      { key: 'paid', label: 'paidFromPot', amount: flow.paidFromCaixinha },
      { key: 'cover', label: 'pendingCover', amount: flow.pendingCover },
    ]),
  ];
}

/** What a figure is made of. The sections always add up to the number on the page. */
export function figureSections(figure: SpendingFigure, ctx: FigureContext): FigureSection[] {
  const { entries, year, month, budget } = ctx;
  const monthEntries = entries.filter((e) => e.year === year && e.month === month);
  const spent = (sign: 1 | -1) => section('spent', entryLines(quickSpentEntries(monthEntries), (e) => sign * paidAmount(e)));
  const byMethod = (id: 'cash' | 'card' | 'installments') =>
    section(id, entryLines(quickExpenseEntries(monthEntries).filter((e) => paymentMethodOf(e) === id), paidAmount));

  const sections = (): FigureSection[] => {
    switch (figure) {
      case 'available':
        return availableSections(ctx, monthEntries);
      case 'spent':
        return [spent(1)];
      case 'over':
        return [spent(1), { id: 'available', total: -budget.available, lines: [] }];
      case 'free':
        return [{ id: 'available', total: budget.available, lines: [] }, spent(-1)];
      case 'untracked':
        return [{ id: 'available', total: budget.available, lines: [] }, spent(-1), { id: 'kept', total: -budget.kept, lines: [] }];
      case 'total':
        return [byMethod('cash'), byMethod('card'), byMethod('installments')];
      case 'cash':
        return [byMethod('cash')];
      case 'credit':
        return [byMethod('card'), byMethod('installments')];
      case 'due': {
        const due = installmentsDueEntries(entries, year, month, ctx.covered);
        const of = (fromPurchase: boolean) =>
          due
            .filter((d) => d.fromPurchase === fromPurchase)
            .sort((a, b) => b.amount - a.amount)
            .map(({ entry, amount }) => ({ key: entry.id, entry, amount }));
        return [section('fromPurchase', of(true)), section('fromPlan', of(false))];
      }
    }
  };
  return sections().filter((s) => s.lines.length > 0 || s.total !== 0);
}
