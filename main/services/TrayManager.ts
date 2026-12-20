import {
  Tray,
  Menu,
  nativeImage,
  app,
  BrowserWindow,
  clipboard,
  dialog,
} from "electron";
import path from "path";
import { TunnelManager } from "./TunnelManager";
import { WindowManager } from "./WindowManager";
import { normalizeDomain, parsePort } from "../../shared/tunnelValidation";

interface SavedTunnel {
  id: string;
  port: string;
  domainType: "random" | "custom";
  subdomain: string;
  baseDomain: string;
}

export interface SettingsStoreLike {
  get(key: string): unknown;
}

const isProd = process.env.NODE_ENV === "production";

export class TrayManager {
  private tray: Tray | null = null;
  private mainWindow: BrowserWindow;
  private tunnelManager: TunnelManager;
  private store: SettingsStoreLike;
  private isQuitting = false;
  private starting = new Set<string>();

  constructor(
    mainWindow: BrowserWindow,
    tunnelManager: TunnelManager,
    store: SettingsStoreLike,
  ) {
    this.mainWindow = mainWindow;
    this.tunnelManager = tunnelManager;
    this.store = store;

    this.createTray();
    this.setupWindowBehavior();

    // Set the quitting flag on before-quit so close-to-tray logic can differentiate
    // between a real quit and a user clicking the X button
    app.on("before-quit", () => {
      this.isQuitting = true;
    });
  }

  /**
   * Resolves the path to the app icon.
   * In production, icons are in process.resourcesPath.
   * In dev, they're in the project's resources/ folder.
   */
  private getIconPath(): string {
    return isProd
      ? path.join(app.getAppPath(), "resources", "icon.ico")
      : path.join(process.cwd(), "resources", "icon.ico");
  }

  /**
   * Reads a setting from the persisted Zustand store.
   * Zustand's persist middleware stores state as a JSON string under "proxlyte-settings".
   */
  private getSetting(key: string, defaultValue: any): any {
    try {
      const raw = this.store.get("proxlyte-settings") as string;
      if (!raw) return defaultValue;
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      return parsed?.state?.settings?.[key] ?? defaultValue;
    } catch {
      return defaultValue;
    }
  }

  private createTray() {
    const icon = nativeImage.createFromPath(this.getIconPath());
    this.tray = new Tray(icon.resize({ width: 16, height: 16 }));
    this.tray.setToolTip("Proxlyte — No active tunnels");

    this.tray.on("click", () => {
      this.showWindow();
    });

    this.rebuildMenu();
  }

  /**
   * Intercepts the window close and minimize events to optionally
   * hide to tray instead of actually closing/minimizing.
   */
  private setupWindowBehavior() {
    // Close to tray: prevent real close and hide instead
    this.mainWindow.on("close", (event) => {
      if (!this.isQuitting && this.getSetting("closeToTray", true)) {
        event.preventDefault();
        this.mainWindow.hide();
      }
    });

    // Minimize to tray: hide when minimized
    this.mainWindow.on("minimize", () => {
      if (this.getSetting("minimizeToTray", true)) {
        this.mainWindow.hide();
      }
    });
  }

  private showWindow() {
    WindowManager.show(this.mainWindow);
  }

  private savedTunnels(): SavedTunnel[] {
    try {
      const raw = this.store.get("proxlyte-tunnels");
      const data = typeof raw === "string" ? JSON.parse(raw) : raw;
      const tunnels = (data as { state?: { tunnels?: unknown } })?.state?.tunnels;
      if (!Array.isArray(tunnels)) return [];
      return tunnels.filter((t): t is SavedTunnel =>
        t && typeof t.id === "string" && typeof t.port === "string" &&
        (t.domainType === "random" || t.domainType === "custom") &&
        typeof t.subdomain === "string" && typeof t.baseDomain === "string");
    } catch {
      return [];
    }
  }

  private async startSavedTunnel(tunnel: SavedTunnel) {
    if (this.starting.has(tunnel.id) || this.tunnelManager.getActiveTunnelsInfo().some((t) => t.id === tunnel.id)) return;
    this.starting.add(tunnel.id);
    this.rebuildMenu();
    try {
      const port = parsePort(tunnel.port);
      if (!port) throw new Error("Enter a valid port between 1 and 65535 in the app.");
      if (tunnel.domainType === "custom") {
        const domain = normalizeDomain([tunnel.subdomain, tunnel.baseDomain].filter(Boolean).join("."));
        if (!domain) throw new Error("Configure a valid custom hostname in the app.");
        await this.tunnelManager.startCustomTunnel(tunnel.id, port, domain);
      } else {
        await this.tunnelManager.startQuickTunnel(tunnel.id, port);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.showWindow();
      dialog.showErrorBox("Could not start tunnel", message);
    } finally {
      this.starting.delete(tunnel.id);
      this.rebuildMenu();
    }
  }

  /**
   * Rebuilds the tray context menu dynamically based on current tunnel state.
   * Called whenever tunnels start, stop, connect, or error.
   */
  public rebuildMenu() {
    if (!this.tray) return;

    const tunnels = this.tunnelManager.getActiveTunnelsInfo();
    const activeTunnelCount = tunnels.length;

    // ── Update Tooltip ──────────────────────────────────────────────
    if (activeTunnelCount === 0) {
      this.tray.setToolTip("Proxlyte — No active tunnels");
    } else {
      const ports = tunnels.map((t) => t.port).join(", ");
      this.tray.setToolTip(
        `Proxlyte — ${activeTunnelCount} tunnel${activeTunnelCount > 1 ? "s" : ""} active (${ports})`,
      );
    }

    // ── Build Tunnel Submenu Items ──────────────────────────────────
    const activeItems: Electron.MenuItemConstructorOptions[] = tunnels.map(
      (t) => ({
        label: `Port ${t.port} - ${t.status === "running" ? "Running" : t.status === "reconnecting" ? "Reconnecting" : "Starting"}`,
        submenu: [
          {
            label: "Copy URL",
            enabled: !!t.url,
            click: () => {
              if (t.url) clipboard.writeText(t.url);
            },
          },
          {
            label: "Stop Tunnel",
            click: () => {
              this.tunnelManager.stopTunnel(t.id);
              this.rebuildMenu();
            },
          },
        ],
      }),
    );
    const activeIds = new Set(tunnels.map((t) => t.id));
    const stoppedItems: Electron.MenuItemConstructorOptions[] = this.savedTunnels()
      .filter((t) => !activeIds.has(t.id))
      .map((t) => ({
        label: `Port ${t.port || "?"} - ${this.starting.has(t.id) ? "Starting" : "Stopped"}`,
        submenu: [{
          label: this.starting.has(t.id) ? "Starting..." : "Start Tunnel",
          enabled: !this.starting.has(t.id),
          click: () => void this.startSavedTunnel(t),
        }],
      }));

    // ── Assemble Full Menu ──────────────────────────────────────────
    const template: Electron.MenuItemConstructorOptions[] = [
      { label: "Proxlyte", enabled: false },
      { type: "separator" },
    ];

    // Tunnel status section
    if (activeTunnelCount > 0) {
      template.push(
        {
          label: `Active Tunnels: ${activeTunnelCount}`,
          enabled: false,
        },
        { type: "separator" },
        ...activeItems,
        ...stoppedItems,
        { type: "separator" },
        {
          label: "⛔ Stop All Tunnels",
          click: () => {
            this.tunnelManager.stopAllTunnels();
            this.rebuildMenu();
          },
        },
        { type: "separator" },
      );
    } else {
      template.push(
        { label: "No active tunnels", enabled: false },
        { type: "separator" },
        ...stoppedItems,
        ...(stoppedItems.length ? [{ type: "separator" as const }] : []),
      );
    }

    // Window & system actions
    template.push(
      {
        label: "📂 Show Window",
        click: () => this.showWindow(),
      },
      { type: "separator" },
      {
        label: "❌ Quit Proxlyte",
        click: () => {
          this.isQuitting = true;
          app.quit();
        },
      },
    );

    const contextMenu = Menu.buildFromTemplate(template);
    this.tray.setContextMenu(contextMenu);
  }

  public destroy() {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
