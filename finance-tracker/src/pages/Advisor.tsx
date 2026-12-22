import { useMemo } from 'react';
import { TrendingUp } from 'lucide-react';
import { AiPanel } from '../ai/AiPanel';
import { InsightList } from '../ai/InsightList';
import { useAdvisorInput } from '../hooks/useAdvisorInput';
import { financeFacts, financeInsights, monthForecast, type Forecast } from '../selectors/advisorSelectors';
import { formatBRL } from '../utils/formatters';
import { t } from '../i18n';

const CARD = 'bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm p-4 sm:p-5';
const H2 = 'text-sm font-semibold text-slate-700 dark:text-slate-200';

function ForecastCard({ f }: { f: Forecast }) {
  const cells = [
    { label: t('advisor.forecast.now'), value: f.resto },
    { label: t('advisor.forecast.still'), value: -f.stillToCome },
    { label: t('advisor.forecast.end'), value: f.expected, strong: true },
  ];
  return (
    <section className={CARD}>
      <h2 className={`${H2} flex items-center gap-2`}>
        <TrendingUp size={16} className="text-blue-500 dark:text-blue-400" />
        {t('advisor.forecast.title')}
      </h2>
      <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
        {cells.map((c) => (
          <div key={c.label} className="flex sm:block items-baseline justify-between gap-3">
            <dt className="text-xs text-slate-400 dark:text-slate-500">{c.label}</dt>
            <dd className={`font-bold tabular-nums ${c.strong ? 'text-xl' : 'text-lg'} ${c.strong ? (c.value < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400') : 'text-slate-700 dark:text-slate-200'}`}>
              {formatBRL(c.value)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-slate-400 dark:text-slate-500 mt-3">
        {t('advisor.forecast.basis', { months: f.basedOn, low: formatBRL(f.low), high: formatBRL(f.high) })}
      </p>
    </section>
  );
}

/** Consultor: forecast and findings from the household's own history (free), then the AI on demand. */
export function Advisor() {
  const input = useAdvisorInput();
  const insights = useMemo(() => financeInsights(input), [input]);
  const forecast = useMemo(() => monthForecast(input), [input]);
  const facts = () => financeFacts(input);
  return (
    <div className="max-w-4xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('advisor.title')}</h1>
        <p className="text-slate-400 dark:text-slate-500 text-sm mt-0.5">{t('advisor.subtitle')}</p>
      </header>
      {forecast && <ForecastCard f={forecast} />}
      <section className={CARD}>
        <h2 className={H2}>{t('advisor.findings')}</h2>
        {insights.length > 0
          ? <InsightList items={insights} />
          : <p className="text-sm text-slate-400 dark:text-slate-500 mt-2">{t('advisor.empty')}</p>}
      </section>
      <AiPanel
        title={t('advisor.ai.title')}
        hint={t('advisor.ai.hint')}
        reviews={[{ task: 'finance.review', label: t('advisor.ai.review'), facts }]}
        ask={{ task: 'finance.ask', facts, suggestions: [t('advisor.ai.q1'), t('advisor.ai.q2'), t('advisor.ai.q3')] }}
        sends={t('advisor.ai.sends')}
      />
    </div>
  );
}
