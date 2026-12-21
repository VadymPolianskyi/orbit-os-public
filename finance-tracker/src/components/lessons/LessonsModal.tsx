import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, Trash2, RotateCcw } from 'lucide-react';
import { Modal } from '../shared/Modal';
import { AmountInput } from '../shared/AmountInput';
import { useTemplateStore } from '../../store/templateStore';
import { lessonMonth, withAdjustment, withoutAdjustments, ymStr } from '../../selectors/lessonSelectors';
import { formatBRL, monthNameFull } from '../../utils/formatters';
import { getCurrentYearMonth } from '../../utils/dateUtils';
import type { LessonSchedule, SpendingTemplate } from '../../types';
import { t } from '../../i18n';

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
const dayLabel = (d: number) => new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: 'short' }).replace('.', '');

interface Props {
  template: SpendingTemplate;
  year?: number;
  month?: number;
  onClose: () => void;
}

/**
 * A per-lesson payment (personal trainer): the month's lessons counted from each person's
 * weekdays, a lesson skipped or added this month, and the price per lesson over time.
 * Saving writes the template; its generated lançamentos follow (syncTemplateEntries).
 */
export function LessonsModal({ template, year: y0, month: m0, onClose }: Props) {
  const updateTemplate = useTemplateStore((s) => s.updateTemplate);
  const now = getCurrentYearMonth();
  const [ym, setYm] = useState({ year: y0 ?? now.year, month: m0 ?? now.month });
  const [schedule, setSchedule] = useState<LessonSchedule>(
    template.lessons ?? { rates: [{ from: ymStr(now.year, now.month), rate: 10000 }], people: [] },
  );
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'month' | 'setup'>('month');
  const calc = useMemo(() => lessonMonth(schedule, ym.year, ym.month), [schedule, ym]);
  const dirty = JSON.stringify(schedule) !== JSON.stringify(template.lessons);

  const shift = (d: number) => setYm(({ year, month }) => {
    const i = year * 12 + month - 1 + d;
    return { year: Math.floor(i / 12), month: (i % 12) + 1 };
  });
  const adjust = (personId: string, delta: number) => {
    setSchedule((s) => withAdjustment(s, ym.year, ym.month, personId, delta, notes[personId]?.trim() || undefined));
    setNotes((n) => ({ ...n, [personId]: '' }));
  };
  const save = () => {
    updateTemplate(template.id, { lessons: schedule, monthlyAmounts: undefined });
    onClose();
  };

  const tabBtn = (id: 'month' | 'setup', label: string) => (
    <button type="button" onClick={() => setTab(id)}
      className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${tab === id ? 'bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100 shadow-sm' : 'text-slate-500 dark:text-slate-400'}`}>
      {label}
    </button>
  );

  return (
    <Modal title={t('lessons.title', { name: template.name })} onClose={onClose} size="lg">
      <div className="space-y-4">
        <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          {tabBtn('month', t('lessons.tabMonth'))}
          {tabBtn('setup', t('lessons.tabSetup'))}
        </div>

        {tab === 'month' && (
          <>
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => shift(-1)} aria-label={t('lessons.prev')} className="p-2 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"><ChevronLeft size={16} /></button>
              <div className="text-center">
                <div className="font-semibold text-slate-800 dark:text-slate-100 capitalize">{monthNameFull(ym.month)} {ym.year}</div>
                <div className="text-xs text-slate-400 dark:text-slate-500">{t('lessons.rate', { amount: formatBRL(calc.rate) })}</div>
              </div>
              <button type="button" onClick={() => shift(1)} aria-label={t('lessons.next')} className="p-2 rounded-lg hover:bg-slate-100 hover:dark:bg-slate-800"><ChevronRight size={16} /></button>
            </div>

            {calc.people.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t('lessons.noPeople')}</p>}

            <div className="space-y-3">
              {calc.people.map((p) => {
                const person = schedule.people.find((x) => x.personId === p.personId)!;
                return (
                  <div key={p.personId} className="rounded-xl border border-slate-100 dark:border-slate-800 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium text-slate-800 dark:text-slate-100">{p.name}</div>
                        <div className="text-xs text-slate-400 dark:text-slate-500">
                          {person.weekdays.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(dayLabel).join(' · ')} — {t('lessons.scheduled', { count: p.scheduled })}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => adjust(p.personId, -1)} title={t('lessons.skip')} aria-label={t('lessons.skip')}
                          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-red-50 hover:dark:bg-red-400/10 text-red-600 dark:text-red-400"><Minus size={14} /></button>
                        <div className="w-14 text-center">
                          <div className="text-lg font-bold tabular-nums text-slate-800 dark:text-slate-100">{p.lessons}</div>
                          {p.delta !== 0 && <div className={`text-[10px] font-medium ${p.delta < 0 ? 'text-red-500' : 'text-emerald-600'}`}>{p.delta > 0 ? '+' : ''}{p.delta}</div>}
                        </div>
                        <button type="button" onClick={() => adjust(p.personId, 1)} title={t('lessons.extra')} aria-label={t('lessons.extra')}
                          className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center hover:bg-emerald-50 hover:dark:bg-emerald-400/10 text-emerald-600 dark:text-emerald-400"><Plus size={14} /></button>
                        <div className="w-24 text-right font-semibold tabular-nums text-slate-700 dark:text-slate-200">{formatBRL(p.amount)}</div>
                      </div>
                    </div>
                    <input
                      value={notes[p.personId] ?? ''}
                      onChange={(e) => setNotes((n) => ({ ...n, [p.personId]: e.target.value }))}
                      placeholder={t('lessons.notePh')}
                      className="mt-2 w-full border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                    />
                    {p.notes.length > 0 && <div className="mt-1 text-xs italic text-slate-500 dark:text-slate-400">{p.notes.join(' · ')}</div>}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-xl bg-blue-50 dark:bg-blue-400/10 px-4 py-3">
              <div className="text-sm text-blue-800 dark:text-blue-300">
                {t('lessons.total', { count: calc.lessons, rate: formatBRL(calc.rate) })}
              </div>
              <div className="text-xl font-bold tabular-nums text-blue-700 dark:text-blue-300">{formatBRL(calc.total)}</div>
            </div>
            {schedule.adjustments?.[ymStr(ym.year, ym.month)] && (
              <button type="button" onClick={() => setSchedule((s) => withoutAdjustments(s, ym.year, ym.month))}
                className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700">
                <RotateCcw size={12} /> {t('lessons.resetMonth')}
              </button>
            )}
          </>
        )}

        {tab === 'setup' && (
          <>
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-2">{t('lessons.people')}</h3>
              <div className="space-y-2">
                {schedule.people.map((p, i) => (
                  <div key={p.personId} className="flex items-center gap-2 flex-wrap">
                    <input value={p.name} onChange={(e) => setSchedule((s) => ({ ...s, people: s.people.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))}
                      className="w-28 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100" />
                    {WEEKDAYS.map((d) => {
                      const on = p.weekdays.includes(d);
                      return (
                        <button key={d} type="button" aria-pressed={on}
                          onClick={() => setSchedule((s) => ({ ...s, people: s.people.map((x, j) => (j === i ? { ...x, weekdays: on ? x.weekdays.filter((w) => w !== d) : [...x.weekdays, d] } : x)) }))}
                          className={`w-11 rounded-lg py-1 text-xs font-medium capitalize ${on ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
                          {dayLabel(d)}
                        </button>
                      );
                    })}
                    <button type="button" onClick={() => setSchedule((s) => ({ ...s, people: s.people.filter((_, j) => j !== i) }))}
                      aria-label={t('lessons.remove')} className="p-1.5 text-slate-400 hover:text-red-600"><Trash2 size={13} /></button>
                  </div>
                ))}
                <button type="button"
                  onClick={() => setSchedule((s) => ({ ...s, people: [...s.people, { personId: `p-${Date.now()}`, name: t('lessons.newPerson'), weekdays: [] }] }))}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400">+ {t('lessons.addPerson')}</button>
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">{t('lessons.rates')}</h3>
              <p className="text-xs text-slate-400 dark:text-slate-500 mb-2">{t('lessons.ratesHint')}</p>
              <div className="space-y-2">
                {schedule.rates.map((r, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400 w-10">{t('lessons.from')}</span>
                    <input type="month" value={r.from}
                      onChange={(e) => setSchedule((s) => ({ ...s, rates: s.rates.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)) }))}
                      className="border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-sm bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100" />
                    <AmountInput value={r.rate} onChange={(v) => setSchedule((s) => ({ ...s, rates: s.rates.map((x, j) => (j === i ? { ...x, rate: v } : x)) }))} className="w-32" />
                    <span className="text-xs text-slate-400">{t('lessons.perLesson')}</span>
                    {schedule.rates.length > 1 && (
                      <button type="button" onClick={() => setSchedule((s) => ({ ...s, rates: s.rates.filter((_, j) => j !== i) }))}
                        aria-label={t('lessons.remove')} className="p-1.5 text-slate-400 hover:text-red-600"><Trash2 size={13} /></button>
                    )}
                  </div>
                ))}
                <button type="button"
                  onClick={() => setSchedule((s) => ({ ...s, rates: [...s.rates, { from: ymStr(now.year + 1, 1), rate: s.rates[s.rates.length - 1]?.rate ?? 0 }] }))}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400">+ {t('lessons.addRate')}</button>
              </div>
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:dark:bg-slate-800">{t('lessons.cancel')}</button>
          <button type="button" onClick={save} disabled={!dirty && !!template.lessons}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">{t('lessons.save')}</button>
        </div>
      </div>
    </Modal>
  );
}
