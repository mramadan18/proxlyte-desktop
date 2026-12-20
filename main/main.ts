import path from "path";
import { app, BrowserWindow, shell, crashReporter, ipcMain } from "electron";
import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
import serve from "electron-serve";
import { createWindow } from "./helpers/create-window";
import { APP_ID, getAppIconPath, migrateLegacyUserShortcuts, setWindowAppIdentity } from "./helpers/app-identity";
import { WindowManager } from "./services/WindowManager";
import { TunnelManager } from "./services/TunnelManager";
import { TrayManager } from "./services/TrayManager";
import { AsyncStore } from "./services/AsyncStore";
import { UpdateManager } from "./services/UpdateManager";

const isProd = process.env.NODE_ENV === "production";
const devPort = process.argv[2];
const appUrl = new URL(
  isProd ? "app://./home" : "http://localhost:" + devPort + "/home",
);
const storeKeys = new Set(["proxlyte-settings", "proxlyte-tunnels"]);
const allowedExternalLinks = new Set([
  "https://mahmouddev.online/",
  "https://github.com/mramadan18/proxlyte-desktop",
]);

function parseSettings(raw: unknown): Record<string, unknown> {
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    const settings = (parsed as { state?: { settings?: unknown } })?.state
      ?.settings;
    return settings && typeof settings === "object"
      ? (settings as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function isAppUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === appUrl.protocol &&
      parsed.host === appUrl.host &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

// ── Crash Reporter ─────────────────────────────────────────────────────────
if (isProd) {
  crashReporter.start({
    submitURL: "",
    uploadToServer: false,
    compress: true,
  });
}

// ── Global Process Error Handlers ──────────────────────────────────────────
process.on("uncaughtException", (error) => {
  console.error("[FATAL] Uncaught Exception:", error);
  // Give a brief moment for logs to flush before exiting
  setTimeout(() => {
    app.exit(1);
  }, 500);
});

process.on("unhandledRejection", (reason, promise) => {
  console.error("[FATAL] Unhandled Rejection at:", promise, "reason:", reason);
});

class ProxlyteApp {
  private mainWindow: BrowserWindow | null = null;
  private tunnelManager: TunnelManager | null = null;
  private updateManager: UpdateManager | null = null;
  private trayManager: TrayManager | null = null;
  private store: AsyncStore | null = null;
  private cachedSettings: Record<string, unknown> = {};
  private hasLock = false;
  private cleaningUp = false;
  private cleanupDone = false;

  constructor() {
    app.name = "Proxlyte";
    if (process.platform === "win32") {
      app.setAppUserModelId(
        isProd ? APP_ID : `${APP_ID}.dev`,
      );
    }
    this.setupEnvironment();
    this.setupLock();
  }

  private setupEnvironment() {
    if (isProd) {
      serve({ directory: "app" });
    } else {
      app.setPath("userData", `${app.getPath("userData")} (development)`);
    }
  }

  private setupLock() {
    this.hasLock = app.requestSingleInstanceLock();
    if (!this.hasLock) {
      app.quit();
    } else {
      app.on("second-instance", this.focusMainWindow.bind(this));
    }
  }

  public async init() {
    if (!this.hasLock) return;
    await app.whenReady();
    migrateLegacyUserShortcuts();
    this.store = new AsyncStore({
      filePath: path.join(app.getPath("userData"), "config.json"),
      workerPath: path.join(import.meta.dirname, "storage-worker.js"),
      onChange: (key, value) => {
        if (key === "proxlyte-settings") {
          this.cachedSettings = parseSettings(value);
          this.tunnelManager?.syncSettings();
        }
        if (key === "proxlyte-tunnels") this.trayManager?.rebuildMenu();
      },
    });
    await this.store.init();
    this.cachedSettings = parseSettings(this.store.get("proxlyte-settings"));
    this.setupGlobalHandlers();
    await this.createMainWindow();
  }

  private async createMainWindow() {
    this.mainWindow = createWindow("main", {
      width: 1100,
      height: 700,
      minWidth: 800,
      minHeight: 600,
      center: true,
      frame: false,
      show: false,
      // The workspace is opaque. Avoid Windows layered-window hit testing and
      // composition issues from a transparent frameless BrowserWindow.
      transparent: false,
      backgroundColor: "#0c0e10",
      icon: getAppIconPath(),
      webPreferences: {
        preload: path.join(import.meta.dirname, "preload.js"),
      },
    });
    setWindowAppIdentity(this.mainWindow);

    const contents = this.mainWindow.webContents;
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    contents.on("will-navigate", (event, url) => {
      if (!isAppUrl(url)) event.preventDefault();
    });
    contents.on("will-frame-navigate", (event) => {
      if (!event.isMainFrame || !isAppUrl(event.url)) event.preventDefault();
    });
    contents.on("will-redirect", (event, url) => {
      if (!isAppUrl(url)) event.preventDefault();
    });
    contents.session.setPermissionRequestHandler(
      (source, permission, callback, details) => {
        callback(
          source === contents &&
            permission === "clipboard-sanitized-write" &&
            details.isMainFrame &&
            isAppUrl(details.requestingUrl),
        );
      },
    );
    contents.session.setPermissionCheckHandler(
      (source, permission, origin) =>
        source === contents &&
        permission === "clipboard-sanitized-write" &&
        isAppUrl(origin),
    );

    // Sub-systems
    this.tunnelManager = new TunnelManager(
      this.mainWindow,
      this.isTrusted,
      (key) => {
        const setting = this.cachedSettings[key];
        if (typeof setting === "boolean") return setting;
        return key !== "captureTrafficBodies";
      },
      {
        workerPath: path.join(import.meta.dirname, "tunnel-worker.js"),
      },
    );
    this.tunnelManager.registerIpcHandlers();
    WindowManager.bindWindowEvents(this.mainWindow);
    this.updateManager = new UpdateManager(this.mainWindow, this.isTrusted);
    this.trayManager = new TrayManager(
      this.mainWindow,
      this.tunnelManager,
      this.store!,
    );
    this.tunnelManager.onStateChange = () => this.trayManager?.rebuildMenu();

    // Load Content
    const shouldShow = !process.argv.includes("--hidden");

    await this.mainWindow.loadURL(appUrl.href);

    if (shouldShow) {
      this.mainWindow.show();
    } else {
      this.mainWindow.hide();
    }

    // Check for updates
    this.updateManager.check();
  }

  private readonly isTrusted = (
    event: IpcMainEvent | IpcMainInvokeEvent,
  ): boolean => {
    const contents = this.mainWindow?.webContents;
    const frame = event.senderFrame;
    return Boolean(
      contents &&
      event.sender === contents &&
      frame &&
      frame === contents.mainFrame &&
      isAppUrl(frame.url),
    );
  };

  private setupGlobalHandlers() {
    WindowManager.setupHandlers(this.isTrusted);

    const checkStore = (event: IpcMainInvokeEvent, key: unknown): string => {
      if (
        !this.isTrusted(event) ||
        typeof key !== "string" ||
        !storeKeys.has(key)
      ) {
        throw new Error("Invalid storage request.");
      }
      return key;
    };
    ipcMain.handle("store-get", (event, key) =>
      this.store?.get(checkStore(event, key)),
    );
    ipcMain.handle("store-set", (event, key, value) => {
      const name = checkStore(event, key);
      if (typeof value !== "string" || value.length > 1024 * 1024) {
        throw new Error("Invalid storage value.");
      }
      this.store?.set(name, value);
    });
    ipcMain.handle("store-delete", (event, key) =>
      this.store?.delete(checkStore(event, key)),
    );
    ipcMain.handle("set-login-item", (event, openAtLogin) => {
      if (!this.isTrusted(event) || typeof openAtLogin !== "boolean") {
        throw new Error("Invalid login item request.");
      }
      app.setLoginItemSettings({ openAtLogin });
    });
    ipcMain.handle("open-external", async (event, url) => {
      if (!this.isTrusted(event) || typeof url !== "string") return;
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password)
        return;
      const isAllowedLink = allowedExternalLinks.has(parsed.href);
      const isActiveTunnel = Boolean(
        this.tunnelManager
          ?.getActiveTunnelsInfo()
          .some((tunnel) => tunnel.url === parsed.origin),
      );
      if (!isAllowedLink && !isActiveTunnel) return;
      await shell.openExternal(parsed.href);
    });
    ipcMain.handle("get-app-info", (event) => {
      if (!this.isTrusted(event)) {
        throw new Error("Invalid app info request.");
      }
      return {
        name: app.getName(),
        version: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        platform: process.platform,
        arch: process.arch,
      };
    });

    app.on("before-quit", (event) => {
      if (this.cleanupDone) return;
      event.preventDefault();
      if (this.cleaningUp) return;
      this.cleaningUp = true;
      void this.cleanupAsync().finally(() => {
        this.cleanupDone = true;
        app.quit();
      });
    });
    app.on("window-all-closed", () => {
      app.quit();
    });
  }

  private focusMainWindow() {
    if (this.mainWindow) WindowManager.show(this.mainWindow);
  }

  private async cleanupAsync() {
    if (this.trayManager) {
      this.trayManager.destroy();
    }
    if (this.updateManager) {
      this.updateManager.destroy();
    }
    if (this.tunnelManager) {
      await this.tunnelManager.cleanupAsync();
    }
    if (this.store) {
      await this.store.destroy();
    }
  }
}

// Instantiate and start
const proxlyteApp = new ProxlyteApp();
proxlyteApp.init().catch((err) => {
  console.error("Failed to start Proxlyte:", err);
  app.quit();
});
