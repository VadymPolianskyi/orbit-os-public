import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { PhotoRow } from '../types';

// The list of progress photos, synced like every other store. The pictures themselves are files on
// the sync server (sync/serverFiles.ts); go through utils/photoLibrary.ts, which keeps both in step.

interface PhotoStore {
  photos: PhotoRow[];
  addPhoto: (row: PhotoRow) => void;
  removePhoto: (id: string) => void;
  replaceAll: (photos: PhotoRow[]) => void;
}

export const usePhotoStore = create<PhotoStore>()(
  persist(
    (set, get) => ({
      photos: [],
      addPhoto: (row) => set({ photos: [...get().photos.filter((p) => p.id !== row.id), row] }),
      removePhoto: (id) => set({ photos: get().photos.filter((p) => p.id !== id) }),
      replaceAll: (photos) => set({ photos }),
    }),
    { name: 'fitness-photos', version: 1 }
  )
);
