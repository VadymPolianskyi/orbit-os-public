import { useMemo, useState } from 'react';
import { Wallet, PiggyBank, TrendingUp, HeartPulse, Waves, BarChart3, LineChart, Pill, Sun, ListChecks, CalendarDays } from 'lucide-react';
import type { AppId, EventsSummary, FinanceSummary, FitnessSummary, GoalsSummary, Insight, InvestmentSummary, SaudeSummary } from '../types';
import { buildInsights } from '../utils/insights';
import { formatBRL, formatUSD, investedTotal, moneyFlow, monthProgress, monthShort, portfolioChange } from '../utils/home';
import { loadUsage, rankQuickActions, recordUse, saveUsage, type QuickAction } from '../utils/quickActions';
import { useElapsed } from '../hooks/useElapsed';
import { t } from '../i18n';
import { navLabel } from '../utils/nav';
import { Hero } from './home/Hero';
import { QuickActions } from './home/QuickActions';
import { Kpi } from './home/Kpi';
import { Card, CardState } from './home/Card';
import { MoneyFlowChart } from './home/MoneyFlowChart';
import { IncomeSpendChart } from './home/IncomeSpendChart';
import { AllocationBar, PortfolioTrend } from './home/PortfolioChart';
import { MedicineCabinet } from './home/MedicineCabinet';
import { FoodToday, HabitsToday } from './home/TodayPanels';
import { EventsList } from './home/EventsList';

// Push-based apps send a summary as soon as their iframe boots; if nothing has
// arrived by then, the app's dev server is most likely not running.
const SUMMARY_TIMEOUT_MS = 15_000;

interface Props {
  person: { id: string; name: string } | null;
  goals: GoalsSummary;
  finance: FinanceSummary;
  investment: InvestmentSummary;
  events: EventsSummary;
  fitness: FitnessSummary;
  saude: SaudeSummary;
  onOpenApp: (app: AppId) => void;
  /** Opens a page inside an app (quick actions). */
  onOpenPath: (app: AppId, path: string) => void;
}

/** The family home page: who's here, what needs doing, the month's money, health, today, what's next. */
export function Home({ person, goals, finance, investment, events, fitness, saude, onOpenApp, onOpenPath }: Props) {
  const now = useMemo(() => new Date(), []);
  const timedOut = useElapsed(SUMMARY_TIMEOUT_MS);
  const state = (loaded: boolean, error: string | null = null) => ({
    loading: !loaded && !timedOut,
    error: error ?? (!loaded && timedOut ? t('home.notResponding') : null),
  });

  const personId = person?.id ?? null;
  const [usage, setUsage] = useState(() => loadUsage(personId));
  const [usageFor, setUsageFor] = useState(personId);
  if (usageFor !== personId) {
    // Signed-in person resolved after the first render: switch to their own ranking.
    setUsageFor(personId);
    setUsage(loadUsage(personId));
  }
  const actions = rankQuickActions(usage, now.getTime());
  function runAction(a: QuickAction) {
    const next = recordUse(usage, a.id, Date.now());
    setUsage(next);
    saveUsage(personId, next);
    onOpenPath(a.app, a.path);
  }

  const alerts = buildInsights(goals, finance, investment, events, fitness, saude, now).filter((i) => i.tone === 'warning');
  const openInsight = (i: Insight) => i.app && onOpenApp(i.app);

  const flow = moneyFlow(finance);
  const change = portfolioChange(investment);
  const invested = investedTotal(investment);
  const fin = state(finance.loaded, finance.error);
  const inv = state(investment.loaded, investment.error);
  const sau = state(saude.loaded);
  const fit = state(fitness.loaded);
  const gls = state(goals.loaded);
  const monthName = finance.month ? monthShort(finance.month) : monthShort(now.getMonth() + 1);
  const spentShare = finance.salary > 0 ? (finance.salary - Math.max(0, finance.resto)) / finance.salary : 0;
  const medsAttention = saude.expiredCount + saude.expiringCount;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      <Hero name={person?.name} now={now} alerts={alerts} onAlert={openInsight} />

      <QuickActions actions={actions} onRun={runAction} />

      {/* Headline numbers */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi
          label={t('home.kpi.income', { month: monthName })}
          value={finance.loaded ? finance.salary : null}
          format={(n) => formatBRL(n, { compact: true })}
          icon={<Wallet size={16} />}
          accent="bg-blue-50 text-blue-600 dark:bg-blue-400/10 dark:text-blue-300"
          loading={fin.loading}
          note={finance.loaded ? t('home.kpi.incomeNote', { paid: formatBRL(finance.paid, { compact: true }), planned: formatBRL(finance.planned, { compact: true }) }) : undefined}
          onClick={() => onOpenApp('finance')}
        />
        <Kpi
          label={t('home.kpi.left')}
          value={finance.loaded ? finance.resto : null}
          format={(n) => formatBRL(n, { compact: true })}
          icon={<PiggyBank size={16} />}
          accent="bg-emerald-50 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300"
          loading={fin.loading}
          progress={
            finance.loaded && finance.salary > 0
              ? {
                  value: spentShare,
                  marker: monthProgress(now),
                  tone: finance.resto < 0 ? 'danger' : spentShare > monthProgress(now) + 0.15 ? 'warning' : 'good',
                  label: t('home.kpi.leftProgress', { spent: Math.round(spentShare * 100), month: Math.round(monthProgress(now) * 100) }),
                }
              : undefined
          }
          note={
            finance.loaded && finance.daysRemaining > 0
              ? finance.resto >= 0
                ? t('home.kpi.perDay', { amount: formatBRL(finance.dailyBudget, { compact: true }), count: finance.daysRemaining })
                : t('home.kpi.inTheRed')
              : undefined
          }
          onClick={() => onOpenApp('finance')}
        />
        <Kpi
          label={t('home.kpi.invested')}
          value={investment.loaded && invested > 0 ? invested : null}
          format={(n) => formatUSD(n, { compact: true })}
          icon={<TrendingUp size={16} />}
          accent="bg-emerald-50 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300"
          loading={inv.loading}
          note={
            change ? (
              <span className={change.abs >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                {change.abs >= 0 ? '▲' : '▼'} {formatUSD(Math.abs(change.abs), { compact: true })}{' '}
                {t('home.kpi.thisMonth', { pct: (change.pct * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) })}
              </span>
            ) : investment.topAssetClass ? (
              t('home.kpi.topPosition', { cls: investment.topAssetClass.assetClass })
            ) : undefined
          }
          onClick={() => onOpenApp('investment')}
        />
        <Kpi
          label={t('home.kpi.meds')}
          value={saude.loaded ? saude.total : null}
          format={(n) => String(Math.round(n))}
          icon={<HeartPulse size={16} />}
          accent="bg-teal-50 text-teal-600 dark:bg-teal-400/10 dark:text-teal-300"
          loading={sau.loading}
          note={
            saude.loaded ? (
              medsAttention > 0 ? (
                <span className={saude.expiredCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}>
                  {[saude.expiredCount && t('home.kpi.expired', { count: saude.expiredCount }), saude.expiringCount && t('home.kpi.expiring', { count: saude.expiringCount })].filter(Boolean).join(' · ')}
                </span>
              ) : (
                t('home.kpi.allValid')
              )
            ) : undefined
          }
          onClick={() => onOpenApp('saude')}
        />
      </div>

      {/* Money */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card
          className="lg:col-span-3"
          title={t('home.money.title')}
          subtitle={t('home.money.subtitle', { month: monthName })}
          icon={<Waves size={18} />}
          onOpen={() => onOpenApp('finance')}
          openLabel={navLabel('finance')}
        >
          {finance.loaded && flow.nodes.length > 0 ? <MoneyFlowChart flow={flow} /> : <CardState {...fin} empty={t('home.money.empty')} />}
        </Card>
        <Card className="lg:col-span-2" title={t('home.history.title')} subtitle={t('home.history.subtitle')} icon={<BarChart3 size={18} />} onOpen={() => onOpenApp('finance')} openLabel={navLabel('finance')}>
          {finance.loaded && finance.history.length > 0 ? <IncomeSpendChart history={finance.history} /> : <CardState {...fin} />}
        </Card>
      </div>

      {/* Investments + health */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card
          title={t('home.portfolio.title')}
          subtitle={investment.loaded && invested > 0 ? t('home.portfolio.subtitleValue', { amount: formatUSD(invested) }) : t('home.portfolio.subtitle')}
          icon={<LineChart size={18} />}
          onOpen={() => onOpenApp('investment')}
          openLabel={navLabel('investment')}
        >
          {investment.loaded && (investment.history.length > 1 || investment.allocation.length > 0) ? (
            <div className="space-y-5">
              <PortfolioTrend history={investment.history} />
              <AllocationBar allocation={investment.allocation} />
            </div>
          ) : (
            <CardState {...inv} />
          )}
        </Card>
        <Card title={t('home.cabinet.title')} subtitle={t('home.cabinet.subtitle')} icon={<Pill size={18} />} onOpen={() => onOpenApp('saude')} openLabel={navLabel('saude')}>
          {saude.loaded ? <MedicineCabinet saude={saude} /> : <CardState {...sau} />}
        </Card>
      </div>

      {/* Today + what's next */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card
          className="lg:col-span-2"
          title={person ? t('home.today.titleName', { name: person.name.split(' ')[0] }) : t('home.today.title')}
          subtitle={t('home.today.subtitle')}
          icon={<Sun size={18} />}
          onOpen={() => onOpenApp('fitness')}
          openLabel={navLabel('fitness')}
        >
          {fitness.loaded ? <FoodToday fitness={fitness} /> : <CardState {...fit} />}
        </Card>
        <Card title={t('home.habits.title')} icon={<ListChecks size={18} />} onOpen={() => onOpenApp('goals')} openLabel={navLabel('goals')}>
          {goals.loaded ? <HabitsToday goals={goals} /> : <CardState {...gls} />}
        </Card>
      </div>

      <Card
        title={t('home.next.title')}
        subtitle={events.loaded && !events.error ? t('home.next.subtitle', { count: events.savedCount, found: events.totalFound }) : t('home.next.subtitleEmpty')}
        icon={<CalendarDays size={18} />}
        onOpen={() => onOpenApp('events')}
        openLabel={navLabel('events')}
      >
        {events.loaded && !events.error ? <EventsList events={events} /> : <CardState loading={!events.loaded} error={events.error} />}
      </Card>
    </div>
  );
}
