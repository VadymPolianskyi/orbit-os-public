import { Wrench, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { daysBetween, type NextRevision } from '../../selectors/vehicleSelectors';
import { fmtDate, fmtKm, fmtSpan } from './format';
import { t } from '../../i18n';

const TONE = {
  ok: { ring: '#10b981', text: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-400/10' },
  soon: { ring: '#f59e0b', text: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-400/10' },
  overdue: { ring: '#e11d48', text: 'text-rose-600 dark:text-rose-400', bg: 'bg-rose-50 dark:bg-rose-400/10' },
};

function Ring({ value, color, label, sub }: { value: number; color: string; label: string; sub: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  return (
    <div className="flex flex-col items-center">
      <div className="relative h-24 w-24">
        <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
          <circle cx={40} cy={40} r={r} fill="none" strokeWidth={7} className="stroke-slate-100 dark:stroke-slate-800" />
          <circle
            cx={40}
            cy={40}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={7}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            style={{ transition: 'stroke-dashoffset 1.2s cubic-bezier(0.22,1,0.36,1)' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold tabular-nums text-slate-800 dark:text-slate-100">{Math.round(value * 100)}%</span>
        </div>
      </div>
      <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</p>
      <p className="text-[11px] text-slate-400 dark:text-slate-500">{sub}</p>
    </div>
  );
}

export function NextRevisionCard({ rev, everyKm, everyMonths, today }: { rev: NextRevision; everyKm: number; everyMonths: number; today: string }) {
  const tone = TONE[rev.status];
  const kmText = rev.kmLeft > 0 ? t('garage.rev.left', { v: fmtKm(rev.kmLeft) }) : t('garage.rev.passed', { v: fmtKm(-rev.kmLeft) });
  const timeText = rev.daysLeft >= 0 ? t('garage.rev.left', { v: fmtSpan(rev.daysLeft) }) : t('garage.rev.dueAgo', { v: fmtSpan(rev.daysLeft) });
  const likelyPastKm = rev.estimatedKm !== null && rev.estimatedKm >= rev.dueKm && rev.kmLeft > 0;
  const staleReading = rev.daysSinceReading > 45;

  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
            <Wrench size={15} /> {t('garage.rev.title')}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
            {t('garage.rev.every', { km: fmtKm(everyKm), months: everyMonths, date: fmtDate(rev.lastDate), lastKm: fmtKm(rev.lastKm) })}
          </p>
        </div>
        <span className={`inline-flex flex-shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone.bg} ${tone.text}`}>
          {rev.status === 'ok' ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
          {rev.status === 'ok' ? t('garage.rev.ok') : rev.status === 'overdue' ? t('garage.rev.overdue') : rev.dueBy < today ? t('garage.rev.probable') : t('garage.rev.soon')}
        </span>
      </div>

      <div className="flex items-center justify-around">
        <Ring value={rev.kmProgress} color={tone.ring} label={`${fmtKm(rev.dueKm)}`} sub={kmText} />
        <Ring value={rev.timeProgress} color={tone.ring} label={fmtDate(rev.dueDate)} sub={timeText} />
      </div>

      <div className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
        {rev.dueBy >= today ? (
          <p>
            <strong className="text-slate-800 dark:text-slate-100">{t('garage.rev.by', { date: fmtDate(rev.dueBy) })}</strong> ({t('garage.rev.in', { span: fmtSpan(daysBetween(today, rev.dueBy)) })}) —{' '}
            {rev.dueByReason === 'km' ? t('garage.rev.byKm') : t('garage.rev.byTime')}.
          </p>
        ) : (
          rev.status !== 'overdue' && (
            <p>
              <strong className="text-slate-800 dark:text-slate-100">{t('garage.rev.probablyNow')}</strong> {t('garage.rev.probablyNowDetail', { km: fmtKm(rev.dueKm), date: fmtDate(rev.dueBy) })}
            </p>
          )
        )}
        {rev.status === 'overdue' && (
          <p className="text-rose-600 dark:text-rose-400">
            <strong>{t('garage.rev.dueTitle')}</strong>
            {' — '}{rev.kmLeft <= 0 ? t('garage.rev.passedKm', { over: fmtKm(-rev.kmLeft), km: fmtKm(rev.dueKm) }) : t('garage.rev.timeEnded', { date: fmtDate(rev.dueDate) })}. {t('garage.rev.book')}
          </p>
        )}
        {likelyPastKm && (
          <p className="text-amber-600 dark:text-amber-400">
            {t('garage.rev.estimateToday', { km: fmtKm(rev.estimatedKm!) })}
          </p>
        )}
        {staleReading && !likelyPastKm && (
          <p className="text-slate-400 dark:text-slate-500">
            {t('garage.rev.stale', { span: fmtSpan(rev.daysSinceReading) })}
          </p>
        )}
      </div>
    </div>
  );
}
