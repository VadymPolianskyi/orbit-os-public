import { useCallback, useEffect, useState } from 'react';
import { deletePhotoById, loadPhotos, putPhoto } from '../utils/photoDb';
import type { BodyPhoto } from '../types';
import { t } from '../i18n';

function message(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? `${fallback} ${err.message}` : fallback;
}

/**
 * Body photos from IndexedDB (`utils/photoDb.ts`, one shared connection).
 * Failures never throw into the component: they land in `error`, and the
 * mutating actions resolve to `false` so callers can keep their UI state.
 */
export function usePhotos() {
  const [photos, setPhotos] = useState<BodyPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setPhotos(await loadPhotos());
      setError(null);
    } catch (err) {
      setError(message(err, t('goals.photoLoad')));
    }
  }, []);

  // Initial load — state is set from the async callback, and skipped if the
  // component unmounted before IndexedDB answered.
  useEffect(() => {
    let active = true;
    loadPhotos().then(
      (all) => {
        if (active) setPhotos(all);
      },
      (err) => {
        if (active) setError(message(err, t('goals.photoLoad')));
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const addPhoto = useCallback(
    async (photo: BodyPhoto): Promise<boolean> => {
      try {
        await putPhoto(photo);
      } catch (err) {
        setError(message(err, t('goals.photoSave')));
        return false;
      }
      await reload();
      return true;
    },
    [reload]
  );

  const deletePhoto = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        await deletePhotoById(id);
      } catch (err) {
        setError(message(err, t('goals.photoDelete')));
        return false;
      }
      await reload();
      return true;
    },
    [reload]
  );

  const clearError = useCallback(() => setError(null), []);

  return { photos, error, clearError, addPhoto, deletePhoto, reload };
}
