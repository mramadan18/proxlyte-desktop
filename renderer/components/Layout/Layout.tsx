import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/router";
import { TitleBar } from "./TitleBar";
import { Sidebar } from "./Sidebar";
import { UpdateNotification } from "../Updates/UpdateNotification";
import { AboutDialog } from "../Settings/AboutDialog";
import { CommandPalette, ToastViewport, cn } from "../ui";
import { useWindowMaximized } from "../../hooks/useWindowMaximized";

interface LayoutProps {
  children: ReactNode;
}

const ROUTE_SHORTCUTS: Record<string, string> = {
  Digit1: "/home",
  Digit2: "/domains",
  Digit3: "/inspector",
  Digit4: "/logs",
  Digit5: "/settings",
};

export function Layout({ children }: LayoutProps) {
  const router = useRouter();
  const isMaximized = useWindowMaximized();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      // Use physical key codes so shortcuts work on Arabic and other non-Latin layouts
      if (e.code === "KeyK" || e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      const route = ROUTE_SHORTCUTS[e.code];
      if (route) {
        e.preventDefault();
        if (router.pathname !== route) {
          void router.push(route);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  const isFullHeightView = router.pathname === "/inspector" || router.pathname === "/logs";

  return (
    <div
      className={cn(
        "flex flex-col h-screen w-screen overflow-hidden bg-(--canvas) text-(--text-primary)",
        !isMaximized && "rounded-[10px] border border-(--border-strong)",
      )}
    >
      <TitleBar isMaximized={isMaximized} onOpenPalette={() => setPaletteOpen(true)} />

      <div className="flex flex-1 min-h-0 w-full overflow-hidden">
        <Sidebar />

        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-(--surface) overflow-hidden">
          <UpdateNotification />
          <div
            className={cn(
              "flex-1 min-h-0 w-full",
              isFullHeightView
                ? "overflow-hidden p-4 lg:p-5 flex flex-col"
                : "overflow-y-auto proxlyte-scroll p-5 lg:p-6",
            )}
          >
            <div
              className={cn(
                "w-full mx-auto",
                isFullHeightView ? "flex-1 min-h-0 flex flex-col max-w-360" : "max-w-260 pb-8",
              )}
            >
              {children}
            </div>
          </div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onOpenAbout={() => setAboutOpen(true)}
      />
      <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} />
      <ToastViewport />
    </div>
  );
}
