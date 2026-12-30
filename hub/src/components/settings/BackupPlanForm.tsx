import { useState, type ReactNode } from 'react';
import { CalendarClock } from 'lucide-react';
import { copiesKept, lastBackup, size, type BackupMode, type BackupPlan, type BackupStatus } from '../../utils/backup';
import { t } from '../../i18n';
import { Card } from '../home/Card';
import { inOrder, partName, weekdayName } from './backupText';
import { FIELD, LABEL, MUTED, PRIMARY, TEXT } from './styles';

const MODES: BackupMode[] = ['hours', 'daily', 'weekly', 'off'];
const HOURS = [1, 2, 3, 4, 6, 8, 12];
const DAYS = [7, 14, 30, 60, 90, 180, 365, 0];
const AT_LEAST = [1, 3, 5, 10, 20];
const MONTHS = [0, 3, 6, 12, 24, 60];

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {children}
    </div>
  );
}

/** A number dropdown that also shows a value set elsewhere that isn't on the list. */
function Pick({ id, value, options, text, onChange }: { id: string; value: number; options: number[]; text: (n: number) => string; onChange: (n: number) => void }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))} className={FIELD}>
      {(options.includes(value) ? options : [value, ...options]).map((n) => (
        <option key={n} value={n}>
          {text(n)}
        </option>
      ))}
    </select>
  );
}

interface Props {
  status: BackupStatus;
  disabled: boolean;
  onSave: (plan: BackupPlan) => Promise<boolean>;
}

/** How often, how long copies are kept, and what goes in. Re-mounted when the saved plan changes. */
export function BackupPlanForm({ status, disabled, onSave }: Props) {
  const saved = status.settings;
  const [plan, setPlan] = useState(saved);
  const set = (patch: Partial<BackupPlan>) => setPlan((p) => ({ ...p, ...patch }));
  const changed = JSON.stringify(plan) !== JSON.stringify(saved);

  const copies = copiesKept(plan);
  const included = status.parts.filter((p) => !(p.optional && plan.exclude.includes(p.id)));
  // The last copy's real size when it held the same things, otherwise what the files weigh now.
  const sameContent = JSON.stringify([...plan.exclude].sort()) === JSON.stringify([...saved.exclude].sort());
  const each = (sameContent && lastBackup(status, true)?.bytes) || included.reduce((n, p) => n + p.bytes, 0);

  return (
    <Card title={t('plan.title')} icon={<CalendarClock size={18} />}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          // The chosen time is this person's: say which time zone they are in.
          void onSave({ ...plan, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || plan.timeZone });
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field id="plan-mode" label={t('plan.when')}>
            <select id="plan-mode" value={plan.mode} onChange={(e) => set({ mode: e.target.value as BackupMode })} className={FIELD}>
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {t(`plan.mode.${m}`)}
                </option>
              ))}
            </select>
          </Field>
          {plan.mode === 'hours' && (
            <Field id="plan-hours" label={t('plan.every')}>
              <Pick id="plan-hours" value={plan.everyHours} options={HOURS} text={(n) => t('plan.hours', { count: n })} onChange={(everyHours) => set({ everyHours })} />
            </Field>
          )}
          {plan.mode === 'weekly' && (
            <Field id="plan-day" label={t('plan.day')}>
              <Pick id="plan-day" value={plan.weekday} options={[1, 2, 3, 4, 5, 6, 0]} text={weekdayName} onChange={(weekday) => set({ weekday })} />
            </Field>
          )}
          {(plan.mode === 'daily' || plan.mode === 'weekly') && (
            <Field id="plan-time" label={t('plan.time')}>
              <input id="plan-time" type="time" required value={plan.at} onChange={(e) => set({ at: e.target.value })} className={FIELD} />
            </Field>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field id="plan-keep" label={t('plan.keepDays')}>
            <Pick id="plan-keep" value={plan.keepDays} options={DAYS} text={(n) => (n === 0 ? t('plan.forever') : n === 365 ? t('plan.year') : t('plan.days', { count: n }))} onChange={(keepDays) => set({ keepDays })} />
          </Field>
          {plan.keepDays > 0 && (
            <>
              <Field id="plan-least" label={t('plan.keepAtLeast')}>
                <Pick id="plan-least" value={plan.keepAtLeast} options={AT_LEAST} text={(n) => t('plan.copies', { count: n })} onChange={(keepAtLeast) => set({ keepAtLeast })} />
              </Field>
              <Field id="plan-monthly" label={t('plan.keepMonthly')}>
                <Pick id="plan-monthly" value={plan.keepMonthly} options={MONTHS} text={(n) => (n === 0 ? t('plan.none') : t('plan.months', { count: n }))} onChange={(keepMonthly) => set({ keepMonthly })} />
              </Field>
            </>
          )}
        </div>
        <p className={MUTED}>
          {copies === null ? t('plan.estimateForever', { size: size(each) }) : `${t('plan.estimate', { count: copies, size: size(copies * each) })} ${t('plan.removed')}`}
        </p>

        <fieldset>
          <legend className={LABEL}>{t('plan.include')}</legend>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {inOrder(status.parts).map((p) => (
              <li key={p.id}>
                <label className="flex items-center gap-3 min-h-11 py-1.5">
                  <input
                    type="checkbox"
                    disabled={!p.optional}
                    checked={!p.optional || !plan.exclude.includes(p.id)}
                    onChange={(e) => set({ exclude: e.target.checked ? plan.exclude.filter((x) => x !== p.id) : [...plan.exclude, p.id] })}
                    className="h-4 w-4 accent-indigo-600 disabled:opacity-50"
                  />
                  <span className={`${TEXT} flex-1 min-w-0`}>{partName(p.id)}</span>
                  <span className={`${MUTED} flex-shrink-0 tabular-nums`}>{[p.bytes ? size(p.bytes) : t('plan.empty'), p.optional ? '' : t('plan.always')].filter(Boolean).join(' · ')}</span>
                </label>
              </li>
            ))}
          </ul>
          <p className={`${MUTED} mt-2`}>{t('plan.notIncluded')}</p>
        </fieldset>
        <button type="submit" disabled={disabled || !changed} className={PRIMARY}>
          {t(changed ? 'common.save' : 'plan.saved')}
        </button>
      </form>
    </Card>
  );
}
