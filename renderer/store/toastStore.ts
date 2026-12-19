import { create } from "zustand";

export type ToastTone = "neutral" | "success" | "warning" | "danger";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
  durationMs: number;
  action?: ToastAction;
}

interface ToastState {
  toasts: ToastItem[];
  pushToast: (input: Omit<ToastItem, "id" | "durationMs"> & { durationMs?: number }) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

let toastSeq = 1;

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  pushToast: ({ durationMs = 3600, ...rest }) => {
    const id = `toast-${toastSeq++}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, durationMs, ...rest }],
    }));
    return id;
  },
  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
  clearToasts: () => set({ toasts: [] }),
}));
