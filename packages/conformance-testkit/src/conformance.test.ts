import type { Runner, SandboxProvider } from "@bashkuna/core";
import { VercelSandboxCompat } from "@bashkuna/core";
import { LocalProvider, LocalRunner } from "@bashkuna/sandbox-local";
import { DockerProvider } from "@bashkuna/sandbox-docker";
/**
 * Conformance test runner.
 * Selects provider via PROVIDER env var (default: local).
 * Runs full defineConformanceSuite against the selected provider.
 * Also runs against VercelSandboxCompat (compat adapter over LocalRunner).
 */
import { defineConformanceSuite, defineRunnerParitySuite } from "./suite.js";

const providerKey = (process.env.PROVIDER ?? "local") as "local" | "docker";

const providers: Record<"local" | "docker", SandboxProvider> = {
  local: LocalProvider,
  docker: DockerProvider,
};

const provider = providers[providerKey];
if (!provider) throw new Error(`Unknown PROVIDER: ${providerKey}`);

defineConformanceSuite(provider, providerKey);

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
