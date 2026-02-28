import { describe, expect, it } from "vitest";
import { LocalProvider, LocalRunner } from "./index.js";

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

describe("LocalRunner", () => {
  it("exec: captures stdout + exit 0", async () => {
    const runner = new LocalRunner();
    const result = await runner.exec("echo hello");
    expect(result.stdout.trim()).toBe("hello");
    expect(result.stderr).toBe("");
    expect(result.exitCode).toBe(0);
  });

  it("exec: non-zero exit code propagated", async () => {
    const runner = new LocalRunner();
    const result = await runner.exec("exit 42", { cwd: process.cwd() });
    expect(result.exitCode).toBe(42);
  });

  it("spawn: streams stdout events correctly", async () => {
    const runner = new LocalRunner();
    const handle = await runner.spawn("printf 'hello\\nworld'");
    const events = [];
    for await (const e of handle.logs()) {
      events.push(e);
    }
    const out = events
      .filter((e) => e.type === "stdout")
      .map((e) => e.chunk ?? "")
      .join("");
    expect(out).toContain("hello");
    expect(out).toContain("world");
  });

  it("spawn: stdout() helper collects all output after wait", async () => {
    const runner = new LocalRunner();
    const handle = await runner.spawn("echo collected");
    const out = await handle.stdout();
    expect(out.trim()).toBe("collected");
  });

  it("spawn: stderr() helper collects stderr after wait", async () => {
    const runner = new LocalRunner();
    const handle = await runner.spawn("echo errout >&2");
    const err = await handle.stderr();
    expect(err.trim()).toBe("errout");
  });

  it("spawn: kill() is safe no-op after process exits", async () => {
    const runner = new LocalRunner();
    const handle = await runner.spawn("echo done");
    await handle.wait();
    // kill after exit must not throw
    await expect(handle.kill()).resolves.toBeUndefined();
  });

  it("spawn: wait() resolves with correct exitCode", async () => {
    const runner = new LocalRunner();
    const handle = await runner.spawn("exit 7");
    const { exitCode } = await handle.wait();
    expect(exitCode).toBe(7);
  });
});
