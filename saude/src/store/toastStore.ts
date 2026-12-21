import { create } from 'zustand';
import { t, type TKey } from '../i18n';

export interface Toast {
  id: number;
  text: string;
  tone?: 'ok' | 'error';
  action?: { label: string; run: () => void };
}

interface ToastState {
  toasts: Toast[];
  push: (t: Omit<Toast, 'id'>) => void;
  dismiss: (id: number) => void;
}

let next = 1;

export const useToasts = create<ToastState>()((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = next++;
    set({ toasts: [...get().toasts, { ...t, id }] });
    setTimeout(() => get().dismiss(id), t.action ? 6000 : 3500);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
}));

export const toast = (text: string, extra: Partial<Omit<Toast, 'id' | 'text'>> = {}) => useToasts.getState().push({ text, ...extra });
// The server answers in English; these are the messages a person can actually run into.
const SERVER_ERRORS: Record<string, TKey> = {
  'Already being processed': 'err.busy',
  'file larger than 25 MB': 'err.tooLarge',
  'empty file': 'err.emptyFile',
  'Not a valid backup file (zip)': 'err.notZip',
  'Backup has no data.json': 'err.noData',
  'Backup data.json is not valid JSON': 'err.badJson',
  'Not a Saúde backup': 'err.notSaude',
  'No proposal waiting': 'err.noProposal',
  'Document is in the trash': 'err.trash',
  'Failed to fetch': 'err.network',
  'Load failed': 'err.network',
};

/** An error's message in the UI language when it's a known one; otherwise as it came. */
export function errorText(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const key = SERVER_ERRORS[message] ?? (/ not found$/i.test(message) ? 'err.notFound' : undefined);
  return key ? t(key) : message;
}

export const toastError = (err: unknown) => toast(errorText(err), { tone: 'error' });
