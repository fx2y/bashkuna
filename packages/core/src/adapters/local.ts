import { spawn } from "node:child_process";
import type {
  CommandHandle,
  ExecOpts,
  ExecResult,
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
 * @deprecated Use LocalRunner directly.
 * Legacy SandboxProvider wrapper for backward compatibility.
 */
export const LocalProvider: SandboxProvider = {
  create: async () => ({
    // Bypass sh -c to preserve cmd/args structure (avoids shell re-parsing).
    runCommand: (cmd, args = []) => Promise.resolve(spawnHandle(cmd, args)),
    extendTimeout: async () => {},
    stop: async () => {},
  }),
};
