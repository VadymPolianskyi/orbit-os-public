import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Sparkles } from 'lucide-react';
import {
  moneyFlow,
  waterfallSteps,
  yearsWithData,
  findNode,
  type FlowBasis,
  type FlowNode,
  type FlowPeriod,
} from '../../selectors/moneyFlowSelectors';
import { useMoneyFlowInputs } from '../../hooks/useMoneyFlowInputs';
import { useCountUp } from '../../hooks/useCountUp';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { formatBRL, formatPercent, monthName } from '../../utils/formatters';
import { FlowPeriodPicker, type FlowScope } from './FlowPeriodPicker';
import { MoneySankey } from './MoneySankey';
import { MoneyWaterfall } from './MoneyWaterfall';
import { SpendingSunburst } from './SpendingSunburst';
import { t } from '../../i18n';

interface Props {
  /** The Dashboard header's month — what "Mês" means here. */
  year: number;
  month: number;
}

const CARD = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm';

function parseScope(raw: string | null): FlowScope {
  if (raw === 'all') return 'all';
  const n = Number(raw);
  return raw && Number.isInteger(n) && n > 1900 ? n : 'month';
}

/**
 * "Para onde vai o dinheiro": the Dashboard's money-flow block — KPI chips, the
 * animated Sankey (with a per-category focus view), the waterfall and the
 * sunburst, all fed by one `moneyFlow()` tree for the chosen period and basis.
 * Period and basis live in the query string (?flow=2026|all&basis=planned).
 */
export function MoneyFlowSection({ year, month }: Props) {
  const input = useMoneyFlowInputs();
  const [params, setParams] = useSearchParams();
  const scope = parseScope(params.get('flow'));
  const basis: FlowBasis = params.get('basis') === 'planned' ? 'planned' : 'real';
  const [focusId, setFocusId] = useState<string | null>(null);

  const { year: ty, month: tm } = getCurrentYearMonth();
  const period = useMemo<FlowPeriod>(
    () => (scope === 'all' ? { kind: 'all' } : scope === 'month' ? { kind: 'month', year, month } : { kind: 'year', year: scope }),
    [scope, year, month],
  );
  const years = useMemo(() => yearsWithData(input.entries, input.monthConfigs, { year: ty, month: tm }), [input.entries, input.monthConfigs, ty, tm]);
  const flow = useMemo(() => moneyFlow(input, period, basis, { year: ty, month: tm }), [input, period, basis, ty, tm]);
  const steps = useMemo(() => waterfallSteps(flow), [flow]);
  const animKey = `${scope}-${year}-${month}-${basis}`;

  const setQuery = (patch: Record<string, string | null>) =>
    setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) n.delete(k);
        else n.set(k, v);
      }
      return n;
    }, { replace: true });

  const focus = focusId ? findNode(flow.root, focusId) : null;
  const spending = flow.root.children?.find((c) => c.kind === 'spending') ?? null;
  const openCategory = (categoryId: string) => setFocusId(`root/spending/c:${categoryId}`);
  const canFocus = (n: FlowNode) => n.kind === 'category';

  const { income, withdrawals, deficit, saved, spent, leftover } = flow.totals;
  const available = income + withdrawals;
  const kpis = [
    { label: basis === 'real' ? t('flow.kpiIn') : t('flow.kpiInPlanned'), value: available, color: 'from-emerald-500 to-teal-500', share: null },
    { label: t('flow.kpiSpent'), value: spent, color: 'from-blue-500 to-indigo-500', share: available ? spent / available : null },
    { label: t('flow.kpiSaved'), value: saved, color: 'from-violet-500 to-fuchsia-500', share: available ? saved / available : null },
    deficit > 0
      ? { label: t('flow.deficit'), value: deficit, color: 'from-rose-500 to-orange-500', share: available ? deficit / available : null }
      : { label: t('flow.kpiLeft'), value: leftover, color: 'from-teal-400 to-cyan-500', share: available ? leftover / available : null },
  ];

  return (
    <section className="mt-5 space-y-5">
      <div className={`${CARD} overflow-hidden`}>
        <div className="relative px-5 pt-5 pb-4 bg-gradient-to-br from-emerald-50 via-white to-violet-50 dark:from-emerald-500/10 dark:via-slate-900 dark:to-violet-500/10 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                <Sparkles size={16} className="text-emerald-500" /> {t('flow.title')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {basis === 'real' ? t('flow.subReal') : t('flow.subPlanned')} — {t('flow.subHint')}
              </p>
            </div>
            <FlowPeriodPicker
              scope={scope}
              onScope={(s) => { setFocusId(null); setQuery({ flow: s === 'month' ? null : String(s) }); }}
              years={years}
              monthLabel={`${monthName(month)}/${String(year).slice(2)}`}
              basis={basis}
              onBasis={(b) => { setFocusId(null); setQuery({ basis: b === 'real' ? null : b }); }}
            />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
            {kpis.map((k) => <Kpi key={k.label} {...k} />)}
          </div>
        </div>

        <div className="p-5">
          {focus ? (
            <>
              <button type="button" onClick={() => setFocusId(null)} className="flow-fade mb-3 flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                <ArrowLeft size={14} /> {t('flow.fullFlow')}
                <span className="text-slate-400 dark:text-slate-500 font-normal">› {focus.label} · {formatBRL(focus.value)} ({t('flow.pctOfSpending', { pct: formatPercent(focus.value, spent) })})</span>
              </button>
              <MoneySankey
                inflows={[]}
                root={focus}
                depth={2}
                animKey={`${animKey}-${focus.id}`}
                total={focus.value}
                totalLabel={t('flow.pctOf', { name: focus.label })}
              />
            </>
          ) : (
            <MoneySankey
              inflows={flow.inflows}
              root={flow.root}
              depth={3}
              animKey={animKey}
              total={flow.root.value}
              canFocus={canFocus}
              onFocus={(n) => setFocusId(n.id)}
              emptyText={basis === 'real' ? t('flow.emptyReal') : t('flow.emptyPlanned')}
            />
          )}
          {basis === 'real' && (
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-3">
              {t('flow.byPurposeNote')}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className={`${CARD} p-5`}>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('flow.waterfallTitle')}</h3>
          <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">{t('flow.waterfallHint')}</p>
          <MoneyWaterfall steps={steps} animKey={animKey} onSelectCategory={openCategory} />
        </div>
        <div className={`${CARD} p-5`}>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('flow.layers')}</h3>
          <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">{t('flow.layersHint')}</p>
          {spending ? (
            <SpendingSunburst key={animKey} root={spending} animKey={animKey} />
          ) : (
            <div className="h-48 flex items-center justify-center text-sm text-slate-400 dark:text-slate-500">{t('flow.noSpending')}</div>
          )}
        </div>
      </div>
    </section>
  );
}

function Kpi({ label, value, color, share }: { label: string; value: number; color: string; share: number | null }) {
  const v = useCountUp(value);
  return (
    <div className="flow-fade rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-100 dark:border-slate-800 px-3 py-2.5 backdrop-blur-sm">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <span className={`w-2 h-2 rounded-full bg-gradient-to-br ${color}`} />
        {label}
      </div>
      <div className="text-lg font-bold tabular-nums text-slate-800 dark:text-slate-100 mt-0.5">{formatBRL(Math.round(v))}</div>
      {share !== null && (
        <div className="mt-1.5 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div className={`h-full rounded-full bg-gradient-to-r ${color} transition-all duration-1000`} style={{ width: `${Math.min(100, share * 100)}%` }} />
        </div>
      )}
    </div>
  );
}
