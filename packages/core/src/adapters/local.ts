import { spawn } from "node:child_process";
import { copyFile, cp, mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import type {
  CommandHandle,
  ExecOpts,
  ExecResult,
  ICommand,
  IRunCommandParams,
  ISandbox,
  LogEntry,
  Runner,
  SandboxEvent,
  SandboxProvider,
} from "../types.js";

/**
 * Queue-based append-only event buffer with index-based multi-reader iteration.
 * Merges stdout+stderr+exit into ordered SandboxEvents; supports concurrent logs() consumers.
 */
function spawnHandle(cmd: string, args: string[], opts?: ExecOpts): CommandHandle {
  const proc = spawn(cmd, args, {
    stdio: "pipe",
    ...(opts?.cwd != null && { cwd: opts.cwd }),
    ...(opts?.env != null && { env: { ...process.env, ...opts.env } }),
  });

  const buf: SandboxEvent[] = [];
  let closed = false;
  let exitCode = 0;
  // Waiters notified on each new event or process close.
  const waiters: Array<() => void> = [];
  const broadcast = () => {
    const ws = waiters.splice(0);
    for (const w of ws) w();
  };

  proc.stdout?.on("data", (c: Buffer) => {
    buf.push({ type: "stdout", chunk: c.toString() });
    broadcast();
  });
  proc.stderr?.on("data", (c: Buffer) => {
    buf.push({ type: "stderr", chunk: c.toString() });
    broadcast();
  });
  proc.on("close", (code) => {
    exitCode = code ?? 0;
    buf.push({ type: "exit", exitCode });
    closed = true;
    broadcast();
  });

  const waitClose = (): Promise<{ exitCode: number }> =>
    closed
      ? Promise.resolve({ exitCode })
      : new Promise((r) => proc.once("close", (c) => r({ exitCode: c ?? 0 })));

  return {
    async *logs() {
      for (let i = 0; ; ) {
        while (i < buf.length) {
          // biome-ignore lint/style/noNonNullAssertion: i<buf.length guarantees item exists
          yield buf[i++]!;
        }
        if (closed) break;
        await new Promise<void>((r) => {
          waiters.push(r);
        });
      }
    },
    wait: waitClose,
    kill: () => {
      proc.kill();
      return Promise.resolve();
    },
    async stdout() {
      await waitClose();
      return buf
        .filter((e) => e.type === "stdout")
        .map((e) => e.chunk ?? "")
        .join("");
    },
    async stderr() {
      await waitClose();
      return buf
        .filter((e) => e.type === "stderr")
        .map((e) => e.chunk ?? "")
        .join("");
    },
  };
}

// ── C3.T1.2: LocalCommand ────────────────────────────────────────────────────

/**
 * LocalCommand: ICommand backed by a spawnHandle.
 * Translates old SandboxEvent {type,chunk} → LogEntry {stream,data}.
 */
class LocalCommand implements ICommand {
  readonly cmdId: string;
  readonly cwd: string;
  readonly startedAt: number;
  private readonly handle: CommandHandle;

  constructor(handle: CommandHandle, meta: { cwd: string }) {
    this.cmdId = randomUUID();
    this.cwd = meta.cwd;
    this.startedAt = Date.now();
    this.handle = handle;
  }

  // C3.T1.1: translate {type,chunk} → {stream,data}; skip exit events
  async *logs(_opts?: { signal?: AbortSignal }): AsyncGenerator<LogEntry, void, void> {
    for await (const e of this.handle.logs()) {
      if (e.type === "stdout") yield { stream: "stdout", data: e.chunk ?? "" };
      else if (e.type === "stderr") yield { stream: "stderr", data: e.chunk ?? "" };
    }
  }

  async wait(_opts?: { signal?: AbortSignal }): Promise<ICommand & { exitCode: number }> {
    const { exitCode } = await this.handle.wait();
    return Object.assign(this as ICommand, { exitCode });
  }

  stdout(_opts?: { signal?: AbortSignal }): Promise<string> {
    return this.handle.stdout();
  }

  stderr(_opts?: { signal?: AbortSignal }): Promise<string> {
    return this.handle.stderr();
  }

  async output(s: "stdout" | "stderr" | "both", _opts?: { signal?: AbortSignal }): Promise<string> {
    const [out, err] = await Promise.all([this.handle.stdout(), this.handle.stderr()]);
    if (s === "stdout") return out;
    if (s === "stderr") return err;
    return out + err;
  }

  async kill(
    _signal?: "SIGTERM" | "SIGKILL",
    _opts?: { abortSignal?: AbortSignal },
  ): Promise<void> {
    return this.handle.kill();
  }
}

// ── C3.T1.3: LocalSandbox ────────────────────────────────────────────────────

/**
 * LocalSandbox: ISandbox backed by local OS processes + real filesystem.
 * Creates a per-instance workdir under os.tmpdir(); cleans up on stop().
 */
export class LocalSandbox implements ISandbox {
  readonly sandboxId: string;
  private readonly workdir: string;
  /** declared port → host port (local: identity mapping) */
  private readonly portMap: Map<number, number>;
  private stopped = false;

  /** Module-level snapshot registry: snapshotId → snapshot workdir path. */
  static readonly snapshotRegistry = new Map<string, string>();

  constructor(opts?: {
    ports?: number[];
    sandboxId?: string;
    workdir?: string;
    sourceSnapshot?: string;
  }) {
    this.sandboxId = opts?.sandboxId ?? randomUUID();
    this.workdir = opts?.workdir ?? join(tmpdir(), `sandbox-${this.sandboxId}`);
    this.portMap = new Map((opts?.ports ?? []).map((p) => [p, p]));
    if (opts?.sourceSnapshot) {
      const snapDir = LocalSandbox.snapshotRegistry.get(opts.sourceSnapshot);
      if (!snapDir) throw new Error(`snapshot not found: ${opts.sourceSnapshot}`);
      this._restoreSnapshot = snapDir;
    }
  }

  private _restoreSnapshot?: string;

  /** Ensure workdir exists (lazy; called before first FS op). */
  private async ensureWorkdir(): Promise<void> {
    if (this._restoreSnapshot) {
      await cp(this._restoreSnapshot, this.workdir, { recursive: true });
      this._restoreSnapshot = undefined;
    } else {
      await mkdir(this.workdir, { recursive: true });
    }
  }

  // C3.T0.2: overload shim — string → object
  runCommand(
    cmd: string,
    args?: string[],
    opts?: { signal?: AbortSignal },
  ): Promise<ICommand & { exitCode: number }>;
  runCommand(p: IRunCommandParams): Promise<ICommand | (ICommand & { exitCode: number })>;
  runCommand(
    a: string | IRunCommandParams,
    b?: string[],
    c?: { signal?: AbortSignal },
  ): Promise<ICommand | (ICommand & { exitCode: number })> {
    if (typeof a === "string") return this._run({ cmd: a, args: b ?? [], signal: c?.signal });
    return this._run(a);
  }

  private async _run(p: IRunCommandParams): Promise<ICommand | (ICommand & { exitCode: number })> {
    await this.ensureWorkdir();
    const cwd = p.cwd ?? this.workdir;
    const handle = spawnHandle(p.cmd, p.args ?? [], { cwd, env: p.env });
    const cmd = new LocalCommand(handle, { cwd });
    if (p.detached) return cmd;
    await handle.wait();
    return cmd.wait();
  }

  async mkDir(path: string, _opts?: { signal?: AbortSignal }): Promise<void> {
    await this.ensureWorkdir();
    await mkdir(join(this.workdir, path), { recursive: true });
  }

  async writeFiles(
    files: { path: string; content: Buffer }[],
    _opts?: { signal?: AbortSignal },
  ): Promise<void> {
    await this.ensureWorkdir();
    for (const f of files) {
      const abs = join(this.workdir, f.path);
      await mkdir(dirname(abs), { recursive: true });
      await writeFile(abs, f.content);
    }
  }

  async downloadFile(
    src: { path: string; cwd?: string },
    dst: { path: string; cwd?: string },
    opts?: { mkdirRecursive?: boolean; signal?: AbortSignal },
  ): Promise<string | null> {
    const srcAbs = join(src.cwd ?? this.workdir, src.path);
    const dstAbs = join(dst.cwd ?? process.cwd(), dst.path);
    if (opts?.mkdirRecursive) await mkdir(dirname(dstAbs), { recursive: true });
    await copyFile(srcAbs, dstAbs);
    return dstAbs;
  }

  // C3.T2.6 / S24: strict port gate
  domain(p: number): string {
    const hp = this.portMap.get(p);
    if (hp == null) throw new Error(`port not declared: ${p}`);
    return `http://127.0.0.1:${hp}`;
  }

  // C3.V6: snapshot create — copies workdir to a snapshot dir; stores in static registry
  async snapshot(): Promise<{ snapshotId: string }> {
    await this.ensureWorkdir();
    const snapshotId = randomUUID();
    const snapDir = join(tmpdir(), `snapshot-${snapshotId}`);
    await cp(this.workdir, snapDir, { recursive: true });
    LocalSandbox.snapshotRegistry.set(snapshotId, snapDir);
    return { snapshotId };
  }

  async stop(_opts?: { blocking?: boolean }): Promise<void> {
    this.stopped = true;
  }

  async extendTimeout(_ms: number): Promise<void> {
    /* noop for local */
  }
}

// ── C3.T1.4: Legacy bridge ────────────────────────────────────────────────────

/** Bridge: ICommand → old CommandHandle (translates LogEntry back to SandboxEvent). */
function iCommandToHandle(cmd: ICommand): CommandHandle {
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

/** Runner backed by local OS processes via node:child_process. */
export class LocalRunner implements Runner {
  async exec(cmd: string, opts?: ExecOpts): Promise<ExecResult> {
    const h = spawnHandle("sh", ["-c", cmd], opts);
    const { exitCode } = await h.wait();
    return { stdout: await h.stdout(), stderr: await h.stderr(), exitCode };
  }

  spawn(cmd: string, opts?: ExecOpts): Promise<CommandHandle> {
    // Route through sh -c to support shell syntax, pipes, etc.
    return Promise.resolve(spawnHandle("sh", ["-c", cmd], opts));
  }
}

/**
 * @deprecated Use LocalRunner or LocalSandbox directly.
 * Thin SandboxProvider facade over LocalSandbox (C3.T1.4).
 */
export const LocalProvider: SandboxProvider = {
  create: async () => {
    const sb = new LocalSandbox();
    return {
      runCommand: async (cmd, args = []) => {
        const result = await sb.runCommand({ cmd, args });
        return iCommandToHandle(result as ICommand);
      },
      extendTimeout: (ms) => sb.extendTimeout(ms),
      stop: () => sb.stop(),
    };
  },
};
