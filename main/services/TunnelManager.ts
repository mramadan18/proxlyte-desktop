import path from "node:path";
import { app, ipcMain, Notification, utilityProcess } from "electron";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { normalizeDomain } from "../../shared/tunnelValidation";
import { CloudflaredService } from "./CloudflaredService";
import { ProxyManager } from "./ProxyManager";
import {
  TunnelEngine,
  validateTargetPort,
  validateTunnelId,
} from "./TunnelEngine";
import type {
  ActiveTunnelInfo,
  TunnelWorkerRequest,
  TunnelWorkerResponse,
  TunnelWorkerSettings,
} from "../workers/tunnelProtocol";

export interface WorkerProcessLike {
  postMessage: (message: any) => void;
  on(event: "message", listener: (message: any) => void): unknown;
  on(event: "exit", listener: (code: number) => void): unknown;
  kill?: () => boolean;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type TunnelWorkerRpcPayload = DistributiveOmit<
  Exclude<TunnelWorkerRequest, { type: "init" | "update-settings" }>,
  "id"
>;

export interface TunnelManagerOptions {
  useWorker?: boolean;
  workerPath?: string;
  workerFactory?: (workerPath: string) => WorkerProcessLike;
}

export class TunnelManager {
  private readonly activeTunnels = new Map<string, ActiveTunnelInfo>();
  private readonly pendingRpcs = new Map<
    number,
    { resolve: (value: any) => void; reject: (error: Error) => void }
  >();
  private readonly useWorker: boolean;
  private readonly workerPath: string;
  private readonly workerFactory?: (workerPath: string) => WorkerProcessLike;
  private readonly engine?: TunnelEngine;

  private worker: WorkerProcessLike | null = null;
  private workerInitPromise: Promise<void> | null = null;
  private nextRpcId = 1;
  private disposed = false;
  public onStateChange?: () => void;

  constructor(
    private readonly window: BrowserWindow,
    private readonly isTrusted: (event: IpcMainInvokeEvent) => boolean,
    private readonly getSetting: (
      key: "autoReconnect" | "notifications" | "captureTrafficBodies",
    ) => boolean,
    options: TunnelManagerOptions = {},
  ) {
    this.workerFactory = options.workerFactory;
    this.useWorker =
      options.useWorker ??
      Boolean(this.workerFactory || (utilityProcess && typeof utilityProcess.fork === "function"));
    this.workerPath =
      options.workerPath ??
      path.join(process.cwd(), "app", "tunnel-worker.js");

    if (this.useWorker) {
      void this.ensureWorker().catch((error) => {
        console.error("[TunnelManager] Failed to initialize tunnel worker:", error);
      });
    } else {
      this.engine = new TunnelEngine(
        {
          onState: (tunnel) => {
            this.activeTunnels.set(tunnel.id, tunnel);
            this.send("tunnel-state", tunnel.id, tunnel.status, tunnel.url);
            this.onStateChange?.();
          },
          onUrl: (tunnelId, url) => this.send("tunnel-url", tunnelId, url),
          onLog: (tunnelId, log) =>
            this.send("tunnel-logs-batch", [{ tunnelId, log, timestamp: Date.now() }]),
          onError: (tunnelId, reason) => {
            this.activeTunnels.delete(tunnelId);
            this.send("tunnel-error", tunnelId, reason);
            this.onStateChange?.();
          },
          onStopped: (tunnelId) => {
            this.activeTunnels.delete(tunnelId);
            this.send("tunnel-stopped-from-main", tunnelId);
            this.onStateChange?.();
          },
          onTrafficRequest: (log) => this.send("traffic-requests-batch", [log]),
          onTrafficData: (download, upload) =>
            this.send("traffic-data", download, upload),
          onNotify: (title, body) => this.notify(title, body),
        },
        this.getSetting,
        CloudflaredService,
        ProxyManager,
      );
    }
  }

  private currentSettings(): TunnelWorkerSettings {
    return {
      autoReconnect: this.getSetting("autoReconnect"),
      notifications: this.getSetting("notifications"),
      captureTrafficBodies: this.getSetting("captureTrafficBodies"),
    };
  }

  private send(channel: string, ...args: unknown[]) {
    if (!this.window.isDestroyed() && !this.window.webContents.isDestroyed()) {
      this.window.webContents.send(channel, ...args);
    }
  }

  private notify(title: string, body: string) {
    if (!this.getSetting("notifications") || !Notification.isSupported()) return;
    try {
      new Notification({ title, body }).show();
    } catch (error) {
      console.warn("Failed to show notification:", error);
    }
  }

  private ensureWorker(): Promise<void> {
    if (this.disposed) {
      return Promise.reject(new Error("TunnelManager is shut down."));
    }
    if (this.worker && this.workerInitPromise) {
      return this.workerInitPromise;
    }

    const child: WorkerProcessLike = this.workerFactory
      ? this.workerFactory(this.workerPath)
      : utilityProcess.fork(this.workerPath, [], {
          serviceName: "Proxlyte Tunnel Worker",
        });

    this.worker = child;

    child.on("message", (msg: TunnelWorkerResponse) => {
      if (!msg || typeof msg !== "object") return;
      this.handleWorkerMessage(msg);
    });

    child.on("exit", (code: number) => {
      if (this.worker !== child) return;
      this.worker = null;
      this.workerInitPromise = null;
      const reason = `Tunnel worker exited unexpectedly (${code}).`;
      for (const [id, pending] of this.pendingRpcs) {
        this.pendingRpcs.delete(id);
        pending.reject(new Error(reason));
      }
      if (!this.disposed && this.activeTunnels.size > 0) {
        const lostIds = Array.from(this.activeTunnels.keys());
        this.activeTunnels.clear();
        for (const id of lostIds) {
          this.send("tunnel-error", id, "Tunnel worker restarted unexpectedly.");
        }
        this.onStateChange?.();
      }
    });

    const initId = this.nextRpcId++;
    this.workerInitPromise = new Promise<void>((resolve, reject) => {
      this.pendingRpcs.set(initId, {
        resolve: () => resolve(),
        reject,
      });
      const initMsg: TunnelWorkerRequest = {
        type: "init",
        id: initId,
        config: {
          isPackaged: Boolean(app?.isPackaged),
          resourcesPath: process.resourcesPath,
          userDataPath:
            typeof app?.getPath === "function" ? app.getPath("userData") : process.cwd(),
        },
        settings: this.currentSettings(),
      };
      child.postMessage(initMsg);
    });

    return this.workerInitPromise;
  }

  private handleWorkerMessage(msg: TunnelWorkerResponse) {
    switch (msg.type) {
      case "rpc-result": {
        const pending = this.pendingRpcs.get(msg.id);
        if (!pending) return;
        this.pendingRpcs.delete(msg.id);
        if (msg.ok) pending.resolve(msg.value);
        else pending.reject(new Error(msg.error));
        return;
      }
      case "tunnel-state":
        this.activeTunnels.set(msg.tunnelId, {
          id: msg.tunnelId,
          port: msg.port,
          status: msg.status,
          url: msg.url,
        });
        this.send("tunnel-state", msg.tunnelId, msg.status, msg.url);
        this.onStateChange?.();
        return;
      case "tunnel-url": {
        const existing = this.activeTunnels.get(msg.tunnelId);
        if (existing) existing.url = msg.url;
        this.send("tunnel-url", msg.tunnelId, msg.url);
        return;
      }
      case "tunnel-error":
        this.activeTunnels.delete(msg.tunnelId);
        this.send("tunnel-error", msg.tunnelId, msg.reason);
        this.onStateChange?.();
        return;
      case "tunnel-stopped":
        this.activeTunnels.delete(msg.tunnelId);
        this.send("tunnel-stopped-from-main", msg.tunnelId);
        this.onStateChange?.();
        return;
      case "tunnel-logs-batch":
        this.send("tunnel-logs-batch", msg.logs);
        return;
      case "traffic-requests-batch":
        this.send("traffic-requests-batch", msg.logs);
        return;
      case "traffic-data":
        this.send("traffic-data", msg.download, msg.upload);
        return;
      case "notify":
        this.notify(msg.title, msg.body);
        return;
    }
  }

  private async callWorker<T>(payload: TunnelWorkerRpcPayload): Promise<T> {
    await this.ensureWorker();
    const worker = this.worker;
    if (!worker) throw new Error("Tunnel worker is unavailable.");
    const id = this.nextRpcId++;
    return new Promise<T>((resolve, reject) => {
      this.pendingRpcs.set(id, { resolve, reject });
      worker.postMessage({ ...payload, id } as TunnelWorkerRequest);
    });
  }

  public syncSettings() {
    if (!this.useWorker || !this.worker) return;
    this.worker.postMessage({
      type: "update-settings",
      settings: this.currentSettings(),
    } satisfies TunnelWorkerRequest);
  }

  public registerIpcHandlers() {
    const handle = (channel: string, callback: (...args: unknown[]) => unknown) => {
      ipcMain.handle(channel, (event, ...args: unknown[]) => {
        if (!this.isTrusted(event)) throw new Error("Untrusted IPC sender.");
        return callback(...args);
      });
    };

    handle("check-auth", () =>
      this.useWorker
        ? this.callWorker<boolean>({ type: "check-auth" })
        : this.engine!.checkAuth(),
    );
    handle("check-installation", () =>
      this.useWorker
        ? this.callWorker<boolean>({ type: "check-installation" })
        : this.engine!.checkInstallation(),
    );
    handle("cloudflared-login", () =>
      this.useWorker
        ? this.callWorker<boolean>({ type: "login" })
        : this.engine!.login(),
    );

    handle("start-quick-tunnel", (id, port) => {
      return this.startQuickTunnel(id, port);
    });

    handle("start-custom-tunnel", (id, args) => {
      if (!args || typeof args !== "object") {
        throw new Error("Missing custom tunnel configuration.");
      }
      const { domain: input, port } = args as { domain?: unknown; port?: unknown };
      return this.startCustomTunnel(id, port, input);
    });

    handle("get-active-tunnels", () =>
      this.getActiveTunnelsInfo().map(({ id }) => id),
    );
    handle("get-tunnel-states", () => this.getActiveTunnelsInfo());

    handle("replay-request", (id) => {
      const validId = validateTunnelId(id);
      if (this.useWorker) {
        return this.callWorker<number>({
          type: "replay-request",
          requestId: validId,
        });
      }
      return this.engine!.replayRequest(validId);
    });

    handle("stop-tunnel", (id) => {
      const validId = validateTunnelId(id);
      if (this.useWorker) {
        return this.callWorker<boolean>({
          type: "stop-tunnel",
          tunnelId: validId,
        });
      }
      this.stopTunnel(validId);
      return true;
    });

    handle("stop-all-tunnels", () => {
      if (this.useWorker) {
        return this.callWorker<boolean>({ type: "stop-all-tunnels" });
      }
      this.stopAllTunnels();
      return true;
    });
  }

  public getActiveTunnelsInfo(): ActiveTunnelInfo[] {
    if (this.useWorker) {
      return Array.from(this.activeTunnels.values(), (entry) => ({ ...entry }));
    }
    return this.engine!.getActiveTunnelsInfo();
  }

  public startQuickTunnel(id: unknown, port: unknown) {
    const tunnelId = validateTunnelId(id);
    const validPort = validateTargetPort(port);
    return this.useWorker
      ? this.callWorker<boolean>({ type: "start-quick-tunnel", tunnelId, port: validPort })
      : this.engine!.startQuick(tunnelId, validPort);
  }

  public startCustomTunnel(id: unknown, port: unknown, input: unknown) {
    const tunnelId = validateTunnelId(id);
    const validPort = validateTargetPort(port);
    const domain = normalizeDomain(input);
    if (!domain) throw new Error("Enter a valid domain for the custom tunnel.");
    return this.useWorker
      ? this.callWorker<boolean>({ type: "start-custom-tunnel", tunnelId, domain, port: validPort })
      : this.engine!.startCustom(tunnelId, domain, validPort);
  }

  public stopTunnel(id: string) {
    if (this.useWorker) {
      void this.callWorker<boolean>({
        type: "stop-tunnel",
        tunnelId: validateTunnelId(id),
      }).catch((error) => {
        console.error("[TunnelManager] Failed to stop tunnel:", error);
      });
      return;
    }
    this.engine!.stopTunnel(id);
  }

  public stopAllTunnels() {
    if (this.useWorker) {
      void this.callWorker<boolean>({ type: "stop-all-tunnels" }).catch((error) => {
        console.error("[TunnelManager] Failed to stop all tunnels:", error);
      });
      return;
    }
    this.engine!.stopAllTunnels();
  }

  public cleanup() {
    this.disposed = true;
    if (!this.useWorker) {
      this.engine?.cleanup();
      return;
    }
    const worker = this.worker;
    this.worker = null;
    this.workerInitPromise = null;
    this.activeTunnels.clear();
    if (worker) {
      const id = this.nextRpcId++;
      try {
        worker.postMessage({ type: "shutdown", id } satisfies TunnelWorkerRequest);
      } catch {
        // Ignore post errors during shutdown.
      }
      setTimeout(() => {
        worker.kill?.();
      }, 400).unref?.();
    }
  }

  public async cleanupAsync(): Promise<void> {
    this.disposed = true;
    if (!this.useWorker) {
      this.engine?.cleanup();
      return;
    }
    const worker = this.worker;
    if (!worker) {
      this.activeTunnels.clear();
      return;
    }
    const id = this.nextRpcId++;
    await Promise.race([
      new Promise<void>((resolve) => {
        this.pendingRpcs.set(id, {
          resolve: () => resolve(),
          reject: () => resolve(),
        });
        try {
          worker.postMessage({ type: "shutdown", id } satisfies TunnelWorkerRequest);
        } catch {
          resolve();
        }
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
    this.worker = null;
    this.workerInitPromise = null;
    this.activeTunnels.clear();
    worker.kill?.();
  }
}
