import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';

interface SuggestionState {
  dismissedSignatures: string[];
  dismissSuggestion: (signature: string) => void;
}

// Tracks which recurring-expense suggestions the user has said "no thanks" to
// (see selectors/recurringSuggestions.ts) so a dismissed pattern doesn't keep
// reappearing every time it's re-detected.
export const useSuggestionStore = create<SuggestionState>()(
  persist(
    (set, get) => ({
      dismissedSignatures: [],
      dismissSuggestion: (signature) => {
        if (get().dismissedSignatures.includes(signature)) return;
        set((s) => ({ dismissedSignatures: [...s.dismissedSignatures, signature] }));
      },
    }),
    {
      name: 'finance-suggestions',
      storage: createJSONStorage(() => guardedStorage),
      // No schema change yet — v1 only establishes a migrate hook for the next one.
      version: 1,
      migrate: (persisted) => persisted as SuggestionState,
    }
  )
);
