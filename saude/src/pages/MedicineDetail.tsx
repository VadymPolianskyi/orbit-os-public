import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Check, Clock3, AlertTriangle, ShieldAlert, Info, Archive, Trash2, ExternalLink, History, Scale, CheckCircle2, ClipboardCheck } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT } from '../i18n';
import { SYMPTOMS_BY_ID } from '../data/symptoms';
import { resolveDose, profileDrift } from '../utils/dosing';
import { doseLabel, intervalText, timeLabel, durationLabel } from '../utils/doseText';
import { bestPackage } from '../utils/expiry';
import { sharesIngredientWith } from '../utils/ranking';
import { formatDay, toDay } from '../utils/dates';
import { toast, toastError } from '../store/toastStore';
import { PersonSwitcher, SectionTitle, Chip, Avatar } from '../components/shared/ui';
import { formEmoji } from '../components/shared/uiHelpers';
import { card, btnPrimary, btnSecondary, btnGhost } from '../components/shared/styles';
import { Confirm } from '../components/shared/Sheet';
import { blockingReasons, cabinetInteractions, conflictsFor, personFit, timingFor } from '../advice/advice';
import { CabinetInteractions, ConflictLine, FitAndConflicts, ReasonLine, TimingChips } from '../components/advice/AdviceDetails';
import { MedicineChips } from '../components/medicine/MedicineChips';
import { AiBanner, AiChip, ClassifyButton } from '../components/medicine/AiStatus';
import { Boxes } from '../components/medicine/Boxes';
import { photoUrl } from '../api/client';
import { useNow } from '../hooks/useNow';
import type { Medicine, WarningKind } from '../types';

const WARNING_ICON: Partial<Record<WarningKind, string>> = { alcohol: '🍷', driving: '🚗', drowsiness: '😴', pregnancy: '🤰', breastfeeding: '🍼', stomach: '🫃', liver: '🫀', kidney: '🫘', children: '🧒' };

function DoseCard({ med, symptomId }: { med: Medicine; symptomId?: string }) {
  const { t, tl, lang, locale } = useT();
  const data = useCabinet((s) => s.data)!;
  const mutate = useCabinet((s) => s.mutate);
  const now = useNow(30000);
  const person = data.people.find((p) => p.id === data.settings.activePersonId);
  const dose = useMemo(() => resolveDose(med, symptomId, person, data.doseLog, data.medicines, now), [med, symptomId, person, data.doseLog, data.medicines, now]);
  const info = med.info!;
  const personal = person ? info.forPerson[person.id] : undefined;
  const drift = profileDrift(med, person, now);
  const pkg = bestPackage(data.packages, med, toDay(now));
  const label = doseLabel(info, dose, lang);
  const iv = intervalText(dose);
  const [saving, setSaving] = useState(false);
  const [askTake, setAskTake] = useState(false);
  const fit = useMemo(() => personFit(med, person, data.documents), [med, person, data.documents]);
  const conflicts = useMemo(() => (person ? conflictsFor(med, person.id, data, now) : []), [med, person, data, now]);
  const blocking = blockingReasons(fit, conflicts);
  const mustAsk = blocking.fit.length + blocking.conflicts.length > 0;

  const take = async (confirmed = false) => {
    if (!person) return;
    if (mustAsk && !confirmed) {
      setAskTake(true);
      return;
    }
    setSaving(true);
    try {
      const entry = await mutate<{ id: string }>('POST', '/doses', { personId: person.id, medicineId: med.id, units: dose.units ?? dose.rule?.fixedUnits ?? 1, symptomId, packageId: pkg?.id });
      toast(t('det.logged'), { action: { label: t('det.undo'), run: () => void mutate('DELETE', `/doses/${entry.id}`).catch(toastError) } });
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`${card} p-5 relative overflow-hidden`}>
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-teal-400 to-cyan-400" aria-hidden />
      <div className="flex items-center gap-2 mb-3">
        {person && <Avatar person={person} size={24} />}
        <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{person ? t('det.doseOf', { p: person.name }) : t('det.yourDose')}</span>
      </div>
      {label ? (
        <div className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{label}</div>
      ) : dose.needsWeight ? (
        <div className="text-sm text-amber-700 dark:text-amber-300 flex items-center gap-2">
          <Scale size={16} /> {t('det.needsWeight')}
        </div>
      ) : (
        <div className="text-lg font-semibold text-slate-800 dark:text-slate-100">{personal ? tl(personal.doseText) : t('det.leafletDose')}</div>
      )}
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
        {iv && <span>{t(iv.key, iv.vars)}</span>}
        {dose.maxUnitsPer24h != null && <span>{t('det.max24', { n: dose.maxUnitsPer24h })}</span>}
        {dose.rule?.maxDays != null && <span>{t('det.maxDays', { n: dose.rule.maxDays })}</span>}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        <TimingChips timing={timingFor(med, person)} />
      </div>
      {person && <FitAndConflicts fit={fit} conflicts={conflicts} personName={person.name} />}
      {dose.rule?.note && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{tl(dose.rule.note)}</p>}
      {person?.weightKg && dose.rule?.mgPerKg != null && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('det.basedOn', { w: person.weightKg })}</p>}

      {personal && (
        <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 text-sm text-slate-700 dark:text-slate-200 space-y-1">
          <p>{tl(personal.usefulness)}</p>
          {personal.notes.map((n, i) => (
            <p key={i} className="text-slate-500 dark:text-slate-400">
              · {tl(n)}
            </p>
          ))}
        </div>
      )}
      {drift && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Scale size={13} /> {drift.from ? t('det.drift', { a: drift.from, b: drift.to! }) : t('det.driftAge')}
          <ClassifyButton med={med} className="!py-1 !px-2 !text-xs" />
        </div>
      )}

      <div className="mt-4 space-y-1.5 text-sm">
        {dose.lastDoseAt && (
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <Clock3 size={14} /> {t('det.lastTaken', { d: durationLabel(now.getTime() - dose.lastDoseAt.getTime()) })}
          </div>
        )}
        {Object.entries(dose.takenMg24h).map(([inn, mg]) => (
          <div key={inn} className="text-xs text-slate-500 dark:text-slate-400">
            {t('det.taken24', { mg: Math.round(mg), inn })}
            {dose.rule?.maxMgPer24h != null && (dose.rule.maxMgIngredient ?? info.ingredients[0]?.inn) === inn && <> / {dose.rule.maxMgPer24h} mg</>}
          </div>
        ))}
        {dose.blocked === 'interval' && dose.nextAllowedAt && (
          <div className="flex items-center gap-2 font-medium text-amber-700 dark:text-amber-300">
            <Clock3 size={14} /> {t('sym.nextAt', { t: timeLabel(dose.nextAllowedAt, locale) })}
          </div>
        )}
        {(dose.blocked === 'daily-max' || dose.blocked === 'units-max') && (
          <div className="flex items-center gap-2 font-medium text-red-700 dark:text-red-300">
            <ShieldAlert size={14} /> {t('sym.dailyMax')}
          </div>
        )}
        {dose.overMaxDays && (
          <div className="flex items-start gap-2 text-red-700 dark:text-red-300">
            <AlertTriangle size={14} className="mt-0.5" /> {t('det.overDays', { n: dose.rule!.maxDays! })}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        {dose.blocked ? (
          <button onClick={() => take()} disabled={saving} className={btnSecondary}>
            {t('det.tookAnyway')}
          </button>
        ) : (
          <button onClick={() => take()} disabled={saving} className={`${btnPrimary} flex-1 sm:flex-none py-3 text-base`}>
            <Check size={18} /> {t('det.took')}
          </button>
        )}
      </div>
      {person && (
        <Confirm
          open={askTake}
          onClose={() => setAskTake(false)}
          onConfirm={() => void take(true)}
          title={t('adv.confirmTitle')}
          body={
            <ul className="space-y-1.5">
              {blocking.fit.map((r, i) => (
                <ReasonLine key={`r${i}`} r={r} />
              ))}
              {blocking.conflicts.map((c, i) => (
                <ConflictLine key={`c${i}`} c={c} personName={person.name} />
              ))}
            </ul>
          }
          confirmLabel={t('adv.confirmYes')}
          cancelLabel={t('common.cancel')}
          danger
        />
      )}
    </div>
  );
}

export function MedicineDetail() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const symptomId = params.get('s') ?? undefined;
  const { t, tl, locale } = useT();
  const data = useCabinet((s) => s.data)!;
  const mutate = useCabinet((s) => s.mutate);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const med = data.medicines.find((m) => m.id === id);
  if (!med) return <Navigate to="/armario" replace />;
  const info = med.info;
  const symptom = symptomId ? SYMPTOMS_BY_ID[symptomId] : undefined;
  const indication = info?.indications.find((i) => i.symptomId === symptomId);
  const person = data.people.find((p) => p.id === data.settings.activePersonId);
  const female = person?.gender === 'female';
  const sameIngredient = info ? sharesIngredientWith(med, data.medicines) : [];
  const interactions = info ? cabinetInteractions(med, data.medicines) : [];
  const prescribedIn = data.documents.filter((d) => !d.deletedAt && d.ai?.prescribed?.some((p) => med.name.toLowerCase().includes(p.name.toLowerCase().split(' ')[0])));
  const warnings = info ? info.warnings.filter((w) => female || (w.kind !== 'pregnancy' && w.kind !== 'breastfeeding')) : [];
  const hiddenWarnings = info ? info.warnings.filter((w) => !female && (w.kind === 'pregnancy' || w.kind === 'breastfeeding')) : [];
  const based = person && med.infoBasedOn?.[person.id];
  const basedText = based
    ? [based.weightKg && `${based.weightKg} kg`, based.heightCm && `${based.heightCm} cm`, based.birthYear && `${new Date().getFullYear() - based.birthYear} y`].filter(Boolean).join(' · ')
    : '';

  return (
    <div>
      <button onClick={() => (symptom ? navigate(`/sintoma/${symptom.id}`) : navigate(-1))} className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-teal-600 mb-3">
        <ArrowLeft size={15} /> {symptom ? tl(symptom.label) : t('nav.cabinet')}
      </button>

      <div className="flex flex-wrap items-start gap-4 mb-5">
        <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-teal-50 to-cyan-50 dark:from-teal-500/10 dark:to-cyan-500/10 flex items-center justify-center text-4xl flex-shrink-0">{formEmoji(info?.form ?? med.form)}</div>
        <div className="flex-1 min-w-[200px]">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">{med.name}</h1>
          {info && (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {info.ingredients.map((i) => `${tl(i.name)} ${i.amount} ${i.unit}`).join(' + ')} · {tl(info.drugClass)}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {med.status === 'verified' && <Chip tone="teal" icon={<CheckCircle2 size={11} />}>{t('chip.verified')}</Chip>}
            {med.status === 'needs-review' && <Chip tone="amber">{t('chip.unchecked')}</Chip>}
            <AiChip med={med} />
          </div>
        </div>
        {info && <PersonSwitcher />}
      </div>

      <div className="space-y-3 mb-4">
        <AiBanner med={med} />
      </div>

      {!info && (
        <div className={`${card} p-5 space-y-4`}>
          {med.hintIngredients && <p className="text-sm text-slate-600 dark:text-slate-300">{med.hintIngredients}</p>}
          {med.status !== 'failed' && <ClassifyButton med={med} />}
          <div className="text-sm text-slate-500 dark:text-slate-400">
            <Link to={`/remedio/${med.id}/revisar`} className="text-teal-700 dark:text-teal-300 hover:underline">
              {t('st.fillManual')}
            </Link>
          </div>
        </div>
      )}

      {info && (
        <div className="grid lg:grid-cols-5 gap-4">
          <div className="lg:col-span-3 space-y-4">
            {indication && symptom ? (
              <div className={`${card} p-5`}>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                  {symptom.emoji} {t('det.for', { s: tl(symptom.label) })}
                </div>
                <p className="mt-2 text-base text-slate-800 dark:text-slate-100 leading-relaxed">{tl(indication.howItHelps)}</p>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {info.onsetMinutes != null && t('det.onset', { n: info.onsetMinutes })}
                  {info.onsetMinutes != null && info.durationHours != null && ' · '}
                  {info.durationHours != null && t('det.lasts', { n: info.durationHours })}
                </p>
              </div>
            ) : (
              <div className={`${card} p-5`}>
                <p className="text-base text-slate-800 dark:text-slate-100 leading-relaxed">{tl(info.summary)}</p>
              </div>
            )}

            <DoseCard med={med} symptomId={symptomId} />

            <div className={`${card} p-5`}>
              <SectionTitle>{t('det.whenHow')}</SectionTitle>
              <div className="flex flex-wrap gap-1.5">
                <MedicineChips info={info} />
              </div>
              {info.administration.notes.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-slate-700 dark:text-slate-200">
                  {info.administration.notes.map((n, i) => (
                    <li key={i}>• {tl(n)}</li>
                  ))}
                </ul>
              )}
              {info.storage && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{tl(info.storage)}</p>}
            </div>

            {(warnings.length > 0 || info.contraindications.length > 0 || sameIngredient.length > 0) && (
              <div className={`${card} p-5`}>
                <SectionTitle>{t('det.watchOut')}</SectionTitle>
                <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
                  {sameIngredient.map((o) => (
                    <li key={o.id} className="flex gap-2 text-amber-800 dark:text-amber-200">
                      <AlertTriangle size={15} className="mt-0.5 flex-shrink-0" />
                      <span>
                        {t('sym.sameIngredient', { m: '' }).trim()}{' '}
                        <Link to={`/remedio/${o.id}`} className="font-semibold underline">
                          {o.name}
                        </Link>
                      </span>
                    </li>
                  ))}
                  {warnings.map((w, i) => (
                    <li key={i} className={`flex gap-2 ${(w.kind === 'pregnancy' || w.kind === 'breastfeeding') && female ? 'font-medium text-rose-700 dark:text-rose-300' : ''}`}>
                      <span className="w-5 text-center flex-shrink-0">{WARNING_ICON[w.kind] ?? '⚠️'}</span>
                      <span>{tl(w.text)}</span>
                    </li>
                  ))}
                </ul>
                {info.contraindications.length > 0 && (
                  <>
                    <div className="mt-4 text-xs font-semibold text-slate-500 dark:text-slate-400">{t('det.contra')}</div>
                    <ul className="mt-1 space-y-1 text-sm text-slate-700 dark:text-slate-200">
                      {info.contraindications.map((c, i) => (
                        <li key={i}>• {tl(c)}</li>
                      ))}
                    </ul>
                  </>
                )}
                {hiddenWarnings.length > 0 && (
                  <details className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                    <summary className="cursor-pointer select-none">🤰 +{hiddenWarnings.length}</summary>
                    <ul className="mt-1 space-y-1">
                      {hiddenWarnings.map((w, i) => (
                        <li key={i}>• {tl(w.text)}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            <div className={`${card} p-5`}>
              <SectionTitle>{t('adv.interactions')}</SectionTitle>
              <CabinetInteractions list={interactions} />
            </div>
          </div>

          <div className="lg:col-span-2 space-y-4">
            <div className={`${card} p-5`}>
              <SectionTitle>{t('det.boxes')}</SectionTitle>
              <Boxes med={med} />
            </div>

            {info.indications.filter((i) => i.symptomId !== symptomId).length > 0 && (
              <div className={`${card} p-5`}>
                <SectionTitle>{t('det.alsoFor')}</SectionTitle>
                <div className="flex flex-wrap gap-1.5">
                  {info.indications
                    .filter((i) => i.symptomId !== symptomId && SYMPTOMS_BY_ID[i.symptomId])
                    .map((i) => (
                      <Link key={i.symptomId} to={`/remedio/${med.id}?s=${i.symptomId}`} className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-sm text-slate-700 dark:text-slate-200 hover:bg-teal-50 hover:dark:bg-teal-500/10">
                        {SYMPTOMS_BY_ID[i.symptomId].emoji} {tl(SYMPTOMS_BY_ID[i.symptomId].label)}
                      </Link>
                    ))}
                </div>
              </div>
            )}

            {med.photoIds.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {med.photoIds.map((pid) => (
                  <a key={pid} href={photoUrl(pid)} target="_blank" rel="noreferrer" className="block aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <img src={photoUrl(pid)} alt="" className="w-full h-full object-cover" />
                  </a>
                ))}
              </div>
            )}

            {prescribedIn.length > 0 && (
              <div className={`${card} p-4 text-sm`}>
                {prescribedIn.map((d) => (
                  <Link key={d.id} to={`/exames/${d.id}`} className="flex items-center gap-2 text-teal-700 dark:text-teal-300 hover:underline">
                    <ClipboardCheck size={14} /> {t('det.prescribedBy', { d: d.date ? formatDay(d.date) : '' })} {d.doctor ? `· ${d.doctor}` : ''}
                  </Link>
                ))}
              </div>
            )}

            <div className={`${card} p-5 space-y-3 text-xs text-slate-500 dark:text-slate-400`}>
              {(basedText || med.classifiedAt) && (
                <p className="flex items-center gap-1.5">
                  <Info size={13} />
                  {basedText ? t('det.infoBasedOn', { b: basedText }) : t('det.infoFrom')}
                  {med.classifiedAt && ` (${new Date(med.classifiedAt).toLocaleDateString(locale)})`}
                </p>
              )}
              {med.infoSources && med.infoSources.length > 0 && (
                <div>
                  <div className="font-semibold mb-1">{t('det.sources')}</div>
                  <ul className="space-y-0.5">
                    {med.infoSources.map((s) => (
                      <li key={s.url}>
                        <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-teal-600 break-all">
                          <ExternalLink size={11} /> {s.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <ClassifyButton med={med} />
              {med.infoHistory && med.infoHistory.length > 0 && (
                <details>
                  <summary className="cursor-pointer inline-flex items-center gap-1 select-none">
                    <History size={12} /> {t('det.history')}
                  </summary>
                  <ul className="mt-2 space-y-1">
                    {med.infoHistory.map((h, i) => (
                      <li key={h.replacedAt} className="flex items-center gap-2">
                        <span className="flex-1">{new Date(h.replacedAt).toLocaleString(locale)}</span>
                        <button className={btnGhost} onClick={() => mutate('POST', `/medicines/${med.id}/history/${i}/restore`).catch(toastError)}>
                          {t('det.restore')}
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <Link to={`/remedio/${med.id}/revisar`} className="block text-teal-700 dark:text-teal-300 hover:underline">
                {t('common.edit')}
              </Link>
            </div>
          </div>
        </div>
      )}

      {!info && (
        <div className={`${card} p-5 mt-4`}>
          <SectionTitle>{t('det.boxes')}</SectionTitle>
          <Boxes med={med} />
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-2 justify-end">
        <button
          className={btnGhost}
          onClick={() =>
            mutate('PATCH', `/medicines/${med.id}`, { archived: med.archived ? null : 'used-up' })
              .then(() => toast(med.archived ? t('general.restore') : t('det.archive')))
              .catch(toastError)
          }
        >
          <Archive size={15} /> {med.archived ? t('general.restore') : t('det.archive')}
        </button>
        <button className={`${btnGhost} hover:!text-red-600`} onClick={() => setConfirmDelete(true)}>
          <Trash2 size={15} /> {t('det.delete')}
        </button>
      </div>
      <p className="mt-6 text-xs text-center text-slate-400 dark:text-slate-500">{t('det.disclaimer')}</p>
      <Confirm
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() =>
          mutate('DELETE', `/medicines/${med.id}`)
            .then(() => navigate('/armario'))
            .catch(toastError)
        }
        title={t('det.delete')}
        body={t('det.deleteAsk', { m: med.name })}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        danger
      />
    </div>
  );
}
