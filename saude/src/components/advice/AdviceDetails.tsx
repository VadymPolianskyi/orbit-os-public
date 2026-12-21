import { AlertTriangle, Ban, CheckCircle2, Clock3, Moon, Sun, Sunrise, Utensils, UtensilsCrossed } from 'lucide-react';
import { useT } from '../../i18n';
import { Chip } from '../shared/ui';
import { timeLabel } from '../../utils/doseText';
import { SYMPTOMS_BY_ID } from '../../data/symptoms';
import { Link } from 'react-router-dom';
import type { Conflict, Fit, Interaction, Option, Reason, Timing } from '../../advice/advice';
import type { Medicine } from '../../types';

const LEVEL_STYLE = {
  avoid: 'text-red-700 dark:text-red-300',
  caution: 'text-amber-700 dark:text-amber-300',
  space: 'text-sky-700 dark:text-sky-300',
} as const;

/** "Com comida · De manhã · Pode dar sono" */
export function TimingChips({ timing }: { timing?: Timing }) {
  const { t } = useT();
  if (!timing) return null;
  return (
    <>
      {timing.food === 'with' && <Chip tone="teal" icon={<Utensils size={11} />}>{t(timing.foodForStomach ? 'adv.withFoodStomach' : 'adv.withFood')}</Chip>}
      {timing.food === 'without' && <Chip tone="teal" icon={<UtensilsCrossed size={11} />}>{t('adv.withoutFood')}</Chip>}
      {timing.timeOfDay === 'morning' && <Chip tone="teal" icon={<Sunrise size={11} />}>{t('adv.morning')}</Chip>}
      {timing.timeOfDay === 'evening' && <Chip tone="teal" icon={<Sun size={11} />}>{t('adv.evening')}</Chip>}
      {timing.timeOfDay === 'bedtime' && <Chip tone="teal" icon={<Moon size={11} />}>{t('adv.bedtime')}</Chip>}
      {timing.drowsy && <Chip tone="amber">{t('adv.drowsy')}</Chip>}
    </>
  );
}

export function ReasonLine({ r }: { r: Reason }) {
  const { t, tl } = useT();
  const Icon = r.level === 'avoid' ? Ban : AlertTriangle;
  return (
    <li className={`flex gap-1.5 ${LEVEL_STYLE[r.level]}`}>
      <Icon size={13} className="mt-0.5 flex-shrink-0" />
      <span>
        {tl(r.text)} <span className="text-[11px] uppercase tracking-wide opacity-70">· {t(`adv.src.${r.source}`)}</span>
      </span>
    </li>
  );
}

export function ConflictLine({ c, personName }: { c: Conflict; personName: string }) {
  const { t, tl, locale } = useT();
  const Icon = c.level === 'avoid' ? Ban : c.level === 'space' ? Clock3 : AlertTriangle;
  const what =
    c.source === 'recent' && c.takenAt
      ? `${t('adv.tookAt', { name: personName, m: c.with.name, t: timeLabel(c.takenAt, locale) })}${c.until ? ` (${t('adv.until', { t: timeLabel(c.until, locale) })})` : ''}`
      : t('adv.takesDaily', { name: personName, m: c.with.name });
  return (
    <li className={`flex gap-1.5 ${LEVEL_STYLE[c.level]}`}>
      <Icon size={13} className="mt-0.5 flex-shrink-0" />
      <span>
        <span className="font-medium">{what}:</span> {c.level === 'space' && c.spaceHours ? `${t('adv.spaceFrom', { h: c.spaceHours, m: c.with.name })}. ` : ''}
        {tl(c.why)}
      </span>
    </li>
  );
}

/** Why a medicine is (or isn't) a good choice for this person right now. */
export function AdviceDetails({ option, symptomId, personName, knowsPerson, showWhy }: { option: Option; symptomId: string; personName: string; knowsPerson: boolean; showWhy?: boolean }) {
  const { t, tl } = useT();
  const symptom = SYMPTOMS_BY_ID[symptomId];
  const s = symptom ? tl(symptom.label).toLowerCase() : '';
  const problems = option.fit.reasons.length > 0 || option.conflicts.length > 0;
  const good: string[] = [];
  if (showWhy) {
    good.push(t(option.match.indication.role === 'primary' ? 'adv.primaryFor' : 'adv.helpsWith', { s }));
    if (option.symptomDose) good.push(t('adv.symptomDose', { s }));
    if (knowsPerson && option.fit.level === 'ok') good.push(t('adv.fitsProfile', { name: personName }));
    if (knowsPerson && option.conflicts.length === 0) good.push(t('adv.noClash', { name: personName }));
  }
  if (!problems && good.length === 0) return null;
  return (
    <ul className="mt-2 space-y-1 text-xs leading-snug">
      {good.map((g) => (
        <li key={g} className="flex gap-1.5 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 size={13} className="mt-0.5 flex-shrink-0" /> {g}
        </li>
      ))}
      {option.fit.reasons.map((r, i) => (
        <ReasonLine key={`r${i}`} r={r} />
      ))}
      {option.conflicts.map((c, i) => (
        <ConflictLine key={`c${i}`} c={c} personName={personName} />
      ))}
    </ul>
  );
}

/** A person's fit and clashes for one medicine, as on its page. */
export function FitAndConflicts({ fit, conflicts, personName }: { fit: Fit; conflicts: Conflict[]; personName: string }) {
  if (fit.reasons.length === 0 && conflicts.length === 0) return null;
  return (
    <ul className="mt-3 space-y-1.5 text-sm leading-snug">
      {fit.reasons.map((r, i) => (
        <ReasonLine key={`r${i}`} r={r} />
      ))}
      {conflicts.map((c, i) => (
        <ConflictLine key={`c${i}`} c={c} personName={personName} />
      ))}
    </ul>
  );
}

/** This medicine against everything else in the cabinet. */
export function CabinetInteractions({ list }: { list: { other: Medicine; interactions: Interaction[] }[] }) {
  const { t, tl } = useT();
  if (list.length === 0) return <p className="text-sm text-slate-500 dark:text-slate-400">{t('adv.noInteractions')}</p>;
  return (
    <ul className="space-y-2.5 text-sm">
      {list.map(({ other, interactions }) => (
        <li key={other.id}>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/remedio/${other.id}`} className="font-semibold text-slate-800 dark:text-slate-100 hover:underline">
              {other.name}
            </Link>
            <Chip tone={interactions.some((i) => i.level === 'avoid') ? 'red' : interactions.some((i) => i.level === 'caution') ? 'amber' : 'teal'}>
              {t(`adv.level.${interactions.some((i) => i.level === 'avoid') ? 'avoid' : interactions.some((i) => i.level === 'caution') ? 'caution' : 'space'}`)}
            </Chip>
          </div>
          {interactions.map((i) => (
            <p key={i.key} className="mt-0.5 text-slate-600 dark:text-slate-300">
              {tl(i.why)}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
