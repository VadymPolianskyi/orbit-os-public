export type AppId = 'goals' | 'finance' | 'investment' | 'events' | 'fitness' | 'saude';

export interface GoalsSummary {
  loaded: boolean;
  // Roadmap
  totalGoals: number;
  activeGoals: number;
  completedGoals: number;
  topGoal: { id: string; title: string; progress: number; status: 'not-started' | 'in-progress' | 'completed' } | null;
  // Habits (superset of the old HabitSummary, minus `error` — push-based now, no fetch failure mode)
  totalHabits: number;
  doneToday: number;
  pendingToday: number;
  bestCurrentStreak: { name: string; emoji: string; days: number } | null;
  topHabits: { id: string; name: string; emoji: string; type: 'do' | 'avoid'; streak: number; doneToday: boolean | null; linkedGoalId?: string }[];
}

export interface FinanceCategorySpend {
  id: string;
  name: string;
  icon?: string;
  color: string;
  planned: number; // centavos
  paid: number; // centavos
  /** The month's whole outflow from the category: settled where paid, planned where not, plus ad-hoc spending. Absent from older Finança builds. */
  outflow?: number;
  /** Actually paid this month from planned entries, and ad-hoc ("avulso") spending. Absent from older Finança builds. */
  spentPlanned?: number;
  spentUnplanned?: number;
}

export interface FinanceMonthPoint {
  year: number;
  month: number; // 1-based
  income: number; // centavos — salary actually received (older builds: received + still expected)
  spent: number; // centavos — actually paid + ad-hoc spending
  /** Net really saved. Absent from older Finança builds. */
  saved?: number;
  /** The month's whole expected salary (received + still to come). */
  expectedIncome?: number;
  /** The month isn't over yet. */
  inProgress?: boolean;
}

export interface FinanceSummary {
  loaded: boolean;
  error: string | null;
  year: number;
  month: number;
  salary: number; // centavos
  planned: number;
  paid: number;
  resto: number; // salary - planned - savings
  savingsTotal: number; // planned savings
  /** Salary actually received so far this month. Absent from older Finança builds. */
  received?: number;
  /** Net really saved this month (Investment sync + log). */
  savingsReal?: number;
  /** Net moved into caixinhas this month (negative: a caixinha paid for some spending). */
  caixinhaNet?: number;
  overdueCount: number;
  overdueTotal: number;
  dueCount: number;
  byCategory: FinanceCategorySpend[];
  quickSpent: number; // ad-hoc spending this month, centavos
  daysRemaining: number; // days left in the month, today included
  dailyBudget: number; // resto / daysRemaining, centavos
  history: FinanceMonthPoint[]; // six months ending now, oldest first
}

export interface InvestmentSummary {
  loaded: boolean;
  error: string | null;
  totalValue: number; // USD
  topAssetClass: { assetClass: string; value: number } | null;
  transactionCount: number;
  /** 'stored' = cost-based estimate (the app hasn't priced the portfolio live in this browser yet). */
  valuation?: 'live' | 'last-live' | 'stored';
  allocation: { assetClass: string; value: number }[]; // USD per class, latest snapshot, largest first
  history: { month: string; value: number }[]; // USD at each month's last snapshot ('YYYY-MM'), oldest first
}

export interface EventsSummary {
  loaded: boolean;
  error: string | null;
  totalFound: number;
  savedCount: number;
  upcomingSaved: { id: string; title: string; startDate: string | null; category: string; venue?: string; city: string }[];
  lastResearch: string | null;
}

export interface FitnessSummary {
  loaded: boolean;
  todayCalories: number;
  calorieGoal: number;
  latestWeight?: number;
  workoutsThisWeek: number;
  proteinToday: number;
  proteinGoal?: number;
  week: { date: string; calories: number }[]; // 7 days ending today
}

// Pushed by Saúde (medicine cabinet + medical records) via postMessage.
export interface SaudeSummary {
  loaded: boolean;
  total: number; // medicines in the cabinet
  expiredCount: number;
  expiringCount: number;
  nextExpiring: { name: string; expiresOn: string } | null; // 'YYYY-MM' or 'YYYY-MM-DD'
  needsReviewCount: number; // medicines awaiting classification review
  pendingCount: number;
  documentCount: number;
  nextFollowUp: { title: string; personName: string; date: string } | null; // date 'YYYY-MM-DD'
  nothingForFever?: boolean;
  packageCount: number; // boxes in the cabinet
  expiringList: { name: string; expiresOn: string; state: 'expired' | 'expiring' }[];
}

export type InsightTone = 'good' | 'warning' | 'info';

export interface Insight {
  id: string;
  tone: InsightTone;
  icon: string;
  title: string;
  description: string;
  app?: AppId;
}
