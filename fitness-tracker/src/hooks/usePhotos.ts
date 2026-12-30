import { useCallback, useEffect, useMemo, useState } from 'react';
import { SYNC_ENABLED } from '../sync/appSync';
import { usePhotoStore } from '../store/photoStore';
import * as library from '../utils/photoLibrary';
import type { BodyPhoto, LocalPhoto, PhotoRow } from '../types';
import { t } from '../i18n';

function message(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? `${fallback} ${err.message}` : fallback;
}

const NONE: PhotoRow[] = [];

/**
 * Progress photos (utils/photoLibrary.ts). Failures never throw into the component: they land in
 * `error`, and the mutating actions resolve to `false` so callers can keep their UI state.
 */
export function usePhotos() {
  const synced = usePhotoStore((s) => s.photos);
  const list = SYNC_ENABLED ? synced : NONE;
  const [local, setLocal] = useState<LocalPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState<{ done: number; total: number } | null>(null);

  const reload = useCallback(async () => {
    try {
      setLocal(await library.loadLocalOnly());
    } catch (err) {
      setError(message(err, t('goals.photoLoad')));
    }
  }, []);

  // Initial load: state is set from the async callback, and skipped if the component
  // unmounted before the browser's storage answered.
  useEffect(() => {
    let active = true;
    library.loadLocalOnly().then(
      (all) => {
        if (active) setLocal(all);
      },
      (err) => {
        if (active) setError(message(err, t('goals.photoLoad')));
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const photos = useMemo(() => library.gallery(list, local), [list, local]);

  const run = useCallback(
    async (action: () => Promise<void>, fallback: string): Promise<boolean> => {
      try {
        await action();
        setError(null);
      } catch (err) {
        setError(message(err, fallback));
        return false;
      }
      await reload();
      return true;
    },
    [reload]
  );

  const addPhoto = useCallback((photo: BodyPhoto) => run(() => library.addPhoto(photo), t('goals.photoSave')), [run]);
  const deletePhoto = useCallback((id: string) => run(() => library.deletePhoto(id), t('goals.photoDelete')), [run]);

  const moveLocal = useCallback(async () => {
    setError(null);
    setMoving({ done: 0, total: 0 });
    try {
      const { failed, reason } = await library.moveLocalPhotos((done, total) => setMoving({ done, total }));
      if (failed > 0) setError(`${t('body.move.failed', { count: failed })} ${reason ?? ''}`.trim());
    } catch (err) {
      setError(message(err, t('goals.photoSave')));
    }
    await reload();
    setMoving(null);
  }, [reload]);

  const clearError = useCallback(() => setError(null), []);

  return { photos, error, clearError, addPhoto, deletePhoto, moveLocal, moving };
}
