import { useMemo } from 'react';
import { Link, useParams, Navigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Ban, CheckCircle2, Clock3, Plus, Sparkles, ShieldAlert, UserRound } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT } from '../i18n';
import { SYMPTOMS_BY_ID } from '../data/symptoms';
import { sharesIngredientWith, type SymptomMatch } from '../utils/ranking';
import { recommend, type Option } from '../advice/advice';
import { AdviceDetails, TimingChips } from '../components/advice/AdviceDetails';
import { doseLabel, intervalText, timeLabel } from '../utils/doseText';
import { formatExpiry, livePackages } from '../utils/expiry';
import { PersonSwitcher, SectionTitle, Chip, Empty } from '../components/shared/ui';
import { formEmoji } from '../components/shared/uiHelpers';
import { btnSecondary } from '../components/shared/styles';
import { MedicineChips } from '../components/medicine/MedicineChips';
import { useNow } from '../hooks/useNow';

type Variant = 'best' | 'ok' | 'later' | 'avoid' | 'expired';

function Row({ m, symptomId, variant, option, personName, knowsPerson = false }: { m: SymptomMatch; symptomId: string; variant: Variant; option?: Option; personName?: string; knowsPerson?: boolean }) {
  const { t, tl, lang, locale } = useT();
  const data = useCabinet((s) => s.data)!;
  const info = m.medicine.info!;
  const dose = doseLabel(info, m.dose, lang);
  const iv = intervalText(m.dose);
  const expiredBox = variant === 'expired' ? livePackages(data.packages, m.medicine.id, m.medicine)[0] : undefined;
  const sameAs = variant === 'later' && m.dose.blocked === 'interval' ? sharesIngredientWith(m.medicine, data.medicines).find((o) => data.doseLog.some((d) => d.medicineId === o.id && d.personId === data.settings.activePersonId && new Date(d.takenAt).getTime() === m.dose.lastDoseAt?.getTime())) : undefined;
  return (
    <Link
      to={`/remedio/${m.medicine.id}?s=${symptomId}`}
      className={`group flex gap-3.5 p-4 rounded-2xl border transition ${
        variant === 'best'
          ? 'bg-white dark:bg-slate-900 border-teal-300 dark:border-teal-500/50 ring-1 ring-teal-300/60 dark:ring-teal-500/30 shadow-md hover:shadow-lg'
          : variant === 'ok'
          ? 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 shadow-sm hover:shadow-md hover:border-teal-200 hover:dark:border-teal-500/40'
          : 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-100 dark:border-slate-800/70 hover:bg-white hover:dark:bg-slate-900'
      }`}
    >
      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl flex-shrink-0 ${variant === 'ok' || variant === 'best' ? 'bg-teal-50 dark:bg-teal-400/10' : 'bg-slate-100 dark:bg-slate-800 grayscale'}`}>{formEmoji(info.form)}</div>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className={`font-semibold ${variant === 'expired' ? 'text-slate-500 dark:text-slate-400 line-through decoration-slate-300' : 'text-slate-900 dark:text-slate-50'}`}>{m.medicine.name}</span>
          <span className="text-xs text-slate-500 dark:text-slate-400">{info.ingredients.map((i) => `${tl(i.name)} ${i.amount} ${i.unit}`).join(' + ')}</span>
        </div>
        <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300 line-clamp-2">{tl(m.indication.howItHelps)}</p>
        {variant !== 'expired' && dose && (
          <p className="mt-1.5 text-sm font-medium text-teal-700 dark:text-teal-300">
            {dose}
            {iv && <span className="font-normal text-slate-500 dark:text-slate-400"> · {t(iv.key, iv.vars)}</span>}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-1">
          {variant === 'later' && m.dose.blocked === 'interval' && m.dose.nextAllowedAt && (
            <Chip tone="amber" icon={<Clock3 size={11} />}>
              {t('sym.nextAt', { t: timeLabel(m.dose.nextAllowedAt, locale) })}
              {sameAs ? ` · ${t('sym.sameIngredient', { m: sameAs.name })}` : ''}
            </Chip>
          )}
          {variant === 'later' && (m.dose.blocked === 'daily-max' || m.dose.blocked === 'units-max') && <Chip tone="red" icon={<Ban size={11} />}>{t('sym.dailyMax')}</Chip>}
          {variant === 'expired' && expiredBox && <Chip tone="red">{t('sym.expiredOn', { d: formatExpiry(expiredBox.expiresOn) })}</Chip>}
          {variant !== 'expired' && variant !== 'avoid' && <TimingChips timing={option?.timing} />}
          {variant !== 'expired' && <MedicineChips info={info} compact />}
          {variant !== 'expired' && m.pkg && <Chip>{t('chip.expiresIn', { d: formatExpiry(m.pkg.expiresOn) })}</Chip>}
          {!m.hasBoxes && <Chip>{t('sym.noBox')}</Chip>}
          {m.medicine.status !== 'verified' && <Chip tone="amber">{t('chip.unchecked')}</Chip>}
        </div>
        {option && personName && <AdviceDetails option={option} symptomId={symptomId} personName={personName} knowsPerson={knowsPerson} showWhy={variant === 'best'} />}
      </div>
      <ChevronRight size={18} className="self-center text-slate-300 dark:text-slate-600 group-hover:text-teal-500 flex-shrink-0" />
    </Link>
  );
}

export function SymptomPage() {
  const { id = '' } = useParams();
  const { t, tl } = useT();
  const data = useCabinet((s) => s.data)!;
  const now = useNow(30000);
  const symptom = SYMPTOMS_BY_ID[id];
  const personId = data.settings.activePersonId;
  const rec = useMemo(() => (symptom ? recommend(data, id, personId, now) : null), [data, id, now, symptom, personId]);
  if (!symptom || !rec) return <Navigate to="/" replace />;
  const name = data.people.find((p) => p.id === personId)?.name ?? '';
  const total = (rec.best ? 1 : 0) + rec.alternatives.length + rec.notNow.length + rec.notForYou.length + rec.expired.length;
  const row = (o: Option, variant: Variant) => <Row key={o.match.medicine.id} m={o.match} symptomId={id} variant={variant} option={o} personName={name} knowsPerson={rec.knowsPerson} />;

  return (
    <div>
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-teal-600 mb-3">
        <ArrowLeft size={15} /> {t('nav.feel')}
      </Link>
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <span className="text-4xl" aria-hidden>
          {symptom.emoji}
        </span>
        <h1 className="flex-1 min-w-[180px] text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{tl(symptom.label)}</h1>
        <PersonSwitcher />
      </div>

      {total === 0 && (
        <Empty
          icon="🫙"
          title={t('sym.none')}
          body={t('sym.noneHint')}
          action={
            <Link to="/adicionar" className={btnSecondary}>
              <Plus size={15} /> {t('nav.add')}
            </Link>
          }
        />
      )}

      {total > 0 && !rec.knowsPerson && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
          <UserRound size={16} className="text-teal-600 flex-shrink-0" />
          <span className="flex-1 min-w-[200px]">{t('adv.noProfile', { name })}</span>
          <Link to="/ajustes" className="font-medium text-teal-700 dark:text-teal-300 hover:underline">
            {t('adv.fillProfile')}
          </Link>
        </div>
      )}

      {rec.best && (
        <>
          <SectionTitle>
            <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-300">
              <Sparkles size={13} /> {t('adv.bestFor', { name })}
            </span>
          </SectionTitle>
          {row(rec.best, 'best')}
        </>
      )}
      {rec.alternatives.length > 0 && (
        <>
          <SectionTitle>
            <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-300">
              <CheckCircle2 size={13} /> {t('adv.orAlso')}
            </span>
          </SectionTitle>
          <div className="space-y-2.5">{rec.alternatives.map((o) => row(o, 'ok'))}</div>
        </>
      )}
      {rec.dontCombine.length > 0 && (
        <div className="mt-5 rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50/70 dark:bg-red-500/10 p-4">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-red-800 dark:text-red-200">
            <ShieldAlert size={16} /> {t('adv.dontCombine')}
          </div>
          <ul className="mt-2 space-y-1.5 text-sm text-red-800/90 dark:text-red-200/90">
            {rec.dontCombine.map((p) => (
              <li key={`${p.a.match.medicine.id}-${p.b.match.medicine.id}`}>
                <span className="font-medium">
                  {p.a.match.medicine.name} + {p.b.match.medicine.name}
                </span>
                : {tl(p.why)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {rec.notNow.length > 0 && (
        <>
          <SectionTitle>{t('sym.notNow')}</SectionTitle>
          <div className="space-y-2.5">{rec.notNow.map((o) => row(o, 'later'))}</div>
        </>
      )}
      {rec.notForYou.length > 0 && (
        <>
          <SectionTitle>
            <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-300">
              <Ban size={13} /> {t('adv.notForYou', { name })}
            </span>
          </SectionTitle>
          <div className="space-y-2.5">{rec.notForYou.map((o) => row(o, 'avoid'))}</div>
        </>
      )}
      {rec.expired.length > 0 && (
        <>
          <SectionTitle>{t('sym.expired')}</SectionTitle>
          <div className="space-y-2.5">
            {rec.expired.map((m) => (
              <Row key={m.medicine.id} m={m} symptomId={id} variant="expired" />
            ))}
          </div>
        </>
      )}
      <p className="mt-8 text-xs text-center text-slate-400 dark:text-slate-500">
        {t('det.disclaimer')} {t('adv.notAdvice')}
      </p>
    </div>
  );
}
