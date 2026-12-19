import { contextBridge, ipcRenderer } from "electron";

const api = {
  // Window controls
  minimize: () => ipcRenderer.send("window-minimize"),
  maximize: () => ipcRenderer.send("window-maximize"),
  close: () => ipcRenderer.send("window-close"),
  isMaximized: () => ipcRenderer.invoke("is-window-maximized"),

  // Tunnel controls
  checkAuth: () => ipcRenderer.invoke("check-auth"),
  checkInstallation: () => ipcRenderer.invoke("check-installation"),
  login: () => ipcRenderer.invoke("cloudflared-login"),
  startQuickTunnel: (tunnelId: string, port: number) =>
    ipcRenderer.invoke("start-quick-tunnel", tunnelId, port),
  startCustomTunnel: (
    tunnelId: string,
    params: { domain: string; port: number },
  ) => ipcRenderer.invoke("start-custom-tunnel", tunnelId, params),
  stopTunnel: (tunnelId: string) => ipcRenderer.invoke("stop-tunnel", tunnelId),
  stopAllTunnels: () => ipcRenderer.invoke("stop-all-tunnels"),
  getActiveTunnels: () => ipcRenderer.invoke("get-active-tunnels"),
  getTunnelStates: (): Promise<Array<{
    id: string;
    url: string | null;
    status: "starting" | "running" | "reconnecting";
    port: number;
  }>> => ipcRenderer.invoke("get-tunnel-states"),
  replayRequest: (id: string): Promise<number> => ipcRenderer.invoke("replay-request", id),

  // Events
  onMaximized: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("window-maximized", handler);
    return () => ipcRenderer.removeListener("window-maximized", handler);
  },
  onUnmaximized: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("window-unmaximized", handler);
    return () => ipcRenderer.removeListener("window-unmaximized", handler);
  },
  onTunnelUrl: (callback: (tunnelId: string, url: string) => void) => {
    const handler = (_event: any, tunnelId: string, url: string) =>
      callback(tunnelId, url);
    ipcRenderer.on("tunnel-url", handler);
    return () => ipcRenderer.removeListener("tunnel-url", handler);
  },
  onTunnelState: (callback: (
    id: string, status: "starting" | "running" | "reconnecting", url: string | null,
  ) => void) => {
    const handler = (_event: unknown, id: string, status: "starting" | "running" | "reconnecting", url: string | null) =>
      callback(id, status, url);
    ipcRenderer.on("tunnel-state", handler);
    return () => ipcRenderer.removeListener("tunnel-state", handler);
  },
  onTunnelLog: (callback: (tunnelId: string, log: string) => void) => {
    const singleHandler = (_event: unknown, tunnelId: string, log: string) =>
      callback(tunnelId, log);
    const batchHandler = (
      _event: unknown,
      logs: Array<{ tunnelId: string; log: string; timestamp?: number }>,
    ) => {
      for (const entry of logs) callback(entry.tunnelId, entry.log);
    };
    ipcRenderer.on("tunnel-log", singleHandler);
    ipcRenderer.on("tunnel-logs-batch", batchHandler);
    return () => {
      ipcRenderer.removeListener("tunnel-log", singleHandler);
      ipcRenderer.removeListener("tunnel-logs-batch", batchHandler);
    };
  },
  onTunnelLogsBatch: (
    callback: (logs: Array<{ tunnelId: string; log: string; timestamp: number }>) => void,
  ) => {
    const batchHandler = (
      _event: unknown,
      logs: Array<{ tunnelId: string; log: string; timestamp: number }>,
    ) => callback(logs);
    const singleHandler = (_event: unknown, tunnelId: string, log: string) =>
      callback([{ tunnelId, log, timestamp: Date.now() }]);
    ipcRenderer.on("tunnel-logs-batch", batchHandler);
    ipcRenderer.on("tunnel-log", singleHandler);
    return () => {
      ipcRenderer.removeListener("tunnel-logs-batch", batchHandler);
      ipcRenderer.removeListener("tunnel-log", singleHandler);
    };
  },
  onTunnelError: (callback: (tunnelId: string, error: string) => void) => {
    const handler = (_event: any, tunnelId: string, error: string) =>
      callback(tunnelId, error);
    ipcRenderer.on("tunnel-error", handler);
    return () => ipcRenderer.removeListener("tunnel-error", handler);
  },
  onTunnelStoppedFromMain: (callback: (tunnelId: string) => void) => {
    const handler = (_event: any, tunnelId: string) => callback(tunnelId);
    ipcRenderer.on("tunnel-stopped-from-main", handler);
    return () =>
      ipcRenderer.removeListener("tunnel-stopped-from-main", handler);
  },
  onTrafficData: (callback: (download: number, upload: number) => void) => {
    const handler = (_event: any, download: number, upload: number) =>
      callback(download, upload);
    ipcRenderer.on("traffic-data", handler);
    return () => ipcRenderer.removeListener("traffic-data", handler);
  },
  onTrafficRequest: (callback: (log: any) => void) => {
    const singleHandler = (_event: unknown, log: any) => callback(log);
    const batchHandler = (_event: unknown, logs: any[]) => {
      for (const log of logs) callback(log);
    };
    ipcRenderer.on("traffic-request-logged", singleHandler);
    ipcRenderer.on("traffic-requests-batch", batchHandler);
    return () => {
      ipcRenderer.removeListener("traffic-request-logged", singleHandler);
      ipcRenderer.removeListener("traffic-requests-batch", batchHandler);
    };
  },
  onTrafficRequestsBatch: (callback: (logs: any[]) => void) => {
    const batchHandler = (_event: unknown, logs: any[]) => callback(logs);
    const singleHandler = (_event: unknown, log: any) => callback([log]);
    ipcRenderer.on("traffic-requests-batch", batchHandler);
    ipcRenderer.on("traffic-request-logged", singleHandler);
    return () => {
      ipcRenderer.removeListener("traffic-requests-batch", batchHandler);
      ipcRenderer.removeListener("traffic-request-logged", singleHandler);
    };
  },

  // Storage & System
  openExternal: (url: string) => ipcRenderer.invoke("open-external", url),
  getAppInfo: (): Promise<{
    name: string;
    version: string;
    electron: string;
    chrome: string;
    node: string;
    platform: string;
    arch: string;
  }> => ipcRenderer.invoke("get-app-info"),
  storeGet: (key: string) => ipcRenderer.invoke("store-get", key),
  storeSet: (key: string, val: any) =>
    ipcRenderer.invoke("store-set", key, val),
  storeDelete: (key: string) => ipcRenderer.invoke("store-delete", key),
  setLoginItem: (openAtLogin: boolean) =>
    ipcRenderer.invoke("set-login-item", openAtLogin),

  // Updates
  checkForUpdates: () => ipcRenderer.send("check-for-updates"),
  installUpdate: () => ipcRenderer.send("install-update"),
  onUpdateChecking: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("update-checking", handler);
    return () => ipcRenderer.removeListener("update-checking", handler);
  },
  onUpdateMessage: (callback: (message: string) => void) => {
    const handler = (_event: any, message: string) => callback(message);
    ipcRenderer.on("update-message", handler);
    return () => ipcRenderer.removeListener("update-message", handler);
  },
  onUpdateAvailable: (callback: (info: any) => void) => {
    const handler = (_event: any, info: any) => callback(info);
    ipcRenderer.on("update-available", handler);
    return () => ipcRenderer.removeListener("update-available", handler);
  },
  onUpdateNotAvailable: (callback: () => void) => {
    const handler = () => callback();
    ipcRenderer.on("update-not-available", handler);
    return () => ipcRenderer.removeListener("update-not-available", handler);
  },
  onUpdateDownloadProgress: (callback: (progress: any) => void) => {
    const handler = (_event: any, progress: any) => callback(progress);
    ipcRenderer.on("update-download-progress", handler);
    return () =>
      ipcRenderer.removeListener("update-download-progress", handler);
  },
  onUpdateDownloaded: (callback: (info?: { version?: string }) => void) => {
    const handler = (_event: unknown, info?: { version?: string }) => callback(info);
    ipcRenderer.on("update-downloaded", handler);
    return () => ipcRenderer.removeListener("update-downloaded", handler);
  },
  onUpdateError: (callback: (err: string) => void) => {
    const handler = (_event: any, err: string) => callback(err);
    ipcRenderer.on("update-error", handler);
    return () => ipcRenderer.removeListener("update-error", handler);
  },
};

contextBridge.exposeInMainWorld("api", api);

export type AppApi = typeof api;
