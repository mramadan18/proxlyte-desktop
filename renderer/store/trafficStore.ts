import { create } from "zustand";
import { dataProcessor } from "../lib/workerClient";

export interface TrafficRequestLog {
  id: string;
  tunnelId: string;
  timestamp: number;
  method: string;
  path: string;
  reqHeaders: Record<string, string | string[] | undefined>;
  reqBody: string;
  statusCode?: number;
  resHeaders?: Record<string, string | string[] | undefined>;
  resBody?: string;
  latency?: number;
  replayable: boolean;
}

const MAX_REQUESTS = 200;

interface TrafficState {
  requests: TrafficRequestLog[];
  activeRequestId: string | null;
  addRequest: (log: TrafficRequestLog) => void;
  addRequestsBatch: (logs: TrafficRequestLog[]) => void;
  clearRequests: () => void;
  setActiveRequestId: (id: string | null) => void;
  setupListeners: () => () => void;
}

export const useTrafficStore = create<TrafficState>((set, get) => ({
  requests: [],
  activeRequestId: null,
  addRequest: (log) => {
    dataProcessor.syncTrafficAdd([log]);
    set((state) => {
      const newRequests = [log, ...state.requests];
      if (newRequests.length > MAX_REQUESTS) {
        newRequests.length = MAX_REQUESTS;
      }
      return { requests: newRequests };
    });
  },
  addRequestsBatch: (logs) => {
    if (logs.length === 0) return;
    dataProcessor.syncTrafficAdd(logs);
    set((state) => {
      const reversed: TrafficRequestLog[] = [];
      for (let i = logs.length - 1; i >= 0; i--) {
        reversed.push(logs[i]);
      }
      const next = reversed.concat(state.requests);
      if (next.length > MAX_REQUESTS) {
        next.length = MAX_REQUESTS;
      }
      return { requests: next };
    });
  },
  clearRequests: () => {
    dataProcessor.syncTrafficClear();
    set({ requests: [], activeRequestId: null });
  },
  setActiveRequestId: (id) => set({ activeRequestId: id }),
  setupListeners: () => {
    if (typeof window === "undefined" || !window.api) return () => {};

    if (window.api.onTrafficRequestsBatch) {
      return window.api.onTrafficRequestsBatch((logs: TrafficRequestLog[]) => {
        get().addRequestsBatch(logs);
      });
    }
    if (window.api.onTrafficRequest) {
      return window.api.onTrafficRequest((log: TrafficRequestLog) => {
        get().addRequest(log);
      });
    }
    return () => {};
  },
}));
