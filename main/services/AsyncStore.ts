import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Worker } from "node:worker_threads";
import type {
  StorageWorkerRequest,
  StorageWorkerResponse,
} from "../workers/storage.worker";

export interface AsyncStoreOptions {
  filePath: string;
  workerPath?: string;
  debounceMs?: number;
  onChange?: (key: string, value: unknown) => void;
}

export class AsyncStore {
  private readonly filePath: string;
  private readonly workerPath?: string;
  private readonly debounceMs: number;
  private readonly onChange?: (key: string, value: unknown) => void;

  private cache: Record<string, unknown> = Object.create(null);
  private worker: Worker | null = null;
  private workerFailed = false;
  private writeTimer?: NodeJS.Timeout;
  private dirty = false;
  private nextId = 1;
  private readonly pendingAcks = new Map<
    number,
    { resolve: () => void; reject: (error: Error) => void }
  >();
  private fallbackChain: Promise<void> = Promise.resolve();
  private disposed = false;

  constructor(options: AsyncStoreOptions) {
    this.filePath = options.filePath;
    this.workerPath = options.workerPath;
    this.debounceMs = options.debounceMs ?? 120;
    this.onChange = options.onChange;
  }

  public async init(): Promise<void> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        this.cache = Object.assign(Object.create(null), parsed);
      }
    } catch {
      // Missing or damaged config file starts with empty cache.
    }
    this.ensureWorker();
  }

  private ensureWorker(): Worker | null {
    if (this.disposed || this.workerFailed || !this.workerPath) return null;
    if (this.worker) return this.worker;

    try {
      const worker = new Worker(this.workerPath);
      worker.on("message", (msg: StorageWorkerResponse) => {
        if (!msg || msg.type !== "ack") return;
        const pending = this.pendingAcks.get(msg.id);
        if (!pending) return;
        this.pendingAcks.delete(msg.id);
        if (msg.ok) pending.resolve();
        else pending.reject(new Error(msg.error));
      });
      worker.on("error", (error) => {
        console.error("[AsyncStore] Storage worker error:", error);
        this.workerFailed = true;
        this.worker = null;
        this.rejectPendingAcks(error);
      });
      worker.on("exit", (code) => {
        this.worker = null;
        if (!this.disposed && code !== 0) {
          this.workerFailed = true;
          this.rejectPendingAcks(new Error(`Storage worker exited (${code}).`));
        }
      });
      this.worker = worker;
      return worker;
    } catch (error) {
      console.warn("[AsyncStore] Could not spawn storage worker, using async fs fallback:", error);
      this.workerFailed = true;
      return null;
    }
  }

  private rejectPendingAcks(error: Error) {
    for (const [id, pending] of this.pendingAcks) {
      this.pendingAcks.delete(id);
      pending.reject(error);
    }
  }

  public get(key: string): unknown {
    return Object.hasOwn(this.cache, key) ? this.cache[key] : undefined;
  }

  public set(key: string, value: unknown): void {
    if (key === "__proto__" || key === "constructor" || key === "prototype") return;
    this.cache[key] = value;
    this.dirty = true;
    this.onChange?.(key, value);
    this.scheduleWrite();
  }

  public delete(key: string): void {
    if (!Object.hasOwn(this.cache, key)) return;
    delete this.cache[key];
    this.dirty = true;
    this.onChange?.(key, undefined);
    this.scheduleWrite();
  }

  private scheduleWrite() {
    if (this.disposed) return;
    if (this.writeTimer) clearTimeout(this.writeTimer);
    this.writeTimer = setTimeout(() => {
      this.writeTimer = undefined;
      void this.dispatchWrite();
    }, this.debounceMs);
  }

  private dispatchWrite(): Promise<void> {
    if (!this.dirty) return Promise.resolve();
    this.dirty = false;
    const snapshot: Record<string, unknown> = { ...this.cache };
    const worker = this.ensureWorker();
    if (worker) {
      const id = this.nextId++;
      return new Promise<void>((resolve, reject) => {
        this.pendingAcks.set(id, { resolve, reject });
        const request: StorageWorkerRequest = {
          type: "write",
          id,
          filePath: this.filePath,
          data: snapshot,
        };
        worker.postMessage(request);
      }).catch((error) => {
        console.error("[AsyncStore] Worker write failed, falling back to async fs:", error);
        return this.writeFallback(snapshot);
      });
    }
    return this.writeFallback(snapshot);
  }

  private writeFallback(snapshot: Record<string, unknown>): Promise<void> {
    this.fallbackChain = this.fallbackChain.then(async () => {
      const dir = path.dirname(this.filePath);
      await mkdir(dir, { recursive: true });
      const tmpPath = path.join(
        dir,
        `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`,
      );
      try {
        await writeFile(tmpPath, JSON.stringify(snapshot, null, "\t"), {
          encoding: "utf8",
          mode: 0o600,
        });
        await rename(tmpPath, this.filePath);
      } catch (error) {
        await rm(tmpPath, { force: true }).catch(() => {});
        throw error;
      }
    });
    return this.fallbackChain;
  }

  public async flush(): Promise<void> {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = undefined;
    }
    if (this.dirty) {
      await this.dispatchWrite();
    }
    if (this.worker) {
      const id = this.nextId++;
      await new Promise<void>((resolve, reject) => {
        this.pendingAcks.set(id, { resolve, reject });
        this.worker!.postMessage({ type: "flush", id } satisfies StorageWorkerRequest);
      }).catch(() => {});
    }
    await this.fallbackChain.catch(() => {});
  }

  public flushSync(): void {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = undefined;
    }
    if (!this.dirty && this.pendingAcks.size === 0) return;
    this.dirty = false;
    const dir = path.dirname(this.filePath);
    const tmpPath = path.join(
      dir,
      `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`,
    );
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(tmpPath, JSON.stringify({ ...this.cache }, null, "\t"), {
        encoding: "utf8",
        mode: 0o600,
      });
      renameSync(tmpPath, this.filePath);
    } catch (error) {
      try {
        rmSync(tmpPath, { force: true });
      } catch {
        // Ignore cleanup failure.
      }
      console.error("[AsyncStore] Failed to flush store synchronously:", error);
    }
  }

  public async destroy(): Promise<void> {
    this.disposed = true;
    this.flushSync();
    const worker = this.worker;
    this.worker = null;
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}
