import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, DatabaseBackup, Download, FileDown, Upload } from 'lucide-react';
import { useFinancialStore } from '../store/financialStore';
import { useCategoryStore } from '../store/categoryStore';
import { useSavingsStore } from '../store/savingsStore';
import { useInvestmentSavingsStore } from '../store/investmentSavingsStore';
import { useResolvedSavings } from '../hooks/useResolvedSavings';
import { YearMonthChart } from '../components/insights/YearMonthChart';
import { YearRestoChart } from '../components/insights/YearRestoChart';
import { CategoryYearList } from '../components/insights/CategoryYearList';
import { SavingsYearChart } from '../components/insights/SavingsYearChart';
import { CategoryTrendChart } from '../components/insights/CategoryTrendChart';
import { ReportModal } from '../components/insights/ReportModal';
import { SalaryFlowBar } from '../components/insights/SalaryFlowBar';
import { walletLeftInMonth } from '../selectors/walletSelectors';
import { CategoryPlannedVsActual } from '../components/insights/CategoryPlannedVsActual';
import { CategoryMonthTrendList } from '../components/insights/CategoryMonthTrendList';
import { CategoriesTab } from '../components/insights/CategoriesTab';
import { categoryMonthTrend } from '../selectors/insightSelectors';
import { yearOverview, yearTotals, categoryYearStats } from '../selectors/yearOverviewSelectors';
import { walletMonthActual } from '../selectors/goalProgressSelectors';
import { monthResto } from '../selectors/monthSelectors';
import { formatBRL, monthNameFull } from '../utils/formatters';
import { getCurrentYearMonth, yearRange } from '../utils/dateUtils';
import { formatYearMonth, parseYearMonth } from '../utils/yearMonthParam';

type InsightsView = 'monthly' | 'categories' | 'yearly';
import { exportToJSON, readImportFile, validateImport, describeImport } from '../utils/exportImport';
import { snapshotStores, applyImport } from '../store/backup';
import { backupNow } from '../store/autoBackup';
import { AutoBackupsModal } from '../components/backup/AutoBackupsModal';
import { useCaixinhaFlow } from '../hooks/useCaixinhaFlow';
import { t } from '../i18n';

export function Insights() {
  const { year: cy, month: cm } = getCurrentYearMonth();
  // Tab and month live in the query string (`?view=categories&ym=2026-11`) so
  // coming back from a category page — or the browser's back button — lands on
  // the same tab and month instead of resetting to Mensal/today.
  const [params, setParams] = useSearchParams();
  const viewParam = params.get('view');
  const view: InsightsView = viewParam === 'categories' || viewParam === 'yearly' ? viewParam : 'monthly';
  const { year, month } = parseYearMonth(params.get('ym'));
  const setQuery = (patch: Record<string, string>) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(patch)) n.set(k, v);
      return n;
    }, { replace: true });
  const setView = (v: InsightsView) => setQuery({ view: v });
  const setYearMonth = (y: number, m: number) => setQuery({ ym: formatYearMonth(y, m) });
  const setYear = (y: number) => setYearMonth(y, month);
  const years = yearRange(2024);
  const [catMode, setCatMode] = useState<'real' | 'planned'>('real');
  const [showReportModal, setShowReportModal] = useState(false);
  // `?backups=1` is where the sidebar's backup badge and the data-loss banner link to.
  const showBackups = params.get('backups') === '1';
  const closeBackups = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('backups'); return n; }, { replace: true });

  const { entries, monthConfigs, walletEarnings } = useFinancialStore();
  const { categories, subcategories } = useCategoryStore();
  const { goals, monthlySavings } = useSavingsStore();

  const syncedMonths = useInvestmentSavingsStore((s) => s.months);
  const resolvedSavings = useResolvedSavings();
  const caixinhaFlow = useCaixinhaFlow();

  // Anual — what was really saved per wallet per month, from the same source
  // as the Poupança grid (Investment sync for connected wallets, else the log).
  const savedByWallet = goals.map((g) => ({
    goal: g,
    monthly: Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      const entry = monthlySavings.find((s) => s.year === year && s.month === m && s.goalId === g.id);
      return walletMonthActual(g, entry, syncedMonths[`${year}-${String(m).padStart(2, '0')}`]).realized;
    }),
  }));
  const savedByMonth = Array.from({ length: 12 }, (_, i) => {
    const vals = savedByWallet.map((w) => w.monthly[i]).filter((v): v is number => v !== null);
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) : null;
  });
  const overview = yearOverview(entries, monthConfigs, monthlySavings, year, savedByMonth, { year: cy, month: cm }, (y, m) => caixinhaFlow(y, m).net);
  const totals = yearTotals(overview, monthConfigs, monthlySavings, year);
  const catStats = categoryYearStats(entries, categories, year, catMode);
  const currentMonthInYear = year === cy ? cm : null;
  function openMonth(m: number) {
    setQuery({ view: 'monthly', ym: formatYearMonth(year, m) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Monthly view — the actual month-by-month "where did the money go" flow
  function prevMonth() {
    if (month === 1) setYearMonth(year - 1, 12);
    else setYearMonth(year, month - 1);
  }
  function nextMonth() {
    if (month === 12) setYearMonth(year + 1, 1);
    else setYearMonth(year, month + 1);
  }
  const monthEntries = entries.filter((e) => e.year === year && e.month === month);
  const monthConfig = monthConfigs.find((c) => c.year === year && c.month === month);
  const monthSavings = resolvedSavings.filter((s) => s.year === year && s.month === month);
  const monthResult = monthResto(monthConfig, monthEntries, monthSavings, caixinhaFlow(year, month).net);
  const monthCatTrend = categoryMonthTrend(entries, year, month);
  const prevMonthNum = month === 1 ? 12 : month - 1;
  const prevYearNum = month === 1 ? year - 1 : year;


  function handleExport() {
    exportToJSON(snapshotStores());
  }

  // Validate first, then confirm, and only then overwrite — a wrong or
  // corrupted file used to replace entries/savings without any warning.
  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let json: unknown;
    try {
      json = await readImportFile(file);
    } catch (err) {
      alert(err instanceof Error ? err.message : t('insights.page.importError'));
      return;
    }
    const result = validateImport(json);
    if (!result.ok) {
      alert(result.error);
      return;
    }
    if (!window.confirm(describeImport(result.data))) return;
    // Importing replaces what's there; keep the current state on disk first so even
    // the wrong file can be undone from Backups automáticos.
    await backupNow({ force: true });
    applyImport(result.data);
    alert(t('insights.page.importOk'));
  }

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('layout.nav.insights')}</h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">{t('insights.page.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setShowReportModal(true)}
            title={t('insights.page.report')}
            className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 px-3 py-2 rounded-xl text-sm font-medium hover:bg-white hover:dark:bg-slate-900 transition-colors"
          >
            <FileDown size={14} />
            <span className="hidden sm:inline">{t('insights.page.report')}</span>
          </button>
          <button
            onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set('backups', '1'); return n; }, { replace: true })}
            title={t('insights.page.backups')}
            className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 px-3 py-2 rounded-xl text-sm font-medium hover:bg-white hover:dark:bg-slate-900 transition-colors"
          >
            <DatabaseBackup size={14} />
            <span className="hidden sm:inline">{t('insights.page.backups')}</span>
          </button>
          <button
            onClick={handleExport}
            title={t('insights.page.export')}
            className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 px-3 py-2 rounded-xl text-sm font-medium hover:bg-white hover:dark:bg-slate-900 transition-colors"
          >
            <Download size={14} />
            <span className="hidden sm:inline">{t('insights.page.export')}</span>
          </button>
          <label title={t('insights.page.import')} className="flex items-center gap-2 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 px-3 py-2 rounded-xl text-sm font-medium hover:bg-white hover:dark:bg-slate-900 transition-colors cursor-pointer">
            <Upload size={14} />
            <span className="hidden sm:inline">{t('insights.page.import')}</span>
            <input type="file" accept=".json" onChange={handleImport} className="hidden" />
          </label>
          {view !== 'yearly' ? (
            <div className="flex items-center gap-1">
              <button onClick={prevMonth} className="p-2 hover:bg-white hover:dark:bg-slate-900 rounded-xl border border-transparent hover:border-slate-200 hover:dark:border-slate-700 transition-all">
                <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
              </button>
              <span className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-medium min-w-[132px] text-center">
                {monthNameFull(month)} {year}
              </span>
              <button onClick={nextMonth} className="p-2 hover:bg-white hover:dark:bg-slate-900 rounded-xl border border-transparent hover:border-slate-200 hover:dark:border-slate-700 transition-all">
                <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button onClick={() => setYear(Math.max(years[0], year - 1))} className="p-2 hover:bg-white hover:dark:bg-slate-900 rounded-xl border border-transparent hover:border-slate-200 hover:dark:border-slate-700 transition-all">
                <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
              </button>
              <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none">
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              <button onClick={() => setYear(Math.min(years[years.length - 1], year + 1))} className="p-2 hover:bg-white hover:dark:bg-slate-900 rounded-xl border border-transparent hover:border-slate-200 hover:dark:border-slate-700 transition-all">
                <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden w-fit mb-6">
        {(['monthly', 'categories', 'yearly'] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`px-4 py-1.5 text-xs font-medium transition-colors ${
              view === v ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'
            }`}
          >
            {v === 'monthly' ? t('insights.page.tabMonthly') : v === 'categories' ? t('insights.page.tabCategories') : t('insights.page.tabYearly')}
          </button>
        ))}
      </div>

      {view === 'categories' && (
        <CategoriesTab
          entries={entries}
          categories={categories}
          year={year}
          month={month}
        />
      )}

      {view === 'monthly' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-4">{t('insights.page.whereSalary')}</h3>
            <SalaryFlowBar resto={monthResult} walletLeft={[...walletLeftInMonth(monthEntries, walletEarnings.filter((x) => x.date.slice(0, 7) === `${year}-${String(month).padStart(2, '0')}`))].map(([person, w]) => ({ person, ...w }))} />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('insights.page.pva')}</h3>
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">
              {t('insights.page.pvaLegend')}
            </p>
            <CategoryPlannedVsActual entries={entries} categories={categories} subcategories={subcategories} year={year} month={month} />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('insights.page.vsPrev')}</h3>
            <p className="text-xs text-slate-400 dark:text-slate-500 mb-2">
              {monthNameFull(month)}/{year} vs {monthNameFull(prevMonthNum)}/{prevYearNum} · {t('insights.page.vsPrevHint')}
            </p>
            <CategoryMonthTrendList rows={monthCatTrend} categories={categories} />
          </div>
        </div>
      )}

      {view === 'yearly' && (
        <>
          {/* Headline numbers — each with the one comparison that gives it meaning. */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            {[
              {
                label: t('insights.page.kSalary'),
                value: formatBRL(totals.salary),
                tone: 'text-slate-800 dark:text-slate-100',
                sub: t('insights.page.kReceived', { amount: formatBRL(totals.salaryReceived) }),
              },
              {
                label: t('insights.ym.spent'),
                value: formatBRL(totals.spent),
                tone: 'text-blue-600 dark:text-blue-400',
                sub: totals.salary > 0 ? t('insights.page.kSpentSub', { pct: Math.round((totals.spent / totals.salary) * 100), plan: formatBRL(totals.planned) }) : t('insights.page.kPlan', { plan: formatBRL(totals.planned) }),
              },
              {
                label: t('flow.kpiSaved'),
                value: formatBRL(totals.saved),
                tone: 'text-emerald-600 dark:text-emerald-400',
                sub: totals.plannedSavings > 0 ? t('insights.page.kSavedSub', { pct: Math.round((totals.saved / totals.plannedSavings) * 100), amount: formatBRL(totals.plannedSavings) }) : t('insights.page.kNothingPlanned'),
              },
              {
                label: t('insights.page.kAvg'),
                value: totals.elapsedMonths > 0 ? formatBRL(Math.round(totals.avgSpent)) : '—',
                tone: 'text-slate-800 dark:text-slate-100',
                sub: totals.peak ? t('insights.page.kPeak', { month: monthNameFull(totals.peak.monthNum), amount: formatBRL(totals.peak.spent) }) : t('insights.page.kNotStarted'),
              },
            ].map(({ label, value, tone, sub }) => (
              <div key={label} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <div className="text-xs text-slate-500 dark:text-slate-400 mb-1">{label}</div>
                <div className={`text-xl font-bold ${tone}`}>{value}</div>
                <div className="text-xs text-slate-400 dark:text-slate-500 mt-1">{sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 mb-5">
            <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-start justify-between gap-4 mb-3 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.year.monthByMonth')}</h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{t('insights.page.mmHint')}</p>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-blue-600 dark:bg-blue-400" />{t('insights.ym.spent')}</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-slate-200 dark:bg-slate-700" />{t('budgetA.md.planned')}</span>
                  <span className="flex items-center gap-1.5"><span className="w-3 h-0.5 rounded bg-emerald-600 dark:bg-emerald-400" />{t('budgetA.year.salary')}</span>
                </div>
              </div>
              <YearMonthChart data={overview} onSelectMonth={openMonth} />
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.page.restoTitle')}</h3>
                  <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{t('insights.page.restoHint')}</p>
                </div>
                <div className={`text-right text-sm font-bold tabular-nums ${totals.resto >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {totals.resto >= 0 ? '+' : '−'}{formatBRL(Math.abs(totals.resto))}
                  <div className="text-[11px] font-normal text-slate-400 dark:text-slate-500">{t('insights.page.inYear')}</div>
                </div>
              </div>
              <YearRestoChart data={overview} onSelectMonth={openMonth} />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm mb-5">
            <div className="flex items-start justify-between gap-4 mb-3 flex-wrap">
              <div>
                <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.page.byCategory')}</h3>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  {t(catMode === 'real' ? 'insights.page.catReal' : 'insights.page.catPlanned', { year })}
                </p>
              </div>
              <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden flex-shrink-0">
                {(['real', 'planned'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setCatMode(m)}
                    className={`px-3 py-1 text-xs font-medium transition-colors ${
                      catMode === m ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 hover:dark:bg-slate-800/50'
                    }`}
                  >
                    {m === 'real' ? t('savings.tone.done') : t('budgetA.md.planned')}
                  </button>
                ))}
              </div>
            </div>
            <CategoryYearList
              stats={catStats}
              subcategories={subcategories}
              year={year}
              currentMonth={currentMonthInYear}
              elapsedMonths={year < cy ? 12 : totals.elapsedMonths}
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm mb-5">
            <div className="mb-3">
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.page.trendTitle')}</h3>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                {t(catMode === 'real' ? 'insights.page.trendHintReal' : 'insights.page.trendHintPlanned', { n: Math.min(6, catStats.length) })}
              </p>
            </div>
            <CategoryTrendChart stats={catStats} currentMonth={currentMonthInYear} />
          </div>

          {goals.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="mb-3">
                <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.page.savAcc')}</h3>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{t('insights.page.savAccHint')}</p>
              </div>
              <SavingsYearChart
                wallets={savedByWallet}
                planned={Array.from({ length: 12 }, (_, i) =>
                  monthlySavings.filter((s) => s.year === year && s.month === i + 1).reduce((sum, s) => sum + s.plannedAmount, 0)
                )}
                phases={overview.map((p) => p.phase)}
              />
            </div>
          )}
        </>
      )}

      {showReportModal && <ReportModal year={year} onClose={() => setShowReportModal(false)} />}
      {showBackups && <AutoBackupsModal onClose={closeBackups} />}
    </div>
  );
}
