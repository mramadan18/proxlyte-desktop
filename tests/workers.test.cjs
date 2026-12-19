const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function loadTypeScript(file, overrides = {}, cache = new Map()) {
  const full = path.join(__dirname, "..", file);
  if (cache.has(full)) return cache.get(full).exports;
  const { outputText } = ts.transpileModule(fs.readFileSync(full, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  cache.set(full, mod);
  const localRequire = (id) => {
    if (Object.hasOwn(overrides, id)) return overrides[id];
    if (id.startsWith(".")) {
      const targetTs = path.resolve(path.dirname(full), id + ".ts");
      if (fs.existsSync(targetTs)) {
        const rel = path.relative(path.join(__dirname, ".."), targetTs);
        return loadTypeScript(rel, overrides, cache);
      }
    }
    return require(id);
  };
  new Function("require", "module", "exports", outputText)(
    localRequire,
    mod,
    mod.exports,
  );
  return mod.exports;
}

test("AsyncStore coalesces writes in a worker_threads Worker and persists safely", async (t) => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "proxlyte-store-"));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));

  // Transpile storage.worker.ts to a CommonJS file for node:worker_threads test execution.
  const workerSource = fs.readFileSync(
    path.join(__dirname, "..", "main/workers/storage.worker.ts"),
    "utf8",
  );
  const { outputText: workerJs } = ts.transpileModule(workerSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const workerPath = path.join(dir, "storage-worker.cjs");
  await fsp.writeFile(workerPath, workerJs, "utf8");

  const configPath = path.join(dir, "config.json");
  const { AsyncStore } = loadTypeScript("main/services/AsyncStore.ts");

  const changes = [];
  const store = new AsyncStore({
    filePath: configPath,
    workerPath,
    debounceMs: 30,
    onChange: (key, val) => changes.push({ key, val }),
  });
  await store.init();

  store.set("proxlyte-tunnels", "first");
  store.set("proxlyte-tunnels", "second");
  store.set("proxlyte-settings", JSON.stringify({ state: { settings: { autoReconnect: false } } }));
  assert.equal(store.get("proxlyte-tunnels"), "second");
  assert.equal(changes.length, 3);

  await store.flush();
  const written = JSON.parse(await fsp.readFile(configPath, "utf8"));
  assert.equal(written["proxlyte-tunnels"], "second");

  store.delete("proxlyte-tunnels");
  assert.equal(store.get("proxlyte-tunnels"), undefined);
  await store.destroy();

  // Reloading from disk reflects all persisted changes.
  const reloaded = new AsyncStore({ filePath: configPath });
  await reloaded.init();
  assert.equal(reloaded.get("proxlyte-tunnels"), undefined);
  assert.equal(
    JSON.parse(reloaded.get("proxlyte-settings")).state.settings.autoReconnect,
    false,
  );
  await reloaded.destroy();
});

test("TunnelManager delegates to worker process, forwards batches, and recovers on crash", async (t) => {
  const handlers = new Map();
  const windowEvents = [];
  const notifications = [];
  const spawnedWorkers = [];

  class FakeWorker extends EventEmitter {
    constructor(workerPath) {
      super();
      this.workerPath = workerPath;
      this.posted = [];
      this.killed = false;
    }
    postMessage(msg) {
      this.posted.push(msg);
      if (msg.type === "init" || msg.type === "start-quick-tunnel" || msg.type === "stop-tunnel" || msg.type === "shutdown") {
        queueMicrotask(() => {
          this.emit("message", { type: "rpc-result", id: msg.id, ok: true, value: true });
        });
      }
      if (msg.type === "check-auth") {
        queueMicrotask(() => {
          this.emit("message", { type: "rpc-result", id: msg.id, ok: true, value: true });
        });
      }
    }
    kill() {
      this.killed = true;
      return true;
    }
  }

  class FakeNotification {
    constructor(opts) {
      this.opts = opts;
    }
    show() {
      notifications.push(this.opts);
    }
    static isSupported() {
      return true;
    }
  }

  const { TunnelManager } = loadTypeScript("main/services/TunnelManager.ts", {
    electron: {
      app: { isPackaged: false, getPath: () => "user-data" },
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      Notification: FakeNotification,
      utilityProcess: { fork: () => {} },
    },
    "../../shared/tunnelValidation": require("../shared/tunnelValidation.js"),
    "./CloudflaredService": { CloudflaredService: {} },
    "./ProxyManager": { ProxyManager: class {} },
  });

  let notificationsEnabled = true;
  const manager = new TunnelManager(
    {
      isDestroyed: () => false,
      webContents: { isDestroyed: () => false, send: (...args) => windowEvents.push(args) },
    },
    (event) => event.trusted,
    (key) => (key === "notifications" ? notificationsEnabled : true),
    {
      useWorker: true,
      workerPath: "fake-tunnel-worker.js",
      workerFactory: (workerPath) => {
        const w = new FakeWorker(workerPath);
        spawnedWorkers.push(w);
        return w;
      },
    },
  );
  manager.registerIpcHandlers();
  t.after(() => manager.cleanup());

  assert.equal(spawnedWorkers.length, 1);
  const worker = spawnedWorkers[0];
  assert.equal(worker.posted[0].type, "init");

  const ok = await handlers.get("start-quick-tunnel")({ trusted: true }, "t1", 3000);
  assert.equal(ok, true);
  assert.equal(worker.posted.at(-1).type, "start-quick-tunnel");

  // Worker pushes state, URL, batched logs, batched traffic, and notification.
  worker.emit("message", {
    type: "tunnel-state",
    tunnelId: "t1",
    port: 3000,
    status: "running",
    url: "https://demo.trycloudflare.com",
  });
  worker.emit("message", {
    type: "tunnel-logs-batch",
    logs: [{ tunnelId: "t1", log: "INF Registered tunnel connection", timestamp: 1000 }],
  });
  worker.emit("message", {
    type: "traffic-requests-batch",
    logs: [{ id: "r1", tunnelId: "t1", timestamp: 1000, method: "GET", path: "/api", reqHeaders: {}, reqBody: "", replayable: false }],
  });
  worker.emit("message", { type: "notify", title: "Tunnel Active", body: "https://demo.trycloudflare.com" });

  assert.deepEqual(manager.getActiveTunnelsInfo(), [
    { id: "t1", port: 3000, status: "running", url: "https://demo.trycloudflare.com" },
  ]);
  assert.ok(windowEvents.some(([ch]) => ch === "tunnel-logs-batch"));
  assert.ok(windowEvents.some(([ch]) => ch === "traffic-requests-batch"));
  assert.equal(notifications.length, 1);

  // Settings sync pushes update-settings without restarting worker.
  notificationsEnabled = false;
  manager.syncSettings();
  assert.equal(worker.posted.at(-1).type, "update-settings");
  assert.equal(worker.posted.at(-1).settings.notifications, false);

  // Unexpected worker exit clears mirror, notifies renderer, and allows respawn.
  worker.emit("exit", 1);
  assert.deepEqual(manager.getActiveTunnelsInfo(), []);
  assert.ok(windowEvents.some(([ch, id]) => ch === "tunnel-error" && id === "t1"));

  const auth = await handlers.get("check-auth")({ trusted: true });
  assert.equal(auth, true);
  assert.equal(spawnedWorkers.length, 2);
});

test("dataProcessorCore formats logs, indexes/filters traffic, and pretty-prints JSON safely", () => {
  const {
    classifyLogType,
    processLogsBatchSync,
    buildTrafficHaystack,
    filterTrafficIndex,
    formatBodyPayloadSync,
    formatLogsExportSync,
  } = loadTypeScript("renderer/workers/dataProcessorCore.ts");

  assert.equal(classifyLogType("2026-01-01 ERR failed to connect"), "ERROR");
  assert.equal(classifyLogType("2026-01-01 WRN reconnecting"), "WARN");
  assert.equal(classifyLogType("INF Registered tunnel connection"), "SUCCESS");
  assert.equal(classifyLogType("INF starting metrics server"), "INFO");

  const processed = processLogsBatchSync([
    { tunnelId: "t1", log: "INF Registered tunnel connection", timestamp: new Date(2026, 0, 1, 9, 5, 3).getTime() },
  ]);
  assert.deepEqual(processed, [
    { time: "09:05:03", type: "SUCCESS", message: "INF Registered tunnel connection", tunnelId: "t1" },
  ]);

  const index = [
    {
      id: "1",
      haystack: buildTrafficHaystack({
        id: "1",
        tunnelId: "t1",
        timestamp: 1,
        method: "POST",
        path: "/api/users",
        reqHeaders: {},
        reqBody: '{"name":"Alice"}',
        statusCode: 201,
        resHeaders: {},
        resBody: '{"ok":true}',
        replayable: true,
      }),
    },
    {
      id: "2",
      haystack: buildTrafficHaystack({
        id: "2",
        tunnelId: "t1",
        timestamp: 2,
        method: "GET",
        path: "/health",
        reqHeaders: {},
        reqBody: "",
        statusCode: 200,
        resHeaders: {},
        resBody: "ok",
        replayable: true,
      }),
    },
  ];
  assert.deepEqual(filterTrafficIndex(index, "alice"), ["1"]);
  assert.deepEqual(filterTrafficIndex(index, "200"), ["2"]);
  assert.deepEqual(filterTrafficIndex(index, "   "), ["1", "2"]);

  assert.deepEqual(formatBodyPayloadSync('{"a":1}'), {
    formatted: '{\n  "a": 1\n}',
    isJson: true,
  });
  assert.deepEqual(formatBodyPayloadSync("{invalid"), {
    formatted: "{invalid",
    isJson: false,
  });
  assert.equal(
    formatLogsExportSync([{ time: "09:05:03", type: "INFO", message: "hello" }]),
    "[09:05:03] INFO: hello",
  );
});
