import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronUp, Flame, PieChart, TrendingUp } from 'lucide-react';
import { peakMonth, risingCategory, type SpendingRow, type SpendingYear } from '../../selectors/spendingYear';
import { compactBRL } from '../insights/sparkTrend';
import { formatBRL, monthName, monthNameFull } from '../../utils/formatters';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import type { Category } from '../../types';
import { t } from '../../i18n';

const TOP = 6;
const pct = (share: number) => Math.round(share * 100);

interface Props {
  data: SpendingYear;
  categories: Category[];
  year: number;
  selectedIds: string[];
  onToggleCategory: (id: string) => void;
  onOpenMonth: (month: number) => void;
}

/**
 * Orçamento's top panel: three plain-language answers, the year month by month, and the
 * categories ranked. One colour on purpose: length says how much, the name says what
 * (it replaced twelve bars stacked in nine colours). A category picked in the list drives
 * the month bars and filters the month list below; a month picked in the bars drives the ranking.
 */
export function WhereMoneyGoes({ data, categories, year, selectedIds, onToggleCategory, onOpenMonth }: Props) {
  const [month, setMonth] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [openOnPhone, setOpenOnPhone] = useState(false);

  const card = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm mb-6';
  if (data.total === 0) {
    return <div className={`${card} p-6 text-center text-sm text-slate-500 dark:text-slate-400`}>{t('budgetA.where.empty', { year })}</div>;
  }

  const catOf = (id: string) => categories.find((c) => c.id === id);
  const nameOf = (id: string) => catOf(id)?.name ?? t('budgetA.md.other');

  const selected = data.rows.filter((r) => selectedIds.includes(r.categoryId));
  const filtered = selectedIds.length > 0;
  const bars = filtered ? data.months.map((_, i) => selected.reduce((s, r) => s + r.monthly[i], 0)) : data.months;
  const average = filtered ? selected.reduce((s, r) => s + r.average, 0) : data.average;

  const valueOf = (r: SpendingRow) => (month === null ? r.total : r.monthly[month - 1]);
  const periodTotal = month === null ? data.total : data.months[month - 1];
  const ranked = [...data.rows].sort((a, b) => valueOf(b) - valueOf(a));
  const topCount = Math.min(TOP, ranked.filter((r) => valueOf(r) > 0).length);
  const shown = showAll ? ranked : ranked.slice(0, topCount);
  const hidden = ranked.slice(topCount);
  const max = Math.max(1, ...ranked.map(valueOf));

  return (
    <section className={card}>
      <button
        onClick={() => setOpenOnPhone((v) => !v)}
        aria-expanded={openOnPhone}
        className="md:hidden w-full flex items-center justify-between gap-2 px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200"
      >
        {openOnPhone ? t('budgetA.where.hide') : t('budgetA.where.show')}
        {openOnPhone ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>

      <div className={`${openOnPhone ? '' : 'hidden'} md:block p-4 sm:p-5 pt-1 sm:pt-1 md:pt-5`}>
        <div className="flex items-baseline justify-between gap-x-4 gap-y-1 flex-wrap mb-4" title={t('budgetA.where.rule')}>
          <h2 className="hidden md:block text-base font-semibold text-slate-800 dark:text-slate-100">{t('budgetA.where.title')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 tabular-nums">
            {data.basis === 'planned'
              ? t('budgetA.where.summaryPlanned', { year, total: formatBRL(data.total) })
              : t('budgetA.where.summary', { year, total: formatBRL(data.total), average: formatBRL(Math.round(data.average)) })}
          </p>
        </div>

        <Insights data={data} nameOf={nameOf} onPickMonth={setMonth} onPickCategory={(id) => { if (!selectedIds.includes(id)) onToggleCategory(id); }} />

        <div className="grid lg:grid-cols-5 gap-6 lg:gap-8">
          <div className="lg:col-span-3 min-w-0">
            <MonthBars
              title={
                !filtered
                  ? t('budgetA.where.perMonth')
                  : selectedIds.length === 1
                    ? t('budgetA.where.perMonthOf', { name: nameOf(selectedIds[0]) })
                    : t('budgetA.where.perMonthMany', { count: selectedIds.length })
              }
              year={year}
              values={bars}
              average={average}
              rows={filtered ? selected : data.rows}
              nameOf={nameOf}
              selected={month}
              onSelect={(m) => setMonth((cur) => (cur === m ? null : m))}
            />
          </div>

          <div className="lg:col-span-2 min-w-0">
            <div className="flex items-baseline justify-between gap-3 mb-2">
              <h3 className="text-sm font-medium text-slate-700 dark:text-slate-200">
                {t('budgetA.where.byCategory', { period: month === null ? String(year) : monthNameFull(month) })}
              </h3>
              {month !== null && (
                <span className="flex gap-3 text-xs font-medium text-blue-600 dark:text-blue-400 shrink-0">
                  <button onClick={() => onOpenMonth(month)} className="hover:underline">{t('budgetA.where.openMonth', { month: monthName(month) })}</button>
                  <button onClick={() => setMonth(null)} className="hover:underline">{t('budgetA.where.wholeYear')}</button>
                </span>
              )}
            </div>
            <ul className="-mx-2">
              {shown.map((r) => {
                const value = valueOf(r);
                const active = selectedIds.includes(r.categoryId);
                return (
                  <li key={r.categoryId}>
                    <button
                      onClick={() => onToggleCategory(r.categoryId)}
                      aria-pressed={active}
                      className={`w-full text-left px-2 py-1.5 rounded-lg transition-colors ${active ? 'bg-blue-50 dark:bg-blue-400/10' : 'hover:bg-slate-50 hover:dark:bg-slate-800/50'} ${filtered && !active ? 'opacity-60 hover:opacity-100' : ''}`}
                    >
                      <span className="flex items-baseline gap-2 text-sm">
                        <span className="flex-1 min-w-0 truncate text-slate-700 dark:text-slate-200">
                          {catOf(r.categoryId)?.icon} {nameOf(r.categoryId)}
                          {active && <Check size={12} className="inline ml-1.5 text-blue-600 dark:text-blue-400" />}
                        </span>
                        <span className="tabular-nums font-medium text-slate-800 dark:text-slate-100">{formatBRL(value)}</span>
                        <span className="w-9 text-right text-xs tabular-nums text-slate-500 dark:text-slate-400">{periodTotal > 0 ? pct(value / periodTotal) : 0}%</span>
                      </span>
                      <span className="flex items-center gap-2 mt-1">
                        <span className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <span className="block h-full rounded-full bg-blue-600 dark:bg-blue-400" style={{ width: `${(value / max) * 100}%` }} />
                        </span>
                        <span className="w-32 text-right text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          {month === null ? t('budgetA.where.aMonth', { amount: formatBRL(Math.round(r.average)) }) : <Versus value={value} average={r.average} />}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {hidden.length > 0 && (
              <button onClick={() => setShowAll((v) => !v)} className="mt-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                {showAll
                  ? t('budgetA.where.less')
                  : t('budgetA.where.more', { count: hidden.length, amount: formatBRL(hidden.reduce((s, r) => s + valueOf(r), 0)) })}
              </button>
            )}
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">{t('budgetA.where.pickHint')}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/** A month's figure against the category's average month. Under 5% either way is noise. */
function Versus({ value, average }: { value: number; average: number }) {
  const diff = Math.round(value - average);
  if (Math.abs(diff) <= average * 0.05) return <>{t('budgetA.where.usual')}</>;
  const up = diff > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 ${up ? 'text-red-500 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
      {up ? <ArrowUp size={10} /> : <ArrowDown size={10} />}
      {t('budgetA.where.vsAverage', { amount: compactBRL(Math.abs(diff)) })}
    </span>
  );
}

function Insights({ data, nameOf, onPickMonth, onPickCategory }: {
  data: SpendingYear;
  nameOf: (id: string) => string;
  onPickMonth: (month: number) => void;
  onPickCategory: (id: string) => void;
}) {
  const top = data.rows[0];
  const top3 = data.rows.slice(0, 3).reduce((s, r) => s + r.share, 0);
  const peak = peakMonth(data);
  const rising = risingCategory(data);
  const round = (v: number) => formatBRL(Math.round(v));
  return (
    <div className={`grid sm:grid-cols-2 gap-3 mb-6 ${peak && rising ? 'lg:grid-cols-3' : ''}`}>
      <Insight
        icon={<PieChart size={14} />}
        label={t('budgetA.where.biggest')}
        value={t('budgetA.where.biggestValue', { name: nameOf(top.categoryId), pct: pct(top.share) })}
        sub={t('budgetA.where.biggestSub', { amount: formatBRL(top.total), pct: pct(top3) })}
        onClick={() => onPickCategory(top.categoryId)}
      />
      {peak && (
        <Insight
          icon={<Flame size={14} />}
          label={t('budgetA.where.peak')}
          value={t('budgetA.where.peakValue', { month: monthNameFull(peak.month), amount: formatBRL(peak.total) })}
          sub={
            peak.driver
              ? t('budgetA.where.peakDriver', { amount: round(peak.above), name: nameOf(peak.driver.categoryId), extra: round(peak.driver.above) })
              : t('budgetA.where.peakSub', { amount: round(peak.above) })
          }
          onClick={() => onPickMonth(peak.month)}
        />
      )}
      {rising && (
        <Insight
          icon={<TrendingUp size={14} />}
          label={t('budgetA.where.rising')}
          value={t('budgetA.where.risingValue', { name: nameOf(rising.categoryId), amount: round(rising.increase) })}
          sub={t('budgetA.where.risingSub', { now: round(rising.now), before: round(rising.before) })}
          onClick={() => onPickCategory(rising.categoryId)}
        />
      )}
    </div>
  );
}

function Insight({ icon, label, value, sub, onClick }: { icon: ReactNode; label: string; value: string; sub: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col justify-start text-left rounded-xl bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 hover:dark:bg-slate-800 px-4 py-3 transition-colors">
      <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">{icon}{label}</span>
      <span className="block mt-1 text-[15px] font-semibold text-slate-800 dark:text-slate-100">{value}</span>
      <span className="block mt-0.5 text-xs text-slate-500 dark:text-slate-400">{sub}</span>
    </button>
  );
}

function MonthBars({ title, year, values, average, rows, nameOf, selected, onSelect }: {
  title: string;
  year: number;
  values: number[];
  average: number;
  rows: SpendingRow[];
  nameOf: (id: string) => string;
  selected: number | null;
  onSelect: (month: number) => void;
}) {
  const today = getCurrentYearMonth();
  const max = Math.max(1, average, ...values);
  return (
    <div className="h-full flex flex-col">
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <h3 className="text-sm font-medium text-slate-700 dark:text-slate-200">{title}</h3>
        <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          <span className="w-4 border-t border-dashed border-slate-500 dark:border-slate-400" />
          {t('budgetA.where.average', { amount: formatBRL(Math.round(average)) })}
        </span>
      </div>
      <div className="relative flex-1 min-h-[190px] lg:min-h-[260px] lg:max-h-[320px] flex">
        {/* The bars' own area: under the value labels (top 16px), above the month names (bottom 20px). */}
        <div className="absolute inset-x-0 top-4 bottom-5 pointer-events-none">
          <div className="absolute inset-x-0 bottom-0 border-t border-slate-200 dark:border-slate-700" />
          <div className="absolute inset-x-0 z-[1] border-t border-dashed border-slate-500 dark:border-slate-400" style={{ bottom: `${(average / max) * 100}%` }} />
        </div>
        {values.map((v, i) => {
          const m = i + 1;
          const isCurrent = year === today.year && m === today.month;
          const top = [...rows].sort((a, b) => b.monthly[i] - a.monthly[i]).slice(0, 4).filter((r) => r.monthly[i] > 0);
          return (
            <button
              key={m}
              onClick={() => onSelect(m)}
              aria-pressed={selected === m}
              aria-label={`${monthNameFull(m)}: ${formatBRL(v)}`}
              className="group/cell relative flex-1 min-w-0 flex flex-col px-[3px] sm:px-1.5 rounded-lg hover:bg-slate-50 hover:dark:bg-slate-800/40 transition-colors"
            >
              <span className="relative flex-1 mt-4 mb-5 flex items-end">
                <span
                  className={`relative w-full max-w-10 mx-auto rounded-t transition-colors ${selected !== null && selected !== m ? 'bg-blue-600/30 dark:bg-blue-400/30' : 'bg-blue-600 dark:bg-blue-400'} ${isCurrent ? 'bg-stripes' : ''}`}
                  style={{ height: v > 0 ? `max(2px, ${(v / max) * 100}%)` : 0 }}
                >
                  <span className="absolute z-[2] bottom-full inset-x-0 -mx-1 mb-0.5 text-center text-[10px] sm:text-[11px] leading-3 tabular-nums text-slate-600 dark:text-slate-300">
                    {/* On the card colour, so the average line doesn't strike the figure through. */}
                    <span className="bg-white dark:bg-slate-900 px-0.5">{v > 0 ? compactBRL(v) : ''}</span>
                  </span>
                </span>
              </span>
              <span className={`absolute bottom-0 inset-x-0 text-center text-[11px] ${selected === m ? 'font-semibold text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}>
                {monthName(m)}
              </span>
              {v > 0 && (
                <span className={`hidden sm:block opacity-0 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100 pointer-events-none absolute z-20 top-0 w-56 p-3 rounded-xl text-left text-xs shadow-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 transition-opacity ${i < 6 ? 'left-full' : 'right-full'}`}>
                  <span className="flex justify-between gap-2 font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
                    <span>{monthNameFull(m)}{isCurrent && ` (${t('budgetA.where.soFar')})`}</span>
                    <span className="tabular-nums">{formatBRL(v)}</span>
                  </span>
                  {top.map((r) => (
                    <span key={r.categoryId} className="flex justify-between gap-2 text-slate-600 dark:text-slate-300 leading-5">
                      <span className="truncate">{nameOf(r.categoryId)}</span>
                      <span className="tabular-nums shrink-0">{formatBRL(r.monthly[i])}</span>
                    </span>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
