import type { TrafficRequestLog } from "../services/ProxyManager";

export type TunnelStatus = "starting" | "running" | "reconnecting";

export interface ActiveTunnelInfo {
  id: string;
  url: string | null;
  status: TunnelStatus;
  port: number;
}

export interface TunnelWorkerSettings {
  autoReconnect: boolean;
  notifications: boolean;
  captureTrafficBodies: boolean;
}

export interface CloudflaredRuntimeConfig {
  isPackaged: boolean;
  resourcesPath?: string;
  userDataPath: string;
}

export interface TunnelLogBatchItem {
  tunnelId: string;
  log: string;
  timestamp: number;
}

export type TunnelWorkerRequest =
  | {
      type: "init";
      id: number;
      config: CloudflaredRuntimeConfig;
      settings: TunnelWorkerSettings;
    }
  | {
      type: "update-settings";
      settings: Partial<TunnelWorkerSettings>;
    }
  | { type: "check-auth"; id: number }
  | { type: "check-installation"; id: number }
  | { type: "login"; id: number }
  | { type: "start-quick-tunnel"; id: number; tunnelId: string; port: number }
  | {
      type: "start-custom-tunnel";
      id: number;
      tunnelId: string;
      domain: string;
      port: number;
    }
  | { type: "stop-tunnel"; id: number; tunnelId: string }
  | { type: "stop-all-tunnels"; id: number }
  | { type: "replay-request"; id: number; requestId: string }
  | { type: "shutdown"; id: number };

export type TunnelWorkerResponse =
  | { type: "rpc-result"; id: number; ok: true; value: unknown }
  | { type: "rpc-result"; id: number; ok: false; error: string }
  | {
      type: "tunnel-state";
      tunnelId: string;
      port: number;
      status: TunnelStatus;
      url: string | null;
    }
  | { type: "tunnel-url"; tunnelId: string; url: string }
  | { type: "tunnel-error"; tunnelId: string; reason: string }
  | { type: "tunnel-stopped"; tunnelId: string }
  | { type: "tunnel-logs-batch"; logs: TunnelLogBatchItem[] }
  | { type: "traffic-requests-batch"; logs: TrafficRequestLog[] }
  | { type: "traffic-data"; download: number; upload: number }
  | { type: "notify"; title: string; body: string };
