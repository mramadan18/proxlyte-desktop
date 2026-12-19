import { useEffect, useState } from "react";

export interface AppInfo {
  name: string;
  version: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  arch: string;
}

export function useAppInfo(): AppInfo | null {
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !window.api?.getAppInfo) return;
    let active = true;
    void window.api
      .getAppInfo()
      .then((result) => {
        if (active) setInfo(result);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return info;
}
