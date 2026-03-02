/**
 * C5.T4.1: SandboxLike – minimal UI-facing client contract.
 * UI imports ONLY this interface; never provider internals.
 * Mirrors ISandbox/ICommand surface needed by studio actions.
 */
import type { LogEntry } from "@bashkuna/core";

/** Thin event stream abstraction for UI consumption. */
export interface SandboxLike {
  readonly providerId: string;
  readonly sandboxId: string;
  /** Run cmd; yield stdout/stderr LogEntry; resolves on exit. */
  runCommand(
    cmd: string,
    args?: string[],
    opts?: { signal?: AbortSignal },
  ): AsyncGenerator<LogEntry, number, void>;
  stop(): Promise<void>;
  snapshot?(): Promise<{ snapshotId: string }>;
}

/** Factory type – UI calls this to obtain a SandboxLike. */
export type SandboxFactory = () => Promise<SandboxLike>;
