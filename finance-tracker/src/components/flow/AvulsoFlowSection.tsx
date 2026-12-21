import { useMemo, useState } from 'react';
import { ArrowLeft, Waves } from 'lucide-react';
import { avulsoByDay, avulsoFlow, findNode, yearsWithData, type FlowNode, type FlowPeriod } from '../../selectors/moneyFlowSelectors';
import { useMoneyFlowInputs } from '../../hooks/useMoneyFlowInputs';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { formatBRL, monthName } from '../../utils/formatters';
import { FlowPeriodPicker, type FlowScope } from './FlowPeriodPicker';
import { MoneySankey } from './MoneySankey';
import { SpendingSunburst } from './SpendingSunburst';
import { SpendingHeatmap } from './SpendingHeatmap';
import { t } from '../../i18n';

interface Props {
  year: number;
  month: number;
  filterCategoryId: string | null;
}

const CARD = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm mb-5';

/**
 * Gastos avulsos → Análise: the flow of ad-hoc spending (avulsos → categoria →
 * subcategoria → nome), a sunburst of the same tree and a calendar heatmap.
 * "Mês" follows the page's header month.
 */
export function AvulsoFlowSection({ year, month, filterCategoryId }: Props) {
  const { entries, monthConfigs, categories, subcategories } = useMoneyFlowInputs();
  const [scope, setScope] = useState<FlowScope>('month');
  const [focusId, setFocusId] = useState<string | null>(null);
  const [heatMode, setHeatMode] = useState<'month' | 'year'>('month');
  const { year: ty, month: tm } = getCurrentYearMonth();

  const period = useMemo<FlowPeriod>(
    () => (scope === 'all' ? { kind: 'all' } : scope === 'month' ? { kind: 'month', year, month } : { kind: 'year', year: scope }),
    [scope, year, month],
  );
  const years = useMemo(() => yearsWithData(entries, monthConfigs, { year: ty, month: tm }), [entries, monthConfigs, ty, tm]);
  const tree = useMemo(() => avulsoFlow(entries, categories, subcategories, period, filterCategoryId), [entries, categories, subcategories, period, filterCategoryId]);
  const heatPeriod = useMemo<FlowPeriod>(() => (heatMode === 'month' ? { kind: 'month', year, month } : { kind: 'year', year }), [heatMode, year, month]);
  const heatDays = useMemo(() => avulsoByDay(entries, heatPeriod, filterCategoryId), [entries, heatPeriod, filterCategoryId]);
  const animKey = `${scope}-${year}-${month}-${filterCategoryId ?? ''}`;

  const focus = focusId ? findNode(tree, focusId) : null;
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? '';
  const canFocus = (n: FlowNode) => n.kind === 'category';
  // With a category filter the tree has one category: start the flow from it.
  const shown = filterCategoryId && tree.children?.length === 1 ? tree.children[0] : tree;

  return (
    <>
      <div className={`${CARD} overflow-hidden`}>
        <div className="px-4 pt-4 pb-3 bg-gradient-to-br from-blue-50 via-white to-amber-50 dark:from-blue-500/10 dark:via-slate-900 dark:to-amber-500/10 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <Waves size={15} className="text-blue-500" /> {t('flow.avulsoTitle')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {formatBRL(tree.value)} — {t('flow.avulsoHint')}
            </p>
          </div>
          <FlowPeriodPicker
            scope={scope}
            onScope={(s) => { setFocusId(null); setScope(s); }}
            years={years}
            monthLabel={`${monthName(month)}/${String(year).slice(2)}`}
          />
        </div>
        <div className="p-4">
          {focus ? (
            <>
              <button type="button" onClick={() => setFocusId(null)} className="flow-fade mb-3 flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                <ArrowLeft size={14} /> {t('flow.allAvulsos')} <span className="text-slate-400 dark:text-slate-500 font-normal">› {focus.label}</span>
              </button>
              <MoneySankey inflows={[]} root={focus} depth={2} animKey={`${animKey}-${focus.id}`} total={focus.value} totalLabel={t('flow.pctOf', { name: focus.label })} />
            </>
          ) : (
            <MoneySankey
              inflows={[]}
              root={shown}
              depth={shown === tree ? 3 : 2}
              animKey={animKey}
              total={tree.value}
              totalLabel={t('flow.pctOfAvulsos')}
              canFocus={shown === tree ? canFocus : undefined}
              onFocus={(n) => setFocusId(n.id)}
              emptyText={t('flow.noAvulso')}
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 mb-5">
        <div className={`${CARD} p-4 !mb-0`}>
          <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('flow.avulsoLayers')}</h3>
          <p className="text-xs text-slate-400 dark:text-slate-500 mb-3">{t('flow.ringHintBack')}</p>
          <SpendingSunburst key={animKey} root={tree} animKey={animKey} />
        </div>
        <div className={`${CARD} p-4 !mb-0`}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('flow.calendar')}</h3>
              <p className="text-xs text-slate-400 dark:text-slate-500">{t('flow.calendarHint')}</p>
            </div>
            <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl p-1">
              {(['month', 'year'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setHeatMode(m)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg ${heatMode === m ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}
                >
                  {m === 'month' ? monthName(month) : year}
                </button>
              ))}
            </div>
          </div>
          <SpendingHeatmap key={`${heatMode}-${year}-${month}`} days={heatDays} mode={heatMode} year={year} month={month} categoryName={catName} />
        </div>
      </div>
    </>
  );
}
