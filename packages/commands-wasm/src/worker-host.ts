/**
 * C4.T2.2: Host worker adapter – env-detected backend (WebWorker browser / worker_threads Node).
 * C4.T2.3: nfyToStream – bridges Nfy events to LogEntry async generator.
 * Same RPC surface regardless of backend. No transport-lib deps.
 */
/// <reference lib="dom" />
import type { LogEntry } from "@bashkuna/core";
import { type Nfy, type Req, type Res, type WorkerMsg, isNfy, isRes } from "./rpc.js";

// ── Bridge interface ──────────────────────────────────────────────────────────

/** Minimal backend abstraction over WebWorker / worker_threads. Injectable for tests. */
export interface WorkerBridge {
  post(msg: Req): void;
  onMsg(fn: (msg: WorkerMsg) => void): void;
  term(): void;
}

// ── Env-detected factory ──────────────────────────────────────────────────────

/**
 * C4.T5.3: Shared env-detected backend select.
 * Browser → WebWorker (ST.C4.07). Node → worker_threads.Worker.
 * url is caller-supplied (py.worker / sql.worker) – never hardcoded here.
 * Exported so future worker wrappers reuse without re-detecting environment.
 */
export async function createBridge(
  url: URL,
  opts?: { workerType?: "module" | "classic" },
): Promise<WorkerBridge> {
  if (typeof Worker !== "undefined") {
    // Browser – Vite module worker (ST.C4.07)
    const w = new Worker(url, { type: opts?.workerType ?? "module" });
    return {
      post: (msg) => w.postMessage(msg),
      onMsg: (fn) => {
        w.onmessage = (ev) => fn(ev.data as WorkerMsg);
      },
      term: () => w.terminate(),
    };
  }
  // Node – worker_threads
  const { Worker: NodeWorker } = await import("node:worker_threads");
  const w = new NodeWorker(url);
  return {
    post: (msg) => w.postMessage(msg),
    onMsg: (fn) => w.on("message", (msg: WorkerMsg) => fn(msg)),
    term: () => {
      w.terminate();
    },
  };
}

// ── WorkerHost ────────────────────────────────────────────────────────────────

/**
 * C4.T2.2: RPC host adapter.
 * call() maps to Req/Res round-trip (ST.C4.09).
 * onNotify() broadcasts Nfy events to subscribers.
 * stream() wraps nfyToStream for per-call LogEntry generators.
 */
export class WorkerHost {
  private seq = 0;
  private readonly inflight = new Map<number, (r: Res) => void>();
  private readonly nfyListeners = new Set<(n: Nfy) => void>();

  private constructor(private readonly bridge: WorkerBridge) {
    bridge.onMsg((msg) => {
      if (isRes(msg)) {
        const cb = this.inflight.get(msg.id);
        if (cb) {
          this.inflight.delete(msg.id);
          cb(msg);
        }
      } else if (isNfy(msg)) {
        for (const fn of this.nfyListeners) fn(msg);
      }
    });
  }

  /** C4.T5.2: Create WorkerHost backed by env-detected worker at url.
   * In browser context, createBridge ALWAYS uses WebWorker — no main-thread wasm eval.
   * Guard is structural: only WorkerHost.call() reaches the worker; no direct loadPyodide/initSqlJs on main thread. */
  static async create(url: URL, opts?: { workerType?: "module" | "classic" }): Promise<WorkerHost> {
    return new WorkerHost(await createBridge(url, opts));
  }

  /** Inject a pre-built bridge (for tests or custom backends). */
  static fromBridge(bridge: WorkerBridge): WorkerHost {
    return new WorkerHost(bridge);
  }

  /** RPC call (ST.C4.09). Resolves with Res.d or rejects with Res.e message. */
  call<T = unknown>(m: string, p?: unknown): Promise<T> {
    if (this.inflight.size > 0) {
      return Promise.reject(
        new Error("WorkerHost supports one active call at a time (Nfy messages are untagged)"),
      );
    }
    return new Promise<T>((ok, err) => {
      const id = ++this.seq;
      this.inflight.set(id, (r) => (r.ok ? ok(r.d as T) : err(new Error(r.e ?? "rpc error"))));
      this.bridge.post({ id, m, p });
    });
  }

  /** Subscribe to all Nfy events. Returns unsubscribe fn. */
  onNotify(fn: (n: Nfy) => void): () => void {
    this.nfyListeners.add(fn);
    return () => this.nfyListeners.delete(fn);
  }

  /** Stream a call: yields LogEntry per stdout/stderr Nfy; ends on done Nfy or Res. */
  stream(m: string, p?: unknown): AsyncGenerator<LogEntry, void, void> {
    return nfyToStream(this, () => this.call(m, p));
  }

  terminate(): void {
    this.bridge.term();
  }
}

// ── C4.T2.3: Notify→LogEntry bridge ─────────────────────────────────────────

/**
 * C4.T2.3: Bridge Nfy events to LogEntry async generator.
 * FIFO queue ensures channel order is preserved.
 * Ends when "done" Nfy received OR trigger Promise resolves (whichever first).
 * Exported for direct use by py/sql worker wrappers (E3/E4).
 */
export async function* nfyToStream(
  host: WorkerHost,
  trigger: () => Promise<unknown>,
): AsyncGenerator<LogEntry, void, void> {
  const queue: LogEntry[] = [];
  let done = false;
  let wake: (() => void) | undefined;

  const unsub = host.onNotify((n: Nfy) => {
    if (n.t === "stdout" || n.t === "stderr") {
      queue.push({ stream: n.t, data: n.d });
    } else {
      // t === "done"
      done = true;
    }
    wake?.();
    wake = undefined;
  });

  // Trigger call; if no "done" Nfy arrives, Res completion signals end.
  const callPr = trigger().then(() => {
    if (!done) {
      done = true;
      wake?.();
      wake = undefined;
    }
  });

  try {
    while (!done || queue.length > 0) {
      if (queue.length > 0) {
        // biome-ignore lint/style/noNonNullAssertion: queue.length > 0 guard above
        yield queue.shift()!;
        continue;
      }
      await new Promise<void>((r) => {
        wake = r;
      });
    }
    await callPr;
  } finally {
    unsub();
  }
}
