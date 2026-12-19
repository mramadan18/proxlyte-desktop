import path from "path";
import { app, BrowserWindow, shell, crashReporter } from "electron";
import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
import serve from "electron-serve";
import { createWindow } from "./helpers/create-window";
import { WindowManager } from "./services/WindowManager";
import { TunnelManager } from "./services/TunnelManager";
import { TrayManager } from "./services/TrayManager";
import Store from "electron-store";
import { ipcMain } from "electron";
import { UpdateManager } from "./services/UpdateManager";

const store = new Store();

const isProd = process.env.NODE_ENV === "production";
const devPort = process.argv[2];
const appUrl = new URL(isProd ? "app://./home" : "http://localhost:" + devPort + "/home");
const storeKeys = new Set(["proxlyte-settings", "proxlyte-tunnels"]);

function isAppUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === appUrl.protocol && parsed.host === appUrl.host &&
      !parsed.username && !parsed.password;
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
  private hasLock = false;

  constructor() {
    app.name = "Proxlyte";
    if (process.platform === "win32") {
      app.setAppUserModelId("com.nextspacey.proxlyte");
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
      transparent: true,
      webPreferences: {
        preload: path.join(import.meta.dirname, "preload.js"),
      },
    });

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
    contents.session.setPermissionRequestHandler((source, permission, callback, details) => {
      callback(source === contents && permission === "clipboard-sanitized-write" &&
        details.isMainFrame && isAppUrl(details.requestingUrl));
    });
    contents.session.setPermissionCheckHandler((source, permission, origin) =>
      source === contents && permission === "clipboard-sanitized-write" && isAppUrl(origin));

    // Sub-systems
    this.tunnelManager = new TunnelManager(this.mainWindow, this.isTrusted, (key) => {
      const raw = store.get("proxlyte-settings");
      try {
        const setting: unknown = typeof raw === "string"
          ? JSON.parse(raw)?.state?.settings?.[key]
          : undefined;
        if (typeof setting === "boolean") return setting;
      } catch {
        // Fall back to defaults for a damaged settings file.
      }
      return key !== "captureTrafficBodies";
    });
    this.tunnelManager.registerIpcHandlers();
    WindowManager.bindWindowEvents(this.mainWindow);
    this.updateManager = new UpdateManager(this.mainWindow, this.isTrusted);
    this.trayManager = new TrayManager(
      this.mainWindow,
      this.tunnelManager,
      store,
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

  private readonly isTrusted = (event: IpcMainEvent | IpcMainInvokeEvent): boolean => {
    const contents = this.mainWindow?.webContents;
    const frame = event.senderFrame;
    return Boolean(contents && event.sender === contents && frame &&
      frame === contents.mainFrame && isAppUrl(frame.url));
  };

  private setupGlobalHandlers() {
    WindowManager.setupHandlers(this.isTrusted);

    const checkStore = (event: IpcMainInvokeEvent, key: unknown): string => {
      if (!this.isTrusted(event) || typeof key !== "string" || !storeKeys.has(key)) {
        throw new Error("Invalid storage request.");
      }
      return key;
    };
    ipcMain.handle("store-get", (event, key) => store.get(checkStore(event, key)));
    ipcMain.handle("store-set", (event, key, value) => {
      const name = checkStore(event, key);
      if (typeof value !== "string" || value.length > 1024 * 1024) {
        throw new Error("Invalid storage value.");
      }
      store.set(name, value);
    });
    ipcMain.handle("store-delete", (event, key) => store.delete(checkStore(event, key)));
    ipcMain.handle("set-login-item", (event, openAtLogin) => {
      if (!this.isTrusted(event) || typeof openAtLogin !== "boolean") {
        throw new Error("Invalid login item request.");
      }
      app.setLoginItemSettings({ openAtLogin });
    });
    ipcMain.handle("open-external", async (event, url) => {
      if (!this.isTrusted(event) || typeof url !== "string") return;
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || parsed.username || parsed.password ||
          !this.tunnelManager?.getActiveTunnelsInfo().some((tunnel) => tunnel.url === parsed.origin)) return;
      await shell.openExternal(parsed.href);
    });

    app.on("before-quit", () => this.cleanup());
    app.on("window-all-closed", () => {
      app.quit();
    });
  }

  private focusMainWindow() {
    if (this.mainWindow) {
      if (this.mainWindow.isMinimized()) this.mainWindow.restore();
      if (!this.mainWindow.isVisible()) this.mainWindow.show();
      this.mainWindow.focus();
    }
  }

  private cleanup() {
    if (this.trayManager) {
      this.trayManager.destroy();
    }
    if (this.tunnelManager) {
      this.tunnelManager.cleanup();
    }
  }
}

// Instantiate and start
const proxlyteApp = new ProxlyteApp();
proxlyteApp.init().catch((err) => {
  console.error("Failed to start Proxlyte:", err);
  app.quit();
});
