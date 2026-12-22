import { useMemo } from 'react';
import { AiPanel } from '../ai/AiPanel';
import { InsightList } from '../ai/InsightList';
import { MarketMoodCard } from '../components/advisor/MarketMoodCard';
import { useMarketMood } from '../hooks/useMarketMood';
import { usePricedHoldings } from '../hooks/usePricedHoldings';
import { useTransactionStore } from '../store/transactionStore';
import { useAssetStore } from '../store/assetStore';
import { investFacts, investInsights, newsHoldings, type AdvisorInput } from '../selectors/advisorSelectors';
import { incomeEvents, incomeSummary } from '../selectors/passiveIncome';
import { monthlyInvestedByClass, totalPortfolioValue } from '../selectors/portfolioSelectors';
import { newsFacts } from '../utils/newsFacts';
import { getTodayISO } from '../utils/dateUtils';
import { t } from '../i18n';

/** Advisor: market mood and findings about the portfolio (free), then the AI on demand. */
export function AdvisorPage() {
  const transactions = useTransactionStore((s) => s.transactions);
  const assets = useAssetStore((s) => s.assets);
  const { holdings, priced } = usePricedHoldings();
  const mood = useMarketMood();
  const today = getTodayISO();
  const input = useMemo<AdvisorInput>(() => ({
    holdings,
    monthlyInvested: monthlyInvestedByClass(transactions),
    income: incomeSummary(incomeEvents(transactions, assets, () => ''), today),
    mood,
    today,
  }), [holdings, transactions, assets, mood, today]);
  const insights = useMemo(() => investInsights(input), [input]);
  const facts = () => investFacts(input);

  return (
    <div className="max-w-4xl space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">{t('advisor.title')}</h1>
        <p className="text-sm text-slate-400 dark:text-slate-500 mt-0.5">{t('advisor.subtitle')}</p>
      </header>
      <MarketMoodCard mood={mood} />
      <section className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('advisor.findings')}</h2>
        {!priced && holdings.length > 0 && <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">{t('advisor.pricing')}</p>}
        {insights.length > 0
          ? <InsightList items={insights} />
          : <p className="text-sm text-slate-400 dark:text-slate-500 mt-2">{t('advisor.empty')}</p>}
      </section>
      <AiPanel
        title={t('advisor.ai.title')}
        hint={t('advisor.ai.hint')}
        reviews={[
          { task: 'invest.review', label: t('advisor.ai.review'), facts },
          { task: 'invest.news', label: t('advisor.ai.news'), facts: () => newsFacts(newsHoldings(holdings), totalPortfolioValue(holdings)) },
        ]}
        ask={{ task: 'invest.ask', facts, suggestions: [t('advisor.ai.q1'), t('advisor.ai.q2'), t('advisor.ai.q3')] }}
        sends={t('advisor.ai.sends')}
      />
    </div>
  );
}
