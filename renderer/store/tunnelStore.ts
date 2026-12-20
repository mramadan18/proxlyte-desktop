import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { normalizeDomain, parsePort } from "../../shared/tunnelValidation";
import { electronStorage } from "./electronStorage";

export interface Tunnel {
  id: string;
  label?: string;
  port: string;
  protocol?: string;
  domainType: "random" | "custom";
  subdomain: string;
  baseDomain: string;
  status: "stopped" | "running" | "starting" | "reconnecting" | "error";
  publicUrl?: string;
  error?: string;
}

interface TunnelState {
  tunnels: Tunnel[];
  isCloudflaredInstalled: boolean;
  isAuthenticated: boolean;
  addTunnel: () => void;
  restoreTunnel: (tunnel: Tunnel, index?: number) => void;
  updateTunnel: (id: string, data: Partial<Tunnel>) => void;
  removeTunnel: (id: string) => void;
  moveTunnel: (id: string, targetId: string) => void;
  toggleTunnelStatus: (id: string) => Promise<void>;
  stopAllTunnels: () => Promise<void>;
  setupListeners: () => () => void;
  checkCloudflared: () => Promise<void>;
  checkAuth: () => Promise<void>;
  loginCloudflared: () => Promise<boolean>;
}

const defaultTunnel: Tunnel = {
  id: "default",
  port: "3000",
  domainType: "random",
  subdomain: "",
  baseDomain: "",
  status: "stopped",
};

function resetRuntime(tunnels: Tunnel[]): Tunnel[] {
  return tunnels.map((tunnel) => ({ ...tunnel, status: "stopped", publicUrl: undefined, error: undefined }));
}

export const useTunnelStore = create<TunnelState>()(
  persist(
    (set, get) => ({
      isCloudflaredInstalled: false,
      isAuthenticated: false,
      tunnels: [defaultTunnel],
      addTunnel: () => {
        set((state) => ({
          tunnels: [{ ...defaultTunnel, id: crypto.randomUUID(), port: "8080" }, ...state.tunnels],
        }));
      },
      restoreTunnel: (tunnel, index = 0) => {
        set((state) => {
          if (state.tunnels.some((entry) => entry.id === tunnel.id)) return state;
          const next = [...state.tunnels];
          const clamped = Math.max(0, Math.min(index, next.length));
          next.splice(clamped, 0, {
            ...tunnel,
            status: "stopped",
            publicUrl: undefined,
            error: undefined,
          });
          return { tunnels: next };
        });
      },
      updateTunnel: (id, data) => {
        set((state) => ({
          tunnels: state.tunnels.map((tunnel) => tunnel.id === id ? { ...tunnel, ...data } : tunnel),
        }));
      },
      removeTunnel: (id) => {
        set((state) => ({ tunnels: state.tunnels.filter((tunnel) => tunnel.id !== id) }));
      },
      moveTunnel: (id, targetId) => {
        set((state) => {
          const from = state.tunnels.findIndex((tunnel) => tunnel.id === id);
          const to = state.tunnels.findIndex((tunnel) => tunnel.id === targetId);
          if (from < 0 || to < 0 || from === to) return state;
          const tunnels = [...state.tunnels];
          const [moved] = tunnels.splice(from, 1);
          tunnels.splice(to, 0, moved);
          return { tunnels };
        });
      },
      stopAllTunnels: async () => {
        if (window.api) {
          await window.api.stopAllTunnels();
        }
        set((state) => ({ tunnels: resetRuntime(state.tunnels) }));
      },

      setupListeners: () => {
        const api = window.api;
        if (!api) return () => {};
        let disposed = false;
        let synced = false;
        const changes = new Map<string, Partial<Tunnel>>();
        const update = (id: string, patch: Partial<Tunnel>) => {
          if (!synced) changes.set(id, patch);
          if (useTunnelStore.persist.hasHydrated()) get().updateTunnel(id, patch);
        };
        const unsubscribe = [
          api.onTunnelState((id, status, url) => update(id, { status, publicUrl: url ?? undefined, error: undefined })),
          api.onTunnelError((id, error) => update(id, { status: "error", error, publicUrl: undefined })),
          api.onTunnelStoppedFromMain((id) => update(id, {
            status: "stopped", publicUrl: undefined, error: undefined,
          })),
        ];
        const sync = async () => {
          try {
            const active = await api.getTunnelStates();
            if (disposed) return;
            const states = new Map(active.map((entry) => [entry.id, entry]));
            set((store) => ({
              tunnels: store.tunnels.map((tunnel) => {
                const current = states.get(tunnel.id);
                return {
                  ...tunnel,
                  status: current?.status ?? "stopped",
                  publicUrl: current?.url ?? undefined,
                  error: undefined,
                  ...changes.get(tunnel.id),
                };
              }),
            }));
          } catch (error) {
            console.error("Failed to sync active tunnels", error);
          } finally {
            changes.clear();
            synced = true;
          }
        };
        const store = useTunnelStore.persist;
        const stopWaiting = store.hasHydrated() ? undefined : store.onFinishHydration(() => void sync());
        if (store.hasHydrated()) void sync();
        void Promise.all([get().checkCloudflared(), get().checkAuth()]).catch(console.error);
        return () => {
          disposed = true;
          stopWaiting?.();
          unsubscribe.forEach((cleanup) => cleanup());
        };
      },

      checkCloudflared: async () => {
        if (window.api) set({ isCloudflaredInstalled: await window.api.checkInstallation() });
      },
      checkAuth: async () => {
        if (window.api) set({ isAuthenticated: await window.api.checkAuth() });
      },
      loginCloudflared: async () => {
        if (!window.api) return false;
        const loggedIn = await window.api.login();
        await Promise.all([get().checkCloudflared(), get().checkAuth()]);
        return loggedIn;
      },

      toggleTunnelStatus: async (id) => {
        const { tunnels, updateTunnel, isAuthenticated } = get();
        const tunnel = tunnels.find((entry) => entry.id === id);
        if (!tunnel) return;
        try {
          if (!window.api) throw new Error("Open Proxlyte Desktop to publish a tunnel.");
          if (tunnel.status === "running" || tunnel.status === "starting" || tunnel.status === "reconnecting") {
            await window.api.stopTunnel(id);
            updateTunnel(id, { status: "stopped", publicUrl: undefined, error: undefined });
            return;
          }
          const port = parsePort(tunnel.port);
          if (!port) throw new Error("Enter a port between 1 and 65535.");
          let domain: string | undefined;
          if (tunnel.domainType === "custom") {
            if (!isAuthenticated) throw new Error("Sign in to Cloudflare first.");
            if (!tunnel.baseDomain) throw new Error("Select a domain before publishing.");
            domain = normalizeDomain([tunnel.subdomain, tunnel.baseDomain].filter(Boolean).join("."));
            if (!domain) throw new Error("Enter a valid custom hostname.");
          }
          updateTunnel(id, { status: "starting", publicUrl: undefined, error: undefined });
          if (domain) await window.api.startCustomTunnel(id, { port, domain });
          else await window.api.startQuickTunnel(id, port);
        } catch (error) {
          const message = error instanceof Error ? error.message.split("Error: ").at(-1) : String(error);
          updateTunnel(id, { status: "error", publicUrl: undefined, error: message });
        }
      },
    }),
    {
      name: "proxlyte-tunnels",
      storage: createJSONStorage(() => electronStorage),
      partialize: (state) => ({ tunnels: resetRuntime(state.tunnels) }),
      merge: (stored, current) => {
        const existing = (stored as Pick<TunnelState, "tunnels"> | undefined)?.tunnels;
        return Array.isArray(existing) ? { ...current, tunnels: resetRuntime(existing) } : current;
      },
    },
  ),
);
