/// <reference lib="webworker" />
/**
 * C4.T4.1/C4.T4.2: SQL WebWorker – sql.js singleton init + exec/import/export.
 * ST.C4.10: dispatcher; ST.C4.13: init; ST.C4.14: exec/imp/exp.
 * Single-op contract: one exec at a time; separate worker from py.
 */
import type { Req, Res } from "../rpc.js";

// ── Types ────────────────────────────────────────────────────────────────────

type SqlInitParams = { locateFile: string };
type SqlExecParams = { sql: string; params?: unknown[] | Record<string, unknown> };
export type SqlQueryResult = { columns: string[]; values: unknown[][] };
export type SqlExecResult = { results: SqlQueryResult[] };
export type SqlExportResult = { u8: number[] };
export type SqlImportParams = { u8: number[] };

// sql.js has no bundled types; use minimal inline shape.
// biome-ignore lint/suspicious/noExplicitAny: sql.js untyped
type SqlJsStatic = any;
// biome-ignore lint/suspicious/noExplicitAny: sql.js untyped
type SqlDatabase = any;

// ── Singleton state (ST.C4.13) ───────────────────────────────────────────────

let _SQL: SqlJsStatic | undefined;
let _db: SqlDatabase | undefined;

// ── API functions ────────────────────────────────────────────────────────────

/** C4.T4.1: Init sql.js. locateFile is a base URL string; worker resolves wasm path. */
const init = async ({ locateFile }: SqlInitParams): Promise<boolean> => {
  if (!locateFile) throw new Error("sql: locateFile base URL required");
  if (!_SQL) {
    // Browser worker self-hosts sql.js browser build; Node worker uses package import.
    // biome-ignore lint/suspicious/noExplicitAny: sql.js has no bundled types
    const mod = (
      isBrowserWorkerRuntime()
        ? await import(/* @vite-ignore */ `${locateFile}sql-wasm-browser.js`)
        : await import("sql.js" as string)
    ) as any;
    const initSqlJs: (opts: unknown) => Promise<SqlJsStatic> = mod.default ?? mod;
    _SQL = await initSqlJs({ locateFile: (f: string) => `${locateFile}${f}` });
  }
  _db ??= new _SQL.Database();
  return true;
};

/** C4.T4.2: Execute SQL statement(s). Returns structured query results. */
const exec = ({ sql, params }: SqlExecParams): SqlExecResult => {
  if (!_db) throw new Error("sql: not initialized: call init first");
  const results: SqlQueryResult[] = _db.exec(sql, params) as SqlQueryResult[];
  return { results };
};

/** C4.T4.2: Export DB as serialized Uint8Array (number[] for postMessage compat). */
const exportDb = (): SqlExportResult => {
  if (!_db) throw new Error("sql: not initialized");
  const u8: Uint8Array = _db.export() as Uint8Array;
  return { u8: Array.from(u8) };
};

/** C4.T4.2: Replace in-memory DB with imported Uint8Array. */
const importDb = ({ u8 }: SqlImportParams): boolean => {
  if (!_SQL) throw new Error("sql: not initialized");
  _db?.close();
  _db = new _SQL.Database(new Uint8Array(u8));
  return true;
};

// ── Dispatcher (ST.C4.10) ────────────────────────────────────────────────────

// biome-ignore lint/suspicious/noExplicitAny: api dispatch uses unknown params
const api: Record<string, (p: any) => unknown> = {
  init,
  exec,
  export: exportDb,
  import: importDb,
};

const dispatch = async (req: Req): Promise<void> => {
  try {
    const fn = api[req.m];
    if (!fn) throw new Error(`sql: unknown method: ${req.m}`);
    const d = await fn(req.p as never);
    _post({ id: req.id, ok: true, d } as Res);
  } catch (e) {
    _post({ id: req.id, ok: false, e: String(e) } as Res);
  }
};

// ── Environment-detected transport ──────────────────────────────────────────

let _post: (msg: Res) => void = () => {};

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
