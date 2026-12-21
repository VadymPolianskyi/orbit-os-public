import { useHabitStore } from '../store/habitStore';
import { useRoadmapData } from '../hooks/useRoadmapData';
import { WeeklyCompletionChart } from '../components/habits/WeeklyCompletionChart';
import { StreakLeaderboardChart } from '../components/habits/StreakLeaderboardChart';
import { DayOfWeekChart } from '../components/habits/DayOfWeekChart';
import { TimeSpentChart } from '../components/roadmap/TimeSpentChart';
import { EmptyState } from '../components/shared/EmptyState';
import { TrendingUp } from 'lucide-react';
import { useGoalStore } from '../store/goalStore';
import { t } from '../i18n';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

function ChartCard({ title, subtitle, children }: ChartCardProps) {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5">
      <h2 className="font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
      {subtitle && <p className="text-xs text-slate-500 dark:text-slate-450 mt-0.5 mb-4">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

export function Progress() {
  const habits = useHabitStore((s) => s.habits);
  const goals = useRoadmapData();
  const hasTime = useGoalStore((s) => s.timeEntries.length > 0);
  const activeGoals = goals.filter((g) => g.status !== 'completed');

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <h1 className="sr-only md:not-sr-only text-2xl font-bold text-slate-800 dark:text-slate-100">{t('progress.title')}</h1>

      {activeGoals.length === 0 && !hasTime && habits.length === 0 && (
        <EmptyState
          icon={<TrendingUp size={40} />}
          title={t('progress.emptyTitle')}
          description={t('progress.emptyText')}
        />
      )}

      {activeGoals.length > 0 && (
        <ChartCard title={t('progress.activeGoals')} subtitle={t('progress.activeGoalsSub')}>
          <div className="space-y-3">
            {activeGoals.map((g) => (
              <div key={g.id}>
                <div className="flex items-center justify-between text-sm mb-1">
                  <span className="text-slate-700 dark:text-slate-200 truncate">{g.icon ?? '🎯'} {g.title}</span>
                  <span className="text-slate-500 dark:text-slate-450 flex-shrink-0">{g.progress}%</span>
                </div>
                <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div className="h-full bg-violet-500 rounded-full transition-all" style={{ width: `${g.progress}%` }} />
                </div>
              </div>
            ))}
          </div>
        </ChartCard>
      )}

      {hasTime && (
        <ChartCard title={t('progress.time')} subtitle={t('progress.timeSub')}>
          <TimeSpentChart />
        </ChartCard>
      )}

      {habits.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ChartCard title={t('progress.weekly')} subtitle={t('progress.weeklySub')}>
            <WeeklyCompletionChart />
          </ChartCard>
          <ChartCard title={t('progress.streaks')} subtitle={t('progress.streaksSub')}>
            <StreakLeaderboardChart />
          </ChartCard>
          <ChartCard title={t('progress.dow')} subtitle={t('progress.dowSub')}>
            <DayOfWeekChart />
          </ChartCard>
        </div>
      )}
    </div>
  );
}
