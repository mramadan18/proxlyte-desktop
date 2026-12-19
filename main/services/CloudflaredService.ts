import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { app } from "electron";

const runFile = promisify(execFile);
const cloudflaredDir = path.join(os.homedir(), ".cloudflared");
const tunnelUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export class CloudflaredService {
  private static getCommand(): string {
    const binary = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
    if (app.isPackaged) {
      const bundled = path.join(process.resourcesPath, "bin", binary);
      if (existsSync(bundled)) return bundled;
    }
    if (process.platform !== "win32") return binary;

    // Resolve only absolute PATH entries. Never search the Windows working directory.
    for (const entry of (process.env.PATH ?? "").split(path.delimiter)) {
      const directory = entry.replace(/^"|"$/g, "");
      if (!path.isAbsolute(directory)) continue;
      const candidate = path.join(directory, binary);
      if (existsSync(candidate)) return candidate;
    }
    throw new Error("cloudflared.exe is missing. Install it and add its directory to PATH.");
  }

  private static async command(args: string[], signal?: AbortSignal, timeout = 30_000) {
    return runFile(this.getCommand(), args, { signal, timeout, windowsHide: true });
  }

  public static isAuthenticated(): boolean {
    return existsSync(path.join(cloudflaredDir, "cert.pem"));
  }

  public static async checkInstallation(): Promise<boolean> {
    try {
      await this.command(["--version"], undefined, 5000);
      return true;
    } catch {
      return false;
    }
  }

  public static async login(signal: AbortSignal): Promise<boolean> {
    try {
      await this.command(["tunnel", "login"], signal, 300_000);
      return this.isAuthenticated();
    } catch {
      return false;
    }
  }

  public static async prepareCustom(domain: string, port: number, signal: AbortSignal) {
    const domainKey = createHash("sha256").update(domain).digest("hex").slice(0, 32);
    const legacyName = domain.replace(/\./g, "-");
    let legacyId: string | undefined;
    if (legacyName.length <= 240) {
      const legacy = await readFile(path.join(cloudflaredDir, "config_" + legacyName + ".yml"), {
        encoding: "utf8", signal,
      }).catch(() => "");
      // Previous versions replaced dots with hyphens. Confirm the saved hostname
      // and UUID before reusing a name that could represent a different domain.
      if (legacy.match(/^\s*- hostname:\s*(\S+)\s*$/m)?.[1] === domain) {
        legacyId = legacy.match(/^tunnel:\s*(\S+)\s*$/m)?.[1];
      }
    }
    let name = "proxlyte-" + domainKey;
    let id: string | undefined;
    if (legacyId && tunnelUuid.test(legacyId)) {
      const { stdout } = await this.command(["tunnel", "list", "--id", legacyId, "--output", "json"], signal);
      const legacyTunnels: { name: string; id: string }[] = JSON.parse(stdout) ?? [];
      id = legacyTunnels.find((tunnel) => tunnel.name === legacyName && tunnel.id === legacyId)?.id;
    }
    if (id) name = legacyName;
    else {
      const { stdout } = await this.command(["tunnel", "list", "--name", name, "--output", "json"], signal);
      const matches: { name: string; id: string }[] = JSON.parse(stdout) ?? [];
      id = matches.find((tunnel) => tunnel.name === name)?.id;
    }
    if (!id) {
      const { stdout: output } = await this.command(["tunnel", "create", name], signal);
      id = output.match(/Created tunnel .* with id ([a-f0-9-]{36})/i)?.[1];
    }
    if (!id || !tunnelUuid.test(id)) throw new Error("Cloudflare returned an invalid tunnel ID.");

    const credentials = path.join(cloudflaredDir, id + ".json");
    await access(credentials).catch(() => {
      throw new Error("Cloudflared credentials are missing for tunnel " + name + ".");
    });

    // Cloudflared accepts an existing route to this same UUID. A conflicting record fails.
    await this.command(["tunnel", "route", "dns", id, domain], signal).catch((error: unknown) => {
      if (signal.aborted) throw error;
      throw new Error("Could not configure DNS for " + domain + ". Check the zone and existing records in Cloudflare.");
    });

    const configDir = path.join(app.getPath("userData"), "tunnels");
    await mkdir(configDir, { recursive: true });
    const config = path.join(configDir, domainKey + ".yml");
    await writeFile(config, JSON.stringify({
      tunnel: id,
      "credentials-file": credentials,
      ingress: [
        { hostname: domain, service: "http://127.0.0.1:" + port },
        { service: "http_status:404" },
      ],
    }), { signal, mode: 0o600 });
    return { id, config };
  }

  public static run(options: {
    port: number;
    metricsPort: number;
    custom?: { domain: string; config: string; id: string };
    signal: AbortSignal;
    onReady: (url: string) => void;
    onLog: (line: string) => void;
  }): Promise<void> {
    const { custom, signal, onReady, onLog, port, metricsPort } = options;
    const args = ["tunnel", "--no-autoupdate", "--metrics", "127.0.0.1:" + metricsPort];
    if (custom) args.push("--config", custom.config, "run", custom.id);
    else args.push("--url", "http://127.0.0.1:" + port);

    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const child = spawn(this.getCommand(), args, { signal, windowsHide: true });
      let url = custom && "https://" + custom.domain;
      let connected = false;
      let announced = false;
      let failure: Error | undefined;

      // Wait for both the public URL and an edge connection, which can arrive in either order.
      const parseLine = (line: string) => {
        onLog(line);
        if (!custom) url ??= line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i)?.[0];
        if (line.includes("Registered tunnel connection")) connected = true;
        if (connected && url && !announced && !signal.aborted) {
          announced = true;
          onReady(url);
        }
      };

      for (const input of [child.stdout, child.stderr]) {
        createInterface({ input, crlfDelay: Infinity }).on("line", parseLine);
      }
      child.on("error", (error) => { failure = error; });
      child.once("close", (code, exitSignal) => {
        if (signal.aborted) resolve();
        else reject(failure ?? new Error("cloudflared exited (" + (code ?? exitSignal) + ")."));
      });
    });
  }
}
