import { ipcMain, Notification } from "electron";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import net from "node:net";
import { isPort, normalizeDomain } from "../../shared/tunnelValidation";
import { CloudflaredService } from "./CloudflaredService";
import { ProxyManager } from "./ProxyManager";

type TunnelConfig =
  | { kind: "quick"; port: number }
  | { kind: "custom"; port: number; domain: string };

type TunnelStatus = "starting" | "running" | "reconnecting";

interface ActiveTunnel {
  id: string;
  config: TunnelConfig;
  status: TunnelStatus;
  url: string | null;
  lifetime: AbortController;
  reconnectTimer?: NodeJS.Timeout;
  proxyPort?: number;
  metricsPort?: number;
  metrics?: { rx: number; tx: number };
  attempt: number;
  custom?: { id: string; config: string; domain: string };
}

function tunnelId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(value)) {
    throw new Error("Invalid tunnel ID.");
  }
  return value;
}

function targetPort(value: unknown): number {
  if (!isPort(value)) throw new Error("Enter a port between 1 and 65535.");
  return value;
}

function getMetricsPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", () => {
      const { port } = listener.address() as net.AddressInfo;
      listener.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

const MAX_RECONNECT_ATTEMPTS = 5;
const START_TIMEOUT = 45_000;

export class TunnelManager {
  private readonly tunnels = new Map<string, ActiveTunnel>();
  private readonly proxyManager: ProxyManager;
  private pollTimer?: NodeJS.Timeout;
  private pollRunning = false;
  private loginController?: AbortController;
  public onStateChange?: () => void;

  constructor(
    private readonly window: BrowserWindow,
    private readonly isTrusted: (event: IpcMainInvokeEvent) => boolean,
    private readonly getSetting: (key: "autoReconnect" | "notifications" | "captureTrafficBodies") => boolean,
  ) {
    this.proxyManager = new ProxyManager(
      (log) => this.send("traffic-request-logged", log),
      () => this.getSetting("captureTrafficBodies"),
    );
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

  public registerIpcHandlers() {
    const handle = (channel: string, callback: (...args: unknown[]) => unknown) => {
      ipcMain.handle(channel, (event, ...args: unknown[]) => {
        if (!this.isTrusted(event)) throw new Error("Untrusted IPC sender.");
        return callback(...args);
      });
    };

    handle("check-auth", () => CloudflaredService.isAuthenticated());
    handle("check-installation", () => CloudflaredService.checkInstallation());
    handle("cloudflared-login", async () => {
      if (this.loginController) return false;
      const controller = new AbortController();
      this.loginController = controller;
      try {
        return await CloudflaredService.login(controller.signal);
      } finally {
        this.loginController = undefined;
      }
    });

    handle("start-quick-tunnel", (id, port) => {
      this.start(tunnelId(id), { kind: "quick", port: targetPort(port) });
      return true;
    });
    handle("start-custom-tunnel", (id, args) => {
      if (!args || typeof args !== "object") throw new Error("Missing custom tunnel configuration.");
      const { domain: input, port } = args as { domain?: unknown; port?: unknown };
      const domain = normalizeDomain(input);
      if (!domain) throw new Error("Enter a valid domain for the custom tunnel.");
      if (!CloudflaredService.isAuthenticated()) throw new Error("Sign in to Cloudflare first.");
      this.start(tunnelId(id), { kind: "custom", domain, port: targetPort(port) });
      return true;
    });
    handle("get-active-tunnels", () => this.getActiveTunnelsInfo().map(({ id }) => id));
    handle("get-tunnel-states", () => this.getActiveTunnelsInfo());
    handle("replay-request", (id) => this.proxyManager.replay(tunnelId(id)));
    handle("stop-tunnel", (id) => {
      this.stopTunnel(tunnelId(id));
      return true;
    });
    handle("stop-all-tunnels", () => {
      this.stopAllTunnels();
      return true;
    });
  }

  private start(id: string, config: TunnelConfig) {
    if (this.tunnels.has(id)) return;
    for (const tunnel of this.tunnels.values()) {
      if (tunnel.config.port === config.port) throw new Error("This port is already used by a tunnel.");
      if (config.kind === "custom" && tunnel.config.kind === "custom" &&
          tunnel.config.domain === config.domain) throw new Error("This domain is already used by a tunnel.");
    }
    const tunnel: ActiveTunnel = {
      id,
      config,
      status: "starting",
      url: null,
      lifetime: new AbortController(),
      attempt: 0,
    };
    this.tunnels.set(id, tunnel);
    this.publishState(tunnel);
    void this.initialize(tunnel);
  }

  private async initialize(tunnel: ActiveTunnel) {
    const signal = tunnel.lifetime.signal;
    try {
      if (!await CloudflaredService.checkInstallation()) {
        throw new Error("Install cloudflared and add it to PATH before publishing.");
      }
      signal.throwIfAborted();
      tunnel.proxyPort = await this.proxyManager.startProxy(tunnel.id, tunnel.config.port, signal);
      tunnel.metricsPort = await getMetricsPort();
      signal.throwIfAborted();
      if (tunnel.config.kind === "custom") {
        const { domain } = tunnel.config;
        const config = await CloudflaredService.prepareCustom(domain, tunnel.proxyPort, signal);
        tunnel.custom = { ...config, domain };
      }
      signal.throwIfAborted();
      this.pollTimer ??= setInterval(() => void this.pollMetrics(), 1000);
      void this.connect(tunnel, tunnel.proxyPort, tunnel.metricsPort);
    } catch (error) {
      if (!signal.aborted) this.fail(tunnel, error);
    }
  }

  private async connect(tunnel: ActiveTunnel, port: number, metricsPort: number) {
    const lifetime = tunnel.lifetime.signal;
    if (lifetime.aborted) return;
    const attempt = new AbortController();
    let timedOut = false;
    let stable: NodeJS.Timeout | undefined;
    const timeout = setTimeout(() => {
      timedOut = true;
      attempt.abort();
    }, START_TIMEOUT);
    const signal = AbortSignal.any([lifetime, attempt.signal]);
    try {
      await CloudflaredService.run({
        port,
        metricsPort,
        custom: tunnel.custom,
        signal,
        onReady: (url) => {
          clearTimeout(timeout);
          tunnel.status = "running";
          tunnel.url = url;
          // A connection that immediately drops still counts towards the retry limit.
          stable = setTimeout(() => { tunnel.attempt = 0; }, 30_000);
          this.send("tunnel-url", tunnel.id, url);
          this.publishState(tunnel);
          this.notify("Tunnel Active", url);
        },
        onLog: (line) => this.send("tunnel-log", tunnel.id, line),
      });
      if (timedOut && !lifetime.aborted) throw new Error("Cloudflare did not connect in time.");
    } catch (error) {
      if (lifetime.aborted) return;
      if (!this.getSetting("autoReconnect") || tunnel.attempt >= MAX_RECONNECT_ATTEMPTS) {
        this.fail(tunnel, error);
        return;
      }
      tunnel.status = "reconnecting";
      tunnel.url = null;
      tunnel.metrics = undefined;
      tunnel.attempt += 1;
      this.publishState(tunnel);
      this.send("tunnel-log", tunnel.id, "Cloudflare disconnected. Reconnecting (" +
        tunnel.attempt + "/" + MAX_RECONNECT_ATTEMPTS + ").");
      tunnel.reconnectTimer = setTimeout(() => {
        tunnel.reconnectTimer = undefined;
        if (this.getSetting("autoReconnect")) void this.connect(tunnel, port, metricsPort);
        else this.fail(tunnel, error);
      }, Math.min(5000 * 2 ** (tunnel.attempt - 1), 30_000));
    } finally {
      clearTimeout(timeout);
      clearTimeout(stable);
    }
  }

  private publishState(tunnel: ActiveTunnel) {
    this.send("tunnel-state", tunnel.id, tunnel.status, tunnel.url);
    this.onStateChange?.();
  }

  private fail(tunnel: ActiveTunnel, error: unknown) {
    if (!this.release(tunnel)) return;
    const detail = error instanceof Error ? error.message : String(error);
    const reason = detail.split(/\r?\n/, 1)[0].slice(0, 240);
    this.send("tunnel-error", tunnel.id, reason);
    this.notify("Tunnel Error", reason);
    this.onStateChange?.();
  }

  private release(tunnel: ActiveTunnel): boolean {
    if (this.tunnels.get(tunnel.id) !== tunnel) return false;
    this.tunnels.delete(tunnel.id);
    clearTimeout(tunnel.reconnectTimer);
    tunnel.lifetime.abort();
    this.proxyManager.stopProxy(tunnel.id);
    if (!this.tunnels.size) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
    return true;
  }

  public getActiveTunnelsInfo() {
    return Array.from(this.tunnels.values(), ({ id, config, url, status }) =>
      ({ id, url, status, port: config.port }));
  }

  public stopTunnel(id: string) {
    const tunnel = this.tunnels.get(id);
    if (!tunnel || !this.release(tunnel)) return;
    this.send("tunnel-stopped-from-main", id);
    this.onStateChange?.();
  }

  public stopAllTunnels() {
    for (const id of this.tunnels.keys()) this.stopTunnel(id);
  }

  public cleanup() {
    this.loginController?.abort();
    this.stopAllTunnels();
  }

  private async pollMetrics() {
    if (this.pollRunning) return;
    this.pollRunning = true;
    try {
      const traffic = await Promise.all(Array.from(this.tunnels.values(), async (tunnel) => {
        if (tunnel.status !== "running" || !tunnel.metricsPort) return [0, 0];
        const { lifetime, metricsPort } = tunnel;
        try {
          const res = await fetch("http://127.0.0.1:" + metricsPort + "/metrics", {
            signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(800)]),
          });
          if (!res.ok) return [0, 0];
          const metrics = await res.text();
          if (lifetime.signal.aborted || tunnel.status !== "running") return [0, 0];
          const sum = (name: string) => [...metrics.matchAll(
            new RegExp("^" + name + "\\{[^\\n]*\\}\\s+([\\d.e+]+)", "gm"),
          )].reduce((total, match) => total + Number(match[1]), 0);
          const rx = sum("quic_client_receive_bytes");
          const tx = sum("quic_client_sent_bytes");
          const last = tunnel.metrics;
          tunnel.metrics = { rx, tx };
          return last ? [Math.max(0, rx - last.rx) / 1024, Math.max(0, tx - last.tx) / 1024] : [0, 0];
        } catch {
          return [0, 0];
        }
      }));
      if (this.tunnels.size) this.send("traffic-data",
        traffic.reduce((sum, [rx]) => sum + rx, 0),
        traffic.reduce((sum, [, tx]) => sum + tx, 0));
    } finally {
      this.pollRunning = false;
    }
  }
}
