import { create } from "zustand";
import { dataProcessor } from "../lib/workerClient";
import { formatClockTime } from "../workers/dataProcessorCore";

export interface LogDetail {
  method: string;
  path: string;
  headers: Record<string, string | undefined>;
  body: string;
}

export interface TunnelLog {
  id: string;
  time: string;
  type: string;
  message: string;
  tunnelId?: string;
  details?: LogDetail;
}

type TunnelLogInput = Omit<TunnelLog, "id"> & { id?: string };

/**
 * Maximum number of logs to keep in memory to prevent unbounded growth.
 */
const MAX_LOGS = 500;

interface LogsState {
  logs: TunnelLog[];
  addLog: (log: TunnelLogInput) => void;
  addLogsBatch: (entries: TunnelLogInput[]) => void;
  clearLogs: () => void;
  getCurrentTimestamp: () => string;
  setupListeners: () => () => void;
}

let clearGeneration = 0;
let nextLogSeq = 1;

function withLogId(entry: TunnelLogInput): TunnelLog {
  if (entry.id) return entry as TunnelLog;
  return { ...entry, id: `log-${nextLogSeq++}` };
}

export const useLogsStore = create<LogsState>((set, get) => ({
  logs: [],

  addLog: (log) =>
    set((state) => {
      const next = [...state.logs, withLogId(log)];
      if (next.length > MAX_LOGS) {
        return { logs: next.slice(next.length - MAX_LOGS) };
      }
      return { logs: next };
    }),

  addLogsBatch: (entries) => {
    if (entries.length === 0) return;
    set((state) => {
      const combined = state.logs.concat(entries.map(withLogId));
      if (combined.length > MAX_LOGS) {
        return { logs: combined.slice(combined.length - MAX_LOGS) };
      }
      return { logs: combined };
    });
  },

  clearLogs: () => {
    clearGeneration += 1;
    set({ logs: [] });
  },

  getCurrentTimestamp: () => formatClockTime(Date.now()),

  setupListeners: () => {
    if (typeof window === "undefined" || !window.api) return () => {};
    let disposed = false;

    const handleBatch = async (
      entries: Array<{ tunnelId: string; log: string; timestamp: number }>,
    ) => {
      if (entries.length === 0) return;
      const gen = clearGeneration;
      const processed = await dataProcessor.processLogsBatch(entries);
      if (disposed || gen !== clearGeneration) return;
      get().addLogsBatch(processed);
    };

    if (window.api.onTunnelLogsBatch) {
      const cleanup = window.api.onTunnelLogsBatch((entries) => {
        void handleBatch(entries);
      });
      return () => {
        disposed = true;
        cleanup();
      };
    }

    const cleanup = window.api.onTunnelLog((tunnelId, log) => {
      void handleBatch([{ tunnelId, log, timestamp: Date.now() }]);
    });
    return () => {
      disposed = true;
      cleanup();
    };
  },
}));
