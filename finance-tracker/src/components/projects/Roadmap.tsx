import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Image as ImageIcon, ListChecks } from 'lucide-react';
import {
  checkProgress, moneyByMonth, projectRange, sortedStages, stageProgress, stageTiming, sumMoney, ymFromIndex, ymIndex,
} from '../../selectors/projectSelectors';
import type { Project, ProjectStage, Ym } from '../../types/projects';
import { fileUrl } from '../../utils/projectFiles';
import { formatBRL, monthName } from '../../utils/formatters';
import { t } from '../../i18n';
import { TimingChip } from './ui';
import { TIMING, brl0, rangeLabel, ymLabel } from './kit';

const stagePath = (p: Project, s: ProjectStage) => `/projects/${p.id}/stage/${s.id}`;
const LABEL_W = 'w-44 lg:w-56';

/** Computer: stages as bars over the months, today's line, and the money each month needs. */
export function RoadmapTimeline({ project, now }: { project: Project; now: Ym }) {
  const [wide, setWide] = useState(false);
  const range = projectRange(project);
  const stages = sortedStages(project);
  const { months, undated } = moneyByMonth(project, now);
  const allYms = [...(range ? [range.start, range.end] : []), ...months.keys(), now].sort();
  const from = ymIndex(allYms[0]);
  const count = Math.max(6, ymIndex(allYms[allYms.length - 1]) - from + 1);
  const cols = Array.from({ length: count }, (_, i) => ymFromIndex(from + i));
  const at = (ym: Ym) => ((ymIndex(ym) - from) / count) * 100;
  const max = Math.max(1, ...[...months.values()].map((m) => m.paid + m.toPay));
  const minWidth = count * (wide ? 72 : 20);
  const longNames = wide || count <= 18;
  const years = [...new Set(cols.map((c) => c.slice(0, 4)))];

  const grid = (
    <div className="absolute inset-0 flex pointer-events-none" aria-hidden="true">
      {cols.map((c) => (
        <div key={c} className={`flex-1 border-l ${c.endsWith('-01') ? 'border-slate-300 dark:border-slate-600' : 'border-slate-100 dark:border-slate-800'} ${c === now ? 'bg-blue-50/70 dark:bg-blue-400/10' : ''}`} />
      ))}
    </div>
  );

  return (
    <div>
      <div className="flex justify-end gap-1 mb-2" role="group" aria-label={t('proj.zoom')}>
        {[false, true].map((w) => (
          <button key={String(w)} aria-pressed={wide === w} onClick={() => setWide(w)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium ${wide === w ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
            {w ? t('proj.zoomMonths') : t('proj.zoomFit')}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto scrollbar-thin">
        <div className="flex" style={{ minWidth: minWidth + 224 }}>
          <div className={`${LABEL_W} shrink-0 sticky left-0 z-10 bg-white dark:bg-slate-900 pr-3`}>
            <div className="h-10" />
            {stages.map((s) => (
              <div key={s.id} className="h-11 flex items-center">
                <Link to={stagePath(project, s)} className="min-w-0 text-sm text-slate-700 dark:text-slate-200 hover:underline truncate" title={s.name}>{s.name}</Link>
              </div>
            ))}
            <div className="h-24 flex flex-col justify-end pb-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{t('proj.moneyPerMonth')}</span>
              <span className="tabular-nums">{t('proj.upTo', { amount: brl0(max) })}</span>
            </div>
          </div>
          <div className="relative flex-1">
            {grid}
            <div className="relative h-10 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex h-5">
                {years.map((y) => (
                  <div key={y} style={{ flex: cols.filter((c) => c.startsWith(y)).length }} className="min-w-0 px-1 font-semibold text-slate-700 dark:text-slate-200">{y}</div>
                ))}
              </div>
              <div className="flex h-5">
                {cols.map((c) => (
                  <div key={c} className={`flex-1 min-w-0 text-center overflow-hidden ${c === now ? 'font-bold text-blue-700 dark:text-blue-300' : ''}`}>
                    {longNames ? monthName(Number(c.slice(5))) : monthName(Number(c.slice(5))).charAt(0)}
                  </div>
                ))}
              </div>
            </div>
            {stages.map((s) => {
              const timing = stageTiming(s, now);
              const m = sumMoney(s.costs);
              if (!s.start || !s.end) {
                return <div key={s.id} className="relative h-11 flex items-center pl-2 text-xs italic text-slate-400 dark:text-slate-500">{t('proj.noDates')}</div>;
              }
              const width = ((ymIndex(s.end) - ymIndex(s.start) + 1) / count) * 100;
              const left = at(s.start);
              // Next to the bar, on the side with more room, so a short bar's text is never cut.
              const after = left + width < 65;
              return (
                <div key={s.id} className="relative h-11">
                  <Link to={stagePath(project, s)} title={`${s.name} · ${rangeLabel(s.start, s.end)} · ${t(TIMING[timing].label)}`} aria-label={`${s.name}, ${rangeLabel(s.start, s.end)}, ${t(TIMING[timing].label)}`}
                    className={`absolute top-2 h-7 rounded-lg overflow-hidden ring-1 ring-inset ring-black/10 dark:ring-white/20 hover:brightness-110 ${timing === 'late' ? 'outline outline-2 outline-red-500' : ''}`}
                    style={{ left: `${left}%`, width: `${width}%`, backgroundColor: `${project.color}40` }}>
                    <span className="block h-full" style={{ width: `${stageProgress(s) * 100}%`, backgroundColor: project.color }} />
                  </Link>
                  <span className="absolute top-3.5 px-0.5 rounded bg-white dark:bg-slate-900 text-[11px] whitespace-nowrap text-slate-600 dark:text-slate-300 tabular-nums pointer-events-none"
                    style={after ? { left: `calc(${left + width}% + 6px)` } : { right: `calc(${100 - left}% + 6px)` }}>
                    {m.forecast > 0 && brl0(m.forecast)}
                  </span>
                </div>
              );
            })}
            <div className="relative h-24 flex items-end border-b border-slate-200 dark:border-slate-700">
              {cols.map((c) => {
                const m = months.get(c);
                const total = m ? m.paid + m.toPay : 0;
                return (
                  <div key={c} className="flex-1 h-full flex flex-col justify-end px-px" title={m ? `${ymLabel(c)}\n${t('proj.paid')}: ${formatBRL(m.paid)}\n${t('proj.toPay')}: ${formatBRL(m.toPay)}` : ymLabel(c)}>
                    {m && total > 0 && (
                      <div className="mx-auto w-full max-w-10 rounded-t overflow-hidden flex flex-col" style={{ height: `${Math.max(3, (total / max) * 88)}%` }}>
                        <div className="bg-amber-400 dark:bg-amber-500 bg-stripes" style={{ flex: m.toPay }} />
                        <div className="bg-emerald-500" style={{ flex: m.paid }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="flex items-center gap-1.5"><i className="w-6 h-3 rounded-sm" style={{ background: `linear-gradient(90deg, ${project.color} 50%, ${project.color}40 50%)` }} />{t('proj.barFill')}</span>
        <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-emerald-500" />{t('proj.paid')}</span>
        <span className="flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-amber-400 dark:bg-amber-500 bg-stripes" />{t('proj.toPay')}</span>
        {undated > 0 && <span>{t('proj.undatedMoney', { amount: brl0(undated) })}</span>}
      </div>
    </div>
  );
}

/** Phone: the same stages as a vertical path, grouped by the year they start in. */
export function RoadmapPath({ project, now }: { project: Project; now: Ym }) {
  const stages = sortedStages(project);
  const { months } = moneyByMonth(project, now);
  const yearOf = (s: ProjectStage) => s.start?.slice(0, 4) ?? '';
  const years = [...new Set(stages.map(yearOf))];
  return (
    <div className="space-y-5">
      {years.map((y) => {
        const inYear = [...months.values()].filter((m) => y && m.ym.startsWith(y));
        const total = inYear.reduce((a, m) => a + m.paid + m.toPay, 0);
        return (
          <div key={y || 'none'}>
            <div className="flex items-baseline justify-between mb-2">
              <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">{y || t('proj.noDates')}</h3>
              {total > 0 && <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{t('proj.inYear', { amount: brl0(Math.round(total / 100) * 100) })}</span>}
            </div>
            <ol className="relative">
              {stages.filter((s) => yearOf(s) === y).map((s, i, list) => {
                const timing = stageTiming(s, now);
                const m = sumMoney(s.costs);
                const checks = checkProgress(s);
                const picture = s.files.find((f) => f.mime.startsWith('image/'));
                return (
                  <li key={s.id} className="relative pl-6 pb-3">
                    {i < list.length - 1 && <span className="absolute left-[7px] top-5 bottom-[-12px] w-0.5 bg-slate-200 dark:bg-slate-700" />}
                    <span className={`absolute left-0 top-4 w-4 h-4 rounded-full border-2 ${TIMING[timing].dot}`} />
                    <Link to={stagePath(project, s)} className="flex gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3 active:bg-slate-50 dark:active:bg-slate-800">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 break-words min-w-0">{s.name}</span>
                          <TimingChip timing={timing} />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{rangeLabel(s.start, s.end)}</div>
                        <div className="flex flex-wrap gap-x-3 text-xs text-slate-600 dark:text-slate-300 mt-1.5 tabular-nums">
                          {m.forecast > 0 && <span>{t('proj.paidOf', { paid: brl0(m.paid), total: brl0(m.forecast) })}</span>}
                          {checks.total > 0 && <span className="flex items-center gap-1"><ListChecks size={12} />{checks.done}/{checks.total}</span>}
                          {s.files.length > 0 && <span className="flex items-center gap-1"><ImageIcon size={12} />{s.files.length}</span>}
                        </div>
                      </div>
                      {picture && <img src={fileUrl(picture.id)} alt="" loading="lazy" className="w-14 h-14 rounded-lg object-cover shrink-0" />}
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </div>
  );
}
