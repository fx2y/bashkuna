/**
 * C4.T4.3 tests: sqlite3 command via mock WorkerBridge.
 * Verifies lazy init, idempotent init, exec delegation, SQL result formatting.
 * Uses WorkerHost.fromBridge (c4t2-bridge-injectable) – no real sql.js.
 */
import { describe, expect, it } from "vitest";
import type { Req, WorkerMsg } from "../rpc.js";
import { WorkerHost } from "../worker-host.js";
import { formatSqlResults, makeSqlite3Command } from "./sqlite3.js";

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

function makeTestCommand() {
  const { bridge, sent, emit } = makeBridge();
  const host = WorkerHost.fromBridge(bridge);
  const cmd = makeSqlite3Command(() => Promise.resolve(host), "http://test/sqljs/");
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

// ── formatSqlResults ─────────────────────────────────────────────────────────

describe("formatSqlResults", () => {
  it("formats single column single row", () => {
    expect(formatSqlResults([{ columns: ["1"], values: [[1]] }])).toBe("1\n");
  });

  it("formats multiple columns with pipe separator", () => {
    expect(formatSqlResults([{ columns: ["a", "b"], values: [["x", "y"]] }])).toBe("x|y\n");
  });

  it("formats multiple rows", () => {
    expect(formatSqlResults([{ columns: ["n"], values: [[1], [2], [3]] }])).toBe("1\n2\n3\n");
  });

  it("returns empty string for empty results", () => {
    expect(formatSqlResults([])).toBe("");
  });

  it("handles null values as string 'null'", () => {
    expect(formatSqlResults([{ columns: ["x"], values: [[null]] }])).toBe("null\n");
  });
});

// ── Tests ────────────────────────────────────────────────────────────────────

describe("sqlite3 command: init", () => {
  it("calls init with locateFile base URL on first invocation", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx(["SELECT 1"]));

    await new Promise((r) => setTimeout(r, 0));
    expect(sent[0]?.m).toBe("init");
    expect((sent[0]?.p as { locateFile: string }).locateFile).toBe("http://test/sqljs/");
    emit({ id: sent[0]?.id, ok: true, d: true });

    await new Promise((r) => setTimeout(r, 0));
    expect(sent[1]?.m).toBe("exec");
    emit({ id: sent[1]?.id, ok: true, d: { results: [{ columns: ["1"], values: [[1]] }] } });

    await p;
  });

  it("does not call init twice on repeated invocations", async () => {
    const { cmd, sent, emit } = makeTestCommand();

    const p1 = cmd(ctx(["SELECT 1"]));
    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true });
    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[1]?.id, ok: true, d: { results: [] } });
    await p1;

    const p2 = cmd(ctx(["SELECT 2"]));
    await new Promise((r) => setTimeout(r, 0));
    expect(sent[2]?.m).toBe("exec");
    emit({ id: sent[2]?.id, ok: true, d: { results: [] } });
    await p2;

    expect(sent.filter((r) => r.m === "init")).toHaveLength(1);
  });
});

describe("sqlite3 command: exec", () => {
  it("returns formatted SQL results as stdout", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx(["SELECT 1"]));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true });
    await new Promise((r) => setTimeout(r, 0));
    emit({
      id: sent[1]?.id,
      ok: true,
      d: { results: [{ columns: ["1"], values: [[1]] }] },
    });

    const result = await p;
    expect(result).toEqual({ stdout: "1\n", stderr: "", exitCode: 0 });
  });

  it("passes last arg as sql to exec", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx([":memory:", "SELECT 42"]));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true });
    await new Promise((r) => setTimeout(r, 0));
    expect((sent[1]?.p as { sql: string }).sql).toBe("SELECT 42");
    emit({ id: sent[1]?.id, ok: true, d: { results: [] } });
    await p;
  });

  it("uses stdin as sql when no args", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx([], "SELECT 1"));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true });
    await new Promise((r) => setTimeout(r, 0));
    expect((sent[1]?.p as { sql: string }).sql).toBe("SELECT 1");
    emit({ id: sent[1]?.id, ok: true, d: { results: [] } });
    await p;
  });

  it("returns exitCode 1 and stderr on worker error", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx(["INVALID SQL"]));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id, ok: true, d: true });
    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[1]?.id, ok: false, e: "SQLITE_ERROR: syntax error" });

    const result = await p;
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("SQLITE_ERROR");
  });

  it("returns exitCode 1 when no sql provided", async () => {
    const { cmd, sent, emit } = makeTestCommand();
    const p = cmd(ctx([], ""));

    await new Promise((r) => setTimeout(r, 0));
    emit({ id: sent[0]?.id ?? 1, ok: true, d: true });

    const result = await p;
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("SQL statement required");
  });
});
