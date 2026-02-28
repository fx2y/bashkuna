import { describe, expect, it } from "vitest";
import type { Sandbox, SandboxEvent, SandboxProvider } from "./index.js";

describe("@bashkuna/core – type contracts", () => {
  it("SandboxEvent type is correct shape", () => {
    const e: SandboxEvent = { type: "stdout", chunk: "hello" };
    expect(e.type).toBe("stdout");
    expect(e.chunk).toBe("hello");
  });

  it("SandboxProvider interface is assignable", () => {
    // Verify structural compatibility – fake provider satisfies interface
    const fakeSandbox: Sandbox = {
      runCommand: async () => ({
        async *logs() {},
        wait: async () => ({ exitCode: 0 }),
      }),
      extendTimeout: async () => {},
      stop: async () => {},
    };

    const fakeProvider: SandboxProvider = {
      create: async () => fakeSandbox,
    };

    expect(typeof fakeProvider.create).toBe("function");
  });

  it("exit event has exitCode", () => {
    const e: SandboxEvent = { type: "exit", exitCode: 42 };
    expect(e.exitCode).toBe(42);
  });
});
