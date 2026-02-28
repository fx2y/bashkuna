import type { SandboxProvider } from "@bashkuna/core";
import { VercelSandboxCompat } from "@bashkuna/core";
import { LocalProvider, LocalRunner } from "@bashkuna/sandbox-local";
import { DockerProvider } from "@bashkuna/sandbox-docker";
/**
 * Conformance test runner.
 * Selects provider via PROVIDER env var (default: local).
 * Runs full defineConformanceSuite against the selected provider.
 * Also runs against VercelSandboxCompat (compat adapter over LocalRunner).
 */
import { defineConformanceSuite } from "./suite.js";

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
