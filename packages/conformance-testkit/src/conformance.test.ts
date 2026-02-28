import type { SandboxProvider } from "@bashkuna/core";
import { DockerProvider } from "@bashkuna/sandbox-docker";
/**
 * Conformance test runner.
 * Selects provider via PROVIDER env var (default: local).
 * Runs full defineConformanceSuite against the selected provider.
 */
import { LocalProvider } from "@bashkuna/sandbox-local";
import { defineConformanceSuite } from "./suite.js";

const providerKey = (process.env.PROVIDER ?? "local") as "local" | "docker";

const providers: Record<"local" | "docker", SandboxProvider> = {
  local: LocalProvider,
  docker: DockerProvider,
};

const provider = providers[providerKey];
if (!provider) throw new Error(`Unknown PROVIDER: ${providerKey}`);

defineConformanceSuite(provider, providerKey);
