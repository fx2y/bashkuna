import { describe, expect, it } from "vitest";
import { LocalProvider } from "./index.js";

describe("LocalProvider", () => {
  it("create() returns a sandbox", async () => {
    const sandbox = await LocalProvider.create();
    expect(sandbox).toBeDefined();
    expect(typeof sandbox.runCommand).toBe("function");
    expect(typeof sandbox.extendTimeout).toBe("function");
    expect(typeof sandbox.stop).toBe("function");
  });

  it("runCommand echo: stdout + exit 0", async () => {
    const sandbox = await LocalProvider.create();
    const handle = await sandbox.runCommand("echo", ["hello"]);
    const events = [];
    for await (const e of handle.logs()) {
      events.push(e);
    }
    await sandbox.stop();
    expect(events.some((e) => e.type === "stdout" && e.chunk?.includes("hello"))).toBe(true);
    expect(events.some((e) => e.type === "exit" && e.exitCode === 0)).toBe(true);
  });

  it("runCommand: non-zero exit code propagated", async () => {
    const sandbox = await LocalProvider.create();
    const handle = await sandbox.runCommand("sh", ["-c", "exit 42"]);
    const { exitCode } = await handle.wait();
    await sandbox.stop();
    expect(exitCode).toBe(42);
  });

  it("extendTimeout is a no-op (no throw)", async () => {
    const sandbox = await LocalProvider.create();
    await expect(sandbox.extendTimeout(5000)).resolves.toBeUndefined();
    await sandbox.stop();
  });
});
