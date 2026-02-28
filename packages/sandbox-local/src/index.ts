import { spawn } from "node:child_process";
import type { CommandHandle, Sandbox, SandboxEvent, SandboxProvider } from "@bashkuna/core";

/**
 * Append-only event buffer with index-based multi-reader iteration.
 * Merges stdout+stderr+exit; concurrent logs() consumers each track own index.
 */
function makeEventStream(cmd: string, args: string[]): { handle: CommandHandle } {
  const proc = spawn(cmd, args, { stdio: "pipe" });
  const buf: SandboxEvent[] = [];
  let closed = false;
  let exitCode = 0;
  const waiters: Array<() => void> = [];
  const broadcast = () => {
    const ws = waiters.splice(0);
    for (const w of ws) w();
  };

  proc.stdout?.on("data", (chunk: Buffer) => {
    buf.push({ type: "stdout", chunk: chunk.toString() });
    broadcast();
  });
  proc.stderr?.on("data", (chunk: Buffer) => {
    buf.push({ type: "stderr", chunk: chunk.toString() });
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

  const handle: CommandHandle = {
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
