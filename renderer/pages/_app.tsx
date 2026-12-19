import type { AppProps } from "next/app";
import { useEffect } from "react";
import { useRouter } from "next/router";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import "@fontsource-variable/geist";
import "@fontsource-variable/jetbrains-mono";
import "../styles/global.css";
import { Layout } from "../components/Layout";
import { useTunnelStore } from "../store/tunnelStore";
import { useLogsStore } from "../store/logsStore";
import { useTrafficStore } from "../store/trafficStore";
import { useSettingsStore } from "../store/settingsStore";
import { useUpdateHandlers } from "../hooks/useUpdateHandlers";

function MyApp({ Component, pageProps }: AppProps) {
  const router = useRouter();
  const theme = useSettingsStore((state) => state.settings.theme);
  const darkMode = useSettingsStore((state) => state.settings.darkMode);
  useUpdateHandlers();

  useEffect(() => {
    const root = document.documentElement;
    const currentTheme = theme || (darkMode === false ? "light" : "dark");

    const applyTheme = () => {
      const isDark =
        currentTheme === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
          : currentTheme === "dark";

      root.classList.add("theme-switching");
      root.classList.toggle("dark", isDark);
      root.classList.toggle("light", !isDark);
      root.style.colorScheme = isDark ? "dark" : "light";
      // Flush style recalc before restoring micro-transitions
      void root.offsetHeight;
      requestAnimationFrame(() => root.classList.remove("theme-switching"));
    };

    applyTheme();

    if (currentTheme === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      mediaQuery.addEventListener("change", applyTheme);
      return () => mediaQuery.removeEventListener("change", applyTheme);
    }
    return undefined;
  }, [theme, darkMode]);

  useEffect(() => {
    const cleanupTunnels = useTunnelStore.getState().setupListeners();
    const cleanupLogs = useLogsStore.getState().setupListeners();
    const cleanupTraffic = useTrafficStore.getState().setupListeners();

    return () => {
      cleanupTunnels();
      cleanupLogs();
      cleanupTraffic();
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <Layout>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={router.pathname}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className="h-full w-full min-h-0 flex flex-col"
          >
            <Component {...pageProps} />
          </motion.div>
        </AnimatePresence>
      </Layout>
    </MotionConfig>
  );
}

export default MyApp;
