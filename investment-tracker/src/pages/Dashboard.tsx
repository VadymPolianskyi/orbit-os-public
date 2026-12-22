import { useMemo, useState } from 'react';
import { useTransactionStore } from '../store/transactionStore';
import { useAssetStore } from '../store/assetStore';
import { useSnapshotStore } from '../store/snapshotStore';
import { useWalletStore } from '../store/walletStore';
import { useIncomeStore } from '../store/incomeStore';
import { usePricedHoldings } from '../hooks/usePricedHoldings';
import { usePerformanceComparison } from '../hooks/usePerformanceComparison';
import { EmptyState } from '../components/shared/EmptyState';
import { FxRatesStrip } from '../components/dashboard/FxRatesStrip';
import { SeriesToggles, BenchmarkStatusBadge, BaseSwitch } from '../components/dashboard/BenchmarkControls';
import {
  allocationByClass,
  longestRecordingGap,
  breakSeriesAtGaps,
  valueOverTime,
  withLiveToday,
  withLiveTodayStacked,
  gainLossByClass,
  topHoldings,
  stackedValueOverTime,
  monthlyInvestedByClass,
  monthlyDividends,
} from '../selectors/portfolioSelectors';
import { ALL_CLASSES } from '../utils/classColors';
import { formatUSD, formatPercent } from '../utils/formatters';
import { getTodayISO, formatDateShort } from '../utils/dateUtils';
import { CardConfigModal } from '../components/dashboard/CardConfigModal';
import { useDashboardConfigStore } from '../store/dashboardConfigStore';
import { sumIncluded, includedHoldings, debtHoldings, DEFAULT_CLASSES, type DashboardCardId } from '../selectors/dashboardConfig';
import { Settings2 } from 'lucide-react';
import { PeriodSelector } from '../components/shared/PeriodSelector';
import { filterByPeriod, filterMonthsByPeriod, type Period } from '../utils/period';
import { usePublishPricing } from '../hooks/usePublishPricing';
import { useRebuildStatus } from '../store/rebuildStatusStore';
import { runRebuild } from '../utils/runRebuild';
import { t } from '../i18n';
import { assetClassLabel } from '../utils/labels';
import { lazyChart } from '../shell/lazyChart';

const BenchmarkChart = lazyChart(() => import('../components/dashboard/BenchmarkChart'), 'BenchmarkChart', 320);
const AllocationPieChart = lazyChart(() => import('../components/dashboard/AllocationPieChart'), 'AllocationPieChart', 260);
const ValueOverTimeChart = lazyChart(() => import('../components/dashboard/ValueOverTimeChart'), 'ValueOverTimeChart', 260);
const GainLossBarChart = lazyChart(() => import('../components/dashboard/GainLossBarChart'), 'GainLossBarChart', 260);
const TopHoldingsBarChart = lazyChart(() => import('../components/dashboard/TopHoldingsBarChart'), 'TopHoldingsBarChart', 260);
const StackedTimelineChart = lazyChart(() => import('../components/dashboard/StackedTimelineChart'), 'StackedTimelineChart', 260);
const DominanceChart = lazyChart(() => import('../components/dashboard/DominanceChart'), 'DominanceChart', 260);
const MonthlyInvestedChart = lazyChart(() => import('../components/dashboard/MonthlyInvestedChart'), 'MonthlyInvestedChart', 260);
const DividendsChart = lazyChart(() => import('../components/dashboard/DividendsChart'), 'DividendsChart', 260);

function Card({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4">
      <div className="flex items-start justify-between mb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{title}</h2>
          {subtitle && <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {action && <div className="ml-3 shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  );
}

const KPI_BOX = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm';

function KpiButton({ label, value, sub, formula, onClick, valueClass = 'text-slate-800 dark:text-slate-100' }: {
  label: string; value: string; sub: string; formula: string; onClick: () => void; valueClass?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={formula}
      className={`${KPI_BOX} text-left cursor-pointer hover:border-slate-300 dark:hover:border-slate-600 transition-colors`}
    >
      <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{label}</div>
      <div className={`text-xl font-bold ${valueClass}`}>{value}</div>
      <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 min-h-4">{sub}</div>
    </button>
  );
}

function ruleText(card: DashboardCardId): string {
  const d = DEFAULT_CLASSES[card];
  return d === 'all' ? t('dashPage.ruleAll') : t('dashPage.ruleSome', { classes: d.map(assetClassLabel).join(' + ') });
}

const DASHBOARD_PERIODS: Period[] = ['1M', '3M', '6M', '1Y', '5Y'];

export function Dashboard() {
  const transactions = useTransactionStore((s) => s.transactions);
  const assets = useAssetStore((s) => s.assets);
  const snapshots = useSnapshotStore((s) => s.snapshots);
  const wallets = useWalletStore((s) => s.wallets);
  const incomeRecords = useIncomeStore((s) => s.records);

  const { holdings, fxRates, priced } = usePricedHoldings();
  const overrides = useDashboardConfigStore((s) => s.overrides);
  const [configCard, setConfigCard] = useState<DashboardCardId | null>(null);
  // Each figure is re-scoped by the user's per-card include/exclude choices.
  // Publishes the total to ParentBridge and records today's snapshot (also done while parked: LivePricer).
  const { liveTotal, debts, totalDebtOutstanding, liveTotalsByClass } = usePublishPricing(holdings, priced);

  const rebuildRunning = useRebuildStatus((s) => s.running);
  const rebuildProgress = useRebuildStatus((s) => s.progress);
  const rebuildError = useRebuildStatus((s) => s.error);
  const gainLoss = gainLossByClass(holdings, transactions, assets);
  const top = topHoldings(holdings);
  // Money owed to the user as pickable pseudo-holdings (not part of `holdings`).
  const withDebts = [...holdings, ...debtHoldings(debts)];
  const total = sumIncluded(withDebts, 'total', overrides);
  const allocation = allocationByClass(includedHoldings(withDebts, 'allocation', overrides));
  const stable = sumIncluded(withDebts, 'stable', overrides);
  const investment = sumIncluded(withDebts, 'investment', overrides);

  // Snapshots are import-only (see CLAUDE.md) — they always trail behind by
  // however long it's been since the last import. Same live-estimate-for-today
  // workaround as AssetClassPage's own Trend chart, applied here to every
  // snapshot-driven Dashboard series (Value over time, Portfolio composition,
  // and — since they're both derived from these two — Dominance and Portfolio
  // vs. benchmark too).
  const today = getTodayISO();
  const recordedHistory = valueOverTime(snapshots);
  const lastRecordedDate = recordedHistory.length > 0 ? recordedHistory[recordedHistory.length - 1].date : null;
  const historyIsStale = lastRecordedDate !== null && lastRecordedDate < today;
  // valueOverTime() sums a snapshot date's totalValueUSD across every class
  // present that day, INCLUDING Debt (recorded as a positive magnitude, not
  // netted) — unlike `total`, which deliberately excludes it (see comment
  // above). Match that same sum here so the appended live point doesn't dip
  // relative to the recorded series it's extending.
  const liveHistoryTotal = liveTotal + totalDebtOutstanding;
  const history = withLiveToday(recordedHistory, today, liveHistoryTotal);

  const recordedStackedTimeline = stackedValueOverTime(snapshots);
  const stackedTimeline = withLiveTodayStacked(recordedStackedTimeline, today, liveTotalsByClass);

  const monthlyInvested = useMemo(() => monthlyInvestedByClass(transactions), [transactions]);
  const dividends = useMemo(() => monthlyDividends(transactions), [transactions]);

  // One period for the whole page, set at the top; 1Y unless the user picked another (remembered).
  const [chartPeriod, setChartPeriodState] = useState<Period>(() => {
    try {
      const saved = localStorage.getItem('investment-dashboard-period');
      return saved && (DASHBOARD_PERIODS as string[]).includes(saved) ? (saved as Period) : '1Y';
    } catch {
      return '1Y';
    }
  });
  const setChartPeriod = (p: Period) => {
    setChartPeriodState(p);
    try {
      localStorage.setItem('investment-dashboard-period', p);
    } catch {
      // session only
    }
  };
  const filteredHistory = filterByPeriod(history, chartPeriod);
  const filteredStackedTimeline = filterByPeriod(stackedTimeline, chartPeriod);

  // One caption for both snapshot-driven charts. In priority order: a rebuild
  // in progress, a gap still unfilled, a stretch that is reconstructed rather
  // than measured, or the plain "today is a live estimate" note.
  const recordingGap = longestRecordingGap(filteredHistory);
  const estimatedDates = new Set(snapshots.filter((s) => s.estimated).map((s) => s.date));
  const shownEstimated = filteredHistory.filter((p) => estimatedDates.has(p.date)).map((p) => p.date);
  const snapshotCaption = (() => {
    const cls = 'text-[11px] text-slate-400 dark:text-slate-500 mt-1';
    if (rebuildRunning) {
      return (
        <p className={cls}>
          {t('dashPage.rebuilding')}
          {rebuildProgress && rebuildProgress.total > 0 ? ` (${Math.round((rebuildProgress.done / rebuildProgress.total) * 100)}%)` : ''}…
        </p>
      );
    }
    if (recordingGap) {
      // A failed rebuild must say so HERE — this is the page people look at.
      // It used to surface only in Settings, so a failure read as the rebuild
      // never having happened at all.
      return (
        <p className={cls}>
          {t('dashPage.gap', { from: formatDateShort(recordingGap.from), to: formatDateShort(recordingGap.to), count: recordingGap.days })}
          {rebuildError && (
            <>
              {' '}
              <span className="text-red-500 dark:text-red-400">{t('dashPage.rebuildFailed', { error: rebuildError })}</span>
            </>
          )}{' '}
          <button
            onClick={() => void runRebuild(true)}
            className="underline decoration-dotted underline-offset-2 hover:text-slate-600 dark:hover:text-slate-300"
          >
            {rebuildError ? t('dashPage.retry') : t('dashPage.rebuildNow')}
          </button>
        </p>
      );
    }
    if (shownEstimated.length > 0) {
      return (
        <p className={cls}>
          {t('dashPage.estimated', { from: formatDateShort(shownEstimated[0]), to: formatDateShort(shownEstimated[shownEstimated.length - 1]) })}
        </p>
      );
    }
    if (historyIsStale) {
      return <p className={cls}>{t('dashPage.stale', { date: formatDateShort(lastRecordedDate!) })}</p>;
    }
    return null;
  })();


  // Performance of my crypto / US / B3 holdings against S&P 500, Ibovespa and Bitcoin, in % change over the chosen period
  const perf = usePerformanceComparison(transactions, assets, chartPeriod);

  // Income KPI
  const totalIncome = incomeRecords.reduce((s, r) => s + r.amountUSD, 0);
  const totalInvested = monthlyInvested.reduce(
    (s, row) => s + ALL_CLASSES.reduce((cs, cls) => cs + (row[cls] ?? 0), 0),
    0
  );
  const overallInvestRate = totalIncome > 0 ? (totalInvested / totalIncome) * 100 : null;

  if (transactions.length === 0) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-5">{t('dashPage.title')}</h1>
        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl">
          <EmptyState
            icon="📈"
            title={t('dashPage.emptyTitle')}
            description={t('dashPage.emptyHint')}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('dashPage.title')}</h1>
        <div className="flex items-center gap-3 flex-wrap ml-auto">
          <FxRatesStrip />
          <div className="flex items-center gap-2" title={t('dashPage.rangeTitle')}>
            <span className="text-xs text-slate-400 dark:text-slate-500">{t('dashPage.range')}</span>
            <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5">
              <PeriodSelector value={chartPeriod} onChange={setChartPeriod} options={DASHBOARD_PERIODS} size="md" />
            </div>
          </div>
        </div>
      </div>

      {/* ── KPI row ───────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 mb-5">
        <KpiButton
          label={t('dashPage.total')}
          value={formatUSD(total)}
          sub={t('dashPage.assetsOnly')}
          formula={t('dashPage.totalFormula', { n: includedHoldings(withDebts, 'total', overrides).length, of: withDebts.length })}
          onClick={() => setConfigCard('total')}
        />
        <KpiButton
          label={t('dashPage.stable')}
          valueClass="text-emerald-600 dark:text-emerald-400"
          value={formatUSD(stable)}
          sub={total > 0 ? formatPercent(stable / total) : ''}
          formula={t('dashPage.stableFormula', { value: formatUSD(stable), total: formatUSD(total) })}
          onClick={() => setConfigCard('stable')}
        />
        <KpiButton
          label={t('dashPage.investment')}
          valueClass="text-blue-600 dark:text-blue-400"
          value={formatUSD(investment)}
          sub={total > 0 ? formatPercent(investment / total) : ''}
          formula={t('dashPage.investmentFormula', { value: formatUSD(investment), total: formatUSD(total) })}
          onClick={() => setConfigCard('investment')}
        />
        {/* Debt gets its own permanent slot — it used to share one card with
            "Investment rate", which meant debt silently disappeared from the
            dashboard entirely as soon as any income was logged. */}
        <div className={KPI_BOX} title={t('dashPage.owedTitle')}>
          <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('dashPage.owed')}</div>
          {debts.length > 0 ? (
            <>
              <div className="text-xl font-bold text-amber-600 dark:text-amber-400">{formatUSD(totalDebtOutstanding)}</div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate" title={debts.map((d) => `${d.walletName} ${formatUSD(d.outstandingUSD)}`).join(' · ')}>
                {debts.map((d) => `${d.walletName} ${formatUSD(d.outstandingUSD)}`).join(' · ')}
              </div>
            </>
          ) : (
            <div className="text-xl font-bold text-slate-300 dark:text-slate-600">—</div>
          )}
        </div>
        <div className={KPI_BOX} title={t('dashPage.rateTitle', { invested: formatUSD(totalInvested), income: formatUSD(totalIncome) })}>
          <div className="text-xs text-slate-400 dark:text-slate-500 mb-1">{t('dashPage.rate')}</div>
          {overallInvestRate !== null ? (
            <>
              <div className="text-xl font-bold text-amber-600 dark:text-amber-400">{overallInvestRate.toFixed(1)}%</div>
              <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{t('dashPage.ofIncome')}</div>
            </>
          ) : (
            <div className="text-xl font-bold text-slate-300 dark:text-slate-600">—</div>
          )}
        </div>
      </div>

      {configCard && (
        <CardConfigModal
          card={configCard}
          title={configCard === 'allocation' ? t('dashPage.allocationChart') : { total: t('dashPage.total'), stable: t('dashPage.stableShort'), investment: t('dashPage.investment') }[configCard]}
          rule={ruleText(configCard)}
          holdings={withDebts}
          onClose={() => setConfigCard(null)}
        />
      )}

      {/* ── Row 2: Allocation + Value over time ──────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <Card
          title={t('dashPage.allocation')}
          action={
            <button
              onClick={() => setConfigCard('allocation')}
              className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              title={t('dashPage.chooseAssets')}
            >
              <Settings2 size={14} /> {t('dashPage.assets')}
            </button>
          }
        >
          <AllocationPieChart data={allocation} />
        </Card>
        <Card title={t('dashPage.valueOverTime')} subtitle={t('dashPage.fromSnapshots')}>
          <ValueOverTimeChart data={breakSeriesAtGaps(filteredHistory)} />
          {snapshotCaption}
        </Card>
      </div>

      {/* ── Row 2b: Portfolio vs. benchmark ──────────────────────────────────── */}
      <div className="mb-5">
        <Card
          title={t('dashPage.performance')}
          subtitle={perf.base === 'period' ? t('dashPage.perfSubPeriod') : t('dashPage.perfSubStart')}
          action={
            <div className="flex items-center gap-3">
              <BenchmarkStatusBadge b={perf.badge} />
            </div>
          }
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <SeriesToggles series={perf.chips} hidden={perf.hidden} onToggle={perf.toggle} />
            <BaseSwitch value={perf.base} onChange={perf.setBase} />
          </div>
          {perf.segments.missing && (
            <p className="text-xs mb-2 text-amber-600 dark:text-amber-400">
              {perf.segments.loading
                ? t('dashPage.buildingLines', { progress: perf.segments.progress ? ` (${perf.segments.progress.done}/${perf.segments.progress.total})` : '' })
                : `${t('dashPage.linesUnavailable', { error: perf.segments.error ? `: ${perf.segments.error}` : '' })} `}
              {!perf.segments.loading && (
                <button onClick={perf.segments.retry} className="underline decoration-dotted underline-offset-2">
                  {t('dash.tryAgain')}
                </button>
              )}
            </p>
          )}
          <BenchmarkChart rows={perf.rows} lines={perf.lines} loading={perf.loading}
            onRetry={perf.badge.refresh}
            markers={perf.markers}
            priceNow={Object.fromEntries(holdings.filter((h) => h.hasPriceData).map((h) => [h.symbol, h.currentPrice]))}
            brlPerUsdNow={fxRates.BRL ? 1 / fxRates.BRL : undefined}
            walletNames={Object.fromEntries(wallets.map((w) => [w.id, w.name]))}
            note={
              perf.base === 'period'
                ? t('dashPage.noteSince', { date: perf.fromDate ? formatDateShort(perf.fromDate) : t('dashPage.periodStart') })
                : t('dashPage.noteFirstDay')
            }
          />
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            {t('dashPage.perfNote')}
          </p>
          {perf.segments.skipped.length > 0 && (
            <p className="text-[11px] mt-1 text-amber-600 dark:text-amber-400">
              {t('dashPage.notMeasured')} {perf.segments.skipped.map((x) => `${x.label} — ${x.symbols.join(', ')}`).join(' · ')}
            </p>
          )}
          {perf.segments.estimated.length > 0 && (
            <p className="text-[11px] mt-1 text-slate-400 dark:text-slate-500">
              {t('dashPage.estimatedLines')}{' '}
              {perf.segments.estimated.map((x) => `${x.label} — ${x.symbols.join(', ')}`).join(' · ')}
            </p>
          )}
        </Card>
      </div>

      {/* ── Row 3: Stacked timeline ───────────────────────────────────────────── */}
      <Card title={t('dashPage.composition')} subtitle={t('dashPage.compositionSub')}>
        <StackedTimelineChart data={breakSeriesAtGaps(filteredStackedTimeline)} />
        {snapshotCaption}
      </Card>

      {/* ── Row 4: Dominance ─────────────────────────────────────────────────── */}
      <div className="mt-5">
        <Card title={t('dashPage.dominance')} subtitle={t('dashPage.dominanceSub')}>
          <DominanceChart data={filteredStackedTimeline} />
        </Card>
      </div>

      {/* ── Row 5: Monthly capital deployed (full width) ─────────────────────── */}
      <div className="mt-5">
        <Card
          title={t('dashPage.monthlyDeployed')}
          subtitle={t('dashPage.monthlyDeployedSub')}
         
        >
          <MonthlyInvestedChart data={filterMonthsByPeriod(monthlyInvested, chartPeriod)} full />
        </Card>
      </div>

      {/* ── Row 6: Interest / dividends (full width) ─────────────────────────── */}
      <div className="mt-5">
        <Card
          title={t('dashPage.income')}
          subtitle={t('dashPage.incomeSub')}
         
        >
          <DividendsChart data={filterMonthsByPeriod(dividends, chartPeriod)} full />
        </Card>
      </div>

      {/* ── Row 7: Top holdings + Gain/Loss ──────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
        <Card title={t('dashPage.topHoldings')}>
          <TopHoldingsBarChart data={top} />
        </Card>
        <Card title={t('dashPage.gainLoss')}>
          <GainLossBarChart data={gainLoss} />
        </Card>
      </div>
    </div>
  );
}
