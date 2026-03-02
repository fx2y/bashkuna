import { describe, expect, it } from "vitest";
import { type Nfy, type Req, type Res, isNfy, isRes } from "./rpc.js";

describe("rpc type discriminators", () => {
  it("isRes: true for Res (has id)", () => {
    const r: Res = { id: 1, ok: true, d: "hello" };
    expect(isRes(r)).toBe(true);
    expect(isNfy(r)).toBe(false);
  });

  it("isNfy: true for Nfy (has t)", () => {
    const n: Nfy = { t: "stdout", d: "line\n" };
    expect(isNfy(n)).toBe(true);
    expect(isRes(n)).toBe(false);
  });

  it("isNfy: true for stderr Nfy", () => {
    const n: Nfy = { t: "stderr", d: "err\n" };
    expect(isNfy(n)).toBe(true);
  });

  it("isNfy: true for done Nfy", () => {
    const n: Nfy = { t: "done", d: { exitCode: 0 } };
    expect(isNfy(n)).toBe(true);
  });

  it("Req shape includes id/m/optional-p", () => {
    const q: Req = { id: 42, m: "exec", p: { code: "1+1" } };
    expect(q.id).toBe(42);
    expect(q.m).toBe("exec");
    const q2: Req = { id: 1, m: "ping" };
    expect(q2.p).toBeUndefined();
  });

  it("Res ok=false carries error string", () => {
    const r: Res = { id: 2, ok: false, e: "boom" };
    expect(r.ok).toBe(false);
    expect(r.e).toBe("boom");
  });
});
