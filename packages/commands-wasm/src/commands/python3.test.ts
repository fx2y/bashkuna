/**
 * C4.T3.3 tests: python3 command via mock WorkerBridge.
 * Verifies lazy init, idempotent init, exec delegation, output passthrough.
 * Uses WorkerHost.fromBridge (c4t2-bridge-injectable) – no real pyodide.
 */
import { describe, expect, it } from "vitest";
import type { Req, WorkerMsg } from "../rpc.js";
import { WorkerHost } from "../worker-host.js";
import { makePython3Command } from "./python3.js";

// ── Mock bridge factory ───────────────────────────────────────────────────────

function makeBridge() {
  let handler: ((msg: WorkerMsg) => void) | undefined;
  const sent: Req[] = [];
  const bridge = {
    post: (msg: Req) => sent.push(msg),
    onMsg: (fn: (msg: WorkerMsg) => void) => {
      handler = fn;
    },
    term: () => {},
  };
  const emit = (msg: WorkerMsg) => handler?.(msg);
  return { bridge, sent, emit };
}

/** Create a command backed by a fixed mock bridge. Returns command + control handles. */
function makeTestCommand() {
  const { bridge, sent, emit } = makeBridge();
  const host = WorkerHost.fromBridge(bridge);
  const cmd = makePython3Command(() => Promise.resolve(host), "http://test/pyodide/");
  return { cmd, sent, emit };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const ctx = (args: string[], stdin = "") => ({
  args,
  stdin,
  cwd: "/",
  depth: 0,
  exec: async () => ({ stdout: "", stderr: "", exitCode: 0 }),
  fs: {} as never,
});

// ── Tests ────────────────────────────────────────────────────────────────────

describe("python3 command: init", () => {
  it("calls init with indexURL on first invocation", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx(["-c", "1+1"]));

    // First Req is init
    await new Promise((r) => setTimeout(r, 0));
    expect(sent[0]?.m).toBe("init");
    expect((sent[0]?.p as { indexURL: string }).indexURL).toBe("http://test/pyodide/");
    emit({ id: sent[0]?.id, ok: true, d: true });

    // Second Req is exec
    await new Promise((r) => setTimeout(r, 0));
    expect(sent[1]?.m).toBe("exec");
    emit({
      id: sent[1]?.id,
      ok: true,
      d: { stdout: "2\n", stderr: "", result: "2", filesOut: {}, exitCode: 0 },
    });

    await p;
  });

  it("does not call init twice on repeated invocations", async () => {
    const { cmd, sent, emit } = makeTestCommand();

    const p1 = cmd(ctx(["-c", "1"]));
    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true }); // init
    await new Promise((r) => setTimeout(r, 0));
    emit({
      id: sent[1]?.id,
      ok: true,
      d: { stdout: "1\n", stderr: "", result: "1", filesOut: {}, exitCode: 0 },
    });
    await p1;

    const p2 = cmd(ctx(["-c", "2"]));
    await new Promise((r) => setTimeout(r, 0));
    // Next sent is exec only (init not repeated)
    expect(sent[2]?.m).toBe("exec");
    emit({
      id: sent[2]?.id,
      ok: true,
      d: { stdout: "2\n", stderr: "", result: "2", filesOut: {}, exitCode: 0 },
    });
    await p2;

    const initCalls = sent.filter((r) => r.m === "init");
    expect(initCalls).toHaveLength(1);
  });
});

describe("python3 command: exec", () => {
  it("returns stdout/stderr/exitCode from worker exec result", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx(["-c", "print('hello')"]));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true }); // init
    await new Promise((r) => setTimeout(r, 0));
    emit({
      id: sent[1]?.id,
      ok: true,
      d: { stdout: "hello\n", stderr: "", result: "None", filesOut: {}, exitCode: 0 },
    });

    const result = await p;
    expect(result).toEqual({ stdout: "hello\n", stderr: "", exitCode: 0 });
  });

  it("passes stdin to exec params", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx(["-c", "x=input()"], "world"));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true });
    await new Promise((r) => setTimeout(r, 0));
    const execP = sent[1]?.p as { code: string; stdin?: string };
    expect(execP.stdin).toBe("world");
    emit({
      id: sent[1]?.id,
      ok: true,
      d: { stdout: "", stderr: "", result: "None", filesOut: {}, exitCode: 0 },
    });
    await p;
  });

  it("propagates non-zero exitCode from worker", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx(["-c", "raise ValueError('bad')"]));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true });
    await new Promise((r) => setTimeout(r, 0));
    emit({
      id: sent[1]?.id,
      ok: true,
      d: { stdout: "", stderr: "ValueError: bad\n", result: "", filesOut: {}, exitCode: 1 },
    });

    const result = await p;
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toBe("ValueError: bad\n");
  });

  it("returns exitCode 1 when -c flag missing", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx([]));

    // Needs init before hitting arg check – emit init quickly
    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id ?? 1, ok: true, d: true });

    const result = await p;
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("-c");
  });

  it("passes empty stdin as undefined to exec", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx(["-c", "pass"], ""));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true });
    await new Promise((r) => setTimeout(r, 0));
    const execP = sent[1]?.p as { stdin?: string };
    expect(execP.stdin).toBeUndefined();
    emit({
      id: sent[1]?.id,
      ok: true,
      d: { stdout: "", stderr: "", result: "", filesOut: {}, exitCode: 0 },
    });
    await p;
  });
});
