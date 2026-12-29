import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { guardedStorage } from '../utils/guardedStorage';
import { nanoid } from './nanoid';
import { FOREIGN_WALLET_PREFIX } from '../selectors/walletSelectors';
import { personName } from '../sync/people';
import type { ForeignTopUp, ForeignWallet } from '../types/foreignWallet';

interface ForeignWalletState {
  wallets: ForeignWallet[];
  addWallet: (w: Omit<ForeignWallet, 'id' | 'topUps'>) => string;
  updateWallet: (id: string, w: Partial<Omit<ForeignWallet, 'id'>>) => void;
  deleteWallet: (id: string) => void;
  addTopUp: (walletId: string, topUp: Omit<ForeignTopUp, 'id'>) => void;
  updateTopUp: (walletId: string, id: string, topUp: Omit<ForeignTopUp, 'id'>) => void;
  deleteTopUp: (walletId: string, id: string) => void;
  importData: (wallets: ForeignWallet[]) => void;
}

export const useForeignWalletStore = create<ForeignWalletState>()(
  persist(
    (set) => {
      const patch = (id: string, f: (w: ForeignWallet) => ForeignWallet) =>
        set((s) => ({ wallets: s.wallets.map((w) => (w.id === id ? f(w) : w)) }));
      return {
        wallets: [],
        addWallet: (w) => {
          const id = `${FOREIGN_WALLET_PREFIX}${nanoid()}`;
          set((s) => ({ wallets: [...s.wallets, { ...w, id, topUps: [] }] }));
          return id;
        },
        updateWallet: (id, w) => patch(id, (x) => ({ ...x, ...w })),
        deleteWallet: (id) => set((s) => ({ wallets: s.wallets.filter((w) => w.id !== id) })),
        addTopUp: (walletId, topUp) => patch(walletId, (w) => ({ ...w, topUps: [...w.topUps, { ...topUp, id: nanoid() }] })),
        updateTopUp: (walletId, id, topUp) => patch(walletId, (w) => ({ ...w, topUps: w.topUps.map((x) => (x.id === id ? { ...topUp, id } : x)) })),
        deleteTopUp: (walletId, id) => patch(walletId, (w) => ({ ...w, topUps: w.topUps.filter((x) => x.id !== id) })),
        importData: (wallets) => set({ wallets }),
      };
    },
    {
      name: 'finance-foreign-wallets',
      storage: createJSONStorage(() => guardedStorage),
      version: 1,
      migrate: (persisted) => persisted as ForeignWalletState,
    }
  )
);

/** What to call a wallet id on screen: the card's name, or the person's first name. */
export function walletLabel(id: string): string {
  return useForeignWalletStore.getState().wallets.find((w) => w.id === id)?.name ?? personName(id).split(' ')[0];
}
