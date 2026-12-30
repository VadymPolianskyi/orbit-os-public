import { useState, useRef } from 'react';
import { CloudUpload, Upload, Trash2, GitCompareArrows, X } from 'lucide-react';
import { usePhotos } from '../../hooks/usePhotos';
import { PhotoCompare } from './PhotoCompare';
import { PhotoUploadModal } from './PhotoUploadModal';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { formatDate } from '../../utils/dates';
import { PHOTO_SIDE_LABELS } from '../../types';
import type { BodyPhoto, GalleryPhoto, PhotoSide } from '../../types';
import { useReadOnly, useSyncStatus } from '../../sync/useSyncStatus';
import { t } from '../../i18n';

function nanoidSimple(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

type FilterSide = PhotoSide | 'all';

const FILTER_TABS: { value: FilterSide; label: string }[] = [
  { value: 'all', get label() { return t('body.all'); } },
  { value: 'front', get label() { return t('body.side.front'); } },
  { value: 'back', get label() { return t('body.side.back'); } },
  { value: 'left', get label() { return t('body.side.left'); } },
  { value: 'right', get label() { return t('body.side.right'); } },
];

/** Progress photos are private: the other person's view has none (the server refuses them too). */
export function PhotoGallery() {
  const readOnly = useReadOnly();
  if (readOnly) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        {t('body.ro')}
      </div>
    );
  }
  return <OwnPhotoGallery />;
}

function OwnPhotoGallery() {
  const { photos, error, clearError, addPhoto, deletePhoto, moveLocal, moving } = usePhotos();
  const myName = useSyncStatus().me?.name.split(' ')[0];
  const onlyHere = photos.filter((p) => p.onlyHere).length;
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [filter, setFilter] = useState<FilterSide>('all');
  const [pending, setPending] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<GalleryPhoto | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const visible = filter === 'all' ? photos : photos.filter((p) => p.side === filter);

  function toggleSelect(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : prev.length < 2 ? [...prev, id] : [prev[1], id]
    );
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    setPending(dataUrl);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function handlePaste(e: React.ClipboardEvent) {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith('image/'));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    setPending(dataUrl);
  }

  async function handleSave(meta: { date: string; side?: PhotoSide; note?: string }) {
    if (!pending || saving) return;
    const photo: BodyPhoto = { id: nanoidSimple(), dataUrl: pending, ...meta };
    // On failure the hook sets `error`; keep the modal open so the photo isn't lost.
    setSaving(true);
    if (await addPhoto(photo)) setPending(null);
    setSaving(false);
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    const id = confirmDelete.id;
    setConfirmDelete(null);
    if (await deletePhoto(id)) setSelected((prev) => prev.filter((s) => s !== id));
  }

  const leftPhoto = photos.find((p) => p.id === selected[0]);
  const rightPhoto = photos.find((p) => p.id === selected[1]);

  return (
    <div onPaste={handlePaste}>
      {/* Toolbar */}
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t('body.photos', { count: visible.length })}
          {selected.length > 0 && t('body.selected', { count: selected.length })}
        </p>
        <div className="flex items-center gap-2">
          {selected.length === 2 && (
            <button
              onClick={() => setComparing(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-orange-600 dark:text-orange-400 border border-orange-200 dark:border-orange-400/30 rounded-lg hover:bg-orange-50 dark:hover:bg-orange-400/10 transition-colors"
            >
              <GitCompareArrows size={14} /> {t('body.compare')}
            </button>
          )}
          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-orange-500 hover:bg-orange-600 text-white rounded-lg transition-colors"
          >
            <Upload size={14} /> {t('body.upload')}
          </button>
        </div>
      </div>

      {onlyHere > 0 && (
        <div className="flex flex-wrap items-center gap-3 mb-4 px-4 py-3 rounded-xl border border-orange-200 dark:border-orange-400/30 bg-orange-50 dark:bg-orange-400/10">
          <p className="flex-1 min-w-[14rem] text-sm text-slate-700 dark:text-slate-200">{t('body.move.text', { count: onlyHere })}</p>
          <button
            onClick={() => void moveLocal()}
            disabled={moving !== null}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white rounded-lg transition-colors"
          >
            <CloudUpload size={14} />
            {moving
              ? t('body.move.moving', { done: moving.done, total: moving.total || onlyHere })
              : myName ? t('body.move.button', { name: myName }) : t('body.move.buttonPlain')}
          </button>
        </div>
      )}

      {/* Side filter chips */}
      <div className="flex gap-1.5 mb-4 flex-wrap">
        {FILTER_TABS.map((tab) => {
          const count = tab.value === 'all' ? photos.length : photos.filter((p) => p.side === tab.value).length;
          return (
            <button
              key={tab.value}
              onClick={() => { setFilter(tab.value); setSelected([]); }}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                filter === tab.value
                  ? 'bg-orange-500 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
              {count > 0 && <span className="ml-1 opacity-60">{count}</span>}
            </button>
          );
        })}
      </div>

      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 mb-4 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-400/10 text-sm text-rose-700 dark:text-rose-400">
          <span>{error}</span>
          <button onClick={clearError} aria-label={t('body.dismiss')} className="p-0.5 hover:text-rose-900 dark:hover:text-rose-200">
            <X size={14} />
          </button>
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />

      {visible.length === 0 ? (
        <div className="border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center text-sm text-slate-400 dark:text-slate-500">
          {photos.length === 0
            ? t('body.uploadHint')
            : t('body.noFiltered')}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {visible.map((photo) => (
            <div
              key={photo.id}
              className={`relative group rounded-xl overflow-hidden cursor-pointer ring-2 transition-all ${
                selected.includes(photo.id)
                  ? 'ring-orange-500'
                  : 'ring-transparent hover:ring-slate-300 dark:hover:ring-slate-600'
              }`}
              onClick={() => toggleSelect(photo.id)}
            >
              <img src={photo.src} alt={photo.date} loading="lazy" className="w-full h-36 object-cover" />

              {/* Side badge — always visible */}
              {photo.side && (
                <span className="absolute top-2 left-2 px-1.5 py-0.5 bg-black/55 text-white text-xs rounded-md font-medium">
                  {PHOTO_SIDE_LABELS[photo.side]}
                </span>
              )}

              {/* Date — always visible at bottom */}
              <div className="absolute bottom-0 left-0 right-0 px-2 py-1.5 bg-gradient-to-t from-black/65 to-transparent">
                <p className="text-white text-xs font-medium leading-tight">{formatDate(photo.date)}</p>
                {photo.note && <p className="text-white/60 text-xs truncate">{photo.note}</p>}
              </div>

              <button
                onClick={(e) => { e.stopPropagation(); setConfirmDelete(photo); }}
                aria-label={t('body.delPhoto')}
                className="absolute top-2 right-2 p-1.5 bg-black/40 hover:bg-rose-500 text-white rounded-lg opacity-0 group-hover:opacity-100 transition-all"
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {pending && (
        <PhotoUploadModal
          dataUrl={pending}
          saving={saving}
          error={error}
          onSave={handleSave}
          onClose={() => { setPending(null); clearError(); }}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={t('body.delPhotoQ')}
          message={t('body.delPhotoMsg', { date: formatDate(confirmDelete.date) })}
          confirmLabel={t('body.delPhoto')}
          onConfirm={handleConfirmDelete}
          onCancel={() => setConfirmDelete(null)}
        />
      )}

      {comparing && leftPhoto && rightPhoto && (
        <PhotoCompare left={leftPhoto} right={rightPhoto} onClose={() => setComparing(false)} />
      )}
    </div>
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
