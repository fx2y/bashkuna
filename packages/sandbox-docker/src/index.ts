// DockerProvider: runs commands inside a Docker container sandbox.
// Stub – full impl requires docker socket; Docker integration tested via test:docker.
import type { CommandHandle, Sandbox, SandboxEvent, SandboxProvider } from "@bashkuna/core";

class DockerSandbox implements Sandbox {
  constructor(private readonly containerId: string) {}

  async runCommand(_cmd: string, _args: string[] = []): Promise<CommandHandle> {
    throw new Error("DockerProvider: not yet implemented for test:docker env");
  }

  async extendTimeout(_ms: number): Promise<void> {}

  async stop(): Promise<void> {
    // docker rm -f this.containerId
  }
}

export const DockerProvider: SandboxProvider = {
  async create() {
    // docker run -d bashkuna-sandbox-image
    const containerId = "stub-container-id";
    return new DockerSandbox(containerId);
  },
};
