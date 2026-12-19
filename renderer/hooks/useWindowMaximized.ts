import { useEffect, useState } from "react";

export function useWindowMaximized(): boolean {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.api) return;
    let active = true;
    void window.api.isMaximized().then((maximized: boolean) => {
      if (active) setIsMaximized(maximized);
    }).catch(() => {});

    const unSubMax = window.api.onMaximized(() => setIsMaximized(true));
    const unSubUnmax = window.api.onUnmaximized(() => setIsMaximized(false));

    return () => {
      active = false;
      unSubMax();
      unSubUnmax();
    };
  }, []);

  return isMaximized;
}
