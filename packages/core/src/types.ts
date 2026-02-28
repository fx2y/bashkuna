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
  /** Kill the running process. May be a no-op for some runners. */
  kill(): Promise<void>;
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
