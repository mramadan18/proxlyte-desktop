import { ArrowDownToLine, Pause, Search, Terminal, Trash2 } from "lucide-react";
import { useTunnelStore } from "../../store/tunnelStore";
import { dataProcessor } from "../../lib/workerClient";
import type { TunnelLog } from "../../store/logsStore";
import { Button, CopyButton, Input, Select, cn } from "../ui";

export type LogLevelFilter = "ALL" | "INFO" | "SUCCESS" | "WARN" | "ERROR";

interface TerminalHeaderProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  tunnelFilter: string;
  onTunnelFilterChange: (val: string) => void;
  levelFilter: LogLevelFilter;
  onLevelFilterChange: (val: LogLevelFilter) => void;
  levelCounts: Record<LogLevelFilter, number>;
  autoScroll: boolean;
  onToggleAutoScroll: () => void;
  visibleLogs: TunnelLog[];
  totalCount: number;
  onClear: () => void;
}

const LEVELS: Array<{ id: LogLevelFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "INFO", label: "Info" },
  { id: "SUCCESS", label: "Success" },
  { id: "WARN", label: "Warn" },
  { id: "ERROR", label: "Error" },
];

export function TerminalHeader({
  searchQuery,
  onSearchChange,
  tunnelFilter,
  onTunnelFilterChange,
  levelFilter,
  onLevelFilterChange,
  levelCounts,
  autoScroll,
  onToggleAutoScroll,
  visibleLogs,
  totalCount,
  onClear,
}: TerminalHeaderProps) {
  const tunnels = useTunnelStore((s) => s.tunnels);

  return (
    <div className="flex flex-col gap-2.5 border-b border-(--border) bg-(--surface-card) px-3.5 py-2.5 shrink-0">
      {/* Top control row — Windows-native, zero macOS dots */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12px] font-medium text-(--text-secondary)">
          <Terminal className="w-3.5 h-3.5 text-(--text-muted)" strokeWidth={1.6} />
          <span>cloudflared output</span>
          <span className="font-mono text-[11px] tabular-nums text-(--text-muted)">
            ({visibleLogs.length}
            {visibleLogs.length !== totalCount ? ` / ${totalCount}` : ""})
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant={autoScroll ? "secondary" : "ghost"}
            size="sm"
            onClick={onToggleAutoScroll}
            aria-pressed={autoScroll}
            className={cn(
              "h-7 px-2.5 text-xs",
              autoScroll && "border-(--accent-border) bg-(--accent-subtle) text-(--accent-text)",
            )}
          >
            {autoScroll ? (
              <ArrowDownToLine className="w-3.5 h-3.5" strokeWidth={1.6} />
            ) : (
              <Pause className="w-3.5 h-3.5" strokeWidth={1.6} />
            )}
            <span>{autoScroll ? "Auto-scroll" : "Paused"}</span>
          </Button>

          <CopyButton
            getText={() => dataProcessor.exportLogs(visibleLogs)}
            label="Copy"
            copiedLabel="Copied"
            ariaLabel="Copy visible console logs"
            toastTitle={`Copied ${visibleLogs.length} log ${visibleLogs.length === 1 ? "line" : "lines"}`}
            disabled={visibleLogs.length === 0}
            className="h-7 px-2.5 text-xs"
          />

          <Button
            variant="secondary"
            size="sm"
            disabled={totalCount === 0}
            onClick={onClear}
            aria-label="Clear console logs"
            className="h-7 px-2.5 text-xs"
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
            <span>Clear</span>
          </Button>
        </div>
      </div>

      {/* Filter row */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-45 max-w-75">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute inset-s-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-(--text-muted)"
            strokeWidth={1.6}
          />
          <Input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter logs"
            aria-label="Filter console output"
            className="h-7 ps-8 text-[12px]"
          />
        </div>

        {(tunnels.length > 1 || tunnelFilter !== "ALL") && (
          <Select
            ariaLabel="Filter logs by tunnel"
            size="xs"
            fullWidth={false}
            value={tunnelFilter}
            onValueChange={onTunnelFilterChange}
            options={[
              { value: "ALL", label: "All tunnels" },
              ...tunnels.map((t) => ({
                value: t.id,
                label: t.label ? `${t.label} (:${t.port})` : `localhost:${t.port}`,
              })),
            ]}
            className="min-w-33 max-w-45"
          />
        )}

        <div
          role="group"
          aria-label="Filter logs by level"
          className="inline-flex flex-wrap items-center gap-1"
        >
          {LEVELS.map(({ id, label }) => {
            const active = levelFilter === id;
            const count = levelCounts[id];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => onLevelFilterChange(id)}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium cursor-pointer transition-colors duration-100",
                  active
                    ? id === "ERROR"
                      ? "border-(--danger-border) bg-(--danger-bg) text-(--danger-text)"
                      : id === "WARN"
                        ? "border-(--warning-border) bg-(--warning-bg) text-(--warning-text)"
                        : id === "SUCCESS"
                          ? "border-(--success-border) bg-(--success-bg) text-(--success-text)"
                          : "border-(--accent-border) bg-(--accent-subtle) text-(--accent-text)"
                    : "border-(--border) bg-(--surface-sunken) text-(--text-secondary) hover:text-(--text-primary) hover:border-(--border-strong)",
                )}
              >
                <span>{label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">{count}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
