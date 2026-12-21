import { useRef, useState } from 'react';
import { Download, Upload, RefreshCw, Sparkles, Bell } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT } from '../i18n';
import { LangSwitch } from '../i18n/LangSwitch';
import { toast, toastError } from '../store/toastStore';
import { readAsBase64, downloadUrl } from '../utils/files';
import { PageHeader, SectionTitle, Toggle, Avatar } from '../components/shared/ui';
import { card, input, label, btnSecondary } from '../components/shared/styles';
import { Confirm } from '../components/shared/Sheet';
import type { Person } from '../types';
import { HealthProfileEditor } from '../components/advice/HealthProfileEditor';
import { useNow } from '../hooks/useNow';

function PersonCard({ person }: { person: Person }) {
  const { t, locale } = useT();
  const mutate = useCabinet((s) => s.mutate);
  const fromFitness = person.bodySource === 'fitness';
  const now = useNow(3600000);
  const save = (key: keyof Person, raw: string) => {
    const value = key === 'name' ? raw.trim() : raw === '' ? null : Number(raw);
    if (value === (person[key] ?? null)) return;
    mutate('PATCH', `/people/${person.id}`, { [key]: value }).catch(toastError);
  };
  const monthsOld = person.weightDate ? Math.floor((now.getTime() - new Date(person.weightDate).getTime()) / (30 * 86400000)) : null;
  const numField = (key: 'weightKg' | 'heightCm' | 'birthYear', l: 'set.weight' | 'set.height' | 'set.birthYear') => (
    <div>
      <label className={label} htmlFor={`${person.id}-${key}`}>
        {t(l)}
      </label>
      <input
        id={`${person.id}-${key}`}
        key={`${key}-${person[key] ?? ''}`}
        type="number"
        step={key === 'weightKg' ? '0.1' : '1'}
        defaultValue={person[key] ?? ''}
        disabled={fromFitness}
        onBlur={(e) => save(key, e.target.value)}
        className={`${input} disabled:opacity-70`}
      />
    </div>
  );
  return (
    <div className={`${card} p-5`}>
      <div className="flex items-center gap-3 mb-4">
        <Avatar person={person} size={36} />
        <input key={person.name} defaultValue={person.name} onBlur={(e) => save('name', e.target.value)} className={`${input} !w-40 font-semibold`} aria-label={t('set.name')} />
        <div className="ml-auto">
          <button
            className={btnSecondary}
            onClick={() => mutate('PATCH', `/people/${person.id}`, { bodySource: fromFitness ? 'manual' : 'fitness' }).catch(toastError)}
          >
            <RefreshCw size={14} /> {fromFitness ? t('set.useManual') : t('set.useFitness')}
          </button>
        </div>
      </div>
      {fromFitness && (
        <p className="mb-3 text-xs text-teal-700 dark:text-teal-300">{person.bodySyncedAt ? t('set.fromFitness', { d: new Date(person.bodySyncedAt).toLocaleDateString(locale) }) : t('set.fitnessWaiting')}</p>
      )}
      {!fromFitness && monthsOld != null && monthsOld >= 3 && <p className="mb-3 text-xs text-amber-700 dark:text-amber-300">{t('set.stale', { n: monthsOld })}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {numField('weightKg', 'set.weight')}
        {numField('heightCm', 'set.height')}
        {numField('birthYear', 'set.birthYear')}
        <div>
          <label className={label} htmlFor={`${person.id}-gender`}>
            {t('set.gender')}
          </label>
          <select
            id={`${person.id}-gender`}
            value={person.gender ?? ''}
            disabled={fromFitness}
            onChange={(e) => mutate('PATCH', `/people/${person.id}`, { gender: e.target.value || null }).catch(toastError)}
            className={`${input} disabled:opacity-70`}
          >
            <option value="">—</option>
            <option value="male">{t('set.male')}</option>
            <option value="female">{t('set.female')}</option>
          </select>
        </div>
      </div>
      <HealthProfileEditor person={person} />
    </div>
  );
}

export function Settings() {
  const { t } = useT();
  const data = useCabinet((s) => s.data)!;
  const ai = useCabinet((s) => s.ai);
  const mutate = useCabinet((s) => s.mutate);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingImport, setPendingImport] = useState<File | null>(null);
  const s = data.settings;
  const patch = (body: object) => mutate('PATCH', '/settings', body).catch(toastError);

  const doImport = async (file: File) => {
    try {
      const base64 = await readAsBase64(file);
      await mutate('POST', '/import', { base64 });
      toast(t('set.imported'));
    } catch (err) {
      toastError(err);
    }
  };

  const enableNotifications = async (on: boolean) => {
    if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission();
    await patch({ notifications: on, lastNotifiedOn: null });
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title={t('set.title')} />

      <SectionTitle>{t('set.language')}</SectionTitle>
      <LangSwitch />

      <SectionTitle>{t('set.people')}</SectionTitle>
      <div className="space-y-3">
        {data.people.map((p) => (
          <PersonCard key={p.id} person={p} />
        ))}
      </div>

      <SectionTitle>{t('set.ai')}</SectionTitle>
      <div className={`${card} p-5`}>
        <div className="flex items-start gap-2 mb-2 text-sm">
          <Sparkles size={16} className="text-violet-500 mt-0.5" />
          <div>
            {ai?.hasKey ? <div className="text-slate-700 dark:text-slate-200">{t('set.key', { s: ai.keySource ?? '', m: ai.model })}</div> : <div className="text-amber-700 dark:text-amber-300">{t('set.noKey')}</div>}
            {ai && <div className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">{t('set.usage', { n: ai.callsThisMonth, t: ai.tokensThisMonth.toLocaleString() })}</div>}
          </div>
        </div>
        <Toggle checked={s.autoClassifyOnAdd} onChange={(v) => patch({ autoClassifyOnAdd: v })} label={t('set.autoClassify')} />
        <Toggle checked={s.aiReadDocuments} onChange={(v) => patch({ aiReadDocuments: v })} label={t('set.readDocs')} />
      </div>

      <SectionTitle>{t('nav.expiry')}</SectionTitle>
      <div className={`${card} p-5 space-y-2`}>
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="exp-days" className="text-sm text-slate-700 dark:text-slate-200">
            {t('set.expiringDays')}
          </label>
          <input id="exp-days" type="number" min={1} max={365} key={s.expiringWithinDays} defaultValue={s.expiringWithinDays} onBlur={(e) => Number(e.target.value) > 0 && patch({ expiringWithinDays: Number(e.target.value) })} className={`${input} !w-24`} />
        </div>
        <Toggle
          checked={s.notifications}
          onChange={(v) => void enableNotifications(v)}
          label={
            <span className="inline-flex items-center gap-1.5">
              <Bell size={14} /> {t('set.notifications')}
            </span>
          }
        />
      </div>

      <SectionTitle>{t('set.backup')}</SectionTitle>
      <div className={`${card} p-5 flex flex-wrap gap-2`}>
        <button className={btnSecondary} onClick={() => downloadUrl('/api/export')}>
          <Download size={15} /> {t('set.export')}
        </button>
        <button className={btnSecondary} onClick={() => fileRef.current?.click()}>
          <Upload size={15} /> {t('set.import')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => {
            setPendingImport(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
      </div>
      <Confirm open={Boolean(pendingImport)} onClose={() => setPendingImport(null)} onConfirm={() => pendingImport && void doImport(pendingImport)} title={t('set.import')} body={t('set.importAsk')} confirmLabel={t('set.import')} cancelLabel={t('common.cancel')} danger />
      <p className="mt-8 text-xs text-slate-400 dark:text-slate-500">{t('det.disclaimer')}</p>
    </div>
  );
}
