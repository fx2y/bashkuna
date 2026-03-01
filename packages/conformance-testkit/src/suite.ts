import type {
  ISandbox,
  ICommand,
  LogEntry,
  Runner,
  SandboxEvent,
  SandboxProvider,
} from "@bashkuna/core";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";

export type ProviderCapability = "full" | "stub" | "skip";

/**
 * Defines the full conformance suite against a SandboxProvider.
 * Run this function inside a vitest describe block.
 * Covers: lifecycle, log-streaming, encoding, Vercel-compat adapter smoke,
 *         behavior matrix (no-op semantics, runCommand stdout(), stop idempotent).
 */
export function defineConformanceSuite(
  provider: SandboxProvider,
  label: string,
  capability: ProviderCapability = "full",
): void {
  if (capability !== "full") {
    describe(`conformance [${label}]`, () => {
      it.skip(`provider capability=${capability}; full conformance not required`, () => {});
    });
    return;
  }

  describe(`conformance [${label}]`, () => {
    // ── lifecycle ──────────────────────────────────────────────────────────
    it("lifecycle: create→runCommand→extendTimeout→stop (no throw)", async () => {
      const sandbox = await provider.create();
      const handle = await sandbox.runCommand("echo", ["hello"]);
      await sandbox.extendTimeout(5_000);
      const { exitCode } = await handle.wait();
      await sandbox.stop();
      expect(exitCode).toBe(0);
    });

    // ── log streaming ──────────────────────────────────────────────────────
    it("log streaming: emits stdout events with non-empty chunk", async () => {
      const sandbox = await provider.create();
      const handle = await sandbox.runCommand("echo", ["hello"]);
      const events: SandboxEvent[] = [];
      for await (const e of handle.logs()) {
        events.push(e);
      }
      await sandbox.stop();
      expect(events.some((e) => e.type === "stdout" && (e.chunk?.length ?? 0) > 0)).toBe(true);
    });

    // ── encoding ───────────────────────────────────────────────────────────
    it("encoding: UTF-8 torture (CJK+emoji+SMP)", async () => {
      const torture = "CJK✓🙂𝄞";
      const sandbox = await provider.create();
      const handle = await sandbox.runCommand("printf", ["%s", torture]);
      const events: SandboxEvent[] = [];
      for await (const e of handle.logs()) {
        events.push(e);
      }
      await sandbox.stop();
      const out = events
        .filter((e) => e.type === "stdout")
        .map((e) => e.chunk ?? "")
        .join("");
      expect(out).toContain(torture);
    });

    // ── exit code propagation ──────────────────────────────────────────────
    it("exit code: non-zero propagated correctly", async () => {
      const sandbox = await provider.create();
      const handle = await sandbox.runCommand("sh", ["-c", "exit 42"]);
      const { exitCode } = await handle.wait();
      await sandbox.stop();
      expect(exitCode).toBe(42);
    });

    // ── Vercel adapter smoke ───────────────────────────────────────────────
    it("adapter smoke: create→runCommand→extendTimeout→stop (Vercel shape)", async () => {
      // Vercel Sandbox SDK contract: no throw across full lifecycle
      const sandbox = await provider.create();
      await expect(
        (async () => {
          const handle = await sandbox.runCommand("echo", ["vercel-compat"]);
          await sandbox.extendTimeout(1_000);
          await handle.wait();
          await sandbox.stop();
        })(),
      ).resolves.toBeUndefined();
    });

    // ── SandboxOptions behavior matrix (C0.T3.3) ──────────────────────────
    // Locks the no-op semantics of extendTimeout and stop; runCommand stdout() contract.

    it("behavior matrix: extendTimeout returns undefined (is no-op)", async () => {
      const sandbox = await provider.create();
      const result = await sandbox.extendTimeout(9_999);
      await sandbox.stop();
      expect(result).toBeUndefined();
    });

    it("behavior matrix: stop returns undefined (is no-op)", async () => {
      const sandbox = await provider.create();
      const result = await sandbox.stop();
      expect(result).toBeUndefined();
    });

    it("behavior matrix: stop is idempotent (safe to call multiple times)", async () => {
      const sandbox = await provider.create();
      await sandbox.stop();
      await expect(sandbox.stop()).resolves.toBeUndefined();
    });

    it("behavior matrix: runCommand stdout() collects full output", async () => {
      const sandbox = await provider.create();
      const handle = await sandbox.runCommand("echo", ["matrix-check"]);
      const out = await handle.stdout();
      await sandbox.stop();
      expect(out.trim()).toBe("matrix-check");
    });
  });
}

/**
 * Runner parity suite (C0.T5.1): asserts two Runner impls produce identical output.
 * Deterministic scripts: stdout, UTF-8, exit code, stderr.
 * Usage: defineRunnerParitySuite(new LocalRunner(), vercelAsRunner, "local-vs-vercel-compat")
 */
export function defineRunnerParitySuite(a: Runner, b: Runner, label: string): void {
  // ST.C0.09: compare exec output across runners for deterministic scripts
  const cases: [string, string][] = [
    ["echo-stdout", "printf 'hello\\n'"],
    ["utf8-cjk", "printf '中文\\n'"],
    ["exit-code-42", "sh -c 'exit 42'"],
    ["stderr-output", "printf 'err\\n' >&2"],
  ];

  describe(`runner-parity [${label}]`, () => {
    for (const [name, script] of cases) {
      it(`parity: ${name}`, async () => {
        const [ra, rb] = await Promise.all([a.exec(script), b.exec(script)]);
        expect(ra.stdout).toBe(rb.stdout);
        expect(ra.stderr).toBe(rb.stderr);
        expect(ra.exitCode).toBe(rb.exitCode);
      });
    }
  });
}

// ── C3.E5 / C3.T5.1: ISandbox conformance suite ──────────────────────────────

/**
 * Extended conformance suite targeting the ISandbox/ICommand contract.
 * Covers C3.V1..C3.V6 parity axes: overloads, detached wait, log ordering,
 * cwd/env, file IO, domain gate, snapshot cycle.
 *
 * opts.portedFactory: factory that creates sandbox with declared ports (for C3.V4 URL test).
 * opts.snapshotFactory: factory that creates sandbox from a snapshotId (for C3.V6 smoke).
 *
 * Usage:
 *   defineISandboxSuite(() => new LocalSandbox(), "local", "full", {
 *     portedFactory: (ports) => new LocalSandbox({ ports }),
 *     snapshotFactory: (sid) => new LocalSandbox({ sourceSnapshot: sid }),
 *   });
 */
export function defineISandboxSuite(
  factory: () => Promise<ISandbox> | ISandbox,
  label: string,
  capability: ProviderCapability = "full",
  opts?: {
    portedFactory?: (ports: number[]) => Promise<ISandbox> | ISandbox;
    snapshotFactory?: (snapshotId: string) => Promise<ISandbox> | ISandbox;
  },
): void {
  if (capability !== "full") {
    describe(`isandbox-conformance [${label}]`, () => {
      it.skip(`provider capability=${capability}; full ISandbox conformance not required`, () => {});
    });
    return;
  }

  describe(`isandbox-conformance [${label}]`, () => {
    // ── C3.V1: runCommand string+args overload ─────────────────────────────
    it("C3.V1: runCommand(string, args) overload returns ICommand+exitCode", async () => {
      const sb = await factory();
      const cmd = await sb.runCommand("echo", ["hello-overload"]);
      expect(typeof cmd.cmdId).toBe("string");
      expect(typeof cmd.startedAt).toBe("number");
      expect((cmd as ICommand & { exitCode: number }).exitCode).toBe(0);
    });

    // ── C3.V1: runCommand IRunCommandParams overload ───────────────────────
    it("C3.V1: runCommand(IRunCommandParams) object overload returns ICommand+exitCode", async () => {
      const sb = await factory();
      const cmd = await sb.runCommand({ cmd: "echo", args: ["obj-overload"] });
      expect(typeof cmd.cmdId).toBe("string");
      expect((cmd as ICommand & { exitCode: number }).exitCode).toBe(0);
    });

    // ── C3.V1: detached runCommand + explicit wait ─────────────────────────
    it("C3.V1: detached:true returns live ICommand; wait() resolves exitCode", async () => {
      const sb = await factory();
      const cmd = await sb.runCommand({ cmd: "echo", args: ["detached"], detached: true });
      // detached: no exitCode on returned object
      expect("exitCode" in cmd).toBe(false);
      const result = await cmd.wait();
      expect(result.exitCode).toBe(0);
    });

    // ── C3.V1: stdout() collects full output ──────────────────────────────
    it("C3.V1: stdout() collects full command output", async () => {
      const sb = await factory();
      const cmd = await sb.runCommand({ cmd: "echo", args: ["stdout-collect"], detached: true });
      const out = await cmd.stdout();
      expect(out.trim()).toBe("stdout-collect");
    });

    it("C3.V1: stdout/stderr sinks receive streamed output", async () => {
      const sb = await factory();
      const stdoutChunks: string[] = [];
      const stderrChunks: string[] = [];
      const stdout = new Writable({
        write(chunk, _enc, cb) {
          stdoutChunks.push(chunk.toString());
          cb();
        },
      });
      const stderr = new Writable({
        write(chunk, _enc, cb) {
          stderrChunks.push(chunk.toString());
          cb();
        },
      });
      const cmd = await sb.runCommand({
        cmd: "sh",
        args: ["-c", "printf 'sink-out'; printf 'sink-err' >&2"],
        stdout,
        stderr,
      });
      expect((cmd as ICommand & { exitCode: number }).exitCode).toBe(0);
      expect(stdoutChunks.join("")).toBe("sink-out");
      expect(stderrChunks.join("")).toBe("sink-err");
    });

    // ── C3.V2: structured logs shape gate ────────────────────────────────
    it("C3.V2: logs() yields {stream:'stdout'|'stderr', data:string} shape only", async () => {
      const sb = await factory();
      const cmd = await sb.runCommand({
        cmd: "sh",
        args: ["-c", "printf 'out'; printf 'err' >&2"],
        detached: true,
      });
      const entries: LogEntry[] = [];
      for await (const e of cmd.logs()) entries.push(e);
      // shape: all entries are {stream, data} with correct types
      for (const e of entries) {
        expect(["stdout", "stderr"]).toContain(e.stream);
        expect(typeof e.data).toBe("string");
      }
      // channel separation: both streams present
      expect(entries.some((e) => e.stream === "stdout" && e.data.length > 0)).toBe(true);
      expect(entries.some((e) => e.stream === "stderr" && e.data.length > 0)).toBe(true);
    });

    // ── Log ordering: stdout/stderr in emission order ─────────────────────
    it("log ordering: logs() yields stdout then stderr in emission order", async () => {
      const sb = await factory();
      const cmd = await sb.runCommand({
        cmd: "sh",
        args: ["-c", "printf 'A'; printf 'B' >&2"],
        detached: true,
      });
      const entries: LogEntry[] = [];
      for await (const e of cmd.logs()) entries.push(e);
      expect(entries).toEqual([
        { stream: "stdout", data: "A" },
        { stream: "stderr", data: "B" },
      ]);
    });

    // ── Non-zero exit code via object overload ────────────────────────────
    it("exit code propagated via object overload detached+wait", async () => {
      const sb = await factory();
      const cmd = await sb.runCommand({ cmd: "sh", args: ["-c", "exit 7"], detached: true });
      const { exitCode } = await cmd.wait();
      expect(exitCode).toBe(7);
    });

    // ── mkDir creates directory ───────────────────────────────────────────
    it("mkDir resolves without throw", async () => {
      const sb = await factory();
      await expect(sb.mkDir("nested/sub")).resolves.toBeUndefined();
    });

    // ── writeFiles + runCommand reads back ────────────────────────────────
    it("writeFiles persists content readable by runCommand", async () => {
      const sb = await factory();
      await sb.writeFiles([{ path: "fixture.txt", content: Buffer.from("fixture-content") }]);
      const cat = await sb.runCommand({ cmd: "cat", args: ["fixture.txt"] });
      const out = await (cat as ICommand).stdout();
      expect(out).toBe("fixture-content");
    });

    // ── C3.V3: downloadFile roundtrip ─────────────────────────────────────
    it("C3.V3: mkDir+writeFiles+downloadFile roundtrip matches contract", async () => {
      const sb = await factory();
      const content = `roundtrip-${randomUUID()}`;
      await sb.mkDir("dl");
      await sb.writeFiles([{ path: "dl/rt.txt", content: Buffer.from(content) }]);
      const dstDir = join(tmpdir(), `rt-${randomUUID()}`);
      const dstPath = await sb.downloadFile(
        { path: "dl/rt.txt" },
        { path: "rt.txt", cwd: dstDir },
        { mkdirRecursive: true },
      );
      expect(typeof dstPath).toBe("string");
      const read = await readFile(dstPath as string, "utf8");
      expect(read).toBe(content);
    });

    it("C3.V3: sandbox file APIs reject traversal outside sandbox root", async () => {
      const sb = await factory();
      await expect(
        sb.writeFiles([{ path: "../escape.txt", content: Buffer.from("nope") }]),
      ).rejects.toThrow(/sandbox root/);
      await expect(
        sb.downloadFile(
          { path: "../escape.txt" },
          { path: "escape.txt", cwd: join(tmpdir(), `escape-${randomUUID()}`) },
          { mkdirRecursive: true },
        ),
      ).rejects.toThrow(/sandbox root/);
    });

    // ── C3.V4: domain() strict port gate (throw) ──────────────────────────
    it("domain() throws for undeclared port", async () => {
      const sb = await factory();
      expect(() => sb.domain(9999)).toThrow(/port not declared/);
    });

    // ── C3.V4: domain() returns URL for declared port ─────────────────────
    it("C3.V4: domain() returns usable URL for declared port", async () => {
      if (!opts?.portedFactory) return; // skip if provider does not support pored factory
      const sb = await opts.portedFactory([3000]);
      const url = sb.domain(3000);
      expect(url).toMatch(/^http:\/\//);
      expect(url).toContain("3000");
    });

    // ── C3.V6: snapshot create/recreate cycle ────────────────────────────
    it("C3.V6: snapshot create+restore cycle preserves written files", async () => {
      if (!opts?.snapshotFactory) return; // skip if provider does not support snapshots
      const content = `snap-${randomUUID()}`;
      const sb = await factory();
      await sb.writeFiles([{ path: "snap.txt", content: Buffer.from(content) }]);
      const { snapshotId } = await sb.snapshot();
      expect(typeof snapshotId).toBe("string");

      const sb2 = await opts.snapshotFactory(snapshotId);
      const cat = await sb2.runCommand({ cmd: "cat", args: ["snap.txt"] });
      const out = await (cat as ICommand).stdout();
      expect(out).toBe(content);
    });

    it("C3.R2: kill(signal) terminates detached commands", async () => {
      const sb = await factory();
      const cmd = await sb.runCommand({ cmd: "sleep", args: ["2"], detached: true });
      await new Promise((resolve) => setTimeout(resolve, 50));
      await cmd.kill("SIGTERM");
      const { exitCode } = await cmd.wait();
      expect(exitCode).not.toBe(0);
      await sb.stop();
    });

    it("C3.R1: signal abort triggers command cancellation", async () => {
      const sb = await factory();
      const controller = new AbortController();
      const cmd = await sb.runCommand({
        cmd: "sleep",
        args: ["2"],
        detached: true,
        signal: controller.signal,
      });
      controller.abort();
      const { exitCode } = await cmd.wait();
      expect(exitCode).not.toBe(0);
      await sb.stop();
    });

    // ── stop() idempotent ─────────────────────────────────────────────────
    it("stop() is idempotent (second call does not throw)", async () => {
      const sb = await factory();
      await expect(sb.stop()).resolves.toBeUndefined();
      await expect(sb.stop()).resolves.toBeUndefined();
    });

    it("stop() is terminal: later operations reject", async () => {
      const sb = await factory();
      await sb.stop();
      await expect(sb.mkDir("after-stop")).rejects.toThrow();
      await expect(sb.runCommand("echo", ["after-stop"])).rejects.toThrow();
    });
  });
}
