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

/** Handle to a running command inside a sandbox. */
export interface CommandHandle {
  /** Async-iterable stream of events (stdout/stderr/exit). */
  logs(): AsyncIterable<SandboxEvent>;
  /** Resolves when the command exits. */
  wait(): Promise<{ exitCode: number }>;
}

/**
 * Sandbox instance.
 * Surface mirrors Vercel Sandbox SDK: runCommand / extendTimeout / stop.
 */
export interface Sandbox {
  runCommand(cmd: string, args?: string[]): Promise<CommandHandle>;
  extendTimeout(ms: number): Promise<void>;
  stop(): Promise<void>;
}

/** Factory that creates sandbox instances. */
export interface SandboxProvider {
  create(): Promise<Sandbox>;
}
