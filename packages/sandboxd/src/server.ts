import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { cp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import type { ICommand, ISandbox } from "@bashkuna/core";
import { LocalSandbox } from "@bashkuna/core/adapters/local";

// ── C3.T2.1: State model ─────────────────────────────────────────────────────

type SandboxState = {
  sandbox: ISandbox;
  runtime: string;
  /** declared port → host port mapping */
  ports: Record<number, number>;
  /** cmdId → live ICommand handle */
  commands: Map<string, ICommand & { exitCode?: number }>;
  createdAt: number;
  ttl: number;
  /** snapshotId → snapshot workdir path */
  snapshots: Map<string, string>;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

const json = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const noContent = (res: ServerResponse): void => {
  res.writeHead(204);
  res.end();
};

const respond404 = (res: ServerResponse): void => {
  json(res, 404, { error: "not found" });
};

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const buf = await readBody(req);
  if (buf.length === 0) return {};
  return JSON.parse(buf.toString("utf8"));
}

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

// ── C3.T2.4: SSE log stream helper ───────────────────────────────────────────

async function streamLogs(res: ServerResponse, cmd: ICommand): Promise<void> {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  for await (const entry of cmd.logs()) {
    res.write(`event: ${entry.stream}\ndata: ${JSON.stringify(entry.data)}\n\n`);
  }
  // logs() exhausted means process exited; wait() resolves immediately for exitCode
  const { exitCode } = await cmd.wait();
  res.write(`event: done\ndata: ${JSON.stringify({ exitCode })}\n\n`);
  res.end();
}

// ── C3.T2.5: Tar file transfer helpers ───────────────────────────────────────

/** Extract incoming tar body into targetDir. Uses system tar. */
async function extractTar(body: Buffer, targetDir: string): Promise<void> {
  await mkdir(targetDir, { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const proc = spawn("tar", ["x", "-C", targetDir], { stdio: ["pipe", "pipe", "pipe"] });
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar exit ${code}`))));
    proc.stdin?.end(body);
  });
}

/** Pack path inside baseDir into a tar stream, pipe to response. */
async function packTar(res: ServerResponse, baseDir: string, relPath: string): Promise<void> {
  res.writeHead(200, { "Content-Type": "application/x-tar" });
  await new Promise<void>((resolve, reject) => {
    const proc = spawn("tar", ["c", "-C", baseDir, relPath], { stdio: ["ignore", "pipe", "pipe"] });
    proc.stdout?.pipe(res, { end: true });
    proc.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`tar exit ${code}`))));
  });
}

// ── C3.T2.1: Snapshot workdir path ───────────────────────────────────────────

const snapDir = (snapshotId: string) => join(tmpdir(), `snapshot-${snapshotId}`);

// ── Server factory ────────────────────────────────────────────────────────────

export function createSandboxdServer(): Server {
  const sandboxes = new Map<string, SandboxState>();

  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", "http://sandboxd.local");

      // ── GET /healthz ───────────────────────────────────────────────────────
      if (method === "GET" && url.pathname === "/healthz") {
        json(res, 200, { status: "ok" });
        return;
      }

      // ── POST /sandboxes ── C3.T2.2 ────────────────────────────────────────
      if (method === "POST" && url.pathname === "/sandboxes") {
        const body = await readJson(req);
        const runtime = isObj(body) && typeof body.runtime === "string" ? body.runtime : "node24";
        const declaredPorts: number[] =
          isObj(body) &&
          Array.isArray(body.ports) &&
          (body.ports as unknown[]).every(Number.isInteger)
            ? (body.ports as number[])
            : [];

        // C3.T2.7: source.type=snapshot → copy snapshot workdir
        let initialWorkdir: string | undefined;
        if (isObj(body) && isObj(body.source) && body.source.type === "snapshot") {
          const sid = body.source.snapshotId as string;
          // Find snapshot across all sandboxes
          for (const st of sandboxes.values()) {
            const snap = st.snapshots.get(sid);
            if (snap) {
              initialWorkdir = snap;
              break;
            }
          }
          if (!initialWorkdir) {
            json(res, 404, { error: `snapshot not found: ${sid}` });
            return;
          }
        }

        const sandboxId = randomUUID();
        const workdir = join(tmpdir(), `sandbox-${sandboxId}`);
        await mkdir(workdir, { recursive: true });

        // Copy snapshot workdir if restore
        if (initialWorkdir) await cp(initialWorkdir, workdir, { recursive: true });

        // C3.T2.6: identity port mapping (local: host port = declared port)
        const portMap = Object.fromEntries(declaredPorts.map((p) => [p, p])) as Record<
          number,
          number
        >;
        const sandbox = new LocalSandbox({ ports: declaredPorts, sandboxId, workdir });

        const state: SandboxState = {
          sandbox,
          runtime,
          ports: portMap,
          commands: new Map(),
          createdAt: Date.now(),
          ttl: 300_000,
          snapshots: new Map(),
        };
        sandboxes.set(sandboxId, state);
        json(res, 201, { sandboxId, ports: portMap });
        return;
      }

      const seg = url.pathname.split("/").filter(Boolean);
      if (seg[0] !== "sandboxes" || !seg[1]) {
        respond404(res);
        return;
      }

      const sandboxId = seg[1];
      const state = sandboxes.get(sandboxId);
      if (!state) {
        respond404(res);
        return;
      }

      // ── DELETE /sandboxes/:id ──────────────────────────────────────────────
      if (method === "DELETE" && seg.length === 2) {
        await state.sandbox.stop();
        sandboxes.delete(sandboxId);
        noContent(res);
        return;
      }

      // ── POST /sandboxes/:id/extend-timeout ────────────────────────────────
      if (method === "POST" && seg.length === 3 && seg[2] === "extend-timeout") {
        const body = await readJson(req);
        const ms = isObj(body) ? (body as { ms?: unknown }).ms : undefined;
        if (typeof ms !== "number" || !Number.isFinite(ms)) {
          json(res, 400, { error: "ms must be a finite number" });
          return;
        }
        await state.sandbox.extendTimeout(ms);
        noContent(res);
        return;
      }

      // ── POST /sandboxes/:id/commands ── C3.T2.3 ───────────────────────────
      if (method === "POST" && seg.length === 3 && seg[2] === "commands") {
        const body = await readJson(req);
        if (!isObj(body) || typeof body.cmd !== "string") {
          json(res, 400, { error: "body must include { cmd: string }" });
          return;
        }
        const {
          cmd,
          args = [],
          cwd,
          env,
          detached = false,
        } = body as {
          cmd: string;
          args?: unknown;
          cwd?: unknown;
          env?: unknown;
          detached?: unknown;
        };
        if (!isStringArray(args as unknown[])) {
          json(res, 400, { error: "args must be string[]" });
          return;
        }

        const icmd = await state.sandbox.runCommand({
          cmd,
          args: args as string[],
          cwd: typeof cwd === "string" ? cwd : undefined,
          env: isObj(env) ? (env as Record<string, string>) : undefined,
          detached: Boolean(detached),
        });

        const cmdId = (icmd as ICommand).cmdId;
        state.commands.set(cmdId, icmd as ICommand);

        // For non-detached, wait resolves with exitCode already done
        const exitCode =
          "exitCode" in icmd ? (icmd as ICommand & { exitCode: number }).exitCode : undefined;

        json(res, 201, { cmdId, startedAt: (icmd as ICommand).startedAt, exitCode });
        return;
      }

      // ── GET /sandboxes/:id/commands/:cmdId/logs ── C3.T2.4 ────────────────
      if (method === "GET" && seg.length === 5 && seg[2] === "commands" && seg[4] === "logs") {
        const cmdId = seg[3];
        const icmd = state.commands.get(cmdId);
        if (!icmd) {
          respond404(res);
          return;
        }
        await streamLogs(res, icmd);
        return;
      }

      // ── GET /sandboxes/:id/commands/:cmdId ────────────────────────────────
      if (method === "GET" && seg.length === 4 && seg[2] === "commands") {
        const cmdId = seg[3];
        const icmd = state.commands.get(cmdId);
        if (!icmd) {
          respond404(res);
          return;
        }
        const exitCode =
          "exitCode" in icmd ? (icmd as ICommand & { exitCode: number }).exitCode : undefined;
        json(res, 200, {
          cmdId: icmd.cmdId,
          startedAt: icmd.startedAt,
          ...(exitCode !== undefined && { exitCode }),
        });
        return;
      }

      // ── POST /sandboxes/:id/files:write ── C3.T2.5 ────────────────────────
      if (method === "POST" && seg.length === 3 && seg[2] === "files:write") {
        const body = await readBody(req);
        // Extract tar into sandbox workdir (via LocalSandbox's workdir path)
        // We reach into the sandbox's workdir via the state
        const sbWorkdir = join(tmpdir(), `sandbox-${sandboxId}`);
        await extractTar(body, sbWorkdir);
        json(res, 200, { ok: true });
        return;
      }

      // ── GET /sandboxes/:id/files:download?path=... ── C3.T2.5 ─────────────
      if (
        (method === "GET" || method === "POST") &&
        seg.length === 3 &&
        seg[2] === "files:download"
      ) {
        const relPath = url.searchParams.get("path") ?? ".";
        const sbWorkdir = join(tmpdir(), `sandbox-${sandboxId}`);
        await packTar(res, sbWorkdir, relPath);
        return;
      }

      // ── POST /sandboxes/:id/snapshots ── C3.T2.7 ──────────────────────────
      if (method === "POST" && seg.length === 3 && seg[2] === "snapshots") {
        const snapshotId = randomUUID();
        const srcWorkdir = join(tmpdir(), `sandbox-${sandboxId}`);
        const dstWorkdir = snapDir(snapshotId);
        await mkdir(dstWorkdir, { recursive: true });
        await cp(srcWorkdir, dstWorkdir, { recursive: true });
        state.snapshots.set(snapshotId, dstWorkdir);
        json(res, 201, { snapshotId });
        return;
      }

      respond404(res);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      json(res, 500, { error: message });
    }
  });
}
