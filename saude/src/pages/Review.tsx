import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Plus, Trash2, ExternalLink } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT, type StringKey } from '../i18n';
import { toast, toastError } from '../store/toastStore';
import { SYMPTOMS, SYMPTOM_GROUPS } from '../data/symptoms';
import { PageHeader, SectionTitle, Chip } from '../components/shared/ui';
import { card, input, label, btnPrimary, btnSecondary, btnGhost } from '../components/shared/styles';
import { photoUrl } from '../api/client';
import type { DosingRule, Lang, LocalizedText, Medicine, MedicineInfo } from '../types';

const LANGS: Lang[] = ['pt', 'uk', 'en'];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const L = (s: string): LocalizedText => ({ pt: s, uk: s, en: s });

function blankInfo(med: Medicine): MedicineInfo {
  return {
    displayName: L(med.name),
    summary: L(''),
    ingredients: [],
    drugClass: L(''),
    prescription: 'otc',
    form: med.form ?? 'tablet',
    unitLabel: { pt: 'comprimido', uk: 'таблетка', en: 'tablet' },
    indications: [],
    dosing: [{ population: 'adult', fixedUnits: 1, intervalMinHours: 6 }],
    administration: { food: 'either', timeOfDay: 'any', notes: [] },
    contraindications: [],
    warnings: [],
    confidence: 'high',
    forPerson: {},
  };
}

function Changed({ on }: { on: boolean }) {
  const { t } = useT();
  return on ? <Chip tone="amber">{t('rev.changed')}</Chip> : null;
}

function LocalizedField({ value, onChange, multiline = false }: { value: LocalizedText; onChange: (v: LocalizedText) => void; multiline?: boolean }) {
  const [lang, setLang] = useState<Lang>('pt');
  return (
    <div>
      <div className="flex gap-1 mb-1.5">
        {LANGS.map((l) => (
          <button key={l} type="button" onClick={() => setLang(l)} className={`px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase ${lang === l ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'}`}>
            {l}
          </button>
        ))}
      </div>
      {multiline ? (
        <textarea rows={3} value={value[lang]} onChange={(e) => onChange({ ...value, [lang]: e.target.value })} className={input} />
      ) : (
        <input value={value[lang]} onChange={(e) => onChange({ ...value, [lang]: e.target.value })} className={input} />
      )}
    </div>
  );
}

const num = (v: string) => (v === '' ? undefined : Number(v));

export function Review() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { t, tl } = useT();
  const data = useCabinet((s) => s.data)!;
  const mutate = useCabinet((s) => s.mutate);
  const med = data.medicines.find((m) => m.id === id);
  const isProposal = Boolean(med?.proposal);
  const [draft, setDraft] = useState<MedicineInfo | null>(() => (med ? structuredClone(med.proposal?.info ?? med.info ?? blankInfo(med)) : null));
  const [busy, setBusy] = useState(false);
  if (!med || !draft) return <Navigate to="/armario" replace />;
  const current = med.info;
  const set = (patch: Partial<MedicineInfo>) => setDraft({ ...draft, ...patch });
  const setRule = (i: number, patch: Partial<DosingRule>) => set({ dosing: draft.dosing.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const diff = (k: keyof MedicineInfo) => isProposal && current != null && !same(current[k], draft[k]);
  const symptomOn = new Set(draft.indications.map((i) => i.symptomId));

  const toggleSymptom = (sid: string) => {
    if (symptomOn.has(sid)) set({ indications: draft.indications.filter((i) => i.symptomId !== sid) });
    else set({ indications: [...draft.indications, { symptomId: sid, role: 'secondary', howItHelps: draft.summary }] });
  };

  const confirm = async () => {
    setBusy(true);
    try {
      if (isProposal) {
        // Accept the proposal as edited: accept first (moves the old info into history), then save edits.
        await mutate('POST', `/medicines/${med.id}/proposal/accept`);
        if (!same(draft, med.proposal!.info)) await mutate('PATCH', `/medicines/${med.id}`, { info: draft, status: 'verified' });
      } else {
        await mutate('PATCH', `/medicines/${med.id}`, { info: draft, status: 'verified' });
      }
      toast(t('chip.verified'));
      navigate(`/remedio/${med.id}`);
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  const keepCurrent = async () => {
    setBusy(true);
    try {
      await mutate('POST', `/medicines/${med.id}/proposal/reject`);
      navigate(`/remedio/${med.id}`);
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  const sources = med.proposal?.infoSources ?? med.infoSources ?? [];

  return (
    <div>
      <button onClick={() => navigate(`/remedio/${med.id}`)} className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-teal-600 mb-3">
        <ArrowLeft size={15} /> {med.name}
      </button>
      <PageHeader title={med.info || med.proposal ? t('rev.title') : t('rev.manualTitle')} subtitle={isProposal ? t('rev.proposalHint') : t('rev.hint')} />

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="space-y-3 lg:sticky lg:top-6 self-start">
          {med.photoIds.map((pid) => (
            <a key={pid} href={photoUrl(pid)} target="_blank" rel="noreferrer" className="block rounded-2xl overflow-hidden border border-slate-100 dark:border-slate-800">
              <img src={photoUrl(pid)} alt="" className="w-full" />
            </a>
          ))}
          <div className={`${card} p-4 text-sm space-y-2`}>
            <div className="font-semibold text-slate-800 dark:text-slate-100">{med.name}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{t('rev.confidence', { c: t(`rev.conf.${draft.confidence}` as StringKey) })}</div>
            {sources.length > 0 && (
              <ul className="space-y-0.5 text-xs">
                {sources.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-300 hover:underline break-all">
                      <ExternalLink size={11} /> {s.title}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className={`${card} p-5 space-y-4`}>
            <div>
              <div className="flex items-center gap-2">
                <span className={label}>{t('rev.summary')}</span> <Changed on={diff('summary')} />
              </div>
              <LocalizedField value={draft.summary} onChange={(v) => set({ summary: v })} multiline />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className={label}>{t('rev.ingredients')}</span> <Changed on={diff('ingredients')} />
              </div>
              <div className="space-y-2">
                {draft.ingredients.map((ing, i) => (
                  <div key={i} className="flex gap-2">
                    <input value={ing.inn} onChange={(e) => set({ ingredients: draft.ingredients.map((x, j) => (j === i ? { ...x, inn: e.target.value.toLowerCase(), name: L(e.target.value) } : x)) })} placeholder={t('rev.ingredientName')} className={input} />
                    <input type="number" value={ing.amount} onChange={(e) => set({ ingredients: draft.ingredients.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) } : x)) })} className={`${input} !w-24`} aria-label={t('rev.amount')} />
                    <select value={ing.unit} onChange={(e) => set({ ingredients: draft.ingredients.map((x, j) => (j === i ? { ...x, unit: e.target.value as typeof ing.unit } : x)) })} className={`${input} !w-20`}>
                      {['mg', 'mcg', 'g', 'ml', 'IU', '%'].map((u) => (
                        <option key={u}>{u}</option>
                      ))}
                    </select>
                    <button type="button" className={btnGhost} onClick={() => set({ ingredients: draft.ingredients.filter((_, j) => j !== i) })} aria-label={t('common.delete')}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
                <button type="button" className={btnGhost} onClick={() => set({ ingredients: [...draft.ingredients, { inn: '', name: L(''), amount: 0, unit: 'mg', per: 'unit' }] })}>
                  <Plus size={14} /> {t('rev.ingredientName')}
                </button>
              </div>
            </div>
          </div>

          <div className={`${card} p-5`}>
            <div className="flex items-center gap-2">
              <SectionTitle>{t('rev.symptoms')}</SectionTitle> <Changed on={diff('indications')} />
            </div>
            <div className="space-y-3">
              {SYMPTOM_GROUPS.map((g) => (
                <div key={g.id} className="flex flex-wrap gap-1.5">
                  {SYMPTOMS.filter((s) => s.group === g.id).map((s) => {
                    const on = symptomOn.has(s.id);
                    const wasOn = current?.indications.some((i) => i.symptomId === s.id);
                    const changed = isProposal && current != null && on !== Boolean(wasOn);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleSymptom(s.id)}
                        aria-pressed={on}
                        className={`px-2.5 py-1 rounded-full text-sm transition ${on ? 'bg-teal-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 hover:dark:bg-slate-700'} ${changed ? 'ring-2 ring-amber-400' : ''}`}
                      >
                        {s.emoji} {tl(s.label)}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className={`${card} p-5`}>
            <div className="flex items-center gap-2">
              <SectionTitle>{t('rev.dosing')}</SectionTitle> <Changed on={diff('dosing')} />
            </div>
            <div className="space-y-3">
              {draft.dosing.map((r, i) => (
                <div key={i} className="rounded-xl border border-slate-100 dark:border-slate-800 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                  <div>
                    <span className={label}>{r.symptomId ? tl(SYMPTOMS.find((s) => s.id === r.symptomId)?.label) : ' '}</span>
                    <select value={r.population} onChange={(e) => setRule(i, { population: e.target.value as DosingRule['population'] })} className={input}>
                      <option value="adult">{t('rev.adult')}</option>
                      <option value="child">{t('rev.child')}</option>
                      <option value="elderly">{t('rev.elderly')}</option>
                    </select>
                  </div>
                  <div>
                    <span className={label}>{r.mgPerKg != null ? 'mg/kg' : t('rev.units')}</span>
                    <input type="number" step="0.5" value={r.mgPerKg ?? r.fixedUnits ?? ''} onChange={(e) => setRule(i, r.mgPerKg != null ? { mgPerKg: num(e.target.value) } : { fixedUnits: num(e.target.value) })} className={input} />
                  </div>
                  <div>
                    <span className={label}>{t('rev.interval')}</span>
                    <input type="number" value={r.intervalMinHours} onChange={(e) => setRule(i, { intervalMinHours: Number(e.target.value) || 1 })} className={input} />
                  </div>
                  <div>
                    <span className={label}>{t('rev.maxUnits')}</span>
                    <input type="number" value={r.maxUnitsPer24h ?? ''} onChange={(e) => setRule(i, { maxUnitsPer24h: num(e.target.value) })} className={input} />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 col-span-2 sm:col-span-3">
                    {[r.minAgeYears != null && `≥ ${r.minAgeYears}y`, r.maxAgeYears != null && `≤ ${r.maxAgeYears}y`, r.minWeightKg != null && `≥ ${r.minWeightKg}kg`, r.maxWeightKg != null && `≤ ${r.maxWeightKg}kg`, r.maxMgPer24h != null && `max ${r.maxMgPer24h} mg/24h`, r.maxDays != null && `${t('rev.maxDays')} ${r.maxDays}`].filter(Boolean).join(' · ')}
                  </div>
                  <button type="button" className={`${btnGhost} justify-self-end`} onClick={() => set({ dosing: draft.dosing.filter((_, j) => j !== i) })} aria-label={t('common.delete')}>
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
              <button type="button" className={btnGhost} onClick={() => set({ dosing: [...draft.dosing, { population: 'adult', fixedUnits: 1, intervalMinHours: 6 }] })}>
                <Plus size={14} /> {t('rev.dosing')}
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <span className={label}>
                  {t('rev.food')} <Changed on={isProposal && current != null && current.administration.food !== draft.administration.food} />
                </span>
                <select value={draft.administration.food} onChange={(e) => set({ administration: { ...draft.administration, food: e.target.value as MedicineInfo['administration']['food'] } })} className={input}>
                  <option value="with">{t('chip.withFood')}</option>
                  <option value="without">{t('chip.withoutFood')}</option>
                  <option value="either">{t('chip.eitherFood')}</option>
                </select>
              </div>
              <div>
                <span className={label}>{t('rev.time')}</span>
                <select value={draft.administration.timeOfDay} onChange={(e) => set({ administration: { ...draft.administration, timeOfDay: e.target.value as MedicineInfo['administration']['timeOfDay'] } })} className={input}>
                  <option value="any">{t('chip.anyTime')}</option>
                  <option value="morning">{t('chip.morning')}</option>
                  <option value="evening">{t('chip.evening')}</option>
                  <option value="bedtime">{t('chip.bedtime')}</option>
                </select>
              </div>
            </div>
          </div>

          {(draft.warnings.length > 0 || draft.contraindications.length > 0) && (
            <div className={`${card} p-5`}>
              <div className="flex items-center gap-2">
                <SectionTitle>{t('rev.warnings')}</SectionTitle> <Changed on={diff('warnings') || diff('contraindications')} />
              </div>
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-200">
                {draft.warnings.map((w, i) => (
                  <li key={`w${i}`} className="flex items-start gap-2">
                    <span className="flex-1">⚠️ {tl(w.text)}</span>
                    <button type="button" className={btnGhost} onClick={() => set({ warnings: draft.warnings.filter((_, j) => j !== i) })} aria-label={t('common.delete')}>
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
                {draft.contraindications.map((c, i) => (
                  <li key={`c${i}`} className="flex items-start gap-2">
                    <span className="flex-1">⛔ {tl(c)}</span>
                    <button type="button" className={btnGhost} onClick={() => set({ contraindications: draft.contraindications.filter((_, j) => j !== i) })} aria-label={t('common.delete')}>
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {Object.keys(draft.forPerson).length > 0 && (
            <div className={`${card} p-5`}>
              <div className="flex items-center gap-2">
                <SectionTitle>{t('rev.personal')}</SectionTitle> <Changed on={diff('forPerson')} />
              </div>
              <div className="space-y-3 text-sm">
                {data.people.map((p) =>
                  draft.forPerson[p.id] ? (
                    <div key={p.id}>
                      <div className="font-semibold text-slate-800 dark:text-slate-100">{p.name}</div>
                      <div className="text-slate-600 dark:text-slate-300">{tl(draft.forPerson[p.id].usefulness)}</div>
                      <div className="text-teal-700 dark:text-teal-300">{tl(draft.forPerson[p.id].doseText)}</div>
                    </div>
                  ) : null
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end sticky bottom-20 md:bottom-4">
            {isProposal && (
              <button className={btnSecondary} disabled={busy} onClick={() => void keepCurrent()}>
                {t('rev.keep')}
              </button>
            )}
            <button className={`${btnPrimary} py-3 px-6`} disabled={busy || draft.ingredients.length === 0} onClick={() => void confirm()}>
              <Check size={17} /> {isProposal ? t('rev.accept') : t('rev.confirm')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
