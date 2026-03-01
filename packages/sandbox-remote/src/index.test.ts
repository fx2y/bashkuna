import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LogEntry } from "@bashkuna/core";
import { createRemoteSandbox, RemoteProvider } from "./index.js";

// ── Shared test server helpers ─────────────────────────────────────────────────

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const buf = await readBody(req);
  return buf.length ? JSON.parse(buf.toString("utf8")) : {};
}

/**
 * Minimal sandboxd v2 mock: POST /sandboxes, POST /sandboxes/:id/commands,
 * GET /commands/:cmdId/logs (SSE), GET /commands/:cmdId, DELETE/POST for lifecycle.
 * Also handles files:write and files:download for C3.T3.3/C3.T5.4.
 */
function makeMockServer(opts: {
  sandboxId?: string;
  cmdId?: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  ports?: Record<string, number>;
  /** Simulated file store for files:write/download roundtrip */
  fileStore?: Map<string, Buffer>;
  onCommand?: (body: unknown) => void;
  onKill?: (signal: string) => void;
}) {
  const sid = opts.sandboxId ?? "s1";
  const cid = opts.cmdId ?? "c1";
  const ports = opts.ports ?? {};
  const exitCode = opts.exitCode ?? 0;
  const fileStore = opts.fileStore ?? new Map<string, Buffer>();
  let deleted = false;

  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://mock.local");
    const method = req.method ?? "GET";
    const seg = url.pathname.split("/").filter(Boolean);

    // POST /sandboxes
    if (method === "POST" && url.pathname === "/sandboxes") {
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ sandboxId: sid, ports }));
      return;
    }

    // POST /sandboxes/:id/commands
    if (method === "POST" && seg[0] === "sandboxes" && seg[2] === "commands") {
      const body = (await readJson(req)) as { detached?: boolean };
      opts.onCommand?.(body);
      res.writeHead(201, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          cmdId: cid,
          startedAt: Date.now(),
          ...(body.detached ? {} : { exitCode }),
        }),
      );
      return;
    }

    // DELETE /sandboxes/:id/commands/:cmdId
    if (
      method === "DELETE" &&
      seg[0] === "sandboxes" &&
      seg[2] === "commands" &&
      seg.length === 4
    ) {
      opts.onKill?.(url.searchParams.get("signal") ?? "SIGTERM");
      res.writeHead(204);
      res.end();
      return;
    }

    // GET /sandboxes/:id/commands/:cmdId/logs (SSE)
    if (method === "GET" && seg[4] === "logs") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
      if (opts.stdout) res.write(`event: stdout\ndata: ${JSON.stringify(opts.stdout)}\n\n`);
      if (opts.stderr) res.write(`event: stderr\ndata: ${JSON.stringify(opts.stderr)}\n\n`);
      res.write(`event: done\ndata: ${JSON.stringify({ exitCode })}\n\n`);
      res.end();
      return;
    }

    // GET /sandboxes/:id/commands/:cmdId
    if (method === "GET" && seg[2] === "commands" && seg.length === 4) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ cmdId: cid, startedAt: Date.now(), exitCode }));
      return;
    }

    // POST /sandboxes/:id/extend-timeout
    if (method === "POST" && seg[2] === "extend-timeout") {
      res.writeHead(204);
      res.end();
      return;
    }

    // DELETE /sandboxes/:id  (idempotent: 404 on second call)
    if (method === "DELETE" && seg.length === 2) {
      if (deleted) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "not found" }));
        return;
      }
      deleted = true;
      res.writeHead(204);
      res.end();
      return;
    }

    // POST /sandboxes/:id/files:write  (C3.T3.3)
    if (method === "POST" && seg[2] === "files:write") {
      const body = await readBody(req);
      fileStore.set("__last__", body);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    // GET /sandboxes/:id/files:download?path=  (C3.T3.3)
    if (method === "GET" && seg[2] === "files:download") {
      const stored = fileStore.get("__last__");
      if (!stored) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": "application/x-tar" });
      res.end(stored);
      return;
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  });
}

function startServer(server: ReturnType<typeof createServer>): Promise<string> {
  return new Promise<string>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") throw new Error("failed to bind test server");
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

function stopServer(server: ReturnType<typeof createServer>): Promise<void> {
  // closeAllConnections() available Node 18+; terminates keep-alive sockets to prevent EPIPE
  server.closeAllConnections?.();
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

// ── C3.T3.1: cmdId-proxy runCommand ──────────────────────────────────────────

describe("C3.T3.1: RemoteCommand (cmdId proxy)", () => {
  let server: ReturnType<typeof createServer>;
  let baseUrl: string;

  beforeEach(async () => {
    server = makeMockServer({ stdout: "hello\n", exitCode: 0 });
    baseUrl = await startServer(server);
  });
  afterEach(() => stopServer(server));

  it("runCommand returns ICommand with cmdId + startedAt", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand("echo", ["hello"]);
    expect(typeof cmd.cmdId).toBe("string");
    expect(typeof cmd.startedAt).toBe("number");
    expect(cmd.startedAt).toBeGreaterThan(0);
  });

  it("non-detached runCommand includes exitCode on returned command", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand("echo", ["hello"]);
    expect((cmd as { exitCode: number }).exitCode).toBe(0);
  });

  it("detached runCommand returns live ICommand without exitCode", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand({ cmd: "sh", args: ["-c", "echo hi"], detached: true });
    // detached: no exitCode until wait() called
    expect("exitCode" in cmd).toBe(false);
  });

  it("wait() resolves with exitCode from done SSE event", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand({ cmd: "sh", args: ["-c", "echo hi"], detached: true });
    const result = await cmd.wait();
    expect(result.exitCode).toBe(0);
  });

  it("advanced params force detached transport and stream into sinks", async () => {
    let commandBody: unknown;
    await stopServer(server);
    server = makeMockServer({
      stdout: "sink-out",
      stderr: "sink-err",
      exitCode: 0,
      onCommand: (body) => {
        commandBody = body;
      },
    });
    baseUrl = await startServer(server);

    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];
    const stdout = new Writable({
      write(chunk, _enc, cb) {
        stdoutChunks.push(chunk.toString());
        cb();
      },
    });
    const stderr = new Writable({
      write(chunk, _enc, cb) {
        stderrChunks.push(chunk.toString());
        cb();
      },
    });

    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand({ cmd: "echo", args: ["hello"], cwd: "sub", stdout, stderr });
    expect((cmd as { exitCode: number }).exitCode).toBe(0);
    expect(commandBody).toMatchObject({ cmd: "echo", args: ["hello"], cwd: "sub", detached: true });
    expect(stdoutChunks.join("")).toBe("sink-out");
    expect(stderrChunks.join("")).toBe("sink-err");
  });

  it("sudo:true rejects deterministically", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    await expect(sb.runCommand({ cmd: "echo", args: ["hello"], sudo: true })).rejects.toThrow(
      /sudo is not supported/,
    );
  });
});

// ── C3.T3.2: SSE logs streaming ───────────────────────────────────────────────

describe("C3.T3.2: SSE logs async iterator", () => {
  let server: ReturnType<typeof createServer>;
  let baseUrl: string;

  beforeEach(async () => {
    server = makeMockServer({ stdout: "hello\n", stderr: "err\n", exitCode: 0 });
    baseUrl = await startServer(server);
  });
  afterEach(() => stopServer(server));

  it("logs() yields structured {stream,data} entries incrementally", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand({ cmd: "sh", args: ["-c", "echo hi"], detached: true });
    const entries: LogEntry[] = [];
    for await (const e of cmd.logs()) {
      entries.push(e);
    }
    expect(entries[0]).toEqual({ stream: "stdout", data: "hello\n" });
    expect(entries[1]).toEqual({ stream: "stderr", data: "err\n" });
  });

  it("logs() does not include exit events (only stdout/stderr)", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand({ cmd: "sh", args: ["-c", "echo hi"], detached: true });
    const entries: LogEntry[] = [];
    for await (const e of cmd.logs()) entries.push(e);
    expect(entries.every((e) => e.stream === "stdout" || e.stream === "stderr")).toBe(true);
  });

  it("stdout() collects stdout chunks from SSE stream", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand({ cmd: "sh", args: ["-c", "echo hi"], detached: true });
    expect(await cmd.stdout()).toBe("hello\n");
  });

  it("stderr() collects stderr chunks from SSE stream", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand({ cmd: "sh", args: ["-c", "echo hi"], detached: true });
    expect(await cmd.stderr()).toBe("err\n");
  });
});

// ── domain() port gate ────────────────────────────────────────────────────────

describe("RemoteSandbox.domain()", () => {
  let server: ReturnType<typeof createServer>;
  let baseUrl: string;

  beforeEach(async () => {
    server = makeMockServer({ ports: { "3000": 3000 } });
    baseUrl = await startServer(server);
  });
  afterEach(() => stopServer(server));

  it("returns URL for declared port", async () => {
    const sb = await createRemoteSandbox(baseUrl, { ports: [3000] });
    expect(sb.domain(3000)).toBe("http://127.0.0.1:3000");
  });

  it("throws for undeclared port", async () => {
    const sb = await createRemoteSandbox(baseUrl, { ports: [3000] });
    expect(() => sb.domain(9999)).toThrow(/port not declared/);
  });
});

// ── RemoteProvider legacy backward compat ─────────────────────────────────────

describe("RemoteProvider (legacy SandboxProvider compat)", () => {
  const prevUrl = process.env.SANDBOXD_URL;
  let server: ReturnType<typeof createServer>;

  beforeEach(async () => {
    server = makeMockServer({ stdout: "remote-ok\n", exitCode: 0 });
    const url = await startServer(server);
    process.env.SANDBOXD_URL = url;
  });

  afterEach(async () => {
    process.env.SANDBOXD_URL = prevUrl;
    await stopServer(server);
  });

  it("creates remote sandbox and proxies run/extend/stop (old Sandbox interface)", async () => {
    const sandbox = await RemoteProvider.create();
    const handle = await sandbox.runCommand("echo", ["remote-ok"]);

    const out = await handle.stdout();
    const err = await handle.stderr();
    const { exitCode } = await handle.wait();

    expect(out).toBe("remote-ok\n");
    expect(err).toBe("");
    expect(exitCode).toBe(0);
    await expect(sandbox.extendTimeout(1234)).resolves.toBeUndefined();
    await expect(sandbox.stop()).resolves.toBeUndefined();
    await expect(sandbox.stop()).resolves.toBeUndefined(); // idempotent (404 ok)
  });
});

// ── C3.T3.3: file/domain API ──────────────────────────────────────────────────

describe("C3.T3.3: RemoteSandbox file API (writeFiles/downloadFile/mkDir)", () => {
  let server: ReturnType<typeof createServer>;
  let baseUrl: string;

  beforeEach(async () => {
    server = makeMockServer({ stdout: "", exitCode: 0 });
    baseUrl = await startServer(server);
  });
  afterEach(() => stopServer(server));

  it("writeFiles sends tar body to files:write endpoint", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    // Should not throw — mock server stores the body
    await expect(
      sb.writeFiles([{ path: "hello.txt", content: Buffer.from("hello") }]),
    ).resolves.toBeUndefined();
  });

  it("downloadFile fetches tar from files:download and extracts locally", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    await sb.writeFiles([{ path: "nested/out.txt", content: Buffer.from("downloaded-content") }]);

    const dst = join(tmpdir(), `test-dst-${Date.now()}`);
    await mkdir(dst, { recursive: true });
    const result = await sb.downloadFile(
      { path: "out.txt", cwd: "nested" },
      { path: "out.txt", cwd: dst },
      {
        mkdirRecursive: true,
      },
    );
    expect(typeof result).toBe("string");
    expect(await readFile(result as string, "utf8")).toBe("downloaded-content");
    await rm(dst, { recursive: true, force: true });
  });

  it("mkDir resolves without throw (delegates to runCommand mkdir)", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    await expect(sb.mkDir("some/dir")).resolves.toBeUndefined();
  });

  it("writeFiles/downloadFile reject traversal outside sandbox root", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    await expect(
      sb.writeFiles([{ path: "../escape.txt", content: Buffer.from("escape") }]),
    ).rejects.toThrow(/sandbox root/);
    await expect(
      sb.downloadFile(
        { path: "../escape.txt" },
        { path: "escape.txt", cwd: join(tmpdir(), `escape-${Date.now()}`) },
      ),
    ).rejects.toThrow(/sandbox root/);
  });
});

// ── C3.T5.4: idempotent stop ──────────────────────────────────────────────────

describe("C3.T5.4: RemoteSandbox.stop() idempotent (404 acceptable)", () => {
  let server: ReturnType<typeof createServer>;
  let baseUrl: string;

  beforeEach(async () => {
    server = makeMockServer({});
    baseUrl = await startServer(server);
  });
  afterEach(() => stopServer(server));

  it("stop() twice does not throw (404 on second DELETE is ok)", async () => {
    const sb = await createRemoteSandbox(baseUrl);
    await expect(sb.stop()).resolves.toBeUndefined();
    await expect(sb.stop()).resolves.toBeUndefined();
  });

  it("kill() forwards the requested signal to sandboxd", async () => {
    let seenSignal = "";
    await stopServer(server);
    server = makeMockServer({
      onKill: (signal) => {
        seenSignal = signal;
      },
    });
    baseUrl = await startServer(server);

    const sb = await createRemoteSandbox(baseUrl);
    const cmd = await sb.runCommand({ cmd: "sh", args: ["-c", "sleep 1"], detached: true });
    await cmd.kill("SIGKILL");
    expect(seenSignal).toBe("SIGKILL");
  });
});
