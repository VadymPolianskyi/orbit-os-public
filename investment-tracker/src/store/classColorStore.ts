import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AssetClass } from '../types';
import { CLASS_COLORS } from '../utils/classColors';

interface ClassColorState {
  /** Only the classes the user changed; everything else uses CLASS_COLORS. */
  overrides: Partial<Record<AssetClass, string>>;
  setColor: (cls: AssetClass, color: string) => void;
  resetColor: (cls: AssetClass) => void;
  resetAll: () => void;
}

export const useClassColorStore = create<ClassColorState>()(
  persist(
    (set) => ({
      overrides: {},
      setColor: (cls, color) => set((s) => ({ overrides: { ...s.overrides, [cls]: color } })),
      resetColor: (cls) =>
        set((s) => {
          const next = { ...s.overrides };
          delete next[cls];
          return { overrides: next };
        }),
      resetAll: () => set({ overrides: {} }),
    }),
    { name: 'investment-class-colors', version: 1 }
  )
);

/** The colour of every asset class: the user's choice, else the default. */
export function useClassColors(): Record<AssetClass, string> {
  const overrides = useClassColorStore((s) => s.overrides);
  return { ...CLASS_COLORS, ...overrides };
}
