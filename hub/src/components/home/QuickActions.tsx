import { Receipt, Utensils, ArrowLeftRight, ListChecks, Scale, Pill, CalendarDays, type LucideIcon } from 'lucide-react';
import type { QuickAction, QuickActionId } from '../../utils/quickActions';
import { t } from '../../i18n';

const ICON: Record<QuickActionId, { icon: LucideIcon; tint: string }> = {
  spending: { icon: Receipt, tint: 'bg-blue-50 text-blue-600 dark:bg-blue-400/10 dark:text-blue-300' },
  food: { icon: Utensils, tint: 'bg-orange-50 text-orange-600 dark:bg-orange-400/10 dark:text-orange-300' },
  transaction: { icon: ArrowLeftRight, tint: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300' },
  habits: { icon: ListChecks, tint: 'bg-violet-50 text-violet-600 dark:bg-violet-400/10 dark:text-violet-300' },
  weight: { icon: Scale, tint: 'bg-orange-50 text-orange-600 dark:bg-orange-400/10 dark:text-orange-300' },
  medicine: { icon: Pill, tint: 'bg-teal-50 text-teal-600 dark:bg-teal-400/10 dark:text-teal-300' },
  events: { icon: CalendarDays, tint: 'bg-fuchsia-50 text-fuchsia-600 dark:bg-fuchsia-400/10 dark:text-fuchsia-300' },
};

/** Shortcuts to the things done most often, most used first. */
export function QuickActions({ actions, onRun }: { actions: QuickAction[]; onRun: (a: QuickAction) => void }) {
  return (
    <section aria-label={t('quick.label')}>
      <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] sm:grid sm:grid-cols-4 lg:grid-cols-7 sm:overflow-visible">
        {actions.map((a) => {
          const { icon: Icon, tint } = ICON[a.id];
          return (
            <button
              key={a.id}
              onClick={() => onRun(a)}
              className="group flex-shrink-0 w-36 sm:w-auto flex flex-col items-start gap-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-3.5 text-left shadow-sm hover:shadow-md hover:-translate-y-0.5 dark:hover:border-slate-700 transition-all"
            >
              <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tint}`}>
                <Icon size={18} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100 leading-tight">{t(a.label)}</span>
                <span className="block text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{t(a.hint)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
