import type { Runner, SandboxProvider } from "@bashkuna/core";
import { VercelSandboxCompat } from "@bashkuna/core";
import { LocalProvider, LocalRunner } from "@bashkuna/sandbox-local";
import { LocalSandbox } from "@bashkuna/core/adapters/local";
import { DockerProvider, createDockerSandbox } from "@bashkuna/sandbox-docker";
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

const providerKey = (process.env.PROVIDER ?? "local") as "local" | "docker";

const providerMatrix: Record<
  "local" | "docker",
  { provider: SandboxProvider; capability: ProviderCapability }
> = {
  local: { provider: LocalProvider, capability: "full" },
  docker: { provider: DockerProvider, capability: "full" },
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

// ── C3.E5 / C3.T5.1: ISandbox conformance (C3.V1 overload parity gate) ───────
// Covers: overloads, detached wait, log ordering, file IO, domain gate.

const isandboxCapability = selected.capability; // inherit from provider matrix
const isandboxFactory =
  providerKey === "docker"
    ? () => createDockerSandbox()
    : () => Promise.resolve(new LocalSandbox());

defineISandboxSuite(isandboxFactory, providerKey, isandboxCapability);
