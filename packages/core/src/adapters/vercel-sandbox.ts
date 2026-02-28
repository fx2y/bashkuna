import type { CommandHandle, Runner, Sandbox } from "../types.js";

/**
 * VercelSandboxCompat: runner-backed compat adapter mirroring Vercel Sandbox SDK shape.
 * Accepts any Runner; lifecycle no-ops (extendTimeout/stop) are intentional.
 * @deprecated Use Runner/LocalRunner directly. This adapter exists for migration only.
 */
export class VercelSandboxCompat implements Sandbox {
  constructor(private readonly runner: Runner) {}

  runCommand(cmd: string, args: string[] = []): Promise<CommandHandle> {
    return this.runner.spawn([cmd, ...args].join(" "));
  }

  extendTimeout(_ms: number): Promise<void> {
    return Promise.resolve();
  }

  stop(): Promise<void> {
    return Promise.resolve();
  }
}
