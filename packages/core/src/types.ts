/**
 * Sandbox event emitted by log streams.
 * Aligned to Vercel Sandbox SDK event surface.
 */
export type SandboxEventType = "stdout" | "stderr" | "exit";

export interface SandboxEvent {
  type: SandboxEventType;
  chunk?: string;
  exitCode?: number;
}

/** Options passed to runner exec/spawn. */
export interface ExecOpts {
  cwd?: string;
  env?: Record<string, string>;
}

/** Buffered result of a completed command. */
export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/** Handle to a running command: streaming + buffered helpers. */
export interface CommandHandle {
  /** Async-iterable stream of events (stdout/stderr/exit). Multiple concurrent iterators supported. */
  logs(): AsyncIterable<SandboxEvent>;
  /** Resolves when the command exits. */
  wait(): Promise<{ exitCode: number }>;
  /** Kill the running process. Signal defaults to SIGTERM. */
  kill(signal?: "SIGTERM" | "SIGKILL"): Promise<void>;
  /** Collect all stdout as a string. Waits for process to complete. */
  stdout(): Promise<string>;
  /** Collect all stderr as a string. Waits for process to complete. */
  stderr(): Promise<string>;
}

/** Neutral runner contract. Core seam; zero host nouns. */
export interface Runner {
  /** Run a command and buffer all output. */
  exec(cmd: string, opts?: ExecOpts): Promise<ExecResult>;
  /** Spawn a command; returns a streaming handle immediately. */
  spawn(cmd: string, opts?: ExecOpts): Promise<CommandHandle>;
}

/** Context passed to Commands and MissingHooks; enables cross-command dispatch without importing runner. */
export interface CommandContext {
  /** Invoke another registered command by name. Depth-tracked: hook calls recurse at depth≥1 → notFound. */
  exec: (name: string) => Promise<ExecResult>;
  /** Call depth (0=top-level). Hook sees depth=1; further exec increments prevent infinite recursion. */
  depth: number;
}

/** Callable stored in the command registry. */
export type Command = (ctx: CommandContext) => Promise<ExecResult>;

/**
 * Missing-command fallback hook. Return null to fall through to notFound (exitCode 127).
 * Guard: invoked only at depth=0; hook's ctx.exec calls return notFound immediately.
 */
export type MissingHook = (
  cmd: string,
  ctx: CommandContext,
) => ExecResult | null | Promise<ExecResult | null>;

/**
 * @deprecated Use Runner instead. Will be removed in a future release.
 * Legacy sandbox instance mirroring Vercel Sandbox SDK: runCommand / extendTimeout / stop.
 */
export interface Sandbox {
  runCommand(cmd: string, args?: string[]): Promise<CommandHandle>;
  extendTimeout(ms: number): Promise<void>;
  stop(): Promise<void>;
}

/**
 * @deprecated Use Runner instead. Will be removed in a future release.
 * Legacy factory that creates sandbox instances.
 */
export interface SandboxProvider {
  create(): Promise<Sandbox>;
}

// ── C3 Contract uplift: Vercel-shape ISandbox/ICommand ──────────────────────

/** Structured log entry emitted by ICommand.logs(). Mirrors Vercel SDK LogEntry. */
export type LogEntry = { stream: "stdout" | "stderr"; data: string };

/** Object-form params for ISandbox.runCommand() overload (C3.T0.2 shim). */
export interface IRunCommandParams {
  cmd: string;
  args?: string[];
  cwd?: string;
  env?: Record<string, string>;
  sudo?: boolean;
  /** If true, return ICommand immediately without awaiting completion. */
  detached?: boolean;
  stdout?: NodeJS.WritableStream;
  stderr?: NodeJS.WritableStream;
  signal?: AbortSignal;
}

/**
 * Rich command handle. Mirrors Vercel Sandbox SDK Command interface.
 * logs() yields structured {stream,data} entries; wait() returns this+exitCode.
 */
export interface ICommand {
  readonly cmdId: string;
  readonly cwd: string;
  readonly startedAt: number;
  logs(opts?: { signal?: AbortSignal }): AsyncGenerator<LogEntry, void, void>;
  wait(opts?: { signal?: AbortSignal }): Promise<ICommand & { exitCode: number }>;
  stdout(opts?: { signal?: AbortSignal }): Promise<string>;
  stderr(opts?: { signal?: AbortSignal }): Promise<string>;
  output(s: "stdout" | "stderr" | "both", opts?: { signal?: AbortSignal }): Promise<string>;
  kill(signal?: "SIGTERM" | "SIGKILL", opts?: { abortSignal?: AbortSignal }): Promise<void>;
}

/**
 * Full sandbox contract. Mirrors Vercel Sandbox SDK ISandbox shape.
 * runCommand() supports string overload (positional) and object overload (IRunCommandParams).
 */
export interface ISandbox {
  readonly sandboxId: string;
  /** String overload (positional args, always non-detached). */
  runCommand(
    cmd: string,
    args?: string[],
    opts?: { signal?: AbortSignal },
  ): Promise<ICommand & { exitCode: number }>;
  /** Object overload: detached:true returns live ICommand; else returns ICommand+exitCode. */
  runCommand(p: IRunCommandParams): Promise<ICommand | (ICommand & { exitCode: number })>;
  mkDir(path: string, opts?: { signal?: AbortSignal }): Promise<void>;
  writeFiles(
    files: { path: string; content: Buffer }[],
    opts?: { signal?: AbortSignal },
  ): Promise<void>;
  downloadFile(
    src: { path: string; cwd?: string },
    dst: { path: string; cwd?: string },
    opts?: { mkdirRecursive?: boolean; signal?: AbortSignal },
  ): Promise<string | null>;
  /** Returns http://127.0.0.1:${mappedPort}; throws if port not declared at create. */
  domain(p: number): string;
  /** Create a snapshot of the current workdir; returns snapshotId for later restore. */
  snapshot(): Promise<{ snapshotId: string }>;
  stop(opts?: { blocking?: boolean }): Promise<void>;
  extendTimeout(ms: number): Promise<void>;
}
