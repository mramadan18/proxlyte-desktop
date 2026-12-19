import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { useRouter } from "next/router";
import {
  Activity,
  Globe,
  Info,
  Moon,
  Network,
  Plus,
  Search,
  Settings,
  Square,
  Sun,
  Terminal,
  Trash2,
  type LucideProps,
} from "lucide-react";
import { useTunnelStore } from "../../store/tunnelStore";
import { useLogsStore } from "../../store/logsStore";
import { useTrafficStore } from "../../store/trafficStore";
import { useSettingsStore } from "../../store/settingsStore";
import { useToastStore } from "../../store/toastStore";
import { Kbd } from "./Kbd";
import { cn } from "./cn";

interface CommandItem {
  id: string;
  group: "Navigate" | "Actions";
  label: string;
  hint?: string;
  shortcut?: string;
  icon: ComponentType<LucideProps>;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenAbout: () => void;
}

export function CommandPalette({ open, onOpenChange, onOpenAbout }: CommandPaletteProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pressedOutsideRef = useRef(false);

  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const hasActiveTunnels = useTunnelStore((s) =>
    s.tunnels.some((t) => t.status === "running" || t.status === "starting" || t.status === "reconnecting"),
  );
  const currentTheme = useSettingsStore(
    (s) => s.settings.theme || (s.settings.darkMode === false ? "light" : "dark"),
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setQuery("");
      setSelectedIndex(0);
      dialog.showModal();
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const isLight =
      currentTheme === "light" ||
      (currentTheme === "system" &&
        typeof window !== "undefined" &&
        !window.matchMedia("(prefers-color-scheme: dark)").matches);

    const items: CommandItem[] = [
      {
        id: "nav-home",
        group: "Navigate",
        label: "Go to Tunnels",
        icon: Network,
        shortcut: "Ctrl+1",
        run: () => void router.push("/home"),
      },
      {
        id: "nav-domains",
        group: "Navigate",
        label: "Go to Domains",
        icon: Globe,
        shortcut: "Ctrl+2",
        run: () => void router.push("/domains"),
      },
      {
        id: "nav-inspector",
        group: "Navigate",
        label: "Go to Traffic Inspector",
        icon: Activity,
        shortcut: "Ctrl+3",
        run: () => void router.push("/inspector"),
      },
      {
        id: "nav-logs",
        group: "Navigate",
        label: "Go to Console",
        icon: Terminal,
        shortcut: "Ctrl+4",
        run: () => void router.push("/logs"),
      },
      {
        id: "nav-settings",
        group: "Navigate",
        label: "Go to Preferences",
        icon: Settings,
        shortcut: "Ctrl+5",
        run: () => void router.push("/settings"),
      },
      {
        id: "act-about",
        group: "Actions",
        label: "About Proxlyte",
        icon: Info,
        run: onOpenAbout,
      },
      {
        id: "act-new-tunnel",
        group: "Actions",
        label: "Create new tunnel",
        hint: "Adds a tunnel on port 8080",
        icon: Plus,
        run: () => {
          useTunnelStore.getState().addTunnel();
          if (router.pathname !== "/home") void router.push("/home");
          useToastStore.getState().pushToast({ tone: "neutral", title: "Tunnel added", durationMs: 2200 });
        },
      },
      {
        id: "act-toggle-theme",
        group: "Actions",
        label: isLight ? "Switch to Dark theme" : "Switch to Light theme",
        icon: isLight ? Moon : Sun,
        run: () => {
          const next = isLight ? "dark" : "light";
          useSettingsStore.getState().updateSetting("theme", next);
          useSettingsStore.getState().updateSetting("darkMode", next === "dark");
        },
      },
      {
        id: "act-clear-logs",
        group: "Actions",
        label: "Clear console logs",
        icon: Trash2,
        run: () => {
          useLogsStore.getState().clearLogs();
          useToastStore.getState().pushToast({ tone: "neutral", title: "Console cleared", durationMs: 2200 });
        },
      },
      {
        id: "act-clear-traffic",
        group: "Actions",
        label: "Clear captured traffic",
        icon: Trash2,
        run: () => {
          useTrafficStore.getState().clearRequests();
          useToastStore.getState().pushToast({ tone: "neutral", title: "Traffic cleared", durationMs: 2200 });
        },
      },
    ];

    if (hasActiveTunnels) {
      items.splice(7, 0, {
        id: "act-stop-all",
        group: "Actions",
        label: "Stop all active tunnels",
        icon: Square,
        run: () => {
          void useTunnelStore.getState().stopAllTunnels().then(() => {
            useToastStore.getState().pushToast({ tone: "neutral", title: "Stopped all tunnels", durationMs: 2600 });
          });
        },
      });
    }

    return items;
  }, [currentTheme, hasActiveTunnels, router, onOpenAbout]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint?.toLowerCase().includes(q) ?? false),
    );
  }, [commands, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  const execute = (item?: CommandItem) => {
    if (!item) return;
    onOpenChange(false);
    item.run();
  };

  const isOutside = (clientX: number, clientY: number) => {
    const dialog = dialogRef.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  };

  const navigateItems = filtered.filter((i) => i.group === "Navigate");
  const actionItems = filtered.filter((i) => i.group === "Actions");

  const renderRow = (item: CommandItem) => {
    const idx = filtered.indexOf(item);
    const active = idx === selectedIndex;
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        type="button"
        role="option"
        aria-selected={active}
        onMouseEnter={() => setSelectedIndex(idx)}
        onClick={() => execute(item)}
        className={cn(
          "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-[13px] cursor-pointer",
          "transition-colors duration-100",
          active
            ? "bg-(--surface-active) text-(--text-primary)"
            : "text-(--text-secondary) hover:bg-(--surface-hover)",
        )}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon className="w-4 h-4 shrink-0 text-(--text-muted)" strokeWidth={1.6} />
          <span className="truncate font-medium">{item.label}</span>
          {item.hint && (
            <span className="hidden sm:inline text-xs text-(--text-muted) truncate">
              {item.hint}
            </span>
          )}
        </span>
        {item.shortcut && <Kbd className="shrink-0">{item.shortcut}</Kbd>}
      </button>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Command palette"
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = "";
        if (open) onOpenChange(false);
      }}
      onPointerDown={(e) => {
        pressedOutsideRef.current = isOutside(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pressedOutsideRef.current && isOutside(e.clientX, e.clientY)) {
          dialogRef.current?.close();
        }
        pressedOutsideRef.current = false;
      }}
      className="mt-[12vh] mx-auto w-[min(520px,calc(100vw-32px))] rounded-xl border border-(--border-strong) bg-(--surface-elevated) shadow-(--shadow-popover) overflow-hidden"
    >
      <div className="flex items-center gap-2.5 border-b border-(--border) px-4 h-12">
        <Search className="w-4 h-4 text-(--text-muted) shrink-0" strokeWidth={1.6} />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSelectedIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSelectedIndex((prev) =>
                filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0,
              );
            } else if (e.key === "Enter") {
              e.preventDefault();
              execute(filtered[selectedIndex]);
            }
          }}
          placeholder="Jump to screen or run command"
          aria-label="Search commands"
          aria-controls="command-palette-list"
          className="flex-1 bg-transparent text-[13px] text-(--text-primary) placeholder:text-(--text-muted) outline-none focus-visible:outline-none"
        />
        <Kbd>Esc</Kbd>
      </div>

      <div
        id="command-palette-list"
        role="listbox"
        aria-label="Available commands"
        className="max-h-120 overflow-y-auto p-2 proxlyte-scroll"
      >
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-(--text-muted)">
            No commands match "{query}"
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {navigateItems.length > 0 && (
              <div className="flex flex-col gap-0.5">
                <p className="px-3 pb-1 text-[11px] font-medium text-(--text-muted)">
                  Navigate
                </p>
                {navigateItems.map(renderRow)}
              </div>
            )}
            {actionItems.length > 0 && (
              <div className="flex flex-col gap-0.5">
                <p className="px-3 pb-1 text-[11px] font-medium text-(--text-muted)">
                  Actions
                </p>
                {actionItems.map(renderRow)}
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
