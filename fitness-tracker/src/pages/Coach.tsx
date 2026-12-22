import { AiPanel } from '../ai/AiPanel';
import { InsightList } from '../ai/InsightList';
import { PortionList } from '../components/coach/PortionList';
import { useCoach } from '../hooks/useCoach';
import { useReadOnly } from '../sync/useSyncStatus';
import { coachFacts } from '../utils/plateAdvice';
import { t } from '../i18n';

const CARD = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-4 sm:p-5';
const H2 = 'text-sm font-semibold text-slate-700 dark:text-slate-200';

/** Coach: portions and findings from the log (free), then the AI on demand. */
export function Coach() {
  const { input, advice, insights } = useCoach();
  // The other person's data is view only, and never sent anywhere from here.
  const readOnly = useReadOnly();
  const facts = () => coachFacts(input);
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('coach.title')}</h1>
        <p className="text-sm text-slate-400 dark:text-slate-500 mt-0.5">{t('coach.subtitle')}</p>
      </header>
      <section className={CARD}>
        <h2 className={H2}>{t('coach.portions')}</h2>
        {advice ? (
          <>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{t('coach.portionsHint', { days: advice.days })}</p>
            <PortionList portions={advice.portions} />
          </>
        ) : (
          <p className="text-sm text-slate-400 dark:text-slate-500 mt-2">{t('coach.needDays')}</p>
        )}
      </section>
      {insights.length > 0 && (
        <section className={CARD}>
          <h2 className={H2}>{t('coach.findings')}</h2>
          <InsightList items={insights} />
        </section>
      )}
      {!readOnly && (
        <AiPanel
          title={t('coach.ai.title')}
          hint={t('coach.ai.hint')}
          reviews={[{ task: 'fitness.review', label: t('coach.ai.review'), facts }]}
          ask={{ task: 'fitness.ask', facts, suggestions: [t('coach.ai.q1'), t('coach.ai.q2'), t('coach.ai.q3')] }}
          sends={t('coach.ai.sends')}
        />
      )}
    </div>
  );
}
