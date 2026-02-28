// RemoteProvider: calls a remote sandboxd over HTTP.
// Stub – connects to SANDBOXD_URL env var.
import type { CommandHandle, Sandbox, SandboxEvent, SandboxProvider } from "@bashkuna/core";

class RemoteSandbox implements Sandbox {
  constructor(
    private readonly baseUrl: string,
    private readonly id: string,
  ) {}

  async runCommand(_cmd: string, _args: string[] = []): Promise<CommandHandle> {
    throw new Error("RemoteProvider: not yet implemented");
  }

  async extendTimeout(_ms: number): Promise<void> {
    // POST baseUrl/sandboxes/id/extendTimeout
  }

  async stop(): Promise<void> {
    // DELETE baseUrl/sandboxes/id
  }
}

export const RemoteProvider: SandboxProvider = {
  async create() {
    const baseUrl = process.env.SANDBOXD_URL ?? "http://127.0.0.1:8787";
    // POST baseUrl/sandboxes → { id }
    const id = "stub-remote-id";
    return new RemoteSandbox(baseUrl, id);
  },
};
