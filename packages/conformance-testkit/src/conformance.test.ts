import type { Runner, SandboxProvider } from "@bashkuna/core";
import { VercelSandboxCompat } from "@bashkuna/core";
import { LocalProvider, LocalRunner } from "@bashkuna/sandbox-local";
import { LocalSandbox } from "@bashkuna/core/adapters/local";
import { DockerProvider, createDockerSandbox } from "@bashkuna/sandbox-docker";
import { createRemoteSandbox } from "@bashkuna/sandbox-remote";
/**
 * Conformance test runner.
 * Selects provider via PROVIDER env var (default: local).
 * Runs full defineConformanceSuite against the selected provider.
 * Also runs against VercelSandboxCompat (compat adapter over LocalRunner).
 */
import {
  defineConformanceSuite,
  defineISandboxSuite,
  defineRunnerParitySuite,
  type ProviderCapability,
} from "./suite.js";

// ── C3.T5.2: strict capability gate — non-full providers are rejected ──────────
const providerKey = (process.env.PROVIDER ?? "local") as "local" | "docker" | "remote";

const SANDBOXD_URL = process.env.SANDBOXD_URL ?? "http://127.0.0.1:8787";

const providerMatrix: Record<
  "local" | "docker" | "remote",
  { provider: SandboxProvider; capability: ProviderCapability }
> = {
  local: { provider: LocalProvider, capability: "full" },
  docker: { provider: DockerProvider, capability: "full" },
  remote: {
    provider: {
      create: async () => {
        const sb = await createRemoteSandbox(SANDBOXD_URL);
        return {
          runCommand: async (cmd: string, args: string[] = []) => {
            const icmd = await sb.runCommand({ cmd, args });
            return {
              async *logs() {
                for await (const e of (icmd as import("@bashkuna/core").ICommand).logs())
                  yield { type: e.stream as "stdout" | "stderr", chunk: e.data };
                const { exitCode } = await (icmd as import("@bashkuna/core").ICommand).wait();
                yield { type: "exit" as const, exitCode };
              },
              wait: async () => ({
                exitCode: (await (icmd as import("@bashkuna/core").ICommand).wait()).exitCode,
              }),
              kill: () => (icmd as import("@bashkuna/core").ICommand).kill(),
              stdout: () => (icmd as import("@bashkuna/core").ICommand).stdout(),
              stderr: () => (icmd as import("@bashkuna/core").ICommand).stderr(),
            };
          },
          extendTimeout: (ms: number) => sb.extendTimeout(ms),
          stop: () => sb.stop(),
        };
      },
    },
    capability: "full",
  },
};

const selected = providerMatrix[providerKey];
if (!selected) throw new Error(`Unknown PROVIDER: ${providerKey}`);
if (selected.capability !== "full") {
  throw new Error(
    `PROVIDER=${providerKey} capability=${selected.capability}; set full capability or do not use this provider in required conformance.`,
  );
}

defineConformanceSuite(selected.provider, providerKey, selected.capability);

// ── VercelSandboxCompat parity (C0.T3.1) ──────────────────────────────────
// Verifies compat adapter maintains full behavioral parity with LocalProvider.
const vercelCompatProvider: SandboxProvider = {
  create: async () => new VercelSandboxCompat(new LocalRunner()),
};
defineConformanceSuite(vercelCompatProvider, "vercel-compat");

// ── Runner parity (C0.T5.1) ───────────────────────────────────────────────
// LocalRunner vs VercelSandboxCompat (wrapped as Runner) must produce identical outputs.
const vercelAsRunner: Runner = {
  exec: async (cmd) => {
    const sb = new VercelSandboxCompat(new LocalRunner());
    const h = await sb.runCommand("sh", ["-c", cmd]);
    const [stdout, stderr, { exitCode }] = await Promise.all([h.stdout(), h.stderr(), h.wait()]);
    return { stdout, stderr, exitCode };
  },
  spawn: (cmd, opts) => new LocalRunner().spawn(cmd, opts),
};
defineRunnerParitySuite(new LocalRunner(), vercelAsRunner, "local-vs-vercel-compat");

// ── C3.E5 / C3.T5.1: ISandbox conformance (C3.V1..V6 gate) ──────────────────
// Covers: overloads, detached wait, log ordering, file IO, domain gate, snapshot cycle.

const isandboxCapability = selected.capability; // inherit from provider matrix

const isandboxFactory =
  providerKey === "docker"
    ? () => createDockerSandbox()
    : providerKey === "remote"
      ? () => createRemoteSandbox(SANDBOXD_URL)
      : () => Promise.resolve(new LocalSandbox());

const isandboxPortedFactory =
  providerKey === "docker"
    ? (ports: number[]) => createDockerSandbox({ ports })
    : providerKey === "remote"
      ? (ports: number[]) => createRemoteSandbox(SANDBOXD_URL, { ports })
      : (ports: number[]) => Promise.resolve(new LocalSandbox({ ports }));

const isandboxSnapshotFactory =
  providerKey === "docker"
    ? (sid: string) => createDockerSandbox({ source: { type: "snapshot", snapshotId: sid } })
    : providerKey === "remote"
      ? (sid: string) =>
          createRemoteSandbox(SANDBOXD_URL, { source: { type: "snapshot", snapshotId: sid } })
      : (sid: string) => Promise.resolve(new LocalSandbox({ sourceSnapshot: sid }));

defineISandboxSuite(isandboxFactory, providerKey, isandboxCapability, {
  portedFactory: isandboxPortedFactory,
  snapshotFactory: isandboxSnapshotFactory,
});
