import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Check,
  Info,
  Play,
  RefreshCw,
  Search,
  Terminal,
  Trash2,
} from "lucide-react";
import { useTrafficStore, type TrafficRequestLog } from "../store/trafficStore";
import { useTunnelStore } from "../store/tunnelStore";
import { useSettingsStore } from "../store/settingsStore";
import { dataProcessor } from "../lib/workerClient";
import { formatClockTime } from "../workers/dataProcessorCore";
import {
  Badge,
  Button,
  CopyButton,
  EmptyState,
  Input,
  Select,
  cn,
  type BadgeTone,
} from "../components/ui";

const METHOD_FILTERS = ["ALL", "GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const STATUS_FILTERS = ["ALL", "2xx", "3xx", "4xx", "5xx"] as const;

function methodTone(method: string): BadgeTone {
  switch (method.toUpperCase()) {
    case "GET":
      return "success";
    case "POST":
      return "info";
    case "PUT":
    case "PATCH":
      return "warning";
    case "DELETE":
      return "danger";
    default:
      return "neutral";
  }
}

function statusTone(status?: number): BadgeTone {
  if (!status) return "neutral";
  if (status >= 200 && status < 300) return "success";
  if (status >= 300 && status < 400) return "warning";
  return "danger";
}

function formatHeadersText(headers?: Record<string, string | string[] | undefined>): string {
  if (!headers) return "";
  return Object.entries(headers)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
    .join("\n");
}

function escapeShellArg(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

function buildCurlCommand(req: TrafficRequestLog, port?: string): string {
  const targetPort = port || "3000";
  const parts = [`curl -X ${req.method.toUpperCase()} ${escapeShellArg(`http://127.0.0.1:${targetPort}${req.path}`)}`];
  for (const [k, v] of Object.entries(req.reqHeaders || {})) {
    if (v === undefined) continue;
    const headerVal = Array.isArray(v) ? v.join(", ") : String(v);
    if (k.toLowerCase() === "content-length") continue;
    parts.push(`-H ${escapeShellArg(`${k}: ${headerVal}`)}`);
  }
  if (req.reqBody && !["GET", "HEAD"].includes(req.method.toUpperCase())) {
    parts.push(`--data-raw ${escapeShellArg(req.reqBody)}`);
  }
  return parts.join(" \\\n  ");
}

interface RequestRowProps {
  req: TrafficRequestLog;
  isActive: boolean;
  onSelect: (id: string) => void;
}

const RequestRow = memo(function RequestRow({ req, isActive, onSelect }: RequestRowProps) {
  const timeStr = formatClockTime(req.timestamp);

  return (
    <button
      type="button"
      data-req-id={req.id}
      aria-selected={isActive}
      role="option"
      onClick={() => onSelect(req.id)}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-start cursor-pointer",
        "transition-colors duration-100 outline-none",
        isActive
          ? "bg-(--accent-subtle) border-(--accent-border) text-(--text-primary)"
          : "bg-transparent border-transparent hover:bg-(--surface-hover) text-(--text-secondary)",
      )}
    >
      <Badge
        tone={methodTone(req.method)}
        mono
        className="w-14 justify-center px-1.5 py-0.5 text-[11px] shrink-0"
      >
        {req.method.toUpperCase()}
      </Badge>

      <Badge
        tone={statusTone(req.statusCode)}
        mono
        className="w-11 justify-center px-1 py-0.5 text-[11px] shrink-0"
      >
        {req.statusCode ?? "---"}
      </Badge>

      <span
        title={req.path}
        className={cn(
          "flex-1 min-w-0 truncate font-mono text-[12px]",
          isActive ? "text-(--text-primary) font-medium" : "text-(--text-primary)/90",
        )}
      >
        {req.path}
      </span>

      <div className="flex flex-col items-end shrink-0 font-mono text-[11px] tabular-nums leading-4">
        <span className="text-(--text-muted)">{timeStr}</span>
        {req.latency !== undefined && (
          <span
            className={
              req.latency >= 500 ? "text-(--warning-text)" : "text-(--text-secondary)"
            }
          >
            {req.latency} ms
          </span>
        )}
      </div>
    </button>
  );
});

export default function InspectorPage() {
  const router = useRouter();
  const requests = useTrafficStore((s) => s.requests);
  const clearRequests = useTrafficStore((s) => s.clearRequests);
  const activeRequestId = useTrafficStore((s) => s.activeRequestId);
  const setActiveRequestId = useTrafficStore((s) => s.setActiveRequestId);
  const tunnels = useTunnelStore((s) => s.tunnels);
  const captureTrafficBodies = useSettingsStore((s) => s.settings.captureTrafficBodies);

  const [searchQuery, setSearchQuery] = useState("");
  const deferredQuery = useDeferredValue(searchQuery);
  const [matchedIds, setMatchedIds] = useState<Set<string> | null>(null);
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [tunnelFilter, setTunnelFilter] = useState<string>("ALL");

  const [activeTab, setActiveTab] = useState<"headers" | "body" | "response">("headers");
  const [viewMode, setViewMode] = useState<"formatted" | "raw">("formatted");
  const [formattedPayload, setFormattedPayload] = useState<{ text: string; isJson: boolean }>({
    text: "",
    isJson: false,
  });

  const [replaying, setReplaying] = useState(false);
  const [replayed, setReplayed] = useState<{ id: string; status?: number; error?: boolean }>();

  const listRef = useRef<HTMLDivElement>(null);

  // Sync tunnel filter if navigated with ?tunnel=<id>
  useEffect(() => {
    const queryTunnel = router.query.tunnel;
    if (typeof queryTunnel === "string" && queryTunnel) {
      setTunnelFilter(queryTunnel);
    }
  }, [router.query.tunnel]);

  // Web Worker search filtering
  useEffect(() => {
    const trimmed = deferredQuery.trim();
    if (!trimmed) {
      setMatchedIds(null);
      return;
    }
    let cancelled = false;
    void dataProcessor.filterTraffic(trimmed, requests).then((ids) => {
      if (!cancelled) {
        setMatchedIds(new Set(ids));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [deferredQuery, requests]);

  const filteredRequests = useMemo(() => {
    return requests.filter((req) => {
      if (matchedIds && !matchedIds.has(req.id)) return false;
      if (methodFilter !== "ALL" && req.method.toUpperCase() !== methodFilter) return false;
      if (tunnelFilter !== "ALL" && req.tunnelId !== tunnelFilter) return false;
      if (statusFilter !== "ALL") {
        if (!req.statusCode) return false;
        const bucket = `${Math.floor(req.statusCode / 100)}xx`;
        if (bucket !== statusFilter) return false;
      }
      return true;
    });
  }, [requests, matchedIds, methodFilter, statusFilter, tunnelFilter]);

  const activeRequest = useMemo(
    () => requests.find((r) => r.id === activeRequestId),
    [requests, activeRequestId],
  );

  const activeTunnel = useMemo(
    () => (activeRequest ? tunnels.find((t) => t.id === activeRequest.tunnelId) : undefined),
    [activeRequest, tunnels],
  );

  const activeRawBody =
    activeTab === "body"
      ? activeRequest?.reqBody
      : activeTab === "response"
        ? activeRequest?.resBody
        : undefined;

  useEffect(() => {
    if (!activeRawBody) {
      setFormattedPayload({ text: "", isJson: false });
      return;
    }
    setFormattedPayload({ text: activeRawBody, isJson: false });
    let cancelled = false;
    void dataProcessor.formatPayload(activeRawBody).then(({ formatted, isJson }) => {
      if (!cancelled) setFormattedPayload({ text: formatted, isJson });
    });
    return () => {
      cancelled = true;
    };
  }, [activeRawBody]);

  // Preserve activeTab when clicking between requests
  const handleSelectRequest = useCallback(
    (id: string) => {
      setActiveRequestId(id);
    },
    [setActiveRequestId],
  );

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (filteredRequests.length === 0) return;
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const currentIdx = filteredRequests.findIndex((r) => r.id === activeRequestId);
    const nextIdx =
      e.key === "ArrowDown"
        ? currentIdx < filteredRequests.length - 1
          ? currentIdx + 1
          : 0
        : currentIdx > 0
          ? currentIdx - 1
          : filteredRequests.length - 1;
    const nextReq = filteredRequests[nextIdx];
    if (!nextReq) return;
    setActiveRequestId(nextReq.id);
    const el = listRef.current?.querySelector(`[data-req-id="${CSS.escape(nextReq.id)}"]`);
    el?.scrollIntoView({ block: "nearest" });
  };

  const hasFilters =
    searchQuery.trim() !== "" ||
    methodFilter !== "ALL" ||
    statusFilter !== "ALL" ||
    tunnelFilter !== "ALL";

  const resetFilters = () => {
    setSearchQuery("");
    setMethodFilter("ALL");
    setStatusFilter("ALL");
    setTunnelFilter("ALL");
  };

  const replayDisabledReason = useMemo(() => {
    if (!activeRequest) return null;
    if (activeTunnel?.status !== "running") {
      return "Replay is unavailable because this tunnel is not currently running.";
    }
    if (!activeRequest.replayable) {
      return "Replay is disabled when a query string was stripped or the request body was not completely captured.";
    }
    return null;
  }, [activeRequest, activeTunnel]);

  const handleReplay = async (req: TrafficRequestLog) => {
    if (replaying || replayDisabledReason || !window.api) return;
    setReplaying(true);
    setReplayed(undefined);
    try {
      const status = await window.api.replayRequest(req.id);
      setReplayed({ id: req.id, status });
    } catch {
      setReplayed({ id: req.id, error: true });
    } finally {
      setReplaying(false);
    }
  };

  const replayResult = activeRequest && replayed?.id === activeRequest.id ? replayed : undefined;
  const displayedBody =
    viewMode === "formatted" ? formattedPayload.text || activeRawBody || "" : activeRawBody || "";

  const renderHeadersTable = (headers?: Record<string, string | string[] | undefined>) => {
    const entries = headers
      ? Object.entries(headers).filter(([, value]) => value !== undefined)
      : [];
    if (entries.length === 0) {
      return (
        <p className="text-[12px] text-(--text-muted) px-3.5 py-3">
          No allowlisted headers recorded.
        </p>
      );
    }
    return (
      <div className="divide-y divide-(--border)">
        {entries.map(([key, val]) => (
          <div
            key={key}
            className="grid grid-cols-[minmax(120px,160px)_minmax(0,1fr)] gap-3 px-3.5 py-2 font-mono text-[12px] leading-5"
          >
            <span className="text-(--accent-text) wrap-break-word select-all">{key}</span>
            <span className="text-(--text-primary) break-all select-all">
              {Array.isArray(val) ? val.join(", ") : String(val)}
            </span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-1 flex-col gap-3.5 min-h-0 h-full">
      <Head>
        <title>Traffic Inspector - Proxlyte</title>
      </Head>

      {/* Header + filter bar */}
      <div className="flex flex-col gap-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-(--text-primary) leading-tight">
              Traffic Inspector
            </h1>
            <span className="font-mono text-[12px] tabular-nums text-(--text-muted)">
              {filteredRequests.length}
              {hasFilters ? ` / ${requests.length}` : ""} requests
            </span>
          </div>

          <div className="flex items-center gap-2">
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                Reset filters
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={requests.length === 0}
              onClick={clearRequests}
              aria-label="Clear captured requests"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.6} />
              <span>Clear</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-50 max-w-85">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute inset-s-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-(--text-muted)"
              strokeWidth={1.6}
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search method, path, status"
              aria-label="Search traffic requests"
              className="h-8 ps-8 text-[12px]"
            />
          </div>

          <Select
            ariaLabel="Filter by HTTP method"
            mono
            size="sm"
            fullWidth={false}
            value={methodFilter}
            onValueChange={setMethodFilter}
            options={METHOD_FILTERS.map((m) => ({
              value: m,
              label: m === "ALL" ? "All methods" : m,
            }))}
            className="min-w-34.5"
          />

          <Select
            ariaLabel="Filter by status code range"
            mono
            size="sm"
            fullWidth={false}
            value={statusFilter}
            onValueChange={setStatusFilter}
            options={STATUS_FILTERS.map((s) => ({
              value: s,
              label: s === "ALL" ? "All statuses" : s,
            }))}
            className="min-w-36.5"
          />

          {(tunnels.length > 1 || tunnelFilter !== "ALL") && (
            <Select
              ariaLabel="Filter by tunnel"
              size="sm"
              fullWidth={false}
              value={tunnelFilter}
              onValueChange={setTunnelFilter}
              options={[
                { value: "ALL", label: "All tunnels" },
                ...tunnels.map((t) => ({
                  value: t.id,
                  label: t.label ? `${t.label} (:${t.port})` : `localhost:${t.port}`,
                })),
              ]}
              className="min-w-35 max-w-50"
            />
          )}
        </div>
      </div>

      {/* Master-Detail Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 overflow-hidden">
        {/* Request list pane */}
        <section
          aria-label="Captured requests"
          className="flex flex-col rounded-xl border border-(--border) bg-(--surface-card) overflow-hidden min-h-0 h-[42%] lg:h-auto lg:w-85 xl:w-95 shrink-0"
        >
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-(--border) bg-(--surface-sunken)/60 shrink-0">
            <span className="text-[11px] font-medium text-(--text-secondary)">
              Requests
            </span>
            <span className="font-mono text-[11px] text-(--text-muted)">
              ↑/↓ navigate
            </span>
          </div>

          <div
            ref={listRef}
            role="listbox"
            tabIndex={filteredRequests.length > 0 ? 0 : -1}
            aria-label="Request list"
            onKeyDown={handleListKeyDown}
            className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-0.5 proxlyte-scroll outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--accent)/35"
          >
            {requests.length === 0 ? (
              <EmptyState
                compact
                icon={Activity}
                title="No traffic captured yet"
                description="Send an HTTP request to an active tunnel URL to inspect headers, latency, and payloads."
                className="my-auto"
              />
            ) : filteredRequests.length === 0 ? (
              <EmptyState
                compact
                icon={Search}
                title="No matching requests"
                description="Adjust or reset your active filters to see captured requests."
                action={
                  <Button variant="secondary" size="sm" onClick={resetFilters}>
                    Reset filters
                  </Button>
                }
                className="my-auto"
              />
            ) : (
              filteredRequests.map((req) => (
                <RequestRow
                  key={req.id}
                  req={req}
                  isActive={req.id === activeRequestId}
                  onSelect={handleSelectRequest}
                />
              ))
            )}
          </div>
        </section>

        {/* Detail pane */}
        <section
          aria-label="Request details"
          className="flex-1 flex flex-col rounded-xl border border-(--border) bg-(--surface-card) overflow-hidden min-h-0 min-w-0"
        >
          {activeRequest ? (
            <>
              {/* Detail header */}
              <div className="flex flex-col gap-2 px-4 py-3 border-b border-(--border) shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Badge tone={methodTone(activeRequest.method)} mono className="shrink-0">
                      {activeRequest.method.toUpperCase()}
                    </Badge>
                    <span
                      title={activeRequest.path}
                      className="font-mono text-[13px] font-medium text-(--text-primary) truncate select-all"
                    >
                      {activeRequest.path}
                    </span>
                    {activeRequest.statusCode !== undefined && (
                      <Badge tone={statusTone(activeRequest.statusCode)} mono className="shrink-0">
                        {activeRequest.statusCode}
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <CopyButton
                      getText={() => buildCurlCommand(activeRequest, activeTunnel?.port)}
                      label="Copy cURL"
                      copiedLabel="Copied"
                      ariaLabel="Copy request as cURL"
                      toastTitle="cURL command copied (allowlisted headers only)"
                      className="h-8 px-2.5 text-xs"
                    />
                    <Button
                      variant="accent"
                      size="sm"
                      disabled={replaying || Boolean(replayDisabledReason)}
                      onClick={() => void handleReplay(activeRequest)}
                      title={replayDisabledReason ?? "Replay this request against the local port"}
                      className="h-8"
                    >
                      {replaying ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                      ) : replayResult?.status !== undefined && replayResult.status < 400 ? (
                        <Check className="w-3.5 h-3.5" strokeWidth={2} />
                      ) : (
                        <Play className="w-3 h-3 fill-current" strokeWidth={1.75} />
                      )}
                      <span>{replaying ? "Replaying..." : "Replay"}</span>
                    </Button>
                  </div>
                </div>

                {/* Meta row + inline replay outcome / disabled reason */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-(--text-muted)">
                  <span>
                    {activeTunnel
                      ? activeTunnel.label
                        ? `${activeTunnel.label} (:${activeTunnel.port})`
                        : `localhost:${activeTunnel.port}`
                      : "Tunnel removed"}
                  </span>
                  <span>{new Date(activeRequest.timestamp).toLocaleString()}</span>
                  {activeRequest.latency !== undefined && <span>{activeRequest.latency} ms</span>}
                  {replayResult?.error && (
                    <span className="inline-flex items-center gap-1 text-(--danger-text)">
                      <AlertCircle className="w-3 h-3" />
                      Replay failed
                    </span>
                  )}
                  {replayResult?.status !== undefined && (
                    <Badge tone={statusTone(replayResult.status)} mono>
                      Replayed: HTTP {replayResult.status}
                    </Badge>
                  )}
                </div>

                {replayDisabledReason && (
                  <p className="flex items-start gap-1.5 text-[12px] text-(--text-muted)">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.6} />
                    <span>{replayDisabledReason}</span>
                  </p>
                )}
              </div>

              {/* Tabs */}
              <div
                role="tablist"
                aria-label="Request detail views"
                className="flex items-center gap-1 border-b border-(--border) px-4 shrink-0"
              >
                {(
                  [
                    { id: "headers", label: "Headers" },
                    { id: "body", label: "Request body" },
                    { id: "response", label: "Response body" },
                  ] as const
                ).map((tab) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveTab(tab.id)}
                      className={cn(
                        "relative px-3 py-2.5 text-[12px] font-medium whitespace-nowrap cursor-pointer outline-none transition-colors duration-100",
                        selected
                          ? "text-(--text-primary)"
                          : "text-(--text-muted) hover:text-(--text-secondary)",
                      )}
                    >
                      {tab.label}
                      {selected && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 border-b-2 border-(--accent)"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Tab Panel Content */}
              <div className="flex-1 overflow-y-auto p-4 proxlyte-scroll min-h-0 flex flex-col gap-4">
                {activeTab === "headers" && (
                  <>
                    <p className="text-[12px] text-(--text-muted) leading-5">
                      For privacy, Proxlyte only logs allowlisted headers (<code className="font-mono text-[11px]">accept</code>, <code className="font-mono text-[11px]">accept-language</code>, <code className="font-mono text-[11px]">content-encoding</code>, <code className="font-mono text-[11px]">content-length</code>, <code className="font-mono text-[11px]">content-type</code>, <code className="font-mono text-[11px]">cache-control</code>, <code className="font-mono text-[11px]">date</code>, <code className="font-mono text-[11px]">server</code>) and strips query strings.
                    </p>

                    <div className="rounded-lg border border-(--border) bg-(--surface-sunken) overflow-hidden">
                      <div className="flex items-center justify-between px-3.5 py-2 border-b border-(--border)">
                        <span className="text-[12px] font-medium text-(--text-secondary)">
                          Request headers
                        </span>
                        <CopyButton
                          getText={() => formatHeadersText(activeRequest.reqHeaders)}
                          label="Copy"
                          variant="ghost"
                          className="h-6 px-2 text-[11px]"
                        />
                      </div>
                      {renderHeadersTable(activeRequest.reqHeaders)}
                    </div>

                    {activeRequest.resHeaders && (
                      <div className="rounded-lg border border-(--border) bg-(--surface-sunken) overflow-hidden">
                        <div className="flex items-center justify-between px-3.5 py-2 border-b border-(--border)">
                          <span className="text-[12px] font-medium text-(--text-secondary)">
                            Response headers
                          </span>
                          <CopyButton
                            getText={() => formatHeadersText(activeRequest.resHeaders)}
                            label="Copy"
                            variant="ghost"
                            className="h-6 px-2 text-[11px]"
                          />
                        </div>
                        {renderHeadersTable(activeRequest.resHeaders)}
                      </div>
                    )}
                  </>
                )}

                {(activeTab === "body" || activeTab === "response") && (
                  <div className="flex-1 flex flex-col gap-2.5 min-h-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <span className="text-[12px] font-medium text-(--text-secondary)">
                        {activeTab === "body" ? "Request payload" : "Response payload"}
                      </span>

                      {activeRawBody && (
                        <div className="flex items-center gap-1.5">
                          {formattedPayload.isJson && (
                            <div className="inline-flex items-center rounded-md border border-(--border) bg-(--surface-sunken) p-0.5">
                              {(["formatted", "raw"] as const).map((mode) => (
                                <button
                                  key={mode}
                                  type="button"
                                  onClick={() => setViewMode(mode)}
                                  className={cn(
                                    "rounded-sm px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors",
                                    viewMode === mode
                                      ? "bg-(--surface-card) text-(--text-primary)"
                                      : "text-(--text-muted) hover:text-(--text-secondary)",
                                  )}
                                >
                                  {mode === "formatted" ? "Formatted" : "Raw"}
                                </button>
                              ))}
                            </div>
                          )}
                          <CopyButton
                            getText={() => displayedBody}
                            label="Copy body"
                            ariaLabel="Copy payload body"
                            className="h-7 px-2.5 text-xs"
                          />
                        </div>
                      )}
                    </div>

                    {activeRawBody ? (
                      <pre className="flex-1 min-h-30 overflow-auto rounded-lg border border-(--border) bg-(--surface-sunken) p-3.5 font-mono text-[12px] leading-5 text-(--text-primary) whitespace-pre-wrap wrap-break-word select-all proxlyte-scroll">
                        {displayedBody}
                      </pre>
                    ) : !captureTrafficBodies ? (
                      <div className="rounded-lg border border-dashed border-(--border-strong) bg-(--surface-sunken)/50 p-6 flex flex-col items-center text-center gap-2">
                        <p className="text-[13px] font-medium text-(--text-primary)">
                          HTTP body capture is disabled
                        </p>
                        <p className="text-[12px] text-(--text-muted) max-w-sm leading-5">
                          Small text payloads (up to 5,000 bytes) are hidden by default to avoid storing sensitive data.
                        </p>
                        <Link
                          href="/settings"
                          className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-(--accent-text) hover:underline"
                        >
                          <span>Enable in Preferences</span>
                          <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </Link>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-(--border-strong) bg-(--surface-sunken)/50 p-6 text-center text-[12px] text-(--text-muted)">
                        {activeTab === "body"
                          ? "No text request body was sent with this call."
                          : "No text response body was captured for this call."}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <EmptyState
              compact
              icon={Terminal}
              title="Select a request"
              description="Choose any request from the list to inspect headers, JSON payloads, latency, or replay it locally."
              className="my-auto"
            />
          )}
        </section>
      </div>
    </div>
  );
}
