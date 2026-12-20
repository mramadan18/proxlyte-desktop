import { ipcMain, BrowserWindow } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron';

export class WindowManager {
  public static show(win: BrowserWindow) {
    if (win.isDestroyed()) return;
    // On Windows restore() can make a hidden, minimized HWND visible while
    // Chromium still considers the page hidden. Let show() resume painting first.
    if (!win.isVisible()) win.show();
    if (win.isMinimized()) win.restore();
    win.focus();
  }

  public static setupHandlers(isTrusted: (event: IpcMainEvent | IpcMainInvokeEvent) => boolean) {
    ipcMain.on("window-minimize", (event) => {
      if (!isTrusted(event)) return;
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win) win.minimize();
    });

    ipcMain.on("window-maximize", (event) => {
      if (!isTrusted(event)) return;
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win) {
        if (win.isMaximized()) {
          win.restore();
        } else {
          win.maximize();
        }
      }
    });

    ipcMain.on("window-close", (event) => {
      if (!isTrusted(event)) return;
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win) win.close();
    });

    ipcMain.handle("is-window-maximized", (event) => {
      if (!isTrusted(event)) return false;
      const win = BrowserWindow.fromWebContents(event.sender);
      return win ? win.isMaximized() : false;
    });
  }

  public static bindWindowEvents(window: BrowserWindow) {
    window.on("maximize", () => {
      window.webContents.send("window-maximized");
    });

    window.on("unmaximize", () => {
      window.webContents.send("window-unmaximized");
    });
  }
}
