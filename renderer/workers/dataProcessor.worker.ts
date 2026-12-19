import {
  buildTrafficHaystack,
  filterTrafficIndex,
  formatBodyPayloadSync,
  formatLogsExportSync,
  processLogsBatchSync,
  type ProcessedTunnelLog,
  type RawTrafficEntry,
  type RawTunnelLogEntry,
  type TrafficSearchItem,
} from "./dataProcessorCore";

const MAX_TRAFFIC_ITEMS = 200;

export type DataWorkerRequest =
  | {
      type: "process-logs-batch";
      id: number;
      entries: RawTunnelLogEntry[];
    }
  | {
      type: "traffic-add";
      entries: RawTrafficEntry[];
    }
  | { type: "traffic-clear" }
  | {
      type: "filter-traffic";
      id: number;
      query: string;
    }
  | {
      type: "format-payload";
      id: number;
      raw: string;
    }
  | {
      type: "export-logs";
      id: number;
      logs: Array<{ time: string; type: string; message: string }>;
    };

export type DataWorkerResponse =
  | { type: "rpc"; id: number; ok: true; result: unknown }
  | { type: "rpc"; id: number; ok: false; error: string };

interface MinimalWorkerScope {
  onmessage: ((event: MessageEvent<DataWorkerRequest>) => void) | null;
  postMessage: (message: DataWorkerResponse) => void;
}

const workerScope = globalThis as unknown as MinimalWorkerScope;
let indexedTraffic: TrafficSearchItem[] = [];

function handleRequest(msg: DataWorkerRequest): unknown {
  switch (msg.type) {
    case "process-logs-batch":
      return processLogsBatchSync(msg.entries) satisfies ProcessedTunnelLog[];
    case "traffic-add": {
      const additions: TrafficSearchItem[] = [];
      for (let i = msg.entries.length - 1; i >= 0; i--) {
        const entry = msg.entries[i];
        additions.push({ id: entry.id, haystack: buildTrafficHaystack(entry) });
      }
      indexedTraffic = [...additions, ...indexedTraffic].slice(0, MAX_TRAFFIC_ITEMS);
      return null;
    }
    case "traffic-clear":
      indexedTraffic = [];
      return null;
    case "filter-traffic":
      return filterTrafficIndex(indexedTraffic, msg.query);
    case "format-payload":
      return formatBodyPayloadSync(msg.raw);
    case "export-logs":
      return formatLogsExportSync(msg.logs);
  }
}

workerScope.onmessage = (event: MessageEvent<DataWorkerRequest>) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "traffic-add" || msg.type === "traffic-clear") {
    handleRequest(msg);
    return;
  }

  try {
    const result = handleRequest(msg);
    workerScope.postMessage({ type: "rpc", id: msg.id, ok: true, result });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    workerScope.postMessage({ type: "rpc", id: msg.id, ok: false, error: reason });
  }
};
