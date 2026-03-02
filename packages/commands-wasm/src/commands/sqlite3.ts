/**
 * C4.T4.3: sqlite3 command – lazy WorkerHost init + exec via RPC.
 * makeSqlite3Command factory enables DI for tests (mock bridge via WorkerHost.fromBridge).
 * Module-level singleton: one WorkerHost + one init call per module lifecycle.
 */
import type { BashCommand, BashCommandContext } from "@bashkuna/commands-core";
import type { ExecResult } from "@bashkuna/core";
import { defaultSqlBaseURL, defaultSqlWorkerURL } from "../asset-url.js";
import { WorkerHost } from "../worker-host.js";
import type { SqlExecResult } from "../workers/sql.worker.js";

// ── SQL result formatter ─────────────────────────────────────────────────────

/** Format sql.js exec results as pipe-separated rows (SQLite3 CLI default). */
export function formatSqlResults(results: SqlExecResult["results"]): string {
  return results
    .flatMap((r) => r.values.map((row) => row.map(String).join("|")))
    .join("\n")
    .concat(results.length > 0 ? "\n" : "");
}

// ── Factory (testable) ───────────────────────────────────────────────────────

/**
 * Create sqlite3 BashCommand backed by a WorkerHost.
 * @param createHost  - async factory; called once on first invocation.
 * @param locateFile  - base URL string passed to worker init for sql-wasm.wasm resolution.
 */
export function makeSqlite3Command(
  createHost: () => Promise<WorkerHost>,
  locateFile: string,
): BashCommand {
  let _host: WorkerHost | undefined;
  let _initPr: Promise<void> | undefined;

  const ensureInit = async (): Promise<WorkerHost> => {
    if (!_host) _host = await createHost();
    _initPr ??= _host.call<boolean>("init", { locateFile }).then(() => {});
    await _initPr;
    return _host;
  };

  return async (ctx: BashCommandContext): Promise<ExecResult> => {
    const host = await ensureInit();

    // Parse: sqlite3 [db] [sql] – take last arg as SQL statement.
    const sql = ctx.args[ctx.args.length - 1] ?? ctx.stdin;
    if (!sql) {
      return { stdout: "", stderr: "sqlite3: SQL statement required\n", exitCode: 1 };
    }

    try {
      const r = await host.call<SqlExecResult>("exec", { sql });
      return { stdout: formatSqlResults(r.results), stderr: "", exitCode: 0 };
    } catch (e) {
      return { stdout: "", stderr: `${String(e)}\n`, exitCode: 1 };
    }
  };
}

// ── Default export (real worker) ─────────────────────────────────────────────

const _workerUrl = defaultSqlWorkerURL();
const _sqlBase = defaultSqlBaseURL();
const _workerType = typeof location !== "undefined" ? "classic" : undefined;

export const sqlite3Command: BashCommand = makeSqlite3Command(
  () => WorkerHost.create(_workerUrl, _workerType ? { workerType: _workerType } : undefined),
  _sqlBase,
);
