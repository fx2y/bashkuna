import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LocalSandbox } from "./adapters/local.js";
import type { Runner, Sandbox, SandboxEvent, SandboxProvider } from "./index.js";
import * as core from "./index.js";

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
        kill: async () => {},
        stdout: async () => "",
        stderr: async () => "",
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

  it("Runner interface is assignable", () => {
    const fakeRunner: Runner = {
      exec: async () => ({ stdout: "", stderr: "", exitCode: 0 }),
      spawn: async () => ({
        async *logs() {},
        wait: async () => ({ exitCode: 0 }),
        kill: async () => {},
        stdout: async () => "",
        stderr: async () => "",
      }),
    };
    expect(typeof fakeRunner.exec).toBe("function");
    expect(typeof fakeRunner.spawn).toBe("function");
  });
});

describe("@bashkuna/core – boundary guard (dist/core.js)", () => {
  it("dist/core.js contains no node-only tokens or adapter imports", () => {
    const distCore = resolve(__dirname, "../dist/core.js");
    let src: string;
    try {
      src = readFileSync(distCore, "utf8");
    } catch {
      // Not yet built; skip guard in typecheck-only mode.
      return;
    }
    const forbidden = /\bnode:|\bprocess\.|\bBuffer\b|@bashkuna\/sandbox/;
    expect(src).not.toMatch(forbidden);
  });
});

describe("@bashkuna/core – LocalSandbox guard rails", () => {
  it("sudo:true rejects deterministically (C3.R1)", async () => {
    const sb = new LocalSandbox();
    await expect(sb.runCommand({ cmd: "echo", args: ["hello"], sudo: true })).rejects.toThrow(
      /sudo is not supported by LocalSandbox/,
    );
    await sb.stop();
  });
});

// C0.T5.2 – API minimality lock (ST.C0.08)
// Locks the exported value surface of @bashkuna/core. Adding exports requires explicit RFC.
describe("@bashkuna/core – API minimality lock", () => {
  it("exported value keys are locked (update snapshot on intentional additions)", () => {
    expect(Object.keys(core).sort()).toMatchInlineSnapshot(`
      [
        "VercelSandboxCompat",
        "chainMissing",
        "createDispatcher",
        "notFound",
      ]
    `);
  });
});
