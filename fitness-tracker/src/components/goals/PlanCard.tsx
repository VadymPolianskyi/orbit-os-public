import { useState } from 'react';
import { ClipboardList, Trash2 } from 'lucide-react';
import { useGoalStore } from '../../store/goalStore';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { formatDate } from '../../utils/dates';
import { t } from '../../i18n';

/** The diet/training plan (FitnessPlan), usually written by ChatGPT through the MCP connector. */
export function PlanCard() {
  const plan = useGoalStore((s) => s.plan);
  const clearPlan = useGoalStore((s) => s.clearPlan);
  const [confirming, setConfirming] = useState(false);
  if (!plan?.text) return null;

  const chips = [
    plan.calories !== undefined && t('goals.plan.kcal', { n: plan.calories }),
    plan.protein !== undefined && t('goals.plan.protein', { n: plan.protein }),
    plan.carbs !== undefined && t('goals.plan.carbs', { n: plan.carbs }),
    plan.fat !== undefined && t('goals.plan.fat', { n: plan.fat }),
  ].filter((c): c is string => !!c);

  return (
    <section className="rounded-2xl border border-orange-200 dark:border-orange-900/50 bg-orange-50/60 dark:bg-orange-950/20 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList size={18} className="text-orange-500" />
          <div>
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t('goals.plan.title')}</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t('goals.plan.updated', { date: formatDate(plan.updatedAt.slice(0, 10)) })}
              {plan.by === 'chatgpt' ? ` · ${t('goals.plan.byChatgpt')}` : ''}
            </p>
          </div>
        </div>
        <button
          onClick={() => setConfirming(true)}
          aria-label={t('goals.plan.clear')}
          title={t('goals.plan.clear')}
          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-white/60 dark:hover:bg-slate-800 transition-colors"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {chips.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500 mb-1">{t('goals.plan.daily')}</p>
          <div className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <span key={c} className="px-2 py-0.5 rounded-full text-xs font-medium bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-orange-200 dark:border-slate-700">
                {c}
              </span>
            ))}
          </div>
        </div>
      )}

      <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">{plan.text}</p>

      {confirming && (
        <ConfirmDialog
          title={t('goals.plan.clearQ')}
          message={t('goals.plan.clearMsg')}
          onConfirm={() => { clearPlan(); setConfirming(false); }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
