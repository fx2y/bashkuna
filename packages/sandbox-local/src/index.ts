import { spawn } from "node:child_process";
import type { CommandHandle, Sandbox, SandboxEvent, SandboxProvider } from "@bashkuna/core";

/** Queue-based async iterator merging stdout+stderr+exit into ordered SandboxEvents. */
function makeEventStream(cmd: string, args: string[]): { handle: CommandHandle } {
  const proc = spawn(cmd, args, { stdio: "pipe" });
  const queue: SandboxEvent[] = [];
  let done = false;
  let notify: (() => void) | null = null;

  const push = (e: SandboxEvent) => {
    queue.push(e);
    notify?.();
    notify = null;
  };

  proc.stdout?.on("data", (chunk: Buffer) => push({ type: "stdout", chunk: chunk.toString() }));
  proc.stderr?.on("data", (chunk: Buffer) => push({ type: "stderr", chunk: chunk.toString() }));
  proc.on("close", (code) => {
    push({ type: "exit", exitCode: code ?? 0 });
    done = true;
    notify?.();
    notify = null;
  });

  const handle: CommandHandle = {
    async *logs() {
      while (!done || queue.length > 0) {
        if (queue.length > 0) {
          // biome-ignore lint/style/noNonNullAssertion: queue.length>0 guarantees item exists
          yield queue.shift()!;
        } else {
          await new Promise<void>((r) => {
            notify = r;
          });
        }
      }
    },
    wait() {
      return new Promise((resolve) => {
        proc.on("close", (code) => resolve({ exitCode: code ?? 0 }));
        // handle already-closed
        if (done) resolve({ exitCode: proc.exitCode ?? 0 });
      });
    },
  };

  return { handle };
}

class LocalSandbox implements Sandbox {
  async runCommand(cmd: string, args: string[] = []): Promise<CommandHandle> {
    return makeEventStream(cmd, args).handle;
  }

  async extendTimeout(_ms: number): Promise<void> {
    // no-op: local provider has no timeout
  }

  async stop(): Promise<void> {
    // no-op: local processes are self-contained
  }
}

export const LocalProvider: SandboxProvider = {
  create: async () => new LocalSandbox(),
};
