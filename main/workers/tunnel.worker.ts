import { CloudflaredService } from "../services/CloudflaredService";
import type { TrafficRequestLog } from "../services/ProxyManager";
import { TunnelEngine } from "../services/TunnelEngine";
import type {
  TunnelLogBatchItem,
  TunnelWorkerRequest,
  TunnelWorkerResponse,
  TunnelWorkerSettings,
} from "./tunnelProtocol";

const LOG_FLUSH_MS = 75;
const LOG_BATCH_LIMIT = 40;
const TRAFFIC_FLUSH_MS = 75;
const TRAFFIC_BATCH_LIMIT = 25;

const port = process.parentPort;
if (!port) {
  throw new Error("tunnel.worker.ts must be run inside an Electron UtilityProcess.");
}

function post(message: TunnelWorkerResponse) {
  port.postMessage(message);
}

let settings: TunnelWorkerSettings = {
  autoReconnect: true,
  notifications: true,
  captureTrafficBodies: false,
};

let pendingLogs: TunnelLogBatchItem[] = [];
let logFlushTimer: NodeJS.Timeout | undefined;
let pendingTraffic: TrafficRequestLog[] = [];
let trafficFlushTimer: NodeJS.Timeout | undefined;

function flushLogs() {
  if (logFlushTimer) {
    clearTimeout(logFlushTimer);
    logFlushTimer = undefined;
  }
  if (!pendingLogs.length) return;
  const logs = pendingLogs;
  pendingLogs = [];
  post({ type: "tunnel-logs-batch", logs });
}

function flushTraffic() {
  if (trafficFlushTimer) {
    clearTimeout(trafficFlushTimer);
    trafficFlushTimer = undefined;
  }
  if (!pendingTraffic.length) return;
  const logs = pendingTraffic;
  pendingTraffic = [];
  post({ type: "traffic-requests-batch", logs });
}

function queueLog(tunnelId: string, log: string) {
  pendingLogs.push({ tunnelId, log, timestamp: Date.now() });
  if (pendingLogs.length >= LOG_BATCH_LIMIT) {
    flushLogs();
  } else if (!logFlushTimer) {
    logFlushTimer = setTimeout(flushLogs, LOG_FLUSH_MS);
  }
}

function queueTraffic(log: TrafficRequestLog) {
  pendingTraffic.push(log);
  if (pendingTraffic.length >= TRAFFIC_BATCH_LIMIT) {
    flushTraffic();
  } else if (!trafficFlushTimer) {
    trafficFlushTimer = setTimeout(flushTraffic, TRAFFIC_FLUSH_MS);
  }
}

const engine = new TunnelEngine(
  {
    onState: (tunnel) => {
      post({
        type: "tunnel-state",
        tunnelId: tunnel.id,
        port: tunnel.port,
        status: tunnel.status,
        url: tunnel.url,
      });
    },
    onUrl: (tunnelId, url) => {
      post({ type: "tunnel-url", tunnelId, url });
    },
    onLog: (tunnelId, line) => {
      queueLog(tunnelId, line);
    },
    onError: (tunnelId, reason) => {
      flushLogs();
      flushTraffic();
      post({ type: "tunnel-error", tunnelId, reason });
    },
    onStopped: (tunnelId) => {
      flushLogs();
      flushTraffic();
      post({ type: "tunnel-stopped", tunnelId });
    },
    onTrafficRequest: (log) => {
      queueTraffic(log);
    },
    onTrafficData: (download, upload) => {
      post({ type: "traffic-data", download, upload });
    },
    onNotify: (title, body) => {
      post({ type: "notify", title, body });
    },
  },
  (key) => settings[key],
);

async function handleRpc(request: Exclude<TunnelWorkerRequest, { type: "update-settings" }>): Promise<unknown> {
  switch (request.type) {
    case "init":
      CloudflaredService.configure(request.config);
      settings = { ...request.settings };
      return true;
    case "check-auth":
      return engine.checkAuth();
    case "check-installation":
      return engine.checkInstallation();
    case "login":
      return engine.login();
    case "start-quick-tunnel":
      return engine.startQuick(request.tunnelId, request.port);
    case "start-custom-tunnel":
      return engine.startCustomAsync(request.tunnelId, request.domain, request.port);
    case "stop-tunnel":
      engine.stopTunnel(request.tunnelId);
      return true;
    case "stop-all-tunnels":
      engine.stopAllTunnels();
      return true;
    case "replay-request":
      return engine.replayRequest(request.requestId);
    case "shutdown":
      engine.cleanup();
      flushLogs();
      flushTraffic();
      return true;
  }
}

port.on("message", async (event) => {
  const message = event.data as TunnelWorkerRequest;
  if (!message || typeof message !== "object") return;

  if (message.type === "update-settings") {
    settings = { ...settings, ...message.settings };
    return;
  }

  try {
    const value = await handleRpc(message);
    post({ type: "rpc-result", id: message.id, ok: true, value });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    post({ type: "rpc-result", id: message.id, ok: false, error: reason });
  }
});

const shutdownAndExit = () => {
  engine.cleanup();
  flushLogs();
  flushTraffic();
  process.exit(0);
};

process.on("SIGTERM", shutdownAndExit);
process.on("SIGINT", shutdownAndExit);
