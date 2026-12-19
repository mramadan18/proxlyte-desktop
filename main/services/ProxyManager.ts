import http from "node:http";
import type { Duplex } from "node:stream";
import { randomUUID } from "node:crypto";

const BODY_LIMIT = 5000;
const MAX_LOGS = 200;
const hopHeaders = [
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "proxy-connection", "te", "trailer", "transfer-encoding", "upgrade",
];
const visibleHeaders = [
  "accept", "accept-language", "content-encoding", "content-length",
  "content-type", "cache-control", "date", "server",
];

export interface TrafficRequestLog {
  id: string;
  tunnelId: string;
  timestamp: number;
  method: string;
  path: string;
  reqHeaders: http.IncomingHttpHeaders;
  reqBody: string;
  statusCode?: number;
  resHeaders?: http.OutgoingHttpHeaders;
  resBody?: string;
  latency?: number;
  replayable: boolean;
}

interface ProxyConnection {
  server: http.Server;
  sockets: Set<Duplex>;
  port: number;
  signal: AbortSignal;
}

function forwardHeaders(headers: http.IncomingHttpHeaders): http.IncomingHttpHeaders {
  const filtered = { ...headers };
  const dynamic = headers.connection?.toLowerCase().split(",").map((name) => name.trim()) ?? [];
  for (const key of [...hopHeaders, ...dynamic]) delete filtered[key];
  return filtered;
}

function inspectHeaders(headers: http.IncomingHttpHeaders): http.IncomingHttpHeaders {
  return Object.fromEntries(Object.entries(headers).filter(([key]) => visibleHeaders.includes(key)));
}

function captureBody(source: http.IncomingMessage, enabled: boolean) {
  const contentType = source.headers["content-type"] ?? "";
  const textual = /^(text\/|application\/(?:[\w.+-]+\+)?(?:json|xml|javascript|x-www-form-urlencoded)\b)/i.test(contentType);
  if (!enabled || !textual || (source.headers["content-encoding"] ?? "identity") !== "identity") return;
  const chunks: Buffer[] = [];
  let size = 0;
  let truncated = false;
  source.on("data", (chunk: Buffer) => {
    if (truncated) return;
    const remaining = BODY_LIMIT - size;
    chunks.push(chunk.subarray(0, remaining));
    size += Math.min(chunk.length, remaining);
    truncated = chunk.length > remaining;
  });
  return () => ({
    text: Buffer.concat(chunks).toString("utf8") + (truncated ? "\n[Truncated]" : ""),
    complete: source.readableEnded && !truncated,
  });
}

export class ProxyManager {
  private readonly servers = new Map<string, ProxyConnection>();
  private readonly requests = new Map<string, TrafficRequestLog>();

  constructor(
    private readonly sendTrafficLog: (log: TrafficRequestLog) => void,
    private readonly captureBodies: () => boolean,
  ) {}

  public async startProxy(tunnelId: string, targetPort: number, signal: AbortSignal) {
    signal.throwIfAborted();
    const sockets = new Set<Duplex>();
    const track = (socket: Duplex) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
    };
    const server = http.createServer((req, res) => {
      this.forward(tunnelId, targetPort, req, res, signal);
    });
    server.on("connection", track);
    server.on("upgrade", (req, socket, head) => {
      this.upgrade(targetPort, req, socket, head, track);
    });

    // Keep the OS-assigned port reserved by the actual listener.
    await new Promise<void>((resolve, reject) => {
      server.on("error", reject);
      server.listen({ port: 0, host: "127.0.0.1" }, resolve);
    });
    if (signal.aborted) {
      server.close();
      for (const socket of sockets) socket.destroy();
      signal.throwIfAborted();
    }
    this.servers.set(tunnelId, { server, sockets, port: targetPort, signal });
    return (server.address() as { port: number }).port;
  }

  private forward(
    tunnelId: string,
    port: number,
    req: http.IncomingMessage,
    res: http.ServerResponse,
    signal: AbortSignal,
  ) {
    const timestamp = Date.now();
    const originalPath = req.url ?? "/";
    const safePath = originalPath.startsWith("/") && !originalPath.startsWith("//");
    if (!safePath) {
      res.writeHead(400).end();
      return;
    }

    const reqCapture = captureBody(req, this.captureBodies());
    const hasBody = Number(req.headers["content-length"]) > 0 || Boolean(req.headers["transfer-encoding"]);
    const log: TrafficRequestLog = {
      id: randomUUID(),
      tunnelId,
      timestamp,
      method: req.method ?? "GET",
      path: originalPath.split("?", 1)[0],
      reqHeaders: inspectHeaders(req.headers),
      reqBody: "",
      replayable: false,
    };
    let resCapture: ReturnType<typeof captureBody>;
    res.once("finish", () => {
      if (signal.aborted || !this.servers.has(tunnelId)) return;
      const captured = reqCapture?.();
      log.reqBody = captured?.text ?? "";
      log.resBody = resCapture?.().text;
      log.statusCode = res.statusCode;
      log.latency = Date.now() - timestamp;
      log.replayable = !originalPath.includes("?") && (!hasBody || Boolean(captured?.complete));
      this.requests.set(log.id, log);
      if (this.requests.size > MAX_LOGS) {
        const first = this.requests.keys().next();
        if (!first.done) this.requests.delete(first.value);
      }
      this.sendTrafficLog(log);
    });

    const upstream = http.request({
      host: "127.0.0.1", port, method: log.method, path: originalPath,
      headers: forwardHeaders(req.headers),
    }, (response) => {
      response.on("error", (error) => res.destroy(error));
      log.resHeaders = inspectHeaders(response.headers);
      resCapture = captureBody(response, this.captureBodies());
      res.writeHead(response.statusCode ?? 502, forwardHeaders(response.headers));
      response.pipe(res);
      res.once("close", () => response.destroy());
    });

    upstream.setTimeout(60_000, () => upstream.destroy(new Error("Origin request timed out.")));
    upstream.on("error", () => {
      if (res.destroyed) return;
      if (res.headersSent) res.destroy();
      else res.writeHead(502, { "Content-Type": "text/plain" }).end("Bad Gateway: local service unavailable.");
    });
    req.once("error", () => upstream.destroy());
    res.once("close", () => {
      if (!res.writableFinished) upstream.destroy();
    });
    req.pipe(upstream);
  }

  private upgrade(
    port: number, req: http.IncomingMessage, socket: Duplex, head: Buffer,
    track: (socket: Duplex) => void,
  ) {
    socket.on("error", () => socket.destroy());
    if (req.headers.upgrade?.toLowerCase() !== "websocket" ||
        !req.url?.startsWith("/") || req.url.startsWith("//")) {
      socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      return;
    }

    const upstream = http.request({
      host: "127.0.0.1", port, method: req.method, path: req.url,
      headers: { ...forwardHeaders(req.headers), connection: "Upgrade", upgrade: "websocket" },
    });
    const abort = () => upstream.destroy();
    socket.once("close", abort);
    upstream.setTimeout(10_000, abort);
    upstream.once("response", (response) => {
      response.resume();
      socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
    });
    upstream.once("error", () => socket.destroy());
    upstream.once("upgrade", (response, remote, remoteHead) => {
      track(remote);
      socket.removeListener("close", abort);
      socket.once("close", () => remote.destroy());
      remote.once("close", () => socket.destroy());
      remote.once("error", () => socket.destroy());
      if (socket.destroyed) {
        remote.destroy();
        return;
      }
      const headers = [];
      for (let i = 0; i < response.rawHeaders.length; i += 2) {
        headers.push(response.rawHeaders[i] + ": " + response.rawHeaders[i + 1]);
      }
      socket.write("HTTP/1.1 101 Switching Protocols\r\n" + headers.join("\r\n") + "\r\n\r\n");
      if (remoteHead.length) socket.write(remoteHead);
      if (head.length) remote.write(head);
      socket.pipe(remote).pipe(socket);
    });
    upstream.end();
  }

  public async replay(id: string): Promise<number> {
    const log = this.requests.get(id);
    const connection = log && this.servers.get(log.tunnelId);
    if (!connection || !log?.replayable) throw new Error("This request cannot be replayed.");
    const headers = { ...log.reqHeaders };
    delete headers["content-length"];
    if (log.reqBody) headers["content-length"] = String(Buffer.byteLength(log.reqBody));
    return new Promise((resolve, reject) => {
      const request = http.request({
        host: "127.0.0.1",
        port: connection.port,
        method: log.method,
        path: log.path,
        headers,
        signal: AbortSignal.any([connection.signal, AbortSignal.timeout(15_000)]),
      }, (response) => {
        response.on("error", reject);
        response.resume();
        response.once("end", () => resolve(response.statusCode ?? 502));
      });
      request.once("error", reject);
      request.end(log.reqBody || undefined);
    });
  }

  public stopProxy(tunnelId: string) {
    const connection = this.servers.get(tunnelId);
    if (!connection) return;
    this.servers.delete(tunnelId);
    connection.server.close();
    for (const socket of connection.sockets) socket.destroy();
    for (const [id, log] of this.requests) {
      if (log.tunnelId === tunnelId) this.requests.delete(id);
    }
  }
}
