import Head from "next/head";
import { useRouter } from "next/router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, Search, Terminal } from "lucide-react";
import { LogLine } from "../components/Logs/LogLine";
import { TerminalHeader, type LogLevelFilter } from "../components/Logs/TerminalHeader";
import { useLogsStore } from "../store/logsStore";
import { Button, EmptyState } from "../components/ui";

const BOTTOM_THRESHOLD_PX = 40;

export default function LogsPage() {
  const router = useRouter();
  const logs = useLogsStore((s) => s.logs);
  const clearLogs = useLogsStore((s) => s.clearLogs);

  const [searchQuery, setSearchQuery] = useState("");
  const [tunnelFilter, setTunnelFilter] = useState("ALL");
  const [levelFilter, setLevelFilter] = useState<LogLevelFilter>("ALL");
  const [autoScroll, setAutoScroll] = useState(true);
  const [isAtBottom, setIsAtBottom] = useState(true);

  const scrollRef = useRef<HTMLDivElement>(null);

  // Sync tunnel filter when navigated with ?tunnel=<id>
  useEffect(() => {
    const queryTunnel = router.query.tunnel;
    if (typeof queryTunnel === "string" && queryTunnel) {
      setTunnelFilter(queryTunnel);
    }
  }, [router.query.tunnel]);

  const levelCounts = useMemo(() => {
    const counts: Record<LogLevelFilter, number> = {
      ALL: 0,
      INFO: 0,
      SUCCESS: 0,
      WARN: 0,
      ERROR: 0,
    };
    const q = searchQuery.trim().toLowerCase();
    for (const log of logs) {
      if (tunnelFilter !== "ALL" && log.tunnelId !== tunnelFilter) continue;
      if (q && !log.message.toLowerCase().includes(q) && !log.type.toLowerCase().includes(q)) {
        continue;
      }
      counts.ALL += 1;
      if (log.type === "INFO" || log.type === "SUCCESS" || log.type === "WARN" || log.type === "ERROR") {
        counts[log.type] += 1;
      }
    }
    return counts;
  }, [logs, tunnelFilter, searchQuery]);

  const visibleLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (tunnelFilter !== "ALL" && log.tunnelId !== tunnelFilter) return false;
      if (levelFilter !== "ALL" && log.type !== levelFilter) return false;
      if (q && !log.message.toLowerCase().includes(q) && !log.type.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [logs, tunnelFilter, levelFilter, searchQuery]);

  // Auto-scroll only when enabled and pinned near bottom
  useEffect(() => {
    if (!autoScroll || !isAtBottom) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [visibleLogs.length, autoScroll, isAtBottom]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance <= BOTTOM_THRESHOLD_PX;
    setIsAtBottom(nearBottom);
    if (!nearBottom && autoScroll) {
      setAutoScroll(false);
    }
  };

  const jumpToLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setIsAtBottom(true);
    setAutoScroll(true);
  };

  const hasFilters = searchQuery.trim() !== "" || tunnelFilter !== "ALL" || levelFilter !== "ALL";
  const resetFilters = () => {
    setSearchQuery("");
    setTunnelFilter("ALL");
    setLevelFilter("ALL");
  };

  return (
    <div className="flex flex-1 flex-col gap-3.5 min-h-0 h-full">
      <Head>
        <title>Console - Proxlyte</title>
      </Head>

      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-(--text-primary) leading-tight">
            Console
          </h1>
          <p className="text-[13px] text-(--text-secondary) mt-0.5">
            Live process stdout and stderr emitted by active tunnels.
          </p>
        </div>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            Reset filters
          </Button>
        )}
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col rounded-xl border border-(--border) bg-(--surface-sunken) overflow-hidden">
        <TerminalHeader
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          tunnelFilter={tunnelFilter}
          onTunnelFilterChange={setTunnelFilter}
          levelFilter={levelFilter}
          onLevelFilterChange={setLevelFilter}
          levelCounts={levelCounts}
          autoScroll={autoScroll}
          onToggleAutoScroll={() => {
            const next = !autoScroll;
            setAutoScroll(next);
            if (next) jumpToLatest();
          }}
          visibleLogs={visibleLogs}
          totalCount={logs.length}
          onClear={clearLogs}
        />

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          role="log"
          aria-live="off"
          aria-label="Tunnel process output"
          className="flex-1 overflow-y-auto p-2 proxlyte-scroll flex flex-col gap-0.5"
        >
          {logs.length === 0 ? (
            <EmptyState
              icon={Terminal}
              title="No process logs recorded"
              description="Start a tunnel to stream live cloudflared connection events and diagnostics."
              className="my-auto"
            />
          ) : visibleLogs.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No logs match your filter"
              description="Reset your search, tunnel, or level filters to view recorded output."
              action={
                <Button variant="secondary" size="sm" onClick={resetFilters}>
                  Reset filters
                </Button>
              }
              className="my-auto"
            />
          ) : (
            visibleLogs.map((log) => <LogLine key={log.id} log={log} />)
          )}
        </div>

        {!isAtBottom && visibleLogs.length > 0 && (
          <div className="absolute bottom-3 inset-e-4 z-10">
            <Button
              variant="primary"
              size="sm"
              onClick={jumpToLatest}
              className="shadow-(--shadow-popover)"
            >
              <ArrowDown className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Jump to latest</span>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
