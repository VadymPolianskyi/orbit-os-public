import { beforeEach, describe, expect, it } from 'vitest';
import { buildInsights } from './insights';
import type { EventsSummary, FinanceCategorySpend, FinanceSummary, FitnessSummary, GoalsSummary, InvestmentSummary, SaudeSummary } from '../types';
import { setLang } from '../i18n/lang';

// Written against the Portuguese text; the English versions have their own tests below.
beforeEach(() => void setLang('pt'));

// Every fixture starts "not loaded" so each test switches on only the
// app(s) whose rule it exercises.
const goals = (o: Partial<GoalsSummary> = {}): GoalsSummary => ({
  loaded: true,
  totalGoals: 1,
  activeGoals: 1,
  completedGoals: 0,
  topGoal: null,
  totalHabits: 0,
  doneToday: 0,
  pendingToday: 0,
  bestCurrentStreak: null,
  topHabits: [],
  ...o,
});
const finance = (o: Partial<FinanceSummary> = {}): FinanceSummary => ({
  loaded: true,
  error: null,
  year: 2026,
  month: 9,
  salary: 0,
  planned: 0,
  paid: 0,
  resto: 0,
  savingsTotal: 0,
  overdueCount: 0,
  overdueTotal: 0,
  dueCount: 0,
  byCategory: [],
  quickSpent: 0,
  daysRemaining: 0,
  dailyBudget: 0,
  history: [],
  ...o,
});
const investment = (o: Partial<InvestmentSummary> = {}): InvestmentSummary => ({
  loaded: true, error: null, totalValue: 0, topAssetClass: null, transactionCount: 0, allocation: [], history: [], ...o,
});
const events = (o: Partial<EventsSummary> = {}): EventsSummary => ({
  loaded: true, error: null, totalFound: 0, savedCount: 0, upcomingSaved: [], lastResearch: null, ...o,
});
const fitness = (o: Partial<FitnessSummary> = {}): FitnessSummary => ({
  loaded: true, todayCalories: 0, calorieGoal: 2000, workoutsThisWeek: 0, proteinToday: 0, week: [], ...o,
});
const saude = (o: Partial<SaudeSummary> = {}): SaudeSummary => ({
  loaded: true, total: 0, expiredCount: 0, expiringCount: 0, nextExpiring: null,
  needsReviewCount: 0, pendingCount: 0, documentCount: 0, nextFollowUp: null, packageCount: 0, expiringList: [], ...o,
});
const cat = (name: string, planned: number, paid: number, icon?: string): FinanceCategorySpend => ({ id: name, name, color: '#000', planned, paid, icon });
const ev = (id: string, o: Partial<EventsSummary['upcomingSaved'][number]> = {}) => ({
  id, title: `Show ${id}`, startDate: '2026-10-01T23:00:00Z', category: 'music', city: 'Florianópolis', ...o,
});
const habit = (name: string, streak: number, doneToday: boolean | null = true) => ({ id: name, name, emoji: '•', type: 'do' as const, streak, doneToday });

const OFF = {
  goals: goals({ loaded: false }),
  finance: finance({ loaded: false }),
  investment: investment({ loaded: false }),
  events: events({ loaded: false }),
  fitness: fitness({ loaded: false }),
  saude: saude({ loaded: false }),
};

// Fixed "now" for date-relative rules (Saúde follow-ups).
const NOW = new Date(2026, 11, 15, 10);

function run(p: Partial<typeof OFF>) {
  const a = { ...OFF, ...p };
  return buildInsights(a.goals, a.finance, a.investment, a.events, a.fitness, a.saude, NOW);
}
const ids = (p: Partial<typeof OFF>) => run(p).map((i) => i.id);
const byId = (p: Partial<typeof OFF>, id: string) => run(p).find((i) => i.id === id);

describe('buildInsights', () => {
  it('returns nothing when no app has loaded', () => {
    expect(run({})).toEqual([]);
  });

  describe('habits', () => {
    it('all done when there are habits and nothing pending', () => {
      const i = byId({ goals: goals({ totalHabits: 3, doneToday: 3, pendingToday: 0 }) }, 'habits-all-done');
      expect(i).toMatchObject({ tone: 'good', app: 'goals', description: '3 de 3 marcados. Bom trabalho.' });
    });

    it('no all-done insight with zero habits', () => {
      expect(ids({ goals: goals({ totalHabits: 0 }) })).not.toContain('habits-all-done');
    });

    it('pending — singular and plural', () => {
      expect(byId({ goals: goals({ totalHabits: 3, doneToday: 2, pendingToday: 1 }) }, 'habits-pending')?.title).toBe('1 hábito pendente hoje');
      const i = byId({ goals: goals({ totalHabits: 3, doneToday: 1, pendingToday: 2 }) }, 'habits-pending');
      expect(i).toMatchObject({ tone: 'info', title: '2 hábitos pendentes hoje', description: '1 de 3 já marcados.' });
    });

    it('streak insight from 3 days, not at 2', () => {
      expect(ids({ goals: goals({ bestCurrentStreak: { name: 'Ler', emoji: '📖', days: 2 } }) })).not.toContain('habits-streak');
      expect(byId({ goals: goals({ bestCurrentStreak: { name: 'Ler', emoji: '📖', days: 3 } }) }, 'habits-streak')?.title).toBe(
        '3 dias seguidos em "Ler"'
      );
    });
  });

  describe('roadmap', () => {
    const top = (progress: number, status: 'not-started' | 'in-progress' | 'completed' = 'in-progress') => ({ id: 'g', title: 'Maratona', progress, status });

    it('top goal progress: good at >= 75, info below', () => {
      expect(byId({ goals: goals({ topGoal: top(74) }) }, 'goals-top-progress')).toMatchObject({ tone: 'info', title: '74% em "Maratona"' });
      expect(byId({ goals: goals({ topGoal: top(75) }) }, 'goals-top-progress')?.tone).toBe('good');
    });

    it('no top-goal insight once completed', () => {
      expect(ids({ goals: goals({ topGoal: top(100, 'completed') }) })).not.toContain('goals-top-progress');
    });

    it('all complete only when some completed and none active', () => {
      expect(ids({ goals: goals({ totalGoals: 2, completedGoals: 2, activeGoals: 0 }) })).toContain('goals-all-complete');
      expect(ids({ goals: goals({ totalGoals: 2, completedGoals: 1, activeGoals: 1 }) })).not.toContain('goals-all-complete');
      expect(ids({ goals: goals({ totalGoals: 2, completedGoals: 0, activeGoals: 0 }) })).not.toContain('goals-all-complete');
    });

    it('empty roadmap', () => {
      expect(ids({ goals: goals({ totalGoals: 0, activeGoals: 0 }) })).toContain('goals-empty');
      expect(ids({ goals: goals({ totalGoals: 1 }) })).not.toContain('goals-empty');
    });
  });

  describe('finance', () => {
    it('skips everything when finance reported an error', () => {
      expect(run({ finance: finance({ error: 'x', overdueCount: 2, resto: -1 }) })).toEqual([]);
    });

    it('overdue — singular and plural with BRL total', () => {
      expect(byId({ finance: finance({ overdueCount: 1, overdueTotal: 12345 }) }, 'finance-overdue')?.title).toBe('1 conta atrasada');
      const i = byId({ finance: finance({ overdueCount: 2, overdueTotal: 12345 }) }, 'finance-overdue');
      expect(i?.title).toBe('2 contas atrasadas');
      expect(i?.description).toMatch(/123,45 vencidos este mês\.$/);
      expect(i?.tone).toBe('warning');
    });

    it('negative month beats the resto card', () => {
      const out = ids({ finance: finance({ salary: 100000, resto: -1 }) });
      expect(out).toContain('finance-negative');
      expect(out).not.toContain('finance-resto');
    });

    it('resto card needs a salary; good when > 0, info at exactly 0', () => {
      expect(ids({ finance: finance({ salary: 0, resto: 500 }) })).not.toContain('finance-resto');
      expect(byId({ finance: finance({ salary: 100000, resto: 500 }) }, 'finance-resto')?.tone).toBe('good');
      expect(byId({ finance: finance({ salary: 100000, resto: 0 }) }, 'finance-resto')?.tone).toBe('info');
    });

    it('tight category at >= 90% of plan, picking the tightest', () => {
      expect(ids({ finance: finance({ byCategory: [cat('Mercado', 1000, 899)] }) })).not.toContain('finance-tight-category');
      const i = byId(
        { finance: finance({ byCategory: [cat('Mercado', 1000, 900), cat('Uber', 1000, 1200, '🚗'), cat('Zero', 0, 50)] }) },
        'finance-tight-category'
      );
      expect(i).toMatchObject({ title: 'Categoria "Uber" quase no limite', icon: '🚗', tone: 'warning' });
    });

    it('tight category falls back to the tag icon', () => {
      expect(byId({ finance: finance({ byCategory: [cat('Mercado', 1000, 950)] }) }, 'finance-tight-category')?.icon).toBe('🏷️');
    });
  });

  describe('investment', () => {
    it('only with a positive total and no error', () => {
      expect(ids({ investment: investment({ totalValue: 0 }) })).toEqual([]);
      expect(ids({ investment: investment({ totalValue: 10, error: 'x' }) })).toEqual([]);
    });

    it('describes the top asset class when present', () => {
      const i = byId({ investment: investment({ totalValue: 1500, topAssetClass: { assetClass: 'Stocks', value: 1000 } }) }, 'investment-total');
      expect(i?.title).toBe('$1,500.00 em investimentos');
      expect(i?.description).toBe('Maior posição: Stocks ($1,000.00).');
      expect(byId({ investment: investment({ totalValue: 1500 }) }, 'investment-total')?.description).toMatch(/^Confira a aba Investimentos/);
    });
  });

  describe('events', () => {
    it('next saved event with venue and city; count card only for 2+', () => {
      const one = run({ events: events({ upcomingSaved: [ev('a', { venue: 'CIC' })] }) });
      expect(one.map((i) => i.id)).toEqual(['events-next']);
      expect(one[0].title).toBe('Próximo evento salvo: Show a');
      expect(one[0].description).toMatch(/ · CIC · Florianópolis$/);

      const two = byId({ events: events({ upcomingSaved: [ev('a'), ev('b')] }) }, 'events-count');
      expect(two?.title).toBe('2 eventos salvos por vir');
    });

    it('undated next event says "data a confirmar"', () => {
      expect(byId({ events: events({ upcomingSaved: [ev('a', { startDate: null })] }) }, 'events-next')?.description).toBe(
        'data a confirmar · Florianópolis'
      );
    });

    it('found-but-none-saved only when nothing is saved', () => {
      expect(byId({ events: events({ totalFound: 12 }) }, 'events-none-saved')?.title).toBe('12 eventos encontrados na última pesquisa');
      expect(ids({ events: events({ totalFound: 0 }) })).toEqual([]);
      expect(ids({ events: events({ totalFound: 12, upcomingSaved: [ev('a')] }) })).not.toContain('events-none-saved');
    });

    it('skips everything on error', () => {
      expect(run({ events: events({ error: 'down', totalFound: 3, upcomingSaved: [ev('a')] }) })).toEqual([]);
    });
  });

  describe('cross-app', () => {
    it('leisure budget vs saved events — info with budget left, warning when used up', () => {
      const withLeft = byId(
        { finance: finance({ byCategory: [cat('Lazer', 20000, 5000)] }), events: events({ upcomingSaved: [ev('a')] }) },
        'cross-leisure-budget'
      );
      expect(withLeft?.tone).toBe('info');
      expect(withLeft?.title).toMatch(/^1 evento salvo e .*150,00 livres em "Lazer"$/);
      const usedUp = byId(
        { finance: finance({ byCategory: [cat('Entretenimento', 20000, 20000)] }), events: events({ upcomingSaved: [ev('a'), ev('b')] }) },
        'cross-leisure-budget'
      );
      expect(usedUp?.tone).toBe('warning');
      expect(usedUp?.title).toMatch(/^2 eventos salvos/);
    });

    it.each(['Lazer', 'ENTRETENIMENTO', 'Diversão', 'Cultura', 'Hobby'])('matches leisure keyword in "%s"', (name) => {
      expect(ids({ finance: finance({ byCategory: [cat(name, 100, 0)] }), events: events({ upcomingSaved: [ev('a')] }) })).toContain(
        'cross-leisure-budget'
      );
    });

    it('no leisure insight without a matching category or saved events', () => {
      expect(ids({ finance: finance({ byCategory: [cat('Mercado', 100, 0)] }), events: events({ upcomingSaved: [ev('a')] }) })).not.toContain(
        'cross-leisure-budget'
      );
      expect(ids({ finance: finance({ byCategory: [cat('Lazer', 100, 0)] }), events: events() })).not.toContain('cross-leisure-budget');
    });

    it('overdue bills vs upcoming event', () => {
      const i = byId({ finance: finance({ overdueCount: 1 }), events: events({ upcomingSaved: [ev('a')] }) }, 'cross-overdue-vs-events');
      expect(i?.description).toMatch(/^Você tem 1 conta vencida e/);
      expect(ids({ finance: finance({ overdueCount: 1 }), events: events() })).not.toContain('cross-overdue-vs-events');
    });

    it('paying for gym but no workouts this week', () => {
      const p = { finance: finance({ byCategory: [cat('Academia', 10000, 9000)] }), fitness: fitness({ workoutsThisWeek: 0 }) };
      expect(byId(p, 'cross-gym-no-workouts')?.title).toBe('Pagando "Academia" mas sem treinos essa semana');
      expect(ids({ ...p, fitness: fitness({ workoutsThisWeek: 1 }) })).not.toContain('cross-gym-no-workouts');
      // nothing paid yet → no nag
      expect(ids({ ...p, finance: finance({ byCategory: [cat('Suplementos', 10000, 0)] }) })).not.toContain('cross-gym-no-workouts');
      expect(ids({ ...p, fitness: fitness({ loaded: false }) })).not.toContain('cross-gym-no-workouts');
    });

    it('exercise habit streak + 2 workouts', () => {
      const p = { goals: goals({ topHabits: [habit('Treino diário', 3)] }), fitness: fitness({ workoutsThisWeek: 2 }) };
      expect(byId(p, 'cross-habit-fitness-streak')?.title).toBe('"Treino diário" em dia e 2 treinos essa semana');
      expect(ids({ ...p, fitness: fitness({ workoutsThisWeek: 1 }) })).not.toContain('cross-habit-fitness-streak');
      expect(ids({ ...p, goals: goals({ topHabits: [habit('Treino diário', 2)] }) })).not.toContain('cross-habit-fitness-streak');
      expect(ids({ ...p, goals: goals({ topHabits: [habit('Ler', 10)] }) })).not.toContain('cross-habit-fitness-streak');
    });

    it('calories > 110% of goal with diet habit unchecked', () => {
      const p = { goals: goals({ topHabits: [habit('Dieta', 5, false)] }), fitness: fitness({ calorieGoal: 2000, todayCalories: 2201 }) };
      expect(byId(p, 'cross-calories-diet-habit')).toMatchObject({ app: 'fitness', title: '2201 kcal hoje, acima da meta de 2000' });
      expect(ids({ ...p, fitness: fitness({ calorieGoal: 2000, todayCalories: 2200 }) })).not.toContain('cross-calories-diet-habit');
      // done or untracked-today habits don't trigger it
      expect(ids({ ...p, goals: goals({ topHabits: [habit('Dieta', 5, true)] }) })).not.toContain('cross-calories-diet-habit');
      expect(ids({ ...p, goals: goals({ topHabits: [habit('Dieta', 5, null)] }) })).not.toContain('cross-calories-diet-habit');
    });

    it('investment progress toward a financial top goal', () => {
      const top = (title: string, progress: number, status: 'in-progress' | 'completed' = 'in-progress') => ({ id: 'g', title, progress, status });
      const p = { goals: goals({ topGoal: top('Independência financeira', 80) }), investment: investment({ totalValue: 5000 }) };
      expect(byId(p, 'cross-investment-goal-progress')).toMatchObject({ tone: 'good', app: 'investment' });
      expect(byId({ ...p, goals: goals({ topGoal: top('Poupança casa', 10) }) }, 'cross-investment-goal-progress')?.tone).toBe('info');
      expect(ids({ ...p, goals: goals({ topGoal: top('Maratona', 80) }) })).not.toContain('cross-investment-goal-progress');
      expect(ids({ ...p, goals: goals({ topGoal: top('Investir', 100, 'completed') }) })).not.toContain('cross-investment-goal-progress');
      expect(ids({ ...p, investment: investment({ totalValue: 0 }) })).not.toContain('cross-investment-goal-progress');
    });
  });

  describe('saude', () => {
    const fu = (date: string) => saude({ nextFollowUp: { title: 'Vitamina D', personName: 'Vadym', date } });

    it('nothing while not loaded, even with data', () => {
      expect(ids({ saude: saude({ loaded: false, expiredCount: 2, nothingForFever: true, nextFollowUp: { title: 'x', personName: 'y', date: '2026-12-16' } }) })).toEqual([]);
    });

    it('warns about expired medicines with pluralisation', () => {
      expect(byId({ saude: saude({ expiredCount: 2 }) }, 'saude-expired')).toMatchObject({ tone: 'warning', app: 'saude', title: '2 remédios vencidos' });
      expect(byId({ saude: saude({ expiredCount: 1 }) }, 'saude-expired')?.title).toBe('1 remédio vencido');
      expect(ids({ saude: saude({ expiredCount: 0 }) })).not.toContain('saude-expired');
    });

    it('flags nothing valid for fever only when the app says so', () => {
      expect(byId({ saude: saude({ nothingForFever: true }) }, 'saude-no-fever')).toMatchObject({ tone: 'info', app: 'saude' });
      expect(ids({ saude: saude({ nothingForFever: false }) })).not.toContain('saude-no-fever');
      expect(ids({ saude: saude() })).not.toContain('saude-no-fever');
    });

    it('shows a follow-up within 30 days', () => {
      const i = byId({ saude: fu('2026-12-22') }, 'saude-follow-up');
      expect(i).toMatchObject({ tone: 'info', app: 'saude', description: 'Vadym · em 7 dias.' });
      expect(i?.title).toMatch(/^Exame: Vitamina D — 22 de dez/);
      expect(byId({ saude: fu('2026-12-15') }, 'saude-follow-up')?.description).toBe('Vadym · hoje.');
      expect(byId({ saude: fu('2026-12-16') }, 'saude-follow-up')?.description).toBe('Vadym · amanhã.');
      expect(ids({ saude: fu('2027-01-14') })).toContain('saude-follow-up');
    });

    it('no follow-up insight past the 30-day window or once the date has passed', () => {
      expect(ids({ saude: fu('2027-01-15') })).not.toContain('saude-follow-up');
      expect(ids({ saude: fu('2026-12-14') })).not.toContain('saude-follow-up');
    });
  });
});
