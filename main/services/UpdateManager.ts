import updater from "electron-updater";
const { autoUpdater } = updater;
import { app, BrowserWindow, ipcMain } from "electron";
import type { IpcMainEvent } from "electron";
import log from "electron-log";

// Configure logging and silent background update behavior
autoUpdater.logger = log;
// @ts-ignore
autoUpdater.logger.transports.file.level = "info";
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;

const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

export class UpdateManager {
  private mainWindow: BrowserWindow;
  private checkTimer: ReturnType<typeof setInterval> | null = null;

  constructor(window: BrowserWindow, private readonly isTrusted: (event: IpcMainEvent) => boolean) {
    this.mainWindow = window;
    this.setupHandlers();
    this.startPeriodicChecks();
  }

  private startPeriodicChecks() {
    if (!app.isPackaged || process.env.NODE_ENV !== "production") return;
    this.checkTimer = setInterval(() => this.check(), UPDATE_CHECK_INTERVAL_MS);
    this.checkTimer.unref?.();
  }

  private setupHandlers() {
    autoUpdater.on("checking-for-update", () => {
      this.sendStatusToWindow("Checking for update...");
      this.sendToWindow("update-checking");
    });

    autoUpdater.on("update-available", (info) => {
      this.sendStatusToWindow("Update available. Downloading in background...");
      this.sendToWindow("update-available", info);
    });

    autoUpdater.on("update-not-available", () => {
      this.sendStatusToWindow("Update not available.");
      this.sendToWindow("update-not-available");
    });

    autoUpdater.on("error", (err) => {
      this.sendStatusToWindow("Error in auto-updater. " + err);
      this.sendToWindow("update-error", err.toString());
    });

    autoUpdater.on("download-progress", (progressObj) => {
      const logMessage =
        "Download speed: " +
        progressObj.bytesPerSecond +
        " - Downloaded " +
        progressObj.percent +
        "% (" +
        progressObj.transferred +
        "/" +
        progressObj.total +
        ")";
      this.sendStatusToWindow(logMessage);

      this.sendToWindow("update-download-progress", progressObj);
    });

    autoUpdater.on("update-downloaded", (info) => {
      this.sendStatusToWindow("Update downloaded and ready to install on restart.");
      this.sendToWindow("update-downloaded", info);
    });

    // Handle IPC from renderer
    ipcMain.on("check-for-updates", (event) => {
      if (!this.isTrusted(event)) return;
      if (!app.isPackaged || process.env.NODE_ENV !== "production") {
        this.sendStatusToWindow("Update checks are disabled in development mode.");
        this.sendToWindow("update-not-available");
        return;
      }
      this.check();
    });

    ipcMain.on("install-update", (event) => {
      if (!this.isTrusted(event)) return;
      // Silent background NSIS install followed by automatic relaunch
      autoUpdater.quitAndInstall(true, true);
    });
  }

  public check() {
    if (app.isPackaged && process.env.NODE_ENV === "production") {
      void autoUpdater.checkForUpdates().catch((error) => log.error(error));
    }
  }

  public destroy() {
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
  }

  private sendToWindow(channel: string, ...args: any[]) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, ...args);
    }
  }

  private sendStatusToWindow(text: string) {
    log.info(text);
    this.sendToWindow("update-message", text);
  }
}

