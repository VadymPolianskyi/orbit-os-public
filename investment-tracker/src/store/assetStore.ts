import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import type { AssetDef, AssetClass } from '../types';

interface AssetState {
  assets: AssetDef[];
  addAsset: (
    symbol: string,
    assetClass: AssetClass,
    currentPrice?: number,
    description?: string,
    /** Optional classification overrides (and, for Stock/Crypto, bilingual description + references) — omitted, `classifyAsset` derives instrument/sector. */
    extra?: Pick<AssetDef, 'instrument' | 'sector' | 'descriptionEn' | 'descriptionUa' | 'references'>,
  ) => AssetDef;
  updateAsset: (id: string, data: Partial<Omit<AssetDef, 'id'>>) => void;
  deleteAsset: (id: string) => void;
}

export const useAssetStore = create<AssetState>()(
  persist(
    (set, get) => ({
      assets: [],
      addAsset: (symbol, assetClass, currentPrice, description, extra) => {
        const asset: AssetDef = { id: nanoid(), symbol, assetClass, currentPrice, description, ...extra };
        set({ assets: [...get().assets, asset] });
        return asset;
      },
      updateAsset: (id, data) => {
        set({ assets: get().assets.map((a) => (a.id === id ? { ...a, ...data } : a)) });
      },
      deleteAsset: (id) => {
        set({ assets: get().assets.filter((a) => a.id !== id) });
      },
    }),
    {
      name: 'investment-assets',
      // v1: first explicit version — same shape as the unversioned (v0) blobs,
      // so migrate is identity. Bump + transform here on any future shape change.
      version: 1,
      migrate: (persisted) => persisted as AssetState,
    }
  )
);
