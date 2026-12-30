import { X } from 'lucide-react';
import { formatDate } from '../../utils/dates';
import { PHOTO_SIDE_LABELS } from '../../types';
import type { GalleryPhoto } from '../../types';
import { t } from '../../i18n';

interface Props {
  left: GalleryPhoto;
  right: GalleryPhoto;
  onClose: () => void;
}

export function PhotoCompare({ left, right, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4">
      <button onClick={onClose} className="absolute top-4 right-4 text-white/70 hover:text-white p-2">
        <X size={24} />
      </button>
      <div className="flex gap-4 max-w-4xl w-full">
        {([left, right] as const).map((photo, i) => (
          <div key={photo.id} className="flex-1 flex flex-col items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-white/40">
              {i === 0 ? t('body.before') : t('body.after')}
            </span>
            <img src={photo.src} alt={photo.date} className="max-h-[70vh] w-full object-contain rounded-xl" />
            <div className="text-center">
              {photo.side && (
                <span className="inline-block px-2 py-0.5 mb-1 bg-orange-500/80 text-white text-xs rounded-md font-medium">
                  {PHOTO_SIDE_LABELS[photo.side]}
                </span>
              )}
              <p className="text-white/80 text-sm">{formatDate(photo.date)}</p>
              {photo.note && <p className="text-white/50 text-xs mt-0.5">{photo.note}</p>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
