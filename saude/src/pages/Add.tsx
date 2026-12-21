import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ChevronDown, Sparkles, X, Loader2 } from 'lucide-react';
import { useCabinet } from '../store/cabinetStore';
import { useT } from '../i18n';
import { toast, toastError } from '../store/toastStore';
import { findSameMedicine } from '../utils/search';
import { downscaleImage } from '../utils/files';
import { api } from '../api/client';
import { PageHeader } from '../components/shared/ui';
import { card, input, label, btnPrimary, btnSecondary } from '../components/shared/styles';
import { Sheet } from '../components/shared/Sheet';
import { BoxFields } from '../components/medicine/BoxFields';
import { boxToPayload, boxValid, emptyBox } from '../components/medicine/boxDraft';

export function Add() {
  const { t } = useT();
  const navigate = useNavigate();
  const data = useCabinet((s) => s.data)!;
  const mutate = useCabinet((s) => s.mutate);
  const [name, setName] = useState('');
  const [box, setBox] = useState(emptyBox);
  const [more, setMore] = useState(false);
  const [hint, setHint] = useState('');
  const [photos, setPhotos] = useState<{ id: string; url: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sameAsked, setSameAsked] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const same = useMemo(() => findSameMedicine(data.medicines, name), [data.medicines, name]);
  const nameRef = useRef<HTMLInputElement>(null);

  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        if (!f.type.startsWith('image/')) continue;
        const prepared = await downscaleImage(f);
        const { id } = await api<{ id: string }>('POST', '/photos', { mime: prepared.mime, base64: prepared.base64 });
        setPhotos((p) => [...p, { id, url: `data:${prepared.mime};base64,${prepared.base64}` }]);
      }
    } catch (err) {
      toastError(err);
    } finally {
      setUploading(false);
    }
  };

  const reset = () => {
    setName('');
    setBox(emptyBox());
    setHint('');
    setPhotos([]);
    setSameAsked(false);
    nameRef.current?.focus();
  };

  const saveNew = async () => {
    setSaving(true);
    try {
      const res = await mutate<{ medicine: { id: string } }>('POST', '/medicines', {
        name: name.trim(),
        ...(hint.trim() ? { hintIngredients: hint.trim() } : {}),
        photoIds: photos.map((p) => p.id),
        ...(boxValid(box) ? { package: boxToPayload(box) } : {}),
      });
      toast(t('add.saved', { m: name.trim() }), { action: { label: '→', run: () => navigate(`/remedio/${res.medicine.id}`) } });
      reset();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const saveBoxForExisting = async () => {
    if (!same) return;
    setSaving(true);
    try {
      await mutate('POST', '/packages', { medicineId: same.id, ...boxToPayload(box) });
      toast(t('add.boxFor', { m: same.name }));
      reset();
    } catch (err) {
      toastError(err);
    } finally {
      setSaving(false);
    }
  };

  const submit = () => {
    if (!name.trim()) return;
    if (same && !sameAsked) {
      setSameAsked(true);
      return;
    }
    void saveNew();
  };

  return (
    <div className="max-w-2xl">
      <PageHeader title={t('add.title')} />
      <form
        className={`${card} p-5 space-y-5`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div>
          <label className={label} htmlFor="add-name">
            {t('add.name')}
          </label>
          <input id="add-name" ref={nameRef} autoFocus value={name} onChange={(e) => { setName(e.target.value); setSameAsked(false); }} placeholder={t('add.namePh')} className={`${input} text-base py-3`} autoComplete="off" />
        </div>

        <BoxFields value={box} onChange={setBox} showMore={more} />

        <button type="button" onClick={() => setMore((v) => !v)} className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-teal-600">
          <ChevronDown size={15} className={`transition-transform ${more ? 'rotate-180' : ''}`} /> {t('add.more')}
        </button>

        {more && (
          <div className="space-y-4 animate-fade-in">
            <div>
              <label className={label} htmlFor="add-hint">
                {t('add.ingredients')}
              </label>
              <input id="add-hint" value={hint} onChange={(e) => setHint(e.target.value)} placeholder="paracetamol 750 mg" className={input} />
            </div>
            <div>
              <span className={label}>{t('add.photos')}</span>
              <div className="flex flex-wrap gap-2">
                {photos.map((p) => (
                  <div key={p.id} className="relative w-20 h-20 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <img src={p.url} alt="" className="w-full h-full object-cover" />
                    <button type="button" aria-label={t('nav.remove')} onClick={() => setPhotos((ps) => ps.filter((x) => x.id !== p.id))} className="absolute top-1 right-1 p-0.5 rounded-full bg-black/50 text-white">
                      <X size={12} />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => fileRef.current?.click()} className="w-20 h-20 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-slate-400 hover:text-teal-600 hover:border-teal-300">
                  {uploading ? <Loader2 size={20} className="animate-spin" /> : <Camera size={20} />}
                </button>
                <input ref={fileRef} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => void addPhotos(e.target.files)} />
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 text-xs text-violet-700 dark:text-violet-300 bg-violet-50/70 dark:bg-violet-500/10 rounded-xl px-3 py-2">
          <Sparkles size={14} className="flex-shrink-0" /> {data.settings.autoClassifyOnAdd ? t('add.aiNote') : t('add.aiOff')}
        </div>

        <button type="submit" disabled={!name.trim() || saving || uploading} className={`${btnPrimary} w-full py-3 text-base`}>
          {saving ? <Loader2 size={17} className="animate-spin" /> : null} {t('add.save')}
        </button>
      </form>

      <Sheet open={Boolean(same && sameAsked)} onClose={() => setSameAsked(false)} title={same ? t('add.sameTitle', { m: same.name }) : ''}>
        <p className="text-sm text-slate-600 dark:text-slate-300 mb-5">{t('add.sameBody')}</p>
        <div className="flex flex-col sm:flex-row gap-2">
          <button className={`${btnPrimary} flex-1`} disabled={!boxValid(box) || saving} onClick={() => void saveBoxForExisting()}>
            {t('add.sameYes')}
          </button>
          <button className={`${btnSecondary} flex-1`} onClick={() => void saveNew()}>
            {t('add.sameNo')}
          </button>
        </div>
        {!boxValid(box) && <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">{t('add.expiry')} ↑</p>}
      </Sheet>
    </div>
  );
}
