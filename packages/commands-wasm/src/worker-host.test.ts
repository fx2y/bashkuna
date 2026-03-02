import { describe, expect, it } from "vitest";
import type { Req, WorkerMsg } from "./rpc.js";
import { type WorkerBridge, WorkerHost, nfyToStream } from "./worker-host.js";

// ── Fake bridge for deterministic tests ──────────────────────────────────────

function makeBridge() {
  let handler: ((msg: WorkerMsg) => void) | undefined;
  const sent: Req[] = [];
  const bridge: WorkerBridge = {
    post: (msg) => sent.push(msg),
    onMsg: (fn) => {
      handler = fn;
    },
    term: () => {},
  };
  const emit = (msg: WorkerMsg) => handler?.(msg);
  return { bridge, sent, emit };
}

// ── WorkerHost.call ───────────────────────────────────────────────────────────

describe("WorkerHost.call", () => {
  it("resolves with Res.d when ok=true", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const p = host.call<string>("greet", "world");
    expect(sent.length).toBe(1);
    emit({ id: sent[0]?.id, ok: true, d: "hello world" });
    expect(await p).toBe("hello world");
  });

  it("rejects with Res.e when ok=false", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const p = host.call("boom");
    emit({ id: sent[0]?.id, ok: false, e: "exploded" });
    await expect(p).rejects.toThrow("exploded");
  });

  it("uses fallback error msg when e undefined", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const p = host.call("fail");
    emit({ id: sent[0]?.id, ok: false });
    await expect(p).rejects.toThrow("rpc error");
  });

  it("increments id per call", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const p1 = host.call("a");
    emit({ id: sent[0]?.id, ok: true, d: "A" });
    const p2 = host.call("b");
    emit({ id: sent[1]?.id, ok: true, d: "B" });
    expect(await p1).toBe("A");
    expect(await p2).toBe("B");
    expect(sent[0]?.id).not.toBe(sent[1]?.id);
  });

  it("rejects concurrent calls because Nfy stream has no request id", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const p1 = host.call("first");
    await expect(host.call("second")).rejects.toThrow("one active call at a time");
    emit({ id: sent[0]?.id, ok: true, d: "done" });
    await expect(p1).resolves.toBe("done");
  });
});

// ── WorkerHost.onNotify ───────────────────────────────────────────────────────

describe("WorkerHost.onNotify", () => {
  it("delivers Nfy to subscriber", () => {
    const { bridge, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const received: unknown[] = [];
    host.onNotify((n) => received.push(n));
    emit({ t: "stdout", d: "line\n" });
    emit({ t: "stderr", d: "err\n" });
    expect(received).toHaveLength(2);
  });

  it("unsubscribe stops delivery", () => {
    const { bridge, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const received: unknown[] = [];
    const unsub = host.onNotify((n) => received.push(n));
    emit({ t: "stdout", d: "a" });
    unsub();
    emit({ t: "stdout", d: "ignored" });
    expect(received).toHaveLength(1);
  });

  it("multiple subscribers each receive events", () => {
    const { bridge, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const a: unknown[] = [];
    const b: unknown[] = [];
    host.onNotify((n) => a.push(n));
    host.onNotify((n) => b.push(n));
    emit({ t: "stdout", d: "x" });
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
  });
});

// ── nfyToStream (C4.T2.3) ────────────────────────────────────────────────────

describe("nfyToStream", () => {
  it("yields stdout/stderr LogEntries in order, ends on done Nfy", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const entries: { stream: string; data: string }[] = [];

    const gen = host.stream("exec", {});
    // First next() starts the generator; it subscribes then calls trigger which posts Req
    const firstP = gen.next();

    // Generator is now suspended waiting for events
    emit({ t: "stdout", d: "line1" });
    const first = await firstP;
    expect(first.value).toEqual({ stream: "stdout", data: "line1" });

    emit({ t: "stderr", d: "err1" });
    const second = await gen.next();
    expect(second.value).toEqual({ stream: "stderr", data: "err1" });

    // done Nfy ends the stream; Res resolves the call promise
    emit({ t: "done", d: { exitCode: 0 } });
    emit({ id: sent[0]?.id, ok: true, d: undefined });
    const terminal = await gen.next();
    expect(terminal.done).toBe(true);

    void entries; // collected inline above
  });

  it("ends on Res when no done Nfy sent", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);

    const gen = host.stream("ping");
    const firstP = gen.next(); // suspends waiting for events

    // No Nfy emitted; Res completion ends stream
    emit({ id: sent[0]?.id, ok: true, d: "pong" });
    const result = await firstP;
    expect(result.done).toBe(true);
  });

  it("preserves channel order (FIFO queue)", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    const order: string[] = [];

    const gen = host.stream("run");
    const firstP = gen.next();

    // Emit multiple events synchronously – order must be preserved
    emit({ t: "stdout", d: "A" });
    emit({ t: "stderr", d: "B" });
    emit({ t: "stdout", d: "C" });
    emit({ t: "done", d: { exitCode: 0 } });
    emit({ id: sent[0]?.id, ok: true, d: undefined });

    for await (const e of { [Symbol.asyncIterator]: () => ({ next: () => firstP }) }) {
      order.push(e.data);
      break;
    }
    // Drain remaining
    const second = await gen.next();
    const third = await gen.next();
    order.push((second.value as { data: string }).data);
    order.push((third.value as { data: string }).data);
    await gen.next(); // done

    expect(order).toEqual(["A", "B", "C"]);
  });

  it("unsubs onNotify after stream ends", async () => {
    const { bridge, sent, emit } = makeBridge();
    const host = WorkerHost.fromBridge(bridge);
    let listenerCount = 0;

    // Patch to count active listeners via onNotify
    const origOnNotify = host.onNotify.bind(host);
    host.onNotify = (fn) => {
      listenerCount++;
      const unsub = origOnNotify(fn);
      return () => {
        listenerCount--;
        unsub();
      };
    };

    const gen = host.stream("x");
    const p = gen.next();
    expect(listenerCount).toBe(1);

    emit({ id: sent[0]?.id, ok: true, d: undefined });
    await p;
    expect(listenerCount).toBe(0);
  });
});
