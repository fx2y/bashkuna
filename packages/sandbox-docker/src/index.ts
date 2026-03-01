import type { SandboxProvider } from "@bashkuna/core";
import { RemoteProvider } from "@bashkuna/sandbox-remote";

/**
 * DockerProvider delegates to sandboxd over HTTP.
 * docker-compose brings up sandboxd; this provider only owns transport wiring.
 */
export const DockerProvider: SandboxProvider = {
  create: () => RemoteProvider.create(),
};
