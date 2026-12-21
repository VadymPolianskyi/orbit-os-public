import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import type { StakingPosition } from '../types';
import { getTodayISO } from '../utils/dateUtils';

type PositionInput = Omit<StakingPosition, 'id' | 'assetId' | 'updatedAt'>;

interface StakingState {
  positions: StakingPosition[];
  /** Create or replace the position for an asset — one position per asset. */
  upsertPosition: (assetId: string, data: PositionInput) => StakingPosition;
  /** Stop tracking staking for an asset. Rewards already booked are untouched. */
  removePosition: (assetId: string) => void;
  importPositions: (items: StakingPosition[]) => void;
}

export const useStakingStore = create<StakingState>()(
  persist(
    (set, get) => ({
      positions: [],
      upsertPosition: (assetId, data) => {
        const existing = get().positions.find((p) => p.assetId === assetId);
        const position: StakingPosition = {
          id: existing?.id ?? nanoid(),
          assetId,
          ...data,
          updatedAt: getTodayISO(),
        };
        set({
          positions: existing
            ? get().positions.map((p) => (p.assetId === assetId ? position : p))
            : [...get().positions, position],
        });
        return position;
      },
      removePosition: (assetId) => {
        set({ positions: get().positions.filter((p) => p.assetId !== assetId) });
      },
      importPositions: (items) => {
        set({ positions: [...get().positions, ...items] });
      },
    }),
    {
      name: 'investment-staking',
      // v1: first explicit version — same shape as the unversioned (v0) blobs,
      // so migrate is identity. Bump + transform here on any future shape change.
      version: 1,
      migrate: (persisted) => persisted as StakingState,
    }
  )
);
