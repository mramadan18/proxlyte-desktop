import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parentPort } from "node:worker_threads";

export type StorageWorkerRequest =
  | {
      type: "write";
      id: number;
      filePath: string;
      data: Record<string, unknown>;
    }
  | {
      type: "flush";
      id: number;
    };

export type StorageWorkerResponse =
  | { type: "ack"; id: number; ok: true }
  | { type: "ack"; id: number; ok: false; error: string };

if (!parentPort) {
  throw new Error("storage.worker.ts must run inside a Node worker_threads Worker.");
}

const port = parentPort;
let chain: Promise<void> = Promise.resolve();

async function writeAtomic(filePath: string, data: Record<string, unknown>) {
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`,
  );
  const serialized = JSON.stringify(data, null, "\t");
  try {
    await writeFile(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
    try {
      await rename(tmpPath, filePath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "EPERM" || code === "EACCES") {
        // Windows antivirus/indexers can briefly hold a handle on newly written temp files.
        await new Promise((resolve) => setTimeout(resolve, 25));
        await rename(tmpPath, filePath);
      } else {
        throw error;
      }
    }
  } catch (error) {
    await rm(tmpPath, { force: true }).catch(() => {});
    throw error;
  }
}

port.on("message", (msg: StorageWorkerRequest) => {
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "write") {
    chain = chain
      .then(() => writeAtomic(msg.filePath, msg.data))
      .then(() => {
        port.postMessage({ type: "ack", id: msg.id, ok: true } satisfies StorageWorkerResponse);
      })
      .catch((error: unknown) => {
        const reason = error instanceof Error ? error.message : String(error);
        port.postMessage({ type: "ack", id: msg.id, ok: false, error: reason } satisfies StorageWorkerResponse);
      });
    return;
  }

  if (msg.type === "flush") {
    chain = chain.then(() => {
      port.postMessage({ type: "ack", id: msg.id, ok: true } satisfies StorageWorkerResponse);
    });
  }
});
