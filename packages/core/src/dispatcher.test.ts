import { describe, expect, it, vi } from "vitest";
import { chainMissing, createDispatcher, notFound } from "./dispatcher.js";
import type { Command, ExecResult, MissingHook } from "./types.js";

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });

describe("createDispatcher", () => {
  it("dispatches registered command", async () => {
    const { reg, dispatch } = createDispatcher();
    reg.set("greet", async () => ok("hello"));
    expect((await dispatch("greet")).stdout).toBe("hello");
  });

  // C0.V2: case 1 – unknown cmd, no hook → notFound (exitCode 127)
  it("unknown cmd with no hook returns notFound", async () => {
    const { dispatch } = createDispatcher();
    const r = await dispatch("nope");
    expect(r.exitCode).toBe(127);
    expect(r.stderr).toContain("nope");
  });

  // C0.V2: case 2 – hook returns null → falls through to notFound
  it("hook returning null falls through to notFound", async () => {
    const hook: MissingHook = vi.fn(async () => null);
    const { dispatch } = createDispatcher(hook);
    const r = await dispatch("missing");
    expect(hook).toHaveBeenCalledTimes(1);
    expect(r.exitCode).toBe(127);
  });

  // C0.V2: case 3 – hook returns result (proxy path)
  it("hook returning ExecResult is used as result", async () => {
    const hook: MissingHook = async () => ok("proxied");
    const { dispatch } = createDispatcher(hook);
    const r = await dispatch("missing");
    expect(r.stdout).toBe("proxied");
    expect(r.exitCode).toBe(0);
  });

  // C0.V2: hook fires exactly once per unknown command
  it("hook fires exactly once (not on every call path)", async () => {
    const hook: MissingHook = vi.fn(async () => null);
    const { dispatch } = createDispatcher(hook);
    await dispatch("missing");
    expect(hook).toHaveBeenCalledTimes(1);
  });

  // C0.V2: recursion blocked – hook ctx.exec for unknown cmd returns notFound, hook NOT re-invoked
  it("recursion guard: hook ctx.exec for unregistered cmd returns notFound without re-invoking hook", async () => {
    const hook: MissingHook = vi.fn(async (_cmd, ctx) => {
      const inner = await ctx.exec("inner-cmd");
      return { stdout: `wrapped:${inner.exitCode}`, stderr: "", exitCode: 0 };
    });
    const { dispatch } = createDispatcher(hook);
    const r = await dispatch("outer-cmd");
    // hook invoked once for outer-cmd; ctx.exec("inner-cmd") → notFound, no second hook call
    expect(hook).toHaveBeenCalledTimes(1);
    expect(r.stdout).toBe("wrapped:127");
  });

  // ctx.exec can call registered commands from within a hook
  it("ctx.exec resolves registered commands from within hook", async () => {
    const { reg, dispatch } = createDispatcher(async (_cmd, ctx) => ctx.exec("real"));
    reg.set("real", async () => ok("real-result"));
    const r = await dispatch("missing");
    expect(r.stdout).toBe("real-result");
  });
});

describe("notFound", () => {
  it("returns exitCode 127 with command name in stderr", () => {
    const r = notFound("foo");
    expect(r.exitCode).toBe(127);
    expect(r.stderr).toContain("foo");
    expect(r.stdout).toBe("");
  });
});

describe("chainMissing", () => {
  it("returns result from first non-null hook", async () => {
    const h1: MissingHook = async () => null;
    const h2: MissingHook = async () => ok("from-h2");
    const h3: MissingHook = vi.fn(async () => ok("from-h3"));
    const chain = chainMissing(h1, h2, h3);
    const { reg, dispatch } = createDispatcher(chain);
    const r = await dispatch("missing");
    expect(r.stdout).toBe("from-h2");
    expect(h3).not.toHaveBeenCalled(); // short-circuits after h2
  });

  it("returns null when all hooks return null", async () => {
    const chain = chainMissing(
      async () => null,
      async () => null,
    );
    const { dispatch } = createDispatcher(chain);
    const r = await dispatch("nope");
    expect(r.exitCode).toBe(127);
  });

  it("handles single hook", async () => {
    const chain = chainMissing(async () => ok("solo"));
    const { dispatch } = createDispatcher(chain);
    expect((await dispatch("x")).stdout).toBe("solo");
  });

  it("command arg passed through to each hook", async () => {
    const seen: string[] = [];
    const chain = chainMissing(
      async (cmd) => {
        seen.push(cmd);
        return null;
      },
      async (cmd) => {
        seen.push(cmd);
        return null;
      },
    );
    const { dispatch } = createDispatcher(chain);
    await dispatch("target");
    expect(seen).toEqual(["target", "target"]);
  });
});

describe("Command interface", () => {
  it("command receives ctx with correct depth", async () => {
    let capturedDepth = -1;
    const cmd: Command = async (ctx) => {
      capturedDepth = ctx.depth;
      return ok("done");
    };
    const { reg, dispatch } = createDispatcher();
    reg.set("cmd", cmd);
    await dispatch("cmd");
    expect(capturedDepth).toBe(0);
  });
});
