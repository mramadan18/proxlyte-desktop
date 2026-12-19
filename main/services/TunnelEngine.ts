import net from "node:net";
import { isPort, normalizeDomain } from "../../shared/tunnelValidation";
import { CloudflaredService } from "./CloudflaredService";
import { ProxyManager, type TrafficRequestLog } from "./ProxyManager";
import type { ActiveTunnelInfo, TunnelStatus } from "../workers/tunnelProtocol";

export type TunnelConfig =
  | { kind: "quick"; port: number }
  | { kind: "custom"; port: number; domain: string };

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

export interface TunnelEngineEvents {
  onState: (tunnel: ActiveTunnelInfo) => void;
  onUrl: (tunnelId: string, url: string) => void;
  onLog: (tunnelId: string, line: string) => void;
  onError: (tunnelId: string, reason: string) => void;
  onStopped: (tunnelId: string) => void;
  onTrafficRequest: (log: TrafficRequestLog) => void;
  onTrafficData: (download: number, upload: number) => void;
  onNotify: (title: string, body: string) => void;
}

export interface CloudflaredLike {
  isAuthenticated: () => boolean;
  checkAuthAsync?: () => Promise<boolean>;
  checkInstallation: () => Promise<boolean>;
  login?: (signal: AbortSignal) => Promise<boolean>;
  prepareCustom: (
    domain: string,
    port: number,
    signal: AbortSignal,
  ) => Promise<{ id: string; config: string }>;
  run: (options: {
    port: number;
    metricsPort: number;
    custom?: { domain: string; config: string; id: string };
    signal: AbortSignal;
    onReady: (url: string) => void;
    onLog: (line: string) => void;
  }) => Promise<void>;
}

const MAX_RECONNECT_ATTEMPTS = 5;
const START_TIMEOUT = 45_000;
const RX_METRIC_RE = /^quic_client_receive_bytes\{[^\n]*\}\s+([\d.e+]+)/gm;
const TX_METRIC_RE = /^quic_client_sent_bytes\{[^\n]*\}\s+([\d.e+]+)/gm;

function sumMetric(metrics: string, regex: RegExp): number {
  regex.lastIndex = 0;
  let total = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(metrics)) !== null) {
    total += Number(match[1]);
  }
  return total;
}

export function validateTunnelId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(value)) {
    throw new Error("Invalid tunnel ID.");
  }
  return value;
}

export function validateTargetPort(value: unknown): number {
  if (!isPort(value)) throw new Error("Enter a port between 1 and 65535.");
  return value;
}

function getMetricsPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", () => {
      const { port } = listener.address() as net.AddressInfo;
      listener.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

export class TunnelEngine {
  private readonly tunnels = new Map<string, ActiveTunnel>();
  private readonly proxyManager: ProxyManager;
  private pollTimer?: NodeJS.Timeout;
  private pollRunning = false;
  private loginController?: AbortController;

  constructor(
    private readonly events: TunnelEngineEvents,
    private readonly getSetting: (
      key: "autoReconnect" | "notifications" | "captureTrafficBodies",
    ) => boolean,
    private readonly cloudflared: CloudflaredLike = CloudflaredService,
    ProxyManagerClass: typeof ProxyManager = ProxyManager,
  ) {
    this.proxyManager = new ProxyManagerClass(
      (log) => this.events.onTrafficRequest(log),
      () => this.getSetting("captureTrafficBodies"),
    );
  }

  public async checkAuth(): Promise<boolean> {
    if (this.cloudflared.checkAuthAsync) {
      return this.cloudflared.checkAuthAsync();
    }
    return this.cloudflared.isAuthenticated();
  }

  public checkInstallation(): Promise<boolean> {
    return this.cloudflared.checkInstallation();
  }

  public async login(): Promise<boolean> {
    if (this.loginController) return false;
    const controller = new AbortController();
    this.loginController = controller;
    try {
      const fn = this.cloudflared.login ?? ((signal: AbortSignal) => CloudflaredService.login(signal));
      return await fn(controller.signal);
    } finally {
      this.loginController = undefined;
    }
  }

  public startQuick(id: unknown, port: unknown): boolean {
    this.start(validateTunnelId(id), {
      kind: "quick",
      port: validateTargetPort(port),
    });
    return true;
  }

  public startCustom(id: unknown, domainInput: unknown, port: unknown): boolean {
    const domain = normalizeDomain(domainInput);
    if (!domain) throw new Error("Enter a valid domain for the custom tunnel.");
    if (!this.cloudflared.isAuthenticated()) {
      throw new Error("Sign in to Cloudflare first.");
    }
    this.start(validateTunnelId(id), {
      kind: "custom",
      domain,
      port: validateTargetPort(port),
    });
    return true;
  }

  public async startCustomAsync(
    id: unknown,
    domainInput: unknown,
    port: unknown,
  ): Promise<boolean> {
    const validId = validateTunnelId(id);
    const domain = normalizeDomain(domainInput);
    if (!domain) throw new Error("Enter a valid domain for the custom tunnel.");
    const validPort = validateTargetPort(port);
    if (!(await this.checkAuth())) {
      throw new Error("Sign in to Cloudflare first.");
    }
    this.start(validId, {
      kind: "custom",
      domain,
      port: validPort,
    });
    return true;
  }

  public replayRequest(requestId: unknown): Promise<number> {
    return this.proxyManager.replay(validateTunnelId(requestId));
  }

  public getActiveTunnelsInfo(): ActiveTunnelInfo[] {
    return Array.from(this.tunnels.values(), ({ id, config, url, status }) => ({
      id,
      url,
      status,
      port: config.port,
    }));
  }

  public stopTunnel(id: unknown) {
    const validId = validateTunnelId(id);
    const tunnel = this.tunnels.get(validId);
    if (!tunnel || !this.release(tunnel)) return;
    this.events.onStopped(validId);
  }

  public stopAllTunnels() {
    for (const id of this.tunnels.keys()) {
      this.stopTunnel(id);
    }
  }

  public cleanup() {
    this.loginController?.abort();
    this.stopAllTunnels();
  }

  private start(id: string, config: TunnelConfig) {
    if (this.tunnels.has(id)) return;
    for (const tunnel of this.tunnels.values()) {
      if (tunnel.config.port === config.port) {
        throw new Error("This port is already used by a tunnel.");
      }
      if (
        config.kind === "custom" &&
        tunnel.config.kind === "custom" &&
        tunnel.config.domain === config.domain
      ) {
        throw new Error("This domain is already used by a tunnel.");
      }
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
      if (!(await this.cloudflared.checkInstallation())) {
        throw new Error("Install cloudflared and add it to PATH before publishing.");
      }
      signal.throwIfAborted();
      tunnel.proxyPort = await this.proxyManager.startProxy(
        tunnel.id,
        tunnel.config.port,
        signal,
      );
      tunnel.metricsPort = await getMetricsPort();
      signal.throwIfAborted();
      if (tunnel.config.kind === "custom") {
        const { domain } = tunnel.config;
        const config = await this.cloudflared.prepareCustom(
          domain,
          tunnel.proxyPort,
          signal,
        );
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
      await this.cloudflared.run({
        port,
        metricsPort,
        custom: tunnel.custom,
        signal,
        onReady: (url) => {
          clearTimeout(timeout);
          tunnel.status = "running";
          tunnel.url = url;
          // A connection that immediately drops still counts towards the retry limit.
          stable = setTimeout(() => {
            tunnel.attempt = 0;
          }, 30_000);
          this.events.onUrl(tunnel.id, url);
          this.publishState(tunnel);
          if (this.getSetting("notifications")) {
            this.events.onNotify("Tunnel Active", url);
          }
        },
        onLog: (line) => this.events.onLog(tunnel.id, line),
      });
      if (timedOut && !lifetime.aborted) {
        throw new Error("Cloudflare did not connect in time.");
      }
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
      this.events.onLog(
        tunnel.id,
        `Cloudflare disconnected. Reconnecting (${tunnel.attempt}/${MAX_RECONNECT_ATTEMPTS}).`,
      );
      tunnel.reconnectTimer = setTimeout(() => {
        tunnel.reconnectTimer = undefined;
        if (this.getSetting("autoReconnect")) {
          void this.connect(tunnel, port, metricsPort);
        } else {
          this.fail(tunnel, error);
        }
      }, Math.min(5000 * 2 ** (tunnel.attempt - 1), 30_000));
    } finally {
      clearTimeout(timeout);
      clearTimeout(stable);
    }
  }

  private publishState(tunnel: ActiveTunnel) {
    this.events.onState({
      id: tunnel.id,
      port: tunnel.config.port,
      status: tunnel.status,
      url: tunnel.url,
    });
  }

  private fail(tunnel: ActiveTunnel, error: unknown) {
    if (!this.release(tunnel)) return;
    const detail = error instanceof Error ? error.message : String(error);
    const reason = detail.split(/\r?\n/, 1)[0].slice(0, 240);
    this.events.onError(tunnel.id, reason);
    if (this.getSetting("notifications")) {
      this.events.onNotify("Tunnel Error", reason);
    }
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

  private async pollMetrics() {
    if (this.pollRunning) return;
    this.pollRunning = true;
    try {
      const traffic = await Promise.all(
        Array.from(this.tunnels.values(), async (tunnel) => {
          if (tunnel.status !== "running" || !tunnel.metricsPort) return [0, 0];
          const { lifetime, metricsPort } = tunnel;
          try {
            const res = await fetch(`http://127.0.0.1:${metricsPort}/metrics`, {
              signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(800)]),
            });
            if (!res.ok) return [0, 0];
            const metrics = await res.text();
            if (lifetime.signal.aborted || tunnel.status !== "running") return [0, 0];
            const rx = sumMetric(metrics, RX_METRIC_RE);
            const tx = sumMetric(metrics, TX_METRIC_RE);
            const last = tunnel.metrics;
            tunnel.metrics = { rx, tx };
            return last
              ? [Math.max(0, rx - last.rx) / 1024, Math.max(0, tx - last.tx) / 1024]
              : [0, 0];
          } catch {
            return [0, 0];
          }
        }),
      );
      if (this.tunnels.size) {
        this.events.onTrafficData(
          traffic.reduce((sum, [rx]) => sum + rx, 0),
          traffic.reduce((sum, [, tx]) => sum + tx, 0),
        );
      }
    } finally {
      this.pollRunning = false;
    }
  }
}
