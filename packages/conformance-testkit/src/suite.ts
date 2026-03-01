import type { Runner, SandboxEvent, SandboxProvider } from "@bashkuna/core";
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
