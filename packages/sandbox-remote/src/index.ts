import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, posix, relative, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import type {
  CommandHandle,
  ICommand,
  IRunCommandParams,
  ISandbox,
  LogEntry,
  Sandbox,
  SandboxEvent,
  SandboxProvider,
} from "@bashkuna/core";

const ABORT_ERR = "AbortError";

function abortError(): Error {
  const err = new Error("operation aborted");
  err.name = ABORT_ERR;
  return err;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function emitTo(stream: NodeJS.WritableStream | undefined, chunk: string): void {
  stream?.write(chunk);
}

function resolveLocalPath(root: string, input: string): string {
  const abs = resolve(root, input);
  const rel = relative(root, abs);
  if (rel === "" || (!rel.startsWith("..") && !isAbsolute(rel))) return abs;
  throw new Error(`local path escapes root: ${input}`);
}

function normalizeSandboxSegment(input: string, kind: string): string {
  const normalized = posix.normalize(input === "" ? "." : input);
  if (posix.isAbsolute(normalized) || normalized === ".." || normalized.startsWith("../")) {
    throw new Error(`${kind} escapes sandbox root: ${input}`);
  }
  return normalized;
}

function resolveSandboxPath(path: string, cwd?: string): string {
  const base = cwd == null ? "." : normalizeSandboxSegment(cwd, "cwd");
  return normalizeSandboxSegment(posix.join(base, path), "path");
}

// ── Shared HTTP helpers ───────────────────────────────────────────────────────

const endpoint = (baseUrl: string, path: string): string =>
  new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString();

async function requestJson<T>(baseUrl: string, path: string, init: RequestInit): Promise<T> {
  const res = await fetch(endpoint(baseUrl, path), {
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`RemoteProvider request failed ${res.status}: ${body}`);
  }
  return (await res.json()) as T;
}

async function requestNoContent(
  baseUrl: string,
  path: string,
  init: RequestInit,
  extraOkStatus: number[] = [],
): Promise<void> {
  const res = await fetch(endpoint(baseUrl, path), init);
  if (!res.ok && !extraOkStatus.includes(res.status)) {
    const body = await res.text();
    throw new Error(`RemoteProvider request failed ${res.status}: ${body}`);
  }
}

// ── C3.T3.2: SSE stream parser ────────────────────────────────────────────────

/**
 * Parse text/event-stream from a ReadableStream body.
 * Yields LogEntry per stdout/stderr SSE event.
 * Calls onExitCode when the done event is received.
 */
async function* parseSseStream(
  body: ReadableStream<Uint8Array>,
  onExitCode: (code: number) => void,
): AsyncGenerator<LogEntry, void, void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let event = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    // biome-ignore lint/style/noNonNullAssertion: split always yields at least one element
    buf = lines.pop()!;
    for (const line of lines) {
      if (line.startsWith("event: ")) {
        event = line.slice(7).trim();
      } else if (line.startsWith("data: ") && event) {
        if (event === "done") {
          try {
            const d = JSON.parse(line.slice(6)) as { exitCode?: number };
            if (typeof d.exitCode === "number") onExitCode(d.exitCode);
          } catch {
            // ignore malformed done payload
          }
          reader.cancel();
          return;
        }
        if (event === "stdout" || event === "stderr") {
          const data = JSON.parse(line.slice(6)) as string;
          yield { stream: event as "stdout" | "stderr", data };
        }
        event = "";
      }
    }
  }
}

// ── C3.T3.1: RemoteCommand ────────────────────────────────────────────────────

/**
 * ICommand backed by a sandboxd cmdId.
 * C3.T3.1: proxy over cmdId instead of buffered ExecResult.
 * C3.T3.2: logs() streams SSE events incrementally.
 */
class RemoteCommand implements ICommand {
  readonly cmdId: string;
  readonly cwd: string;
  readonly startedAt: number;
  private _exitCode: number | undefined;

  constructor(
    private readonly baseUrl: string,
    private readonly sandboxId: string,
    meta: { cmdId: string; startedAt: number; exitCode?: number; cwd?: string },
  ) {
    this.cmdId = meta.cmdId;
    this.cwd = meta.cwd ?? "";
    this.startedAt = meta.startedAt;
    this._exitCode = meta.exitCode;
  }

  async collect(opts?: {
    signal?: AbortSignal;
    stdout?: NodeJS.WritableStream;
    stderr?: NodeJS.WritableStream;
  }): Promise<LogEntry[]> {
    const url = endpoint(this.baseUrl, `sandboxes/${this.sandboxId}/commands/${this.cmdId}/logs`);
    const res = await fetch(url, opts?.signal ? { signal: opts.signal } : undefined);
    if (!res.ok || !res.body) return [];
    const entries: LogEntry[] = [];
    for await (const entry of parseSseStream(res.body, (code) => {
      this._exitCode = code;
    })) {
      if (entry.stream === "stdout") emitTo(opts?.stdout, entry.data);
      else emitTo(opts?.stderr, entry.data);
      entries.push(entry);
    }
    return entries;
  }

  async waitForExit(opts?: {
    signal?: AbortSignal;
    stdout?: NodeJS.WritableStream;
    stderr?: NodeJS.WritableStream;
  }): Promise<ICommand & { exitCode: number }> {
    if (this._exitCode === undefined) await this.collect(opts);
    return Object.assign(this as ICommand, { exitCode: this._exitCode ?? 0 });
  }

  async *logs(_opts?: { signal?: AbortSignal }): AsyncGenerator<LogEntry, void, void> {
    const url = endpoint(this.baseUrl, `sandboxes/${this.sandboxId}/commands/${this.cmdId}/logs`);
    const res = await fetch(url, _opts?.signal ? { signal: _opts.signal } : undefined);
    if (!res.ok || !res.body) return;
    yield* parseSseStream(res.body, (code) => {
      this._exitCode = code;
    });
  }

  async wait(_opts?: { signal?: AbortSignal }): Promise<ICommand & { exitCode: number }> {
    return this.waitForExit({ signal: _opts?.signal });
  }

  async stdout(opts?: { signal?: AbortSignal }): Promise<string> {
    const entries = await this.collect({ signal: opts?.signal });
    return entries
      .filter((e) => e.stream === "stdout")
      .map((e) => e.data)
      .join("");
  }

  async stderr(opts?: { signal?: AbortSignal }): Promise<string> {
    const entries = await this.collect({ signal: opts?.signal });
    return entries
      .filter((e) => e.stream === "stderr")
      .map((e) => e.data)
      .join("");
  }

  async output(s: "stdout" | "stderr" | "both", opts?: { signal?: AbortSignal }): Promise<string> {
    const entries = await this.collect({ signal: opts?.signal });
    if (s === "both") return entries.map((e) => e.data).join("");
    return entries
      .filter((e) => e.stream === s)
      .map((e) => e.data)
      .join("");
  }

  async kill(signal: "SIGTERM" | "SIGKILL" = "SIGTERM"): Promise<void> {
    await requestNoContent(
      this.baseUrl,
      `sandboxes/${this.sandboxId}/commands/${this.cmdId}?signal=${encodeURIComponent(signal)}`,
      { method: "DELETE" },
      [404],
    );
  }
}

// ── Tar helpers ───────────────────────────────────────────────────────────────

function runTar(args: string[], stdinBuf?: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn("tar", args, { stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let settled = false;
    const settle = (cb: () => void) => {
      if (settled) return;
      settled = true;
      cb();
    };

    proc.once("error", (e) => settle(() => reject(e)));
    proc.stdout?.on("data", (c: Buffer) => out.push(c));
    proc.stderr?.on("data", (c: Buffer) => err.push(c));
    proc.once("close", (code, signal) =>
      settle(() => {
        if (code === 0) {
          resolve(Buffer.concat(out));
          return;
        }
        const stderr = Buffer.concat(err).toString("utf8").trim();
        const status = code == null ? `signal ${signal ?? "unknown"}` : `exit ${code}`;
        reject(new Error(stderr ? `tar ${status}: ${stderr}` : `tar ${status}`));
      }),
    );

    const stdin = proc.stdin;
    if (!stdin) return;
    // tar may exit before reading stdin; ignore broken-pipe races.
    stdin.once("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "EPIPE" || e.code === "ERR_STREAM_DESTROYED") return;
      settle(() => reject(e));
    });
    stdin.end(stdinBuf ?? Buffer.alloc(0));
  });
}

// ── C3.T3.1: RemoteSandbox ────────────────────────────────────────────────────

/**
 * RemoteSandbox: ISandbox over sandboxd REST/SSE API.
 * C3.T3.1: runCommand returns RemoteCommand (cmdId proxy, not buffered ExecResult).
 */
class RemoteSandbox implements ISandbox {
  readonly sandboxId: string;
  private readonly portMap: Map<number, number>;

  constructor(
    private readonly baseUrl: string,
    meta: { sandboxId: string; ports: Record<string, number> },
  ) {
    this.sandboxId = meta.sandboxId;
    this.portMap = new Map(Object.entries(meta.ports).map(([k, v]) => [Number(k), v]));
  }

  runCommand(
    cmd: string,
    args?: string[],
    _opts?: { signal?: AbortSignal },
  ): Promise<ICommand & { exitCode: number }>;
  runCommand(p: IRunCommandParams): Promise<ICommand | (ICommand & { exitCode: number })>;
  runCommand(
    a: string | IRunCommandParams,
    b?: string[],
    c?: { signal?: AbortSignal },
  ): Promise<ICommand | (ICommand & { exitCode: number })> {
    if (typeof a === "string") {
      return this._run({
        cmd: a,
        args: b ?? [],
        signal: c?.signal,
      }) as Promise<ICommand & { exitCode: number }>;
    }
    return this._run(a);
  }

  private async _run(p: IRunCommandParams): Promise<ICommand | (ICommand & { exitCode: number })> {
    if (p.sudo) throw new Error("sudo is not supported by RemoteSandbox");
    throwIfAborted(p.signal);
    const detached = p.detached || p.signal != null || p.stdout != null || p.stderr != null;
    const res = await requestJson<{ cmdId: string; startedAt: number; exitCode?: number }>(
      this.baseUrl,
      `sandboxes/${this.sandboxId}/commands`,
      {
        method: "POST",
        body: JSON.stringify({
          cmd: p.cmd,
          args: p.args ?? [],
          cwd: p.cwd == null ? undefined : normalizeSandboxSegment(p.cwd, "cwd"),
          env: p.env,
          detached,
        }),
      },
    );
    const cmd = new RemoteCommand(this.baseUrl, this.sandboxId, {
      ...res,
      cwd: p.cwd == null ? "" : normalizeSandboxSegment(p.cwd, "cwd"),
    });
    if (p.signal) {
      p.signal.addEventListener(
        "abort",
        () => {
          void cmd.kill("SIGTERM").catch(() => {
            /* ignore abort race */
          });
        },
        { once: true },
      );
    }
    if (p.detached) {
      if (p.stdout || p.stderr) {
        void cmd.collect({ signal: p.signal, stdout: p.stdout, stderr: p.stderr }).catch(() => {
          /* best-effort tee for detached mode */
        });
      }
      return cmd;
    }
    if (detached) {
      return cmd.waitForExit({ signal: p.signal, stdout: p.stdout, stderr: p.stderr });
    }
    return Object.assign(cmd, { exitCode: res.exitCode ?? 0 });
  }

  async mkDir(path: string): Promise<void> {
    await this._run({ cmd: "mkdir", args: ["-p", normalizeSandboxSegment(path, "path")] });
  }

  async writeFiles(files: { path: string; content: Buffer }[]): Promise<void> {
    const tmp = await mkdtemp(join(tmpdir(), "rwf-"));
    try {
      for (const f of files) {
        const normalized = normalizeSandboxSegment(f.path, "path");
        const abs = resolveLocalPath(tmp, normalized);
        await mkdir(dirname(abs), { recursive: true });
        await writeFile(abs, f.content);
      }
      const tarBuf = await runTar(["c", "-C", tmp, "."]);
      const res = await fetch(endpoint(this.baseUrl, `sandboxes/${this.sandboxId}/files:write`), {
        method: "POST",
        body: new Uint8Array(tarBuf),
        headers: { "content-type": "application/x-tar" },
      });
      if (!res.ok) throw new Error(`files:write failed ${res.status}`);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }

  async downloadFile(
    src: { path: string; cwd?: string },
    dst: { path: string; cwd?: string },
    opts?: { mkdirRecursive?: boolean },
  ): Promise<string | null> {
    const remotePath = resolveSandboxPath(src.path, src.cwd);
    const res = await fetch(
      endpoint(
        this.baseUrl,
        `sandboxes/${this.sandboxId}/files:download?path=${encodeURIComponent(remotePath)}`,
      ),
    );
    if (!res.ok) return null;
    const tarBuf = Buffer.from(await res.arrayBuffer());
    const tmp = await mkdtemp(join(tmpdir(), "rdf-"));
    try {
      await runTar(["x", "-C", tmp], tarBuf);
      const dstAbs = join(dst.cwd ?? process.cwd(), dst.path);
      if (opts?.mkdirRecursive) await mkdir(dirname(dstAbs), { recursive: true });
      await copyFile(resolveLocalPath(tmp, remotePath), dstAbs);
      return dstAbs;
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }

  /** Returns http://127.0.0.1:${mappedPort}; throws if port not declared at create. */
  domain(p: number): string {
    const hp = this.portMap.get(p);
    if (hp == null) throw new Error(`port not declared: ${p}`);
    return `http://127.0.0.1:${hp}`;
  }

  // C3.V6: snapshot create — POST /sandboxes/:id/snapshots
  async snapshot(): Promise<{ snapshotId: string }> {
    return requestJson<{ snapshotId: string }>(
      this.baseUrl,
      `sandboxes/${this.sandboxId}/snapshots`,
      { method: "POST" },
    );
  }

  async extendTimeout(ms: number): Promise<void> {
    await requestNoContent(this.baseUrl, `sandboxes/${this.sandboxId}/extend-timeout`, {
      method: "POST",
      body: JSON.stringify({ ms }),
      headers: { "content-type": "application/json" },
    });
  }

  async stop(): Promise<void> {
    await requestNoContent(
      this.baseUrl,
      `sandboxes/${this.sandboxId}`,
      { method: "DELETE" },
      [404],
    );
  }
}

// ── Legacy backward-compat bridge ─────────────────────────────────────────────

/** Bridge ICommand → old CommandHandle for SandboxProvider backward compat. */
function iCmdToHandle(cmd: ICommand): CommandHandle {
  return {
    async *logs(): AsyncIterable<SandboxEvent> {
      for await (const e of cmd.logs()) {
        yield { type: e.stream, chunk: e.data };
      }
      const { exitCode } = await cmd.wait();
      yield { type: "exit", exitCode };
    },
    wait: async () => ({ exitCode: (await cmd.wait()).exitCode }),
    kill: () => cmd.kill(),
    stdout: () => cmd.stdout(),
    stderr: () => cmd.stderr(),
  };
}

// ── Public API ─────────────────────────────────────────────────────────────────

/**
 * Create a RemoteSandbox (ISandbox) against the given sandboxd base URL.
 * C3.T3.1: returns cmdId-proxy (RemoteSandbox) not buffered-ExecResult wrapper.
 * C3.V6: accepts source.type=snapshot to restore from an existing snapshot.
 */
export async function createRemoteSandbox(
  baseUrl: string,
  opts?: { ports?: number[]; runtime?: string; source?: { type: "snapshot"; snapshotId: string } },
): Promise<RemoteSandbox> {
  const body: Record<string, unknown> = {
    runtime: opts?.runtime ?? "node24",
    ports: opts?.ports ?? [],
  };
  if (opts?.source) body.source = opts.source;
  const created = await requestJson<{ sandboxId: string; ports: Record<string, number> }>(
    baseUrl,
    "sandboxes",
    {
      method: "POST",
      body: JSON.stringify(body),
    },
  );
  return new RemoteSandbox(baseUrl, created);
}

/**
 * @deprecated Use createRemoteSandbox instead.
 * SandboxProvider (old Sandbox interface) for conformance backward compat.
 */
export const RemoteProvider: SandboxProvider = {
  async create() {
    const baseUrl = process.env.SANDBOXD_URL ?? "http://127.0.0.1:8787";
    const sb = await createRemoteSandbox(baseUrl);
    const legacy: Sandbox = {
      async runCommand(cmd: string, args: string[] = []): Promise<CommandHandle> {
        const icmd = await sb.runCommand({ cmd, args });
        return iCmdToHandle(icmd as ICommand);
      },
      extendTimeout: (ms) => sb.extendTimeout(ms),
      stop: () => sb.stop(),
    };
    return legacy;
  },
};
