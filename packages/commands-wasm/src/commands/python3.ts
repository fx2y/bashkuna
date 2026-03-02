/**
 * C4.T3.3: python3 command – lazy WorkerHost init + exec via RPC.
 * makePython3Command factory enables DI for tests (mock bridge via WorkerHost.fromBridge).
 * Module-level singleton: one WorkerHost + one init call per module lifecycle.
 */
import type { BashCommand, BashCommandContext } from "@bashkuna/commands-core";
import type { ExecResult } from "@bashkuna/core";
import { WorkerHost } from "../worker-host.js";
import type { PyExecResult } from "../workers/py.worker.js";

// ── Factory (testable) ───────────────────────────────────────────────────────

/**
 * Create python3 BashCommand backed by a WorkerHost.
 * @param createHost - async factory; called once on first invocation.
 * @param indexURL   - passed to worker init; must be non-empty.
 */
export function makePython3Command(
  createHost: () => Promise<WorkerHost>,
  indexURL: string,
): BashCommand {
  let _host: WorkerHost | undefined;
  let _initPr: Promise<void> | undefined;

  const ensureInit = async (): Promise<WorkerHost> => {
    if (!_host) _host = await createHost();
    _initPr ??= _host.call<boolean>("init", { indexURL }).then(() => {});
    await _initPr;
    return _host;
  };

  return async (ctx: BashCommandContext): Promise<ExecResult> => {
    const host = await ensureInit();

    // Parse: python3 -c <code>
    const cIdx = ctx.args.indexOf("-c");
    if (cIdx === -1 || !ctx.args[cIdx + 1]) {
      return { stdout: "", stderr: "python3: -c option required\n", exitCode: 1 };
    }
    const code = ctx.args[cIdx + 1] as string;

    const r = await host.call<PyExecResult>("exec", {
      code,
      stdin: ctx.stdin || undefined,
    });

    return { stdout: r.stdout, stderr: r.stderr, exitCode: r.exitCode };
  };
}

// ── Default export (real worker) ─────────────────────────────────────────────

const _workerUrl = new URL("../workers/py.worker.js", import.meta.url);
/** Node: pyodide from package node_modules; browser: override with pyIndexURL at attach time. */
const _indexURL = new URL("../../node_modules/pyodide/", import.meta.url).href;

export const python3Command: BashCommand = makePython3Command(
  () => WorkerHost.create(_workerUrl),
  _indexURL,
);
