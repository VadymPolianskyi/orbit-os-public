import { CaloriesTrend } from '../components/progress/CaloriesTrend';
import { MacroTrend } from '../components/progress/MacroTrend';
import { WeeklyWorkouts } from '../components/progress/WeeklyWorkouts';
import { WeightTrend } from '../components/progress/WeightTrend';
import { CaloriesBurned } from '../components/progress/CaloriesBurned';
import { TrainingCalendar } from '../components/progress/TrainingCalendar';
import { TrainingLoadTiles } from '../components/progress/TrainingLoadTiles';
import { SupplementConsistency } from '../components/progress/SupplementConsistency';
import { useTrainingStats } from '../hooks/useTrainingStats';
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
      {subtitle && <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 mb-4">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

export function Progress() {
  const stats = useTrainingStats(84);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('pages.p.title')}</h1>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
          {t('pages.p.load')}
        </h2>
        <TrainingLoadTiles stats={stats} />
      </section>

      <ChartCard title={t('pages.p.cal')} subtitle={t('pages.p.calSub')}>
        <TrainingCalendar stats={stats} />
      </ChartCard>

      <ChartCard title={t('pages.p.burn')} subtitle={t('pages.p.burnSub')}>
        <CaloriesBurned stats={stats} />
      </ChartCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title={t('pages.p.wk')} subtitle={t('pages.p.wkSub')}>
          <WeeklyWorkouts />
        </ChartCard>

        <ChartCard title={t('pages.p.kcal')} subtitle={t('pages.p.kcalSub')}>
          <CaloriesTrend />
        </ChartCard>
      </div>

      <ChartCard title={t('pages.p.mac')} subtitle={t('pages.p.macSub')}>
        <MacroTrend />
      </ChartCard>

      <ChartCard title={t('pages.p.sup')} subtitle={t('pages.p.supSub')}>
        <SupplementConsistency />
      </ChartCard>

      <ChartCard title={t('pages.p.w')} subtitle={t('pages.p.wSub')}>
        <WeightTrend />
      </ChartCard>
    </div>
  );
}
