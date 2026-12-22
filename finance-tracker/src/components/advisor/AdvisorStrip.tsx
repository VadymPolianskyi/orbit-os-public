import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Lightbulb } from 'lucide-react';
import { InsightList } from '../../ai/InsightList';
import { useAdvisorInput } from '../../hooks/useAdvisorInput';
import { financeInsights } from '../../selectors/advisorSelectors';
import { t } from '../../i18n';

/** Dashboard: the two findings that matter most, with the way to the rest. */
export function AdvisorStrip() {
  const input = useAdvisorInput();
  const insights = useMemo(() => financeInsights(input), [input]);
  const top = insights.filter((i) => i.kind === 'warning' || i.kind === 'tip').slice(0, 2);
  if (top.length === 0) return null;
  return (
    <section className="mt-5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm px-4 sm:px-5 pt-4 pb-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <Lightbulb size={15} className="text-amber-500 dark:text-amber-400" />
          {t('advisor.title')}
        </h3>
        <Link to="/advisor" className="text-xs text-violet-600 dark:text-violet-400 hover:underline">{t('advisor.seeAll', { n: insights.length })}</Link>
      </div>
      <InsightList items={top} />
    </section>
  );
}
