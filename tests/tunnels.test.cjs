const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const { promisify } = require("node:util");
const test = require("node:test");
const ts = require("typescript");

function loadTypeScript(file, overrides = {}, timers = {}, cache = new Map()) {
  const full = path.join(__dirname, "..", file);
  if (cache.has(full)) return cache.get(full).exports;
  const { outputText } = ts.transpileModule(fs.readFileSync(full, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const module = { exports: {} };
  cache.set(full, module);
  const localRequire = (id) => {
    if (Object.hasOwn(overrides, id)) return overrides[id];
    if (id.startsWith(".")) {
      const targetTs = path.resolve(path.dirname(full), id + ".ts");
      if (fs.existsSync(targetTs)) {
        const rel = path.relative(path.join(__dirname, ".."), targetTs);
        return loadTypeScript(rel, overrides, timers, cache);
      }
    }
    return require(id);
  };
  new Function("require", "module", "exports", "setTimeout", "clearTimeout", outputText)(
    localRequire, module, module.exports, timers.setTimeout ?? setTimeout, timers.clearTimeout ?? clearTimeout,
  );
  return module.exports;
}

const validation = require("../shared/tunnelValidation.js");
test("normalizes DNS names and validates the full port range", () => {
  assert.equal(validation.normalizeDomain(" App.Example.COM "), "app.example.com");
  for (const value of ["", "app", "https://example.com", "example.com:443", "bad_name.example.com", "-app.example.com", "127.0.0.1"]) {
    assert.equal(validation.normalizeDomain(value), undefined);
  }
  assert.equal(validation.parsePort("00080"), 80);
  assert.equal(validation.parsePort("65535"), 65535);
  for (const value of ["", "0", "65536", "3000.1", "3000x"]) {
    assert.equal(validation.parsePort(value), undefined);
  }
});

const { ProxyManager } = loadTypeScript("main/services/ProxyManager.ts");
const listen = (server) => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});
const close = (server) => new Promise((resolve) => server.close(resolve));

test("forwards HTTP, protects inspector data, and reports replay status", async (t) => {
  const origin = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.stringify({ path: req.url, body: Buffer.concat(chunks).toString() });
    res.writeHead(req.url === "/fail" ? 404 : 200, {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(body),
      "set-cookie": "test=value",
    }).end(body);
  });
  const logs = [];
  let capture = false;
  const proxy = new ProxyManager((log) => logs.push(log), () => capture);
  const controller = new AbortController();
  const originPort = await listen(origin);
  t.after(async () => {
    controller.abort();
    proxy.stopProxy("test");
    await close(origin);
  });
  const port = await proxy.startProxy("test", originPort, controller.signal);
  const url = "http://127.0.0.1:" + port;

  const get = await fetch(url + "/hello?search=sample", { headers: { authorization: "Test example" } });
  assert.equal(get.status, 200);
  assert.equal((await get.json()).path, "/hello?search=sample");
  assert.equal(logs[0].path, "/hello");
  assert.equal(logs[0].reqHeaders.authorization, undefined);
  assert.equal(logs[0].resHeaders["set-cookie"], undefined);
  assert.equal(logs[0].resBody, undefined);
  assert.equal(logs[0].replayable, false);

  capture = true;
  const post = await fetch(url + "/echo", {
    method: "POST", headers: { "content-type": "application/json" }, body: '{"value":"sample"}',
  });
  assert.equal((await post.json()).body, '{"value":"sample"}');
  assert.equal(logs[1].reqBody, '{"value":"sample"}');
  assert.equal(await proxy.replay(logs[1].id), 200);

  const notFound = await fetch(url + "/fail");
  await notFound.text();
  assert.equal(await proxy.replay(logs[2].id), 404);

  await close(origin);
  const badGateway = await fetch(url + "/hello");
  assert.equal(badGateway.status, 502);
  await badGateway.text();
  controller.abort();
  proxy.stopProxy("test");
  await assert.rejects(proxy.replay(logs[1].id), /cannot be replayed/);
});

test("forwards a WebSocket upgrade and closes both sockets when stopped", async (t) => {
  const origin = http.createServer();
  let upstream;
  origin.on("upgrade", (req, socket) => {
    upstream = socket;
    const accept = createHash("sha1")
      .update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
      .digest("base64");
    socket.write("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\n" +
      "Upgrade: websocket\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
    socket.write(Buffer.from([0x81, 2, 0x68, 0x69]));
  });
  const proxy = new ProxyManager(() => {}, () => false);
  const controller = new AbortController();
  const originPort = await listen(origin);
  t.after(async () => {
    controller.abort();
    proxy.stopProxy("websocket");
    upstream?.destroy();
    await close(origin);
  });
  const port = await proxy.startProxy("websocket", originPort, controller.signal);
  const client = new WebSocket("ws://127.0.0.1:" + port + "/socket");
  const message = await new Promise((resolve, reject) => {
    client.addEventListener("message", (event) => resolve(event.data), { once: true });
    client.addEventListener("error", () => reject(new Error("WebSocket connection failed")), { once: true });
  });
  assert.equal(message, "hi");
  const closed = new Promise((resolve) => client.addEventListener("close", resolve, { once: true }));
  controller.abort();
  proxy.stopProxy("websocket");
  await closed;
});

test("reuses a named Cloudflare tunnel and passes command arguments separately", async () => {
  const id = "12345678-1234-1234-1234-123456789abc";
  const calls = [];
  let written;
  const execFile = () => {};
  execFile[promisify.custom] = async (binary, args, options) => {
    calls.push({ binary, args, options });
    const output = args[1] === "list" ? [{ id, name: args[3] }] : "";
    return { stdout: JSON.stringify(output) };
  };
  const { CloudflaredService } = loadTypeScript("main/services/CloudflaredService.ts", {
    "node:child_process": { execFile },
    electron: { app: { isPackaged: false, getPath: () => "profile" } },
    "node:fs": { existsSync: () => true },
    "node:fs/promises": {
      readFile: async () => "",
      mkdir: async () => {},
      access: async () => {},
      writeFile: async (_file, data) => { written = JSON.parse(data); },
    },
  });
  const signal = new AbortController().signal;
  const config = await CloudflaredService.prepareCustom("app.example.com", 3000, signal);
  assert.equal(config.id, id);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].args, ["tunnel", "route", "dns", id, "app.example.com"]);
  assert.equal(calls[1].options.signal, signal);
  assert.equal(calls[1].options.shell, undefined);
  assert.deepEqual(written.ingress, [
    { hostname: "app.example.com", service: "http://127.0.0.1:3000" },
    { service: "http_status:404" },
  ]);
});

test("announces a quick tunnel only after its URL and edge connection arrive", async () => {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  const { CloudflaredService } = loadTypeScript("main/services/CloudflaredService.ts", {
    "node:child_process": { execFile: () => {}, spawn: () => child },
    "node:fs": { existsSync: () => true },
    electron: { app: { isPackaged: false } },
  });
  const controller = new AbortController();
  const announcements = [];
  const run = CloudflaredService.run({
    port: 3000, metricsPort: 3001, signal: controller.signal,
    onReady: (url) => announcements.push(url), onLog: () => {},
  });
  child.stdout.write("https://example.try");
  child.stdout.write("cloudflare.com\n");
  assert.equal(announcements.length, 0);
  child.stderr.write("INF Registered tunnel connection\n");
  child.stderr.write("INF Registered tunnel connection\n");
  assert.deepEqual(announcements, ["https://example.trycloudflare.com"]);
  controller.abort();
  child.stdout.end();
  child.stderr.end();
  child.emit("close", null, "SIGTERM");
  await run;
});

function lifecycleHarness(t) {
  const handlers = new Map();
  const events = [];
  const runs = [];
  const retryTimers = new Set();
  const proxyStops = [];
  let allowReconnect = true;
  let canStart = true;
  const fakeCloudflared = {
    isAuthenticated: () => true,
    checkInstallation: async () => canStart,
    prepareCustom: async () => ({ id: "cloudflare-id", config: "config.yml" }),
    run: (options) => new Promise((resolve, reject) => {
      runs.push({ options, reject });
      options.signal.addEventListener("abort", resolve, { once: true });
    }),
  };
  const { TunnelManager } = loadTypeScript("main/services/TunnelManager.ts", {
    electron: {
      ipcMain: { handle: (name, handler) => handlers.set(name, handler) },
      Notification: { isSupported: () => false },
    },
    "../../shared/tunnelValidation": validation,
    "./CloudflaredService": { CloudflaredService: fakeCloudflared },
    "./ProxyManager": {
      ProxyManager: class {
        async startProxy() { return 3010; }
        stopProxy(id) { proxyStops.push(id); }
      },
    },
  }, {
    setTimeout: (callback, ms) => {
      const timer = { callback, ms };
      retryTimers.add(timer);
      return timer;
    },
    clearTimeout: (timer) => retryTimers.delete(timer),
  });
  const manager = new TunnelManager({
    isDestroyed: () => false,
    webContents: { isDestroyed: () => false, send: (...event) => events.push(event) },
  }, (event) => event.trusted, (key) => key === "autoReconnect" && allowReconnect);
  manager.registerIpcHandlers();
  t.after(() => manager.cleanup());
  return {
    invoke: (name, ...args) => handlers.get(name)({ trusted: true }, ...args),
    rejectUntrusted: () => handlers.get("start-quick-tunnel")({ trusted: false }, "first", 3000),
    pending: retryTimers, events, runs, proxyStops,
    disableReconnect: () => { allowReconnect = false; },
    missingExecutable: () => { canStart = false; },
    attempts: () => [...retryTimers].filter(({ ms }) => ms < 30_000),
  };
}

async function until(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail("Timed out waiting for tunnel state.");
}

test("reconnects a quick tunnel in quick mode and keeps its public URL separate", async (t) => {
  const h = lifecycleHarness(t);
  assert.throws(h.rejectUntrusted, /Untrusted/);
  assert.throws(() => h.invoke("start-custom-tunnel", "first", { port: 3000, domain: "" }), /valid domain/);
  h.invoke("start-quick-tunnel", "first", 3000);
  await until(() => h.runs.length === 1);
  const first = h.runs[0];
  first.options.onReady("https://first.trycloudflare.com");
  assert.equal(h.invoke("get-tunnel-states")[0].status, "running");
  first.reject(new Error("Connection lost"));
  await until(() => h.attempts().length === 1);
  assert.deepEqual(h.invoke("get-tunnel-states")[0], {
    id: "first", port: 3000, status: "reconnecting", url: null,
  });
  const [retry] = h.attempts();
  h.pending.delete(retry);
  retry.callback();
  assert.equal(h.runs[1].options.custom, undefined);
  assert.equal(h.runs[1].options.port, first.options.port);
  h.runs[1].options.onReady("https://second.trycloudflare.com");
  assert.equal(h.invoke("get-tunnel-states")[0].url, "https://second.trycloudflare.com");
});

test("stops all tunnels, cancels a pending retry, and reports terminal failures", async (t) => {
  const h = lifecycleHarness(t);
  h.invoke("start-custom-tunnel", "one", { port: 3000, domain: "app.example.com" });
  h.invoke("start-quick-tunnel", "two", 3001);
  await until(() => h.runs.length === 2);
  const custom = h.runs.find(({ options }) => options.custom);
  assert.equal(custom.options.custom.domain, "app.example.com");
  custom.reject(new Error("Disconnected"));
  await until(() => h.attempts().length === 1);
  h.invoke("stop-all-tunnels");
  assert.deepEqual(h.invoke("get-active-tunnels"), []);
  assert.equal(h.attempts().length, 0);
  assert.deepEqual(h.events.filter(([name]) => name === "tunnel-stopped-from-main"), [
    ["tunnel-stopped-from-main", "one"],
    ["tunnel-stopped-from-main", "two"],
  ]);
  h.disableReconnect();
  h.invoke("start-quick-tunnel", "three", 3002);
  await until(() => h.runs.length === 3);
  h.runs[2].reject(new Error("Disconnected"));
  await until(() => h.invoke("get-active-tunnels").length === 0);
  assert.ok(h.events.some(([name, id]) => name === "tunnel-error" && id === "three"));
  h.missingExecutable();
  h.invoke("start-quick-tunnel", "four", 3003);
  await until(() => h.invoke("get-active-tunnels").length === 0);
  assert.ok(h.events.some(([name, id]) => name === "tunnel-error" && id === "four"));
});
