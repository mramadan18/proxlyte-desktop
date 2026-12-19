import { memo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useTunnelStore } from "../../store/tunnelStore";
import type { TunnelLog } from "../../store/logsStore";
import { cn } from "../ui";

interface LogLineProps {
  log: TunnelLog;
}

function levelColor(type: string): string {
  switch (type) {
    case "SUCCESS":
      return "text-(--success-text)";
    case "WARN":
      return "text-(--warning-text)";
    case "ERROR":
      return "text-(--danger-text)";
    case "DEBUG":
      return "text-(--accent-text)";
    default:
      return "text-(--info-text)";
  }
}

export const LogLine = memo(function LogLine({ log }: LogLineProps) {
  const [expanded, setExpanded] = useState(false);
  const tunnelLabel = useTunnelStore((state) => {
    if (!log.tunnelId) return undefined;
    const t = state.tunnels.find((entry) => entry.id === log.tunnelId);
    if (!t) return undefined;
    return t.label ? t.label : `:${t.port}`;
  });
  const hasDetails = Boolean(log.details);

  return (
    <div
      className={cn(
        "rounded-md transition-colors duration-100",
        hasDetails && "cursor-pointer",
        "hover:bg-(--surface-hover)",
      )}
    >
      <div
        onClick={() => hasDetails && setExpanded((prev) => !prev)}
        className="flex flex-wrap sm:flex-nowrap items-start gap-x-2.5 gap-y-1 px-2.5 py-1.5 font-mono text-[12px] leading-5"
      >
        <span className="shrink-0 text-(--text-muted) tabular-nums select-none w-15">
          {log.time}
        </span>

        <span
          className={cn(
            "shrink-0 w-15 text-[11px] font-medium select-none",
            levelColor(log.type),
          )}
        >
          {log.type}
        </span>

        {tunnelLabel && (
          <span
            title={tunnelLabel}
            className="shrink-0 max-w-25 truncate rounded-sm border border-(--border) bg-(--surface-card) px-1.5 text-[11px] text-(--text-secondary)"
          >
            {tunnelLabel}
          </span>
        )}

        <span
          className={cn(
            "flex-1 min-w-0 whitespace-pre-wrap wrap-break-word select-text",
            log.type === "ERROR"
              ? "text-(--danger-text)"
              : log.type === "WARN"
                ? "text-(--warning-text)"
                : log.type === "SUCCESS"
                  ? "text-(--success-text)"
                  : "text-(--text-primary)",
          )}
        >
          {log.message}
        </span>

        {hasDetails && (
          <span className="shrink-0 text-(--text-muted) mt-0.5">
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
          </span>
        )}
      </div>

      {expanded && log.details && (
        <div className="ms-2.5 sm:ms-[130px] me-2.5 mb-2.5 mt-1 rounded-lg border border-(--border) bg-(--surface-card) p-3 text-[12px] font-mono flex flex-col gap-3">
          <div className="flex items-center gap-2 border-b border-(--border) pb-2">
            <span className="font-medium text-(--text-primary)">
              {log.details.method} {log.details.path}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <p className="text-[11px] font-sans font-medium text-(--text-muted) mb-1">
                Headers
              </p>
              <div className="rounded-md bg-(--surface-sunken) border border-(--border) p-2 space-y-1 text-[11px]">
                {Object.entries(log.details.headers).map(([key, val]) => (
                  <div key={key} className="break-all">
                    <span className="text-(--accent-text)">{key}:</span>{" "}
                    <span className="text-(--text-primary)">{val}</span>
                  </div>
                ))}
              </div>
            </div>
            {log.details.body && (
              <div>
                <p className="text-[11px] font-sans font-medium text-(--text-muted) mb-1">
                  Body
                </p>
                <pre className="rounded-md bg-(--surface-sunken) border border-(--border) p-2 text-[11px] text-(--text-primary) whitespace-pre-wrap wrap-break-word">
                  {log.details.body}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
