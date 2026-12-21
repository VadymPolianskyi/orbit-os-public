import type { EventsSummary, FinanceSummary, FitnessSummary, GoalsSummary, Insight, InvestmentSummary, SaudeSummary } from '../types';
import { formatShortDate, upcomingFollowUp } from './saude';
import { locale, t } from '../i18n';

function formatBRL(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatUSD(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function formatEventDate(iso: string | null): string {
  if (!iso) return t('ins.dateTbd');
  return new Date(iso).toLocaleDateString(locale(), { day: '2-digit', month: 'short' });
}

// Matched against the household's own category/habit/goal names (data, in either language),
// never shown, so they hold both languages' words and are not translated.
// i18n-ignore
const LEISURE_KEYWORDS = ['lazer', 'entreten', 'divers', 'cultura', 'hobby', 'leisure', 'entertain'];
// i18n-ignore
const GYM_KEYWORDS = ['academia', 'gym', 'suplemento', 'supplement'];
// i18n-ignore
const EXERCISE_HABIT_KEYWORDS = ['treino', 'exercíc', 'academia', 'corrida', 'muscula', 'workout', 'exercise', 'training', 'running'];
// i18n-ignore
const DIET_HABIT_KEYWORDS = ['dieta', 'alimenta', 'jejum', 'diet', 'fasting'];
// i18n-ignore
const FINANCIAL_GOAL_KEYWORDS = ['financ', 'invest', 'poupança', 'patrimônio', 'savings', 'wealth'];

// The rule-based "agent" — no LLM, just deterministic logic that reads across
// all three apps' data and surfaces what's actually relevant right now.
export function buildInsights(
  goals: GoalsSummary,
  finance: FinanceSummary,
  investment: InvestmentSummary,
  events: EventsSummary,
  fitness: FitnessSummary,
  saude: SaudeSummary,
  now: Date = new Date()
): Insight[] {
  const insights: Insight[] = [];

  // ---- Habits (re-sourced from GoalsSummary — pushed by the Goals app, no HTTP fetch/error state anymore) ----
  if (goals.loaded) {
    if (goals.totalHabits > 0 && goals.pendingToday === 0) {
      insights.push({
        id: 'habits-all-done',
        tone: 'good',
        icon: '✅',
        title: t('ins.habitsAllDone.title'),
        description: t('ins.habitsAllDone.desc', { done: goals.totalHabits, total: goals.totalHabits }),
        app: 'goals',
      });
    } else if (goals.pendingToday > 0) {
      insights.push({
        id: 'habits-pending',
        tone: 'info',
        icon: '📋',
        title: t('ins.habitsPending.title', { count: goals.pendingToday }),
        description: t('ins.habitsPending.desc', { done: goals.doneToday, total: goals.totalHabits }),
        app: 'goals',
      });
    }
    if (goals.bestCurrentStreak && goals.bestCurrentStreak.days >= 3) {
      insights.push({
        id: 'habits-streak',
        tone: 'good',
        icon: '🔥',
        title: t('ins.streak.title', { days: goals.bestCurrentStreak.days, name: goals.bestCurrentStreak.name }),
        description: t('ins.streak.desc'),
        app: 'goals',
      });
    }

    // ---- Roadmap ----
    if (goals.topGoal && goals.topGoal.status !== 'completed') {
      insights.push({
        id: 'goals-top-progress',
        tone: goals.topGoal.progress >= 75 ? 'good' : 'info',
        icon: '🧭',
        title: t('ins.goalTop.title', { progress: goals.topGoal.progress, title: goals.topGoal.title }),
        description: t('ins.goalTop.desc'),
        app: 'goals',
      });
    }
    if (goals.totalGoals > 0 && goals.completedGoals > 0 && goals.activeGoals === 0) {
      insights.push({
        id: 'goals-all-complete',
        tone: 'good',
        icon: '🏁',
        title: t('ins.goalsAll.title'),
        description: t('ins.goalsAll.desc'),
        app: 'goals',
      });
    }
    if (goals.totalGoals === 0) {
      insights.push({
        id: 'goals-empty',
        tone: 'info',
        icon: '🗺️',
        title: t('ins.goalsEmpty.title'),
        description: t('ins.goalsEmpty.desc'),
        app: 'goals',
      });
    }
  }

  // ---- Finance ----
  if (finance.loaded && !finance.error) {
    if (finance.overdueCount > 0) {
      insights.push({
        id: 'finance-overdue',
        tone: 'warning',
        icon: '⚠️',
        title: t('ins.overdue.title', { count: finance.overdueCount }),
        description: t('ins.overdue.desc', { count: finance.overdueCount, amount: formatBRL(finance.overdueTotal) }),
        app: 'finance',
      });
    }
    if (finance.resto < 0) {
      insights.push({
        id: 'finance-negative',
        tone: 'warning',
        icon: '📉',
        title: t('ins.negative.title', { amount: formatBRL(finance.resto) }),
        description: t('ins.negative.desc'),
        app: 'finance',
      });
    } else if (finance.salary > 0) {
      insights.push({
        id: 'finance-resto',
        tone: finance.resto > 0 ? 'good' : 'info',
        icon: '💰',
        title: t('ins.resto.title', { amount: formatBRL(finance.resto) }),
        description: t('ins.resto.desc', { paid: formatBRL(finance.paid), planned: formatBRL(finance.planned) }),
        app: 'finance',
      });
    }
    const tightCategory = finance.byCategory
      .filter((c) => c.planned > 0 && c.paid / c.planned >= 0.9)
      .sort((a, b) => b.paid / b.planned - a.paid / a.planned)[0];
    if (tightCategory) {
      insights.push({
        id: 'finance-tight-category',
        tone: 'warning',
        icon: tightCategory.icon || '🏷️',
        title: t('ins.tight.title', { name: tightCategory.name }),
        description: t('ins.tight.desc', { paid: formatBRL(tightCategory.paid), planned: formatBRL(tightCategory.planned) }),
        app: 'finance',
      });
    }
  }

  // ---- Investment ----
  if (investment.loaded && !investment.error && investment.totalValue > 0) {
    insights.push({
      id: 'investment-total',
      tone: 'info',
      icon: '📈',
      title: t('ins.invTotal.title', { amount: formatUSD(investment.totalValue) }),
      description: investment.topAssetClass
        ? t('ins.invTotal.top', { cls: investment.topAssetClass.assetClass, amount: formatUSD(investment.topAssetClass.value) })
        : t('ins.invTotal.none'),
      app: 'investment',
    });
  }

  // ---- Events ----
  if (events.loaded && !events.error) {
    if (events.upcomingSaved.length > 0) {
      const next = events.upcomingSaved[0];
      insights.push({
        id: 'events-next',
        tone: 'info',
        icon: '🗓️',
        title: t('ins.eventsNext.title', { title: next.title }),
        description: `${formatEventDate(next.startDate)}${next.venue ? ` · ${next.venue}` : ''} · ${next.city}`,
        app: 'events',
      });
      if (events.upcomingSaved.length > 1) {
        insights.push({
          id: 'events-count',
          tone: 'info',
          icon: '🎟️',
          title: t('ins.eventsCount.title', { count: events.upcomingSaved.length }),
          description: t('ins.eventsCount.desc'),
          app: 'events',
        });
      }
    } else if (events.totalFound > 0) {
      insights.push({
        id: 'events-none-saved',
        tone: 'info',
        icon: '🔍',
        title: t('ins.eventsNone.title', { count: events.totalFound }),
        description: t('ins.eventsNone.desc'),
        app: 'events',
      });
    }
  }

  // ---- Saúde ----
  if (saude.loaded) {
    if (saude.expiredCount > 0) {
      insights.push({
        id: 'saude-expired',
        tone: 'warning',
        icon: '💊',
        title: t('ins.expired.title', { count: saude.expiredCount }),
        description: t('ins.expired.desc'),
        app: 'saude',
      });
    }
    if (saude.nothingForFever) {
      insights.push({
        id: 'saude-no-fever',
        tone: 'info',
        icon: '🌡️',
        title: t('ins.fever.title'),
        description: t('ins.fever.desc'),
        app: 'saude',
      });
    }
    const followUp = upcomingFollowUp(saude, now);
    if (followUp) {
      const when =
        followUp.days === 0 ? t('ins.followUp.today') : followUp.days === 1 ? t('ins.followUp.tomorrow') : t('ins.followUp.inDays', { count: followUp.days });
      insights.push({
        id: 'saude-follow-up',
        tone: 'info',
        icon: '🩺',
        title: t('ins.followUp.title', { title: followUp.title, date: formatShortDate(followUp.date) }),
        description: `${followUp.personName} · ${when}.`,
        app: 'saude',
      });
    }
  }

  // ---- Cross-app: leisure budget vs. saved events ----
  if (finance.loaded && !finance.error && events.loaded && !events.error && events.upcomingSaved.length > 0) {
    const leisureCategory = finance.byCategory.find((c) =>
      LEISURE_KEYWORDS.some((kw) => c.name.toLowerCase().includes(kw))
    );
    if (leisureCategory) {
      const remaining = leisureCategory.planned - leisureCategory.paid;
      insights.push({
        id: 'cross-leisure-budget',
        tone: remaining <= 0 ? 'warning' : 'info',
        icon: '🎭',
        title: t('ins.leisure.title', { count: events.upcomingSaved.length, amount: formatBRL(remaining), name: leisureCategory.name }),
        description:
          remaining <= 0
            ? t('ins.leisure.used')
            : t('ins.leisure.info'),
      });
    }
  }
  if (finance.loaded && !finance.error && finance.overdueCount > 0 && events.loaded && events.upcomingSaved.length > 0) {
    insights.push({
      id: 'cross-overdue-vs-events',
      tone: 'warning',
      icon: '🧭',
      title: t('ins.overdueEvents.title'),
      description: t('ins.overdueEvents.desc', { count: finance.overdueCount }),
    });
  }

  // ---- Cross-app: paying for gym/supplements but no workouts this week ----
  if (finance.loaded && !finance.error && fitness.loaded) {
    const gymCategory = finance.byCategory.find(
      (c) => c.paid > 0 && GYM_KEYWORDS.some((kw) => c.name.toLowerCase().includes(kw))
    );
    if (gymCategory && fitness.workoutsThisWeek === 0) {
      insights.push({
        id: 'cross-gym-no-workouts',
        tone: 'warning',
        icon: '🏋️',
        title: t('ins.gym.title', { name: gymCategory.name }),
        description: t('ins.gym.desc', { amount: formatBRL(gymCategory.paid), name: gymCategory.name }),
      });
    }
  }

  // ---- Cross-app: exercise habit streak reinforced by real workouts ----
  if (goals.loaded && fitness.loaded && fitness.workoutsThisWeek >= 2) {
    const exerciseHabit = goals.topHabits.find(
      (h) => h.streak >= 3 && EXERCISE_HABIT_KEYWORDS.some((kw) => h.name.toLowerCase().includes(kw))
    );
    if (exerciseHabit) {
      insights.push({
        id: 'cross-habit-fitness-streak',
        tone: 'good',
        icon: '💪',
        title: t('ins.habitFit.title', { name: exerciseHabit.name, count: fitness.workoutsThisWeek }),
        description: t('ins.habitFit.desc', { days: exerciseHabit.streak }),
        app: 'goals',
      });
    }
  }

  // ---- Cross-app: calories over goal today + diet habit not checked off ----
  if (fitness.loaded && fitness.todayCalories > fitness.calorieGoal * 1.1 && goals.loaded) {
    const dietHabit = goals.topHabits.find(
      (h) => h.doneToday === false && DIET_HABIT_KEYWORDS.some((kw) => h.name.toLowerCase().includes(kw))
    );
    if (dietHabit) {
      insights.push({
        id: 'cross-calories-diet-habit',
        tone: 'warning',
        icon: '🍔',
        title: t('ins.calories.title', { kcal: fitness.todayCalories, goal: fitness.calorieGoal }),
        description: t('ins.calories.desc', { name: dietHabit.name }),
        app: 'fitness',
      });
    }
  }

  // ---- Cross-app: investment progress toward a named financial goal ----
  if (
    goals.loaded &&
    goals.topGoal &&
    goals.topGoal.status !== 'completed' &&
    FINANCIAL_GOAL_KEYWORDS.some((kw) => goals.topGoal!.title.toLowerCase().includes(kw)) &&
    investment.loaded &&
    !investment.error &&
    investment.totalValue > 0
  ) {
    insights.push({
      id: 'cross-investment-goal-progress',
      tone: goals.topGoal.progress >= 75 ? 'good' : 'info',
      icon: '🎯',
      title: t('ins.invGoal.title', { amount: formatUSD(investment.totalValue), title: goals.topGoal.title }),
      description: t('ins.invGoal.desc', { progress: goals.topGoal.progress }),
      app: 'investment',
    });
  }

  return insights;
}
