import type { ReactNode } from 'react';
import type { StageTiming } from '../../selectors/projectSelectors';
import type { Ym } from '../../types/projects';
import { monthName } from '../../utils/formatters';
import { getCurrentYearMonth, yearRange } from '../../utils/dateUtils';
import { t } from '../../i18n';
import { TIMING, ghostBtn, input, linkBtn, primaryBtn } from './kit';

export function Card({ title, icon, action, children, className = '' }: { title?: ReactNode; icon?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-4 sm:p-5 ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            {icon && <span className="text-slate-400 dark:text-slate-500">{icon}</span>}
            {title}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className={linkBtn}>
      {children}
    </button>
  );
}

export function Stat({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`text-sm sm:text-base font-semibold tabular-nums truncate ${tone || 'text-slate-800 dark:text-slate-100'}`}>{value}</div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{label}</span>
      {children}
    </label>
  );
}

export function FormButtons({ onCancel, disabled }: { onCancel: () => void; disabled?: boolean }) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <button type="button" onClick={onCancel} className={ghostBtn}>{t('common.cancel')}</button>
      <button type="submit" disabled={disabled} className={primaryBtn}>{t('common.save')}</button>
    </div>
  );
}

/** Two selects instead of <input type="month">, which Safari and Firefox on a computer don't have. */
export function YmPicker({ value, onChange, label, optional }: { value?: Ym; onChange: (v?: Ym) => void; label: string; optional?: boolean }) {
  const now = getCurrentYearMonth();
  const current = `${now.year}-${String(now.month).padStart(2, '0')}`;
  const year = value ? Number(value.slice(0, 4)) : now.year;
  const month = value ? value.slice(5) : '';
  const years = yearRange(Math.min(now.year - 5, year), Math.max(now.year + 25, year));
  return (
    <div>
      <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{label}</span>
      <div className="flex gap-2">
        <select aria-label={`${label}: ${t('proj.month')}`} value={month} className={`${input} flex-1 min-w-0`}
          onChange={(e) => onChange(e.target.value ? `${year}-${e.target.value}` : undefined)}>
          {(optional || !value) && <option value="">{t('proj.noMonth')}</option>}
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={String(i + 1).padStart(2, '0')}>{monthName(i + 1)}</option>
          ))}
        </select>
        <select aria-label={`${label}: ${t('proj.year')}`} value={year} className={`${input} w-24`}
          onChange={(e) => onChange(`${e.target.value}-${month || current.slice(5)}`)}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
    </div>
  );
}

export function TimingChip({ timing }: { timing: StageTiming }) {
  return <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${TIMING[timing].chip}`}>{t(TIMING[timing].label)}</span>;
}
