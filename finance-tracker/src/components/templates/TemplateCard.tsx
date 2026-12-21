import { useState, type ReactNode } from 'react';
import { Pencil, Trash2, Repeat, Dumbbell, CalendarCheck } from 'lucide-react';
import { isOneTimeTemplate, templateMonthAmount } from '../../selectors/recurringDebtSelectors';
import { isLessonTemplate, lessonMonth } from '../../selectors/lessonSelectors';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import { LessonsModal } from '../lessons/LessonsModal';
import { useTemplateStore } from '../../store/templateStore';
import { formatBRL, formatCurrency, monthName } from '../../utils/formatters';
import type { SpendingTemplate } from '../../types';
import { t } from '../../i18n';

interface Props {
  template: SpendingTemplate;
  year: number;
  onEdit: (t: SpendingTemplate) => void;
  onDelete: (t: SpendingTemplate) => void;
  /** Extra line under the schedule — the Dívidas page shows paid-so-far here. */
  footer?: ReactNode;
}

/** One recurring template, as listed on Pagamentos → Recorrentes and on Dívidas. */
export function TemplateCard({ template: tpl, year, onEdit, onDelete, footer }: Props) {
  const removeSkippedMonth = useTemplateStore((s) => s.removeSkippedMonth);
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const lessons = isLessonTemplate(tpl) ? tpl.lessons! : undefined;
  const now = getCurrentYearMonth();
  const lessonNow = lessons ? lessonMonth(lessons, year === now.year ? now.year : year, year === now.year ? now.month : 1) : undefined;
  const oneTime = isOneTimeTemplate(tpl);

  const appliesThisYear = tpl.recurringYears.length === 0 || tpl.recurringYears.includes(year);
  const monthsLabel = tpl.recurringMonths.length === 0
    ? t('btpl.allMonths')
    : tpl.recurringMonths.map((m) => monthName(m)).join(', ');
  const yearsLabel = tpl.recurringYears.length === 0
    ? null
    : t('btpl.onlyYears', { years: tpl.recurringYears.join(', ') });
  const activeMonthNums = tpl.recurringMonths.length === 0
    ? Array.from({ length: 12 }, (_, i) => i + 1)
    : tpl.recurringMonths;
  const activeMonths = activeMonthNums.length;
  const skippedThisYear = tpl.skippedMonths?.[year] ?? [];
  const billedMonthNums = activeMonthNums.filter((m) => !skippedThisYear.includes(m));
  const yearOverrides = tpl.monthlyAmounts?.[year];
  const yearlyCost = appliesThisYear
    ? billedMonthNums.reduce((s, m) => s + templateMonthAmount(tpl, year, m), 0)
    : 0;
  const isEarlyDue = tpl.dueDayOfMonth !== undefined && tpl.dueDayOfMonth <= 5;
  const isVariable = !lessons && yearOverrides && Object.keys(yearOverrides).length > 0;
  const varValues = isVariable ? activeMonthNums.map((m) => templateMonthAmount(tpl, year, m)) : null;
  const varMin = varValues ? Math.min(...varValues) : null;
  const varMax = varValues ? Math.max(...varValues) : null;

  return (
    <div className={`bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center gap-3 group ${!appliesThisYear ? 'opacity-50' : ''}`}>
      <div className="w-7 h-7 bg-slate-50 dark:bg-slate-800/50 rounded-lg flex items-center justify-center flex-shrink-0">
        {lessons ? <Dumbbell size={13} className="text-blue-500" /> : oneTime ? <CalendarCheck size={13} className="text-amber-500" /> : <Repeat size={13} className="text-slate-400 dark:text-slate-500" />}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-slate-800 dark:text-slate-100 text-sm">{tpl.name}</span>
          {tpl.dueDayOfMonth && (
            <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${isEarlyDue ? 'bg-amber-100 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
              {t('btpl.day', { day: tpl.dueDayOfMonth })}
            </span>
          )}
          {!appliesThisYear && (
            <span className="text-xs px-1.5 py-0.5 rounded-full font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
              {t('btpl.notIn', { year })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-xs text-slate-400 dark:text-slate-500">{monthsLabel}</span>
          {yearsLabel && (
            <>
              <span className="text-xs text-slate-300 dark:text-slate-600">·</span>
              <span className="text-xs text-slate-400 dark:text-slate-500">{yearsLabel}</span>
            </>
          )}
          {appliesThisYear && (
            <>
              <span className="text-xs text-slate-300 dark:text-slate-600">·</span>
              <span className="text-xs text-slate-400 dark:text-slate-500">
                {oneTime ? `${billedMonthNums.length}×` : `${activeMonths}×`} = <span className="text-slate-600 dark:text-slate-300 font-medium">{t('btpl.perYear', { amount: formatBRL(yearlyCost) })}</span>
              </span>
            </>
          )}
        </div>
        {skippedThisYear.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap mt-1">
            <span className="text-xs text-amber-600 dark:text-amber-400">{t('btpl.skippedIn', { year })}</span>
            {skippedThisYear.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => removeSkippedMonth(tpl.id, year, m)}
                title={t('btpl.restoreMonth')}
                className="text-xs px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-400/10 text-amber-700 dark:text-amber-400 border border-amber-200 hover:bg-amber-100 hover:dark:bg-amber-400/10 transition-colors"
              >
                {monthName(m)} ×
              </button>
            ))}
          </div>
        )}
        {tpl.comment && <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 italic">{tpl.comment}</div>}
        {footer}
      </div>
      <div className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex-shrink-0 text-right">
        {tpl.currency && tpl.nativePlannedAmount !== undefined && appliesThisYear && (
          <div className="text-sm text-slate-700 dark:text-slate-200">{formatCurrency(tpl.nativePlannedAmount, tpl.currency)}<span className="text-xs font-normal text-slate-400 dark:text-slate-500">{t('btpl.perMonthSuffix')}</span></div>
        )}
        {!appliesThisYear ? (
          <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
        ) : lessonNow ? (
          <>
            {formatBRL(lessonNow.total)}
            <div className="text-xs text-slate-400 dark:text-slate-500 font-normal">{t('lessons.cardLine', { count: lessonNow.lessons, rate: formatBRL(lessonNow.rate) })}</div>
          </>
        ) : isVariable && varMin !== varMax ? (
          <>
            <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">{t('btpl.variable')}</span>
            <div className="text-xs text-slate-400 dark:text-slate-500 font-normal">{formatBRL(varMin!)} – {formatBRL(varMax!)}</div>
          </>
        ) : (
          <>
            {formatBRL(tpl.plannedAmount)}
            <div className="text-xs text-slate-400 dark:text-slate-500 font-normal">{t('btpl.perMonthSuffix')}</div>
          </>
        )}
      </div>
      {lessons && (
        <button
          type="button"
          onClick={() => setLessonsOpen(true)}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-400/10 text-blue-700 dark:text-blue-300 hover:bg-blue-100 hover:dark:bg-blue-400/20 flex-shrink-0"
        >
          <Dumbbell size={13} /> {t('lessons.open')}
        </button>
      )}
      {lessonsOpen && <LessonsModal template={tpl} onClose={() => setLessonsOpen(false)} />}
      <div className="flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <button
          onClick={() => onEdit(tpl)}
          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-blue-600 hover:dark:text-blue-400 hover:bg-blue-50 hover:dark:bg-blue-400/10 rounded-lg transition-colors"
        >
          <Pencil size={13} />
        </button>
        <button
          onClick={() => onDelete(tpl)}
          title={t('btpl.delete')}
          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-600 hover:dark:text-red-400 hover:bg-red-50 hover:dark:bg-red-400/10 rounded-lg transition-colors"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  );
}
