import type { CommandHandle, ExecResult, SandboxEvent } from "@bashkuna/core";

/** Wrap a completed ExecResult into a non-streaming CommandHandle. Browser-safe. */
export function resultToHandle(result: ExecResult): CommandHandle {
  const events: SandboxEvent[] = [
    ...(result.stdout ? [{ type: "stdout" as const, chunk: result.stdout }] : []),
    ...(result.stderr ? [{ type: "stderr" as const, chunk: result.stderr }] : []),
    { type: "exit" as const, exitCode: result.exitCode },
  ];
  return {
    async *logs() {
      yield* events;
    },
    wait: () => Promise.resolve({ exitCode: result.exitCode }),
    kill: () => Promise.resolve(),
    stdout: () => Promise.resolve(result.stdout),
    stderr: () => Promise.resolve(result.stderr),
  };
}
