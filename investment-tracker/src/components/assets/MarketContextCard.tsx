import { useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, ChevronDown, Info, RefreshCw } from 'lucide-react';
import { useMacroContext } from '../../hooks/useMacroContext';
import { brazilSignals, usSignals, type Market, type Signal } from '../../utils/macro/signals';
import type { Meeting } from '../../utils/macro/calendars';
import type { RateChange } from '../../utils/macro/rates';
import type { BrazilMacro } from '../../utils/macro/brazil';
import type { UsMacro } from '../../utils/macro/us';
import { daysBetween, formatDateShort, getTodayISO } from '../../utils/dateUtils';
import { t, locale, type TKey } from '../../i18n';

const COLLAPSED_KEY = 'investment-macro-collapsed';

const pct = (n: number) => `${n.toFixed(2)}%`;
/** Short month name in the current language ("Nov" / "nov."). */
const monthName = (month: number) => new Date(Date.UTC(2000, month - 1, 15)).toLocaleDateString(locale(), { month: 'short', timeZone: 'UTC' });
const monthLabel = (ym: string) => `${monthName(Number(ym.slice(5, 7)))} ${ym.slice(0, 4)}`;

/** "Nov 3–4", or "Dec 31 – Jan 1" across a month boundary. */
function meetingLabel(m: Meeting): string {
  const [, sm, sd] = m.start.split('-').map(Number);
  const [, em, ed] = m.end.split('-').map(Number);
  return sm === em
    ? t('assets.macro.meetingSameMonth', { month: monthName(sm), d1: sd, d2: ed })
    : t('assets.macro.meetingTwoMonths', { m1: monthName(sm), d1: sd, m2: monthName(em), d2: ed });
}

function countdown(m: Meeting, today: string): string {
  const days = daysBetween(today, m.end);
  if (days <= 0) return t('assets.macro.decisionToday');
  if (days === 1) return t('assets.macro.decisionTomorrow');
  return t('assets.macro.decisionIn', { days });
}

function ChangeNote({ change }: { change: RateChange | null | undefined }) {
  if (!change) return null;
  const tone = change.delta < 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
  return (
    <span className={tone}>
      {change.delta > 0 ? '+' : ''}
      {t('assets.macro.ppSince', { delta: change.delta.toFixed(2), date: formatDateShort(change.since) })}
    </span>
  );
}

function Tile({ label, value, sub, title }: { label: string; value: string; sub?: ReactNode; title?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 px-3 py-2.5 min-w-0" title={title}>
      <div className="text-[11px] text-slate-400 dark:text-slate-500">{label}</div>
      <div className="text-lg font-semibold tabular-nums text-slate-800 dark:text-slate-100 truncate">{value}</div>
      {sub && <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{sub}</div>}
    </div>
  );
}

const SIGNAL_STYLE: Record<Signal['tone'], { icon: typeof Info; className: string }> = {
  neutral: { icon: Info, className: 'text-slate-400 dark:text-slate-500' },
  down: { icon: ArrowDownRight, className: 'text-emerald-600 dark:text-emerald-400' },
  up: { icon: ArrowUpRight, className: 'text-rose-600 dark:text-rose-400' },
  caution: { icon: AlertTriangle, className: 'text-amber-500 dark:text-amber-400' },
};

function Signals({ signals }: { signals: Signal[] }) {
  if (signals.length === 0) return null;
  return (
    <ul className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1.5">
      {signals.map((s) => {
        const { icon: Icon, className } = SIGNAL_STYLE[s.tone];
        return (
          <li key={s.text} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
            <Icon size={14} className={`mt-px shrink-0 ${className}`} />
            <span>{s.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

function BrazilTiles({ m, today }: { m: BrazilMacro; today: string }) {
  const nextFocus = m.focusNextMeeting && m.selic ? m.focusNextMeeting.median - m.selic.value : null;
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <Tile label={t('assets.macro.selicTarget')} value={m.selic ? pct(m.selic.value) : '—'} sub={<ChangeNote change={m.selic?.lastChange} />} />
        <Tile
          label={t('assets.macro.nextCopom')}
          value={m.nextCopom ? meetingLabel(m.nextCopom) : t('assets.macro.notScheduled')}
          sub={
            m.nextCopom && (
              <>
                {countdown(m.nextCopom, today)}
                {m.focusNextMeeting && nextFocus !== null && (
                  <> · Focus {pct(m.focusNextMeeting.median)}{Math.abs(nextFocus) >= 0.125 && ` (${nextFocus > 0 ? '+' : '−'}${t('assets.macro.bp', { bp: Math.round(Math.abs(nextFocus) * 100) })})`}</>
                )}
              </>
            )
          }
          title={m.focusNextMeeting ? t('assets.macro.focusTitle', { count: m.focusNextMeeting.respondents, date: formatDateShort(m.focusNextMeeting.surveyDate) }) : undefined}
        />
        <Tile
          label={t('assets.macro.ipca12')}
          value={m.ipca12m ? pct(m.ipca12m.value) : '—'}
          sub={m.ipca12m && <>{monthLabel(m.ipca12m.month)} · {t('assets.macro.ipcaTarget')}</>}
        />
        {/* i18n-ignore */}
        <Tile label="CDI" value={m.cdi ? pct(m.cdi.value) : '—'} sub={m.realRate !== undefined && <>{t('assets.macro.realRate', { pct: pct(m.realRate) })}</>} />
      </div>
      {m.focusYear && m.focusYear.some((y) => y.selic !== undefined || y.ipca !== undefined) && (
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="text-slate-400 dark:text-slate-500">{t('assets.macro.focusYearEnd')}</span>
          {m.focusYear.map((y) => (
            <span key={y.year} className="tabular-nums">
              <span className="font-medium text-slate-600 dark:text-slate-300">{y.year}</span>
              {y.selic !== undefined && <> · Selic {pct(y.selic)}</>}
              {y.ipca !== undefined && <> · IPCA {pct(y.ipca)}</>}
            </span>
          ))}
        </div>
      )}
      <Signals signals={brazilSignals(m)} />
    </>
  );
}

function UsTiles({ m, today }: { m: UsMacro; today: string }) {
  const y = m.yields;
  const tenYMove = y?.y10MonthAgo !== undefined ? y.y10 - y.y10MonthAgo : null;
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <Tile
          label={t('assets.macro.fedTarget')}
          value={m.fedFunds ? `${m.fedFunds.from.toFixed(2)}–${m.fedFunds.to.toFixed(2)}%` : '—'}
          sub={
            m.fedFunds && (
              <>
                {t('assets.macro.effective', { pct: pct(m.fedFunds.effective) })}
                {m.fedFunds.lastChange && <> · <ChangeNote change={m.fedFunds.lastChange} /></>}
              </>
            )
          }
        />
        <Tile
          label={t('assets.macro.nextFomc')}
          value={m.nextFomc ? meetingLabel(m.nextFomc) : t('assets.macro.notScheduled')}
          sub={m.nextFomc && <>{countdown(m.nextFomc, today)}{m.nextFomc.projections && ` · ${t('assets.macro.withDotPlot')}`}</>}
          title={m.nextFomc?.projections ? t('assets.macro.dotPlotTitle') : undefined}
        />
        <Tile
          label={t('assets.macro.treasury10')}
          value={y ? pct(y.y10) : '—'}
          sub={
            y && (
              <>
                2Y {pct(y.y2)} · 3M {pct(y.m3)}
                {tenYMove !== null && Math.abs(tenYMove) >= 0.01 && <> · 10Y {tenYMove > 0 ? '+' : '−'}{t('assets.macro.ppInMonth', { delta: Math.abs(tenYMove).toFixed(2) })}</>}
              </>
            )
          }
          title={y ? t('assets.macro.yieldCurveTitle', { date: formatDateShort(y.date) }) : undefined}
        />
        <Tile
          label={m.cpiYoY ? `CPI, ${monthLabel(m.cpiYoY.month)}` : 'CPI'}
          value={m.cpiYoY ? pct(m.cpiYoY.value) : '—'}
          sub={
            <>
              {m.coreCpiYoY && <>{t('assets.macro.core', { pct: pct(m.coreCpiYoY.value) })}</>}
              {m.coreCpiYoY && m.unemployment && ' · '}
              {m.unemployment && <>{t('assets.macro.unemployment', { pct: m.unemployment.value.toFixed(1) })}</>}
            </>
          }
          title={t('assets.macro.cpiTitle')}
        />
      </div>
      <Signals signals={usSignals(m)} />
    </>
  );
}

const TITLES: Record<Market, { title: TKey; sources: TKey }> = {
  BR: { title: 'assets.macro.brTitle', sources: 'assets.macro.brSources' },
  US: { title: 'assets.macro.usTitle', sources: 'assets.macro.usSources' },
};

/**
 * Macro context for the market a broker wallet trades in — Selic/Copom/IPCA
 * for a B3 broker, Fed/Treasuries/CPI for a US one — with a short reading of
 * what the numbers mean. Collapsible; the choice is remembered.
 */
export function MarketContextCard({ market }: { market: Market }) {
  const { data, fetchedAt, loading, refresh } = useMacroContext(market);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1');
      } catch {
        // not persisted — fine
      }
      return !c;
    });
  const today = getTodayISO();
  const title = t(TITLES[market].title);
  const sources = t(TITLES[market].sources);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 mb-5">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={toggle} className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200" aria-expanded={!collapsed}>
          <ChevronDown size={15} className={`text-slate-400 transition-transform ${collapsed ? '-rotate-90' : ''}`} />
          {title}
        </button>
        <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
          <span className="hidden sm:inline" title={t('assets.macro.sourcesTitle', { sources })}>
            {fetchedAt ? t('assets.macro.updated', { time: new Date(fetchedAt).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) }) : loading ? t('assets.macro.loading') : ''}
          </span>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="p-1 rounded-md hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-50"
            title={t('assets.macro.refresh')}
            aria-label={t('assets.macro.refreshAria')}
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>
      {!collapsed && (
        <div className="mt-3">
          {!data ? (
            <div className="text-xs text-slate-400 dark:text-slate-500">{loading ? t('assets.macro.loadingData') : t('assets.macro.unavailable')}</div>
          ) : market === 'BR' ? (
            <BrazilTiles m={data as BrazilMacro} today={today} />
          ) : (
            <UsTiles m={data as UsMacro} today={today} />
          )}
          <p className="mt-3 text-[10px] text-slate-400 dark:text-slate-500">{t('assets.macro.footer', { sources })}</p>
        </div>
      )}
    </div>
  );
}
