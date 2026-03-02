import type { LogEntry } from "@bashkuna/core";
/// <reference lib="webworker" />
/**
 * C4.T3.1/C4.T3.2: Python WebWorker – pyodide singleton init + exec with Nfy streaming.
 * ST.C4.10: dispatcher; ST.C4.11: init singleton; ST.C4.12: exec bridge.
 * Single-op contract: one exec at a time; no concurrent call mux needed.
 */
import type { Nfy, Req, Res } from "../rpc.js";

// ── Types ────────────────────────────────────────────────────────────────────

type PyInitParams = { indexURL: string };
type PyExecParams = { code: string; stdin?: string; filesIn?: Record<string, string> };
export type PyExecResult = {
  stdout: string;
  stderr: string;
  result: string;
  filesOut: Record<string, string>;
  exitCode: number;
};

// ── Singleton state (ST.C4.11) ───────────────────────────────────────────────

type PyodideRuntime = {
  runPythonAsync(code: string): Promise<unknown>;
  setStdin(opts: { stdin: () => string | null }): void;
  FS: { writeFile(path: string, content: string): void };
};

let _py: PyodideRuntime | undefined;
let _stdout = "";
let _stderr = "";
/** Per-exec log emitter; null between execs. */
let _logCb: ((e: LogEntry) => void) | null = null;

// ── API functions ────────────────────────────────────────────────────────────

/** C4.T3.1: Idempotent init. Rejects missing indexURL (done_when gate). */
const init = async ({ indexURL }: PyInitParams): Promise<boolean> => {
  if (!indexURL) throw new Error("py: indexURL required");
  const loader = isBrowserWorkerRuntime()
    ? (await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`)).loadPyodide
    : (await import("pyodide")).loadPyodide;
  _py ??= await loader({
    indexURL,
    stdout: (line: string) => {
      const data = `${line}\n`;
      _stdout += data;
      _logCb?.({ stream: "stdout", data });
    },
    stderr: (line: string) => {
      const data = `${line}\n`;
      _stderr += data;
      _logCb?.({ stream: "stderr", data });
    },
  });
  return true;
};

/** C4.T3.2: Exec bridge – code/stdin/filesIn → stdout/stderr/result/filesOut/exitCode. */
const exec = async ({ code, stdin, filesIn }: PyExecParams): Promise<PyExecResult> => {
  if (!_py) throw new Error("py: not initialized: call init first");
  _stdout = "";
  _stderr = "";
  let exitCode = 0;
  let result: unknown;
  _logCb = (e) => _post({ t: e.stream as "stdout" | "stderr", d: e.data });

  try {
    if (stdin) {
      const lines = stdin.split("\n");
      let i = 0;
      _py.setStdin({ stdin: () => lines[i++] ?? null });
    }
    if (filesIn) {
      for (const [name, content] of Object.entries(filesIn)) {
        _py.FS.writeFile(name, content);
      }
    }
    result = await _py.runPythonAsync(code);
  } catch (e) {
    const msg = `${String(e)}\n`;
    _stderr += msg;
    _logCb({ stream: "stderr", data: msg });
    exitCode = 1;
  } finally {
    _logCb = null;
  }

  // Signal stream end before Res arrives (nfyToStream dual-termination).
  _post({ t: "done", d: { exitCode } } as Nfy);
  return { stdout: _stdout, stderr: _stderr, result: String(result ?? ""), filesOut: {}, exitCode };
};

// ── Dispatcher (ST.C4.10) ────────────────────────────────────────────────────

const api: Record<string, (p: unknown) => Promise<unknown>> = {
  init: init as (p: unknown) => Promise<unknown>,
  exec: exec as (p: unknown) => Promise<unknown>,
};

const dispatch = async (req: Req): Promise<void> => {
  try {
    const fn = api[req.m];
    if (!fn) throw new Error(`py: unknown method: ${req.m}`);
    const d = await fn(req.p as never);
    _post({ id: req.id, ok: true, d } as Res);
  } catch (e) {
    _post({ id: req.id, ok: false, e: String(e) } as Res);
  }
};

// ── Environment-detected transport ──────────────────────────────────────────

let _post: (msg: Nfy | Res) => void = () => {};

function isBrowserWorkerRuntime(): boolean {
  return (
    typeof WorkerGlobalScope !== "undefined" &&
    // biome-ignore lint/suspicious/noExplicitAny: runtime check
    (globalThis as any) instanceof WorkerGlobalScope
  );
}

if (isBrowserWorkerRuntime()) {
  // Browser WebWorker (ST.C4.07)
  _post = (msg) => (self as DedicatedWorkerGlobalScope).postMessage(msg);
  (self as DedicatedWorkerGlobalScope).onmessage = (ev) => {
    dispatch(ev.data as Req);
  };
} else {
  // Node worker_threads
  import("node:worker_threads").then(({ parentPort }) => {
    if (!parentPort) return;
    _post = (msg) => parentPort.postMessage(msg);
    parentPort.on("message", (msg: Req) => dispatch(msg));
  });
}
