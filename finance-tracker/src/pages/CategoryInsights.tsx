import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Lightbulb, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { useFinancialStore } from '../store/financialStore';
import { useCreditCardStore } from '../store/creditCardStore';
import { useCategoryStore } from '../store/categoryStore';
import { categoryPeriodStats } from '../selectors/insightSelectors';
import {
  categoryTxns, categoryInsights, monthSeries, nameBreakdown, subcategoryBreakdown, windowMonths, type CategoryInsight,
} from '../selectors/categoryDeepDiveSelectors';
import { CategoryMonthBars } from '../components/insights/category/CategoryMonthBars';
import { SubcategoryPanel } from '../components/insights/category/SubcategoryPanel';
import { NameTable } from '../components/insights/category/NameTable';
import { CategoryTransactions, type ActiveFilter } from '../components/insights/category/CategoryTransactions';
import { MAX_STACKS } from '../components/insights/category/stackStyle';
import { formatBRL, monthName, monthNameFull } from '../utils/formatters';
import { getCurrentYearMonth, getTodayDay } from '../utils/dateUtils';
import { formatYearMonth, parseYearMonth } from '../utils/yearMonthParam';
import { t } from '../i18n';

const CATEGORY_WINDOWS = [6, 12, 24] as const;
const DEFAULT_WINDOW = 12;

/**
 * /insights/category/:categoryId — one category, analysed in depth: what it
 * cost month by month and why, which subcategories and names drive it, and
 * every lançamento behind it, editable in place. Opened from the Insights →
 * Categorias grid. Month (`ym`) and window (`w`) live in the query string so
 * the back button and the grid link keep them.
 */
export function CategoryInsights() {
  const { categoryId = '' } = useParams();
  // Keyed on the category so switching resets the page-level filters.
  return <CategoryInsightsView key={categoryId} categoryId={categoryId} />;
}

function CategoryInsightsView({ categoryId }: { categoryId: string }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { year, month } = parseYearMonth(params.get('ym'));
  const wParam = Number(params.get('w'));
  const monthsBack = (CATEGORY_WINDOWS as readonly number[]).includes(wParam) ? wParam : DEFAULT_WINDOW;

  const entries = useFinancialStore((s) => s.entries);
  const { categories, subcategories } = useCategoryStore();
  const cards = useCreditCardStore((s) => s.cards);
  const [subFilter, setSubFilter] = useState<string | null>(null);
  const [nameFilter, setNameFilter] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ slot: number; nonce: number } | null>(null);

  const category = categories.find((c) => c.id === categoryId);
  const color = category?.color ?? '#94a3b8';
  const subName = (key: string) => (key ? subcategories.find((s) => s.id === key)?.name : undefined) ?? t('insights.noSub');

  const setQuery = (patch: Record<string, string>) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(patch)) n.set(k, v);
      return n;
    }, { replace: true });
  const shiftMonth = (delta: number) => {
    const d = new Date(year, month - 1 + delta, 1);
    setQuery({ ym: formatYearMonth(d.getFullYear(), d.getMonth() + 1) });
    setFocus(null);
  };
  const query = `ym=${formatYearMonth(year, month)}&w=${monthsBack}`;
  const backTo = `/insights?view=categories&ym=${formatYearMonth(year, month)}`;

  const { year: ty, month: tm } = getCurrentYearMonth();
  const today = { year: ty, month: tm };
  // Months before this category's first lançamento aren't "R$ 0" — nothing
  // was being tracked there yet. Counting them as zeros dragged the average
  // down and invented a rising trend, so the window starts at the first one.
  const fullWindow = windowMonths(year, month, monthsBack);
  const fullTxns = categoryTxns(entries, categoryId, fullWindow, today, cards);
  const firstSlot = fullTxns.length > 0 ? Math.min(...fullTxns.map((t) => t.slot)) : 0;
  const months = fullWindow.slice(firstSlot);
  const isTrimmed = firstSlot > 0;
  const allTxns = isTrimmed ? categoryTxns(entries, categoryId, months, today, cards) : fullTxns;
  const subTxns = subFilter === null ? allTxns : allTxns.filter((t) => t.subKey === subFilter);
  const txns = nameFilter === null ? subTxns : subTxns.filter((t) => t.nameKey === nameFilter);

  const series = monthSeries(txns, months);
  const allSubs = subcategoryBreakdown(allTxns, months.length);
  const subs = subcategoryBreakdown(txns, months.length);
  const names = nameBreakdown(subTxns, months.length);
  const filteredNames = nameFilter === null ? names : names.filter((n) => n.nameKey === nameFilter);
  const insights = categoryInsights({ series, subs, names: filteredNames, subName, today: { ...today, day: getTodayDay() } });

  const windowTotal = series.reduce((s, p) => s + p.total, 0);
  const average = Math.round(windowTotal / months.length);
  const cur = series[series.length - 1];
  const prev = series[series.length - 2];
  const peak = series.reduce((best, p) => (p.total > best.total ? p : best), series[0]);
  const txCount = series.reduce((s, p) => s + p.count, 0);
  const activeMonths = series.filter((p) => p.total > 0).length;
  const stacks = subs.slice(0, MAX_STACKS).map((s) => ({ subKey: s.subKey, label: subName(s.subKey) }));
  // With only "Sem subcategoria" there's nothing to split — one plain stack.
  const chartStacks = stacks.length === 1 && stacks[0].subKey === '' ? [{ subKey: '', label: t('flow.kpiSpent') }] : stacks;

  // Ranked like the grid, then everything never used in the window.
  const ranked = categoryPeriodStats(entries, year, month, monthsBack, today, cards);
  const rankedIds = new Set(ranked.map((r) => r.categoryId));
  const switcher = [
    ...ranked.map((r) => ({ id: r.categoryId, total: r.windowTotal })),
    ...categories.filter((c) => !rankedIds.has(c.id)).map((c) => ({ id: c.id, total: 0 })),
  ];

  const filters: ActiveFilter[] = [
    ...(subFilter !== null ? [{ label: subName(subFilter), onClear: () => setSubFilter(null) }] : []),
    ...(nameFilter !== null ? [{ label: `“${names.find((n) => n.nameKey === nameFilter)?.name ?? nameFilter}”`, onClear: () => setNameFilter(null) }] : []),
  ];

  if (!category) {
    return (
      <div className="max-w-md mx-auto mt-16 text-center">
        <p className="text-slate-600 dark:text-slate-300">{t('insights.cp.notFound')}</p>
        <Link to={backTo} className="text-sm text-blue-600 dark:text-blue-400 hover:underline mt-2 inline-block">
          {t('insights.cp.backInsights')}
        </Link>
      </div>
    );
  }

  const momDelta = prev ? cur.total - prev.total : 0;
  const kpis: { label: string; value: string; sub: React.ReactNode }[] = [
    {
      label: `${monthNameFull(month)} ${year}`,
      value: formatBRL(cur.total),
      sub: prev ? (
        prev.total > 0 || cur.total > 0 ? (
          <span className={momDelta > 0 ? 'text-red-500 dark:text-red-400' : momDelta < 0 ? 'text-emerald-600 dark:text-emerald-400' : ''}>
            {momDelta > 0 ? <ArrowUp size={10} className="inline" /> : momDelta < 0 ? <ArrowDown size={10} className="inline" /> : <Minus size={10} className="inline" />}{' '}
            {formatBRL(Math.abs(momDelta))} vs {monthName(prev.month)}
          </span>
        ) : t('insights.cp.noneBoth')
      ) : '',
    },
    { label: t('insights.cp.avgPerMonth'), value: formatBRL(average), sub: t('insights.cp.activeMonths', { n: activeMonths, count: months.length }) },
    {
      label: t('insights.cp.totalIn', { count: months.length }),
      value: formatBRL(windowTotal),
      sub: `${monthName(months[0].month)}/${months[0].year} – ${monthName(month)}/${year}${isTrimmed ? ` · ${t('insights.cp.sinceFirst')}` : ''}`,
    },
    { label: t('insights.cp.peak'), value: formatBRL(peak.total), sub: peak.total > 0 ? `${monthNameFull(peak.month)} ${peak.year}` : '—' },
    { label: t('insights.cp.entries'), value: String(txCount), sub: txCount > 0 ? t('insights.cp.avgTicket', { amount: formatBRL(Math.round(windowTotal / txCount)) }) : '—' },
    {
      label: t('insights.cp.plannedMonth'),
      value: cur.planned > 0 ? formatBRL(cur.planned) : '—',
      sub: cur.planned > 0 ? (
        <span className={cur.total > cur.planned ? 'text-red-500 dark:text-red-400' : ''}>
          {t('insights.cp.used', { pct: Math.round((cur.total / cur.planned) * 100) })}
        </span>
      ) : t('insights.page.kNothingPlanned'),
    },
  ];

  return (
    <div>
      {/* Sticky header — same bleed as Dashboard/Spending so it spans the main padding. */}
      <div className="relative md:sticky md:top-[var(--bar,0px)] z-20 -mx-3 -mt-3 px-3 pt-3 sm:-mx-6 sm:-mt-6 sm:px-6 sm:pt-6 lg:-mx-8 lg:-mt-8 lg:px-8 lg:pt-6 pb-4 mb-5 bg-slate-50/90 dark:bg-slate-800/90 backdrop-blur-sm border-b border-transparent">
        <Link to={backTo} className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 hover:dark:text-slate-100 transition-colors mb-2">
          <ArrowLeft size={13} /> {t('insights.cp.back')}
        </Link>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ backgroundColor: `${color}22` }}>
              {category.icon}
            </span>
            <div className="min-w-0">
              {/* The title is the switcher: a native select laid invisibly over
                  the heading, so it reads as a title but opens the category list. */}
              <div className="relative inline-flex items-center gap-1.5 max-w-full group">
                <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100 truncate">{category.name}</h1>
                <ChevronDown size={18} className="text-slate-400 group-hover:text-slate-600 group-hover:dark:text-slate-200 flex-shrink-0 transition-colors" />
                <select
                  value={categoryId}
                  onChange={(e) => navigate(`/insights/category/${e.target.value}?${query}`)}
                  aria-label={t('insights.cp.switch')}
                  title={t('insights.cp.switch')}
                  className="absolute inset-0 w-full opacity-0 cursor-pointer"
                >
                  {switcher.map((o) => {
                    const c = categories.find((x) => x.id === o.id);
                    return (
                      <option key={o.id} value={o.id} className="bg-white text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                        {c ? `${c.icon} ${c.name}` : t('insights.other')}{o.total > 0 ? ` — ${formatBRL(o.total)}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('insights.cp.byPurpose')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
              {CATEGORY_WINDOWS.map((w) => (
                <button
                  key={w}
                  onClick={() => { setQuery({ w: String(w) }); setFocus(null); }}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                    monthsBack === w ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-white hover:dark:bg-slate-900'
                  }`}
                >
                  {t('insights.cp.windowM', { n: w })}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => shiftMonth(-1)} aria-label={t('insights.cp.prevMonth')} className="p-2 hover:bg-white hover:dark:bg-slate-900 rounded-xl border border-transparent hover:border-slate-200 hover:dark:border-slate-700 transition-all">
                <ChevronLeft size={16} className="text-slate-500 dark:text-slate-400" />
              </button>
              <span className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 min-w-[132px] text-center">
                {monthNameFull(month)} {year}
              </span>
              <button onClick={() => shiftMonth(1)} aria-label={t('insights.cp.nextMonth')} className="p-2 hover:bg-white hover:dark:bg-slate-900 rounded-xl border border-transparent hover:border-slate-200 hover:dark:border-slate-700 transition-all">
                <ChevronRight size={16} className="text-slate-500 dark:text-slate-400" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-5">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {kpis.map((k) => (
            <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 shadow-sm min-w-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1 truncate">{k.label}</div>
              <div className="text-lg font-bold text-slate-800 dark:text-slate-100 tabular-nums truncate">{k.value}</div>
              <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5 truncate">{k.sub}</div>
            </div>
          ))}
        </div>

        {insights.length > 0 && <InsightsCard insights={insights} />}

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm min-w-0">
            <div className="flex items-start justify-between gap-3 mb-3 flex-wrap">
              <div>
                <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.year.monthByMonth')}</h3>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                  {t('insights.cp.mmHint')}
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1.5"><span className="w-4 border-t border-dashed border-slate-400" />{t('insights.avgWord')}</span>
                {series.some((p) => p.planned > 0) && (
                  <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-emerald-500" />{t('budgetA.md.plannedLower')}</span>
                )}
              </div>
            </div>
            <CategoryMonthBars
              series={series}
              stacks={chartStacks}
              color={color}
              average={average}
              highlightSlot={focus?.slot ?? months.length - 1}
              onSelectSlot={(slot) => setFocus({ slot, nonce: Date.now() })}
            />
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm min-w-0">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.year.subcategories')}</h3>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 mb-3">{t('insights.cp.subHint', { count: months.length })}</p>
            <SubcategoryPanel rows={allSubs} color={color} subName={subName} selected={subFilter} onSelect={setSubFilter} />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 pt-4 pb-2">
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('insights.cp.byName')}</h3>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
              {subFilter !== null ? t('insights.cp.whereIn', { name: subName(subFilter) }) : t('insights.cp.where')} · {t('insights.cp.clickFilter')}
            </p>
          </div>
          <NameTable rows={names} monthsCount={months.length} selected={nameFilter} onSelect={setNameFilter} />
        </div>

        <CategoryTransactions txns={txns} months={months} average={average} subName={subName} filters={filters} focus={focus} />
      </div>
    </div>
  );
}

function InsightsCard({ insights }: { insights: CategoryInsight[] }) {
  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3 flex items-center gap-1.5">
        <Lightbulb size={14} className="text-amber-500" /> {t('insights.cp.whatChanged')}
      </h3>
      <ul className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-2">
        {insights.map((i) => (
          <li key={i.text} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
            {i.tone === 'up' ? (
              <TrendingUp size={15} className="text-red-500 dark:text-red-400 flex-shrink-0 mt-0.5" />
            ) : i.tone === 'down' ? (
              <TrendingDown size={15} className="text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
            ) : (
              <span className="w-[15px] flex-shrink-0 flex justify-center mt-[7px]">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
              </span>
            )}
            <span>{i.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
