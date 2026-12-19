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
} from "../workers/dataProcessorCore";
import type {
  DataWorkerRequest,
  DataWorkerResponse,
} from "../workers/dataProcessor.worker";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type DataWorkerRpcPayload = DistributiveOmit<
  Exclude<DataWorkerRequest, { type: "traffic-add" | "traffic-clear" }>,
  "id"
>;

class DataProcessorClient {
  private worker: Worker | null = null;
  private workerUnavailable = false;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  private fallbackTrafficIndex: TrafficSearchItem[] = [];

  private getWorker(): Worker | null {
    if (this.workerUnavailable) return null;
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      return null;
    }
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(
        new URL("../workers/dataProcessor.worker.ts", import.meta.url),
      );
      worker.onmessage = (event: MessageEvent<DataWorkerResponse>) => {
        const msg = event.data;
        if (!msg || msg.type !== "rpc") return;
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.ok) entry.resolve(msg.result);
        else entry.reject(new Error(msg.error));
      };
      worker.onerror = () => {
        this.workerUnavailable = true;
        this.worker = null;
        for (const [id, entry] of this.pending) {
          this.pending.delete(id);
          entry.reject(new Error("Renderer data worker failed."));
        }
      };
      this.worker = worker;
      return worker;
    } catch {
      this.workerUnavailable = true;
      return null;
    }
  }

  private callWorker<T>(
    payload: DataWorkerRpcPayload,
    fallback: () => T,
  ): Promise<T> {
    const worker = this.getWorker();
    if (!worker) {
      return Promise.resolve(fallback());
    }
    const id = this.nextId++;
    return new Promise<T>((resolve) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject: () => resolve(fallback()),
      });
      worker.postMessage({ ...payload, id } as DataWorkerRequest);
    });
  }

  public processLogsBatch(
    entries: RawTunnelLogEntry[],
  ): Promise<ProcessedTunnelLog[]> {
    if (entries.length === 0) return Promise.resolve([]);
    return this.callWorker(
      { type: "process-logs-batch", entries },
      () => processLogsBatchSync(entries),
    );
  }

  public syncTrafficAdd(entries: RawTrafficEntry[]): void {
    if (entries.length === 0) return;
    const worker = this.getWorker();
    if (worker) {
      worker.postMessage({
        type: "traffic-add",
        entries,
      } satisfies DataWorkerRequest);
      return;
    }
    const additions: TrafficSearchItem[] = [];
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i];
      additions.push({ id: entry.id, haystack: buildTrafficHaystack(entry) });
    }
    this.fallbackTrafficIndex = [...additions, ...this.fallbackTrafficIndex].slice(0, 200);
  }

  public syncTrafficClear(): void {
    const worker = this.getWorker();
    if (worker) {
      worker.postMessage({ type: "traffic-clear" } satisfies DataWorkerRequest);
      return;
    }
    this.fallbackTrafficIndex = [];
  }

  public filterTraffic(
    query: string,
    fallbackRequests?: RawTrafficEntry[],
  ): Promise<string[]> {
    return this.callWorker(
      { type: "filter-traffic", query },
      () => {
        const index =
          this.fallbackTrafficIndex.length > 0 || !fallbackRequests
            ? this.fallbackTrafficIndex
            : fallbackRequests.map((entry) => ({
                id: entry.id,
                haystack: buildTrafficHaystack(entry),
              }));
        return filterTrafficIndex(index, query);
      },
    );
  }

  public formatPayload(raw: string): Promise<{ formatted: string; isJson: boolean }> {
    return this.callWorker(
      { type: "format-payload", raw },
      () => formatBodyPayloadSync(raw),
    );
  }

  public exportLogs(
    logs: Array<{ time: string; type: string; message: string }>,
  ): Promise<string> {
    return this.callWorker(
      { type: "export-logs", logs },
      () => formatLogsExportSync(logs),
    );
  }
}

export const dataProcessor = new DataProcessorClient();
