import type { StateStorage } from "zustand/middleware";

const WRITE_DEBOUNCE_MS = 250;

const pendingWrites = new Map<string, string>();
const writeTimers = new Map<string, ReturnType<typeof setTimeout>>();
let flushHookRegistered = false;

function flushKey(name: string) {
  const timer = writeTimers.get(name);
  if (timer) {
    clearTimeout(timer);
    writeTimers.delete(name);
  }
  const value = pendingWrites.get(name);
  if (value === undefined) return;
  pendingWrites.delete(name);
  if (typeof window !== "undefined" && window.api) {
    void window.api.storeSet(name, value).catch(console.error);
  }
}

function flushAllPending() {
  for (const name of Array.from(pendingWrites.keys())) {
    flushKey(name);
  }
}

function ensureFlushHook() {
  if (flushHookRegistered || typeof window === "undefined") return;
  flushHookRegistered = true;
  window.addEventListener("beforeunload", flushAllPending);
  window.addEventListener("pagehide", flushAllPending);
}

export const electronStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (typeof window === "undefined" || !window.api) return null;
    if (pendingWrites.has(name)) {
      return pendingWrites.get(name) ?? null;
    }
    const value = await window.api.storeGet(name);
    return typeof value === "string" ? value : null;
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (typeof window === "undefined" || !window.api) return;
    ensureFlushHook();
    pendingWrites.set(name, value);
    const existing = writeTimers.get(name);
    if (existing) clearTimeout(existing);
    writeTimers.set(
      name,
      setTimeout(() => {
        flushKey(name);
      }, WRITE_DEBOUNCE_MS),
    );
  },
  removeItem: async (name: string): Promise<void> => {
    const existing = writeTimers.get(name);
    if (existing) {
      clearTimeout(existing);
      writeTimers.delete(name);
    }
    pendingWrites.delete(name);
    if (typeof window !== "undefined" && window.api) {
      await window.api.storeDelete(name);
    }
  },
};
