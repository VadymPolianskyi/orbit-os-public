import { create } from 'zustand';

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'success';
  action?: { label: string; onClick: () => void };
}

interface ToastState {
  toasts: Toast[];
  push: (message: string, opts?: { tone?: Toast['tone']; action?: Toast['action']; duration?: number }) => number;
  dismiss: (id: number) => void;
}

const MAX_VISIBLE = 3;
let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export const useToastStore = create<ToastState>()((set, get) => ({
  toasts: [],
  push: (message, opts = {}) => {
    const id = nextId++;
    const toast: Toast = { id, message, tone: opts.tone ?? 'info', action: opts.action };
    set({ toasts: [...get().toasts, toast].slice(-MAX_VISIBLE) });
    // A toast with an action (Undo) stays a little longer so it can actually be used.
    timers.set(id, setTimeout(() => get().dismiss(id), opts.duration ?? (opts.action ? 7000 : 3500)));
    return id;
  },
  dismiss: (id) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

/** Fire-and-forget helper for code outside React. */
export const toast = (message: string, opts?: Parameters<ToastState['push']>[1]) => useToastStore.getState().push(message, opts);
