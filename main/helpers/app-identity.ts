import path from "node:path";
import { app, shell } from "electron";
import type { BrowserWindow } from "electron";

export const APP_ID = "com.nextspacey.proxlyte";

export function getAppIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "proxlyte.ico")
    : path.join(process.cwd(), "resources", "icon.ico");
}

export function setWindowAppIdentity(window: BrowserWindow) {
  if (process.platform !== "win32" || !app.isPackaged) return;
  window.setAppDetails({
    appId: APP_ID,
    appIconPath: getAppIconPath(),
    appIconIndex: 0,
    relaunchCommand: `"${process.execPath}"`,
    relaunchDisplayName: app.name,
  });
}

// Older per-user installations can leave a Start Menu or desktop shortcut
// behind even when the new installer manages the all-users shortcuts.
export function migrateLegacyUserShortcuts() {
  if (process.platform !== "win32" || !app.isPackaged) return;
  const icon = getAppIconPath();
  const samePath = (a: string, b: string) =>
    path.win32.normalize(a).toLowerCase() === path.win32.normalize(b).toLowerCase();
  const shortcuts = [
    path.join(app.getPath("desktop"), "Proxlyte.lnk"),
    path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "Proxlyte.lnk"),
  ];
  for (const shortcutPath of shortcuts) {
    try {
      const shortcut = shell.readShortcutLink(shortcutPath);
      if (!samePath(shortcut.target, process.execPath)) continue;
      // Leave custom icons alone and keep all existing launch arguments.
      if (shortcut.icon && !samePath(shortcut.icon, process.execPath) && !samePath(shortcut.icon, icon)) continue;
      if (shortcut.icon && samePath(shortcut.icon, icon) && shortcut.iconIndex === 0 && shortcut.appUserModelId === APP_ID) continue;
      shell.writeShortcutLink(shortcutPath, "update", {
        target: shortcut.target,
        icon,
        iconIndex: 0,
        appUserModelId: APP_ID,
      });
    } catch {
      // Missing or inaccessible user shortcuts are not required to launch.
    }
  }
}
