import { useRouter } from "next/router";
import { ArrowDownCircle, Copy, Download, Minus, Search, Square, X } from "lucide-react";
import { useTunnelStore } from "../../store/tunnelStore";
import { useUpdateStore } from "../../store/useUpdateStore";
import { Kbd, ProxlyteMark, StatusDot } from "../ui";

interface TitleBarProps {
  isMaximized: boolean;
  onOpenPalette: () => void;
}

export function TitleBar({ isMaximized, onOpenPalette }: TitleBarProps) {
  const router = useRouter();
  const liveCount = useTunnelStore(
    (state) => state.tunnels.filter((t) => t.status === "running").length,
  );
  const connectingCount = useTunnelStore(
    (state) =>
      state.tunnels.filter((t) => t.status === "starting" || t.status === "reconnecting").length,
  );

  const updateStatus = useUpdateStore((s) => s.status);
  const updateProgress = useUpdateStore((s) => s.progress);
  const updateVersion = useUpdateStore((s) => s.version);
  const roundedProgress = Math.max(0, Math.min(100, Math.round(updateProgress)));

  const statusTone =
    liveCount > 0 ? "live" : connectingCount > 0 ? "connecting" : "idle";
  const statusLabel =
    liveCount > 0
      ? `${liveCount} live`
      : connectingCount > 0
        ? `${connectingCount} connecting`
        : "Idle";

  return (
    <header className="flex items-center justify-between h-9 w-full shrink-0 border-b border-(--border) bg-(--canvas) select-none [-webkit-app-region:drag]">
      <div className="flex items-center gap-3 ps-3.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <ProxlyteMark className="w-4 h-4 text-(--text-primary)" />
          <span className="text-[13px] font-semibold tracking-normal text-(--text-primary) leading-none">
            Proxlyte
          </span>
        </div>

        {(liveCount > 0 || connectingCount > 0) && (
          <>
            <span aria-hidden="true" className="h-3.5 w-px bg-(--border-strong)" />
            <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-(--text-secondary)">
              <StatusDot tone={statusTone} className="w-1.5 h-1.5" />
              <span>{statusLabel}</span>
            </div>
          </>
        )}
      </div>

      <div className="flex items-center h-full [-webkit-app-region:no-drag]">
        {/* Quiet update download / restart indicator in the TitleBar */}
        {(updateStatus === "available" || updateStatus === "downloading") && (
          <button
            type="button"
            onClick={() => void router.push("/settings")}
            aria-label={`Downloading update${updateVersion ? ` v${updateVersion}` : ""} ${roundedProgress}%`}
            title={`Downloading update${updateVersion ? ` v${updateVersion}` : ""} (${roundedProgress}%)`}
            className="me-2 flex h-6 items-center gap-1.5 rounded-md border border-(--border) bg-(--surface) px-2 text-[11px] font-mono tabular-nums text-(--text-secondary) hover:text-(--text-primary) hover:border-(--border-strong) transition-colors duration-150 cursor-pointer"
          >
            <Download className="w-3 h-3 text-(--accent-text) shrink-0" strokeWidth={1.75} />
            <progress
              className="proxlyte-progress hidden sm:block w-10 h-1"
              value={updateStatus === "available" ? undefined : roundedProgress}
              max={100}
              aria-hidden="true"
            />
            <span>{updateStatus === "available" ? "..." : `${roundedProgress}%`}</span>
          </button>
        )}

        {updateStatus === "downloaded" && (
          <button
            type="button"
            onClick={() => window.api?.installUpdate()}
            aria-label={`Restart to install update${updateVersion ? ` v${updateVersion}` : ""}`}
            title={`Update${updateVersion ? ` v${updateVersion}` : ""} downloaded — restart to install silently`}
            className="me-2 flex h-6 items-center gap-1.5 rounded-md border border-(--accent-border) bg-(--accent-subtle) px-2.5 text-[11px] font-medium text-(--accent-text) hover:bg-(--accent-solid) hover:text-(--on-accent) hover:border-transparent transition-colors duration-150 cursor-pointer"
          >
            <ArrowDownCircle className="w-3 h-3 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline">Restart to update</span>
            <span className="sm:hidden">Update</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Open command palette"
          className="me-2 flex h-6 items-center gap-2 rounded-md border border-(--border) bg-(--surface) px-2 text-[11px] text-(--text-muted) hover:text-(--text-primary) hover:border-(--border-strong) transition-colors duration-150 cursor-pointer"
        >
          <Search className="w-3 h-3" strokeWidth={1.75} />
          <span className="hidden sm:inline">Commands</span>
          <Kbd className="border-0 bg-transparent px-0 py-0 text-[11px] text-(--text-muted)">
            Ctrl+K
          </Kbd>
        </button>

        <button
          type="button"
          onClick={() => window.api?.minimize()}
          aria-label="Minimize window"
          className="flex items-center justify-center w-11 h-full text-(--text-secondary) hover:bg-(--surface-hover) hover:text-(--text-primary) transition-colors duration-100 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" strokeWidth={1.6} />
        </button>

        <button
          type="button"
          onClick={() => window.api?.maximize()}
          aria-label={isMaximized ? "Restore window" : "Maximize window"}
          className="flex items-center justify-center w-11 h-full text-(--text-secondary) hover:bg-(--surface-hover) hover:text-(--text-primary) transition-colors duration-100 cursor-pointer"
        >
          {isMaximized ? (
            <Copy className="w-3 h-3" strokeWidth={1.6} />
          ) : (
            <Square className="w-3 h-3" strokeWidth={1.6} />
          )}
        </button>

        <button
          type="button"
          onClick={() => window.api?.close()}
          aria-label="Close window"
          className="flex items-center justify-center w-11 h-full text-(--text-secondary) hover:bg-[#e11d48] hover:text-white transition-colors duration-100 cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={1.6} />
        </button>
      </div>
    </header>
  );
}
