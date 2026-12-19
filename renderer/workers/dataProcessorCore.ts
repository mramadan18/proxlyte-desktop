export interface RawTrafficEntry {
  id: string;
  tunnelId: string;
  timestamp: number;
  method: string;
  path: string;
  reqHeaders: Record<string, string | string[] | undefined>;
  reqBody: string;
  statusCode?: number;
  resHeaders?: Record<string, string | string[] | undefined>;
  resBody?: string;
  latency?: number;
  replayable: boolean;
}

export interface RawTunnelLogEntry {
  tunnelId: string;
  log: string;
  timestamp: number;
}

export interface ProcessedTunnelLog {
  time: string;
  type: string;
  message: string;
  tunnelId?: string;
}

export interface TrafficSearchItem {
  id: string;
  haystack: string;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

export function formatClockTime(timestamp: number): string {
  const d = new Date(timestamp);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function classifyLogType(line: string): "INFO" | "WARN" | "ERROR" | "SUCCESS" {
  const lower = line.toLowerCase();
  if (
    lower.includes(" err ") ||
    lower.startsWith("err ") ||
    lower.includes("error=") ||
    lower.includes("failed to") ||
    lower.includes("unable to")
  ) {
    return "ERROR";
  }
  if (
    lower.includes(" wrn ") ||
    lower.startsWith("wrn ") ||
    lower.includes("reconnecting") ||
    lower.includes("disconnected")
  ) {
    return "WARN";
  }
  if (
    lower.includes("registered tunnel connection") ||
    lower.includes("trycloudflare.com")
  ) {
    return "SUCCESS";
  }
  return "INFO";
}

export function processLogsBatchSync(
  entries: RawTunnelLogEntry[],
): ProcessedTunnelLog[] {
  return entries.map((entry) => ({
    time: formatClockTime(entry.timestamp),
    type: classifyLogType(entry.log),
    message: entry.log,
    tunnelId: entry.tunnelId,
  }));
}

export function buildTrafficHaystack(entry: RawTrafficEntry): string {
  const parts = [
    entry.method,
    entry.path,
    entry.statusCode !== undefined ? String(entry.statusCode) : "",
    entry.reqBody || "",
    entry.resBody || "",
  ];
  return parts.join("\n").toLowerCase();
}

export function filterTrafficIndex(
  items: TrafficSearchItem[],
  query: string,
): string[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return items.map((item) => item.id);
  const matched: string[] = [];
  for (const item of items) {
    if (item.haystack.includes(normalized)) {
      matched.push(item.id);
    }
  }
  return matched;
}

export function formatBodyPayloadSync(raw: string): {
  formatted: string;
  isJson: boolean;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { formatted: raw, isJson: false };
  const first = trimmed[0];
  if (first !== "{" && first !== "[") {
    return { formatted: raw, isJson: false };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return { formatted: JSON.stringify(parsed, null, 2), isJson: true };
  } catch {
    return { formatted: raw, isJson: false };
  }
}

export function formatLogsExportSync(
  logs: Array<{ time: string; type: string; message: string }>,
): string {
  return logs.map((l) => `[${l.time}] ${l.type}: ${l.message}`).join("\n");
}
