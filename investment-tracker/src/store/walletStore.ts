import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { nanoid } from './nanoid';
import type { Caixinha, Currency, Wallet } from '../types';

interface WalletState {
  wallets: Wallet[];
  addWallet: (name: string, defaultCurrency?: Currency) => Wallet;
  updateWallet: (id: string, data: Partial<Pick<Wallet, 'name' | 'defaultCurrency'>>) => void;
  /** Adds a caixinha (a labelled pot) inside a wallet. Returns it, or undefined for an unknown wallet / blank or duplicate name. */
  addCaixinha: (walletId: string, name: string) => Caixinha | undefined;
  renameCaixinha: (walletId: string, caixinhaId: string, name: string) => void;
  /** Removes the caixinha's label only; callers move its transactions back to the main balance first (see `useTransactionStore.clearCaixinha`). */
  removeCaixinha: (walletId: string, caixinhaId: string) => void;
  toggleWalletHidden: (id: string) => void;
  deleteWallet: (id: string) => void;
}

export const useWalletStore = create<WalletState>()(
  persist(
    (set, get) => ({
      wallets: [],
      addWallet: (name, defaultCurrency) => {
        const wallet: Wallet = {
          id: nanoid(),
          name,
          ...(defaultCurrency ? { defaultCurrency } : {}),
        };
        set({ wallets: [...get().wallets, wallet] });
        return wallet;
      },
      addCaixinha: (walletId, name) => {
        const wallet = get().wallets.find((w) => w.id === walletId);
        const clean = name.trim();
        if (!wallet || !clean) return undefined;
        const existing = wallet.caixinhas ?? [];
        if (existing.some((c) => c.name.toLowerCase() === clean.toLowerCase())) return undefined;
        const caixinha: Caixinha = { id: nanoid(), name: clean };
        set({ wallets: get().wallets.map((w) => (w.id === walletId ? { ...w, caixinhas: [...existing, caixinha] } : w)) });
        return caixinha;
      },
      renameCaixinha: (walletId, caixinhaId, name) => {
        const clean = name.trim();
        if (!clean) return;
        set({
          wallets: get().wallets.map((w) =>
            w.id === walletId
              ? { ...w, caixinhas: (w.caixinhas ?? []).map((c) => (c.id === caixinhaId ? { ...c, name: clean } : c)) }
              : w
          ),
        });
      },
      removeCaixinha: (walletId, caixinhaId) => {
        set({
          wallets: get().wallets.map((w) =>
            w.id === walletId ? { ...w, caixinhas: (w.caixinhas ?? []).filter((c) => c.id !== caixinhaId) } : w
          ),
        });
      },
      updateWallet: (id, data) => {
        set({ wallets: get().wallets.map((w) => (w.id === id ? { ...w, ...data } : w)) });
      },
      toggleWalletHidden: (id) => {
        set({ wallets: get().wallets.map((w) => (w.id === id ? { ...w, hidden: !w.hidden } : w)) });
      },
      deleteWallet: (id) => {
        set({ wallets: get().wallets.filter((w) => w.id !== id) });
      },
    }),
    {
      name: 'investment-wallets',
      // v1: first explicit version — same shape as the unversioned (v0) blobs,
      // so migrate is identity. Bump + transform here on any future shape change.
      version: 1,
      migrate: (persisted) => persisted as WalletState,
    }
  )
);
