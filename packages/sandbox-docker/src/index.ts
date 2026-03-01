import type { ISandbox, SandboxProvider, Sandbox, CommandHandle } from "@bashkuna/core";
import { createRemoteSandbox } from "@bashkuna/sandbox-remote";

// ── C3.T4.2: Runtime image map and sandboxd URL policy ────────────────────────

/** Maps runtime key → Docker image tag used by sandboxd. */
export const DOCKER_RUNTIME_IMAGES: Record<string, string> = {
  node24: "node:24-slim",
  node22: "node:22-slim",
  node20: "node:20-slim",
  default: "node:24-slim",
};

/** Base URL for sandboxd inside docker-compose network. Overrideable via env. */
export const DOCKER_SANDBOXD_URL = (): string =>
  process.env.SANDBOXD_URL ?? "http://127.0.0.1:8787";

// ── C3.T4.1: Explicit DockerProvider factory ──────────────────────────────────

/**
 * Create an ISandbox backed by sandboxd running inside Docker.
 * C3.T4.3: tar file endpoints and snapshot cycle are handled transparently
 * by RemoteSandbox (HTTP API delegation to sandboxd).
 * C3.V6: accepts source option for snapshot restore.
 */
export async function createDockerSandbox(opts?: {
  ports?: number[];
  runtime?: string;
  baseUrl?: string;
  source?: { type: "snapshot"; snapshotId: string };
}): Promise<ISandbox> {
  const url = opts?.baseUrl ?? DOCKER_SANDBOXD_URL();
  const runtime = opts?.runtime ?? "node24";
  return createRemoteSandbox(url, { ports: opts?.ports ?? [], runtime, source: opts?.source });
}

/**
 * DockerProvider: SandboxProvider backward-compat shape backed by sandboxd over HTTP.
 * Uses createDockerSandbox (ISandbox) and bridges to legacy Sandbox/CommandHandle.
 */
export const DockerProvider: SandboxProvider = {
  async create(): Promise<Sandbox> {
    const sb = await createDockerSandbox();
    const legacy: Sandbox = {
      async runCommand(cmd: string, args: string[] = []): Promise<CommandHandle> {
        const icmd = await sb.runCommand(cmd, args);
        return {
          async *logs() {
            for await (const e of icmd.logs()) {
              yield { type: e.stream as "stdout" | "stderr", chunk: e.data };
            }
            const { exitCode } = await icmd.wait();
            yield { type: "exit", exitCode };
          },
          wait: async () => ({ exitCode: (await icmd.wait()).exitCode }),
          kill: () => icmd.kill(),
          stdout: () => icmd.stdout(),
          stderr: () => icmd.stderr(),
        };
      },
      extendTimeout: (ms) => sb.extendTimeout(ms),
      stop: () => sb.stop(),
    };
    return legacy;
  },
};
