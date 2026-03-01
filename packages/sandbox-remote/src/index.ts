import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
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

  async *logs(_opts?: { signal?: AbortSignal }): AsyncGenerator<LogEntry, void, void> {
    const url = endpoint(this.baseUrl, `sandboxes/${this.sandboxId}/commands/${this.cmdId}/logs`);
    const res = await fetch(url);
    if (!res.ok || !res.body) return;
    yield* parseSseStream(res.body, (code) => {
      this._exitCode = code;
    });
  }

  async wait(_opts?: { signal?: AbortSignal }): Promise<ICommand & { exitCode: number }> {
    if (this._exitCode !== undefined) {
      return Object.assign(this as ICommand, { exitCode: this._exitCode });
    }
    // Drain logs; parseSseStream sets _exitCode from done event
    for await (const _ of this.logs()) {
      // drain
    }
    return Object.assign(this as ICommand, { exitCode: this._exitCode ?? 0 });
  }

  async stdout(): Promise<string> {
    const chunks: string[] = [];
    for await (const e of this.logs()) {
      if (e.stream === "stdout") chunks.push(e.data);
    }
    return chunks.join("");
  }

  async stderr(): Promise<string> {
    const chunks: string[] = [];
    for await (const e of this.logs()) {
      if (e.stream === "stderr") chunks.push(e.data);
    }
    return chunks.join("");
  }

  async output(s: "stdout" | "stderr" | "both"): Promise<string> {
    const all: LogEntry[] = [];
    for await (const e of this.logs()) all.push(e);
    if (s === "both") return all.map((e) => e.data).join("");
    return all
      .filter((e) => e.stream === s)
      .map((e) => e.data)
      .join("");
  }

  async kill(): Promise<void> {
    // sandboxd v2 has no kill endpoint; noop
  }
}

// ── Tar helpers ───────────────────────────────────────────────────────────────

function runTar(args: string[], stdinBuf?: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const proc = spawn("tar", args, { stdio: ["pipe", "pipe", "pipe"] });
    const chunks: Buffer[] = [];
    proc.stdout?.on("data", (c: Buffer) => chunks.push(c));
    proc.on("close", (code) =>
      code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`tar exit ${code}`)),
    );
    proc.stdin?.end(stdinBuf ?? Buffer.alloc(0));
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
    _c?: { signal?: AbortSignal },
  ): Promise<ICommand | (ICommand & { exitCode: number })> {
    if (typeof a === "string") {
      return this._run({ cmd: a, args: b ?? [] }) as Promise<ICommand & { exitCode: number }>;
    }
    return this._run(a);
  }

  private async _run(p: IRunCommandParams): Promise<ICommand | (ICommand & { exitCode: number })> {
    const res = await requestJson<{ cmdId: string; startedAt: number; exitCode?: number }>(
      this.baseUrl,
      `sandboxes/${this.sandboxId}/commands`,
      {
        method: "POST",
        body: JSON.stringify({
          cmd: p.cmd,
          args: p.args ?? [],
          cwd: p.cwd,
          env: p.env,
          detached: p.detached ?? false,
        }),
      },
    );
    const cmd = new RemoteCommand(this.baseUrl, this.sandboxId, res);
    if (p.detached) return cmd;
    return Object.assign(cmd, { exitCode: res.exitCode ?? 0 });
  }

  async mkDir(path: string): Promise<void> {
    await this._run({ cmd: "mkdir", args: ["-p", path] });
  }

  async writeFiles(files: { path: string; content: Buffer }[]): Promise<void> {
    const tmp = await mkdtemp(join(tmpdir(), "rwf-"));
    try {
      for (const f of files) {
        const abs = join(tmp, f.path);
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
    const res = await fetch(
      endpoint(
        this.baseUrl,
        `sandboxes/${this.sandboxId}/files:download?path=${encodeURIComponent(src.path)}`,
      ),
    );
    if (!res.ok) return null;
    const tarBuf = Buffer.from(await res.arrayBuffer());
    const tmp = await mkdtemp(join(tmpdir(), "rdf-"));
    try {
      await runTar(["x", "-C", tmp], tarBuf);
      const dstAbs = join(dst.cwd ?? process.cwd(), dst.path);
      if (opts?.mkdirRecursive) await mkdir(dirname(dstAbs), { recursive: true });
      await copyFile(join(tmp, src.path), dstAbs);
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
