/**
 * C4.T3.3: python3 command – lazy WorkerHost init + exec via RPC.
 * makePython3Command factory enables DI for tests (mock bridge via WorkerHost.fromBridge).
 * Module-level singleton: one WorkerHost + one init call per module lifecycle.
 */
import type { BashCommand, BashCommandContext } from "@bashkuna/commands-core";
import type { ExecResult } from "@bashkuna/core";
import { defaultPyIndexURL, defaultPyWorkerURL } from "../asset-url.js";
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

    // Public py-worker emits stdout/stderr as Nfy and may only return {exitCode};
    // typed py.worker returns full PyExecResult. Support both shapes.
    let nfyStdout = "";
    let nfyStderr = "";
    let nfyExitCode: number | undefined;
    const unsub = host.onNotify((n) => {
      if (n.t === "stdout") nfyStdout += n.d;
      else if (n.t === "stderr") nfyStderr += n.d;
      else if (
        n.t === "done" &&
        typeof n.d === "object" &&
        n.d != null &&
        "exitCode" in n.d &&
        typeof (n.d as { exitCode?: unknown }).exitCode === "number"
      ) {
        nfyExitCode = (n.d as { exitCode: number }).exitCode;
      }
    });
    try {
      const r = await host.call<Partial<PyExecResult> & { exitCode?: number }>("exec", {
        code,
        stdin: ctx.stdin || undefined,
      });
      return {
        stdout: typeof r.stdout === "string" ? r.stdout : nfyStdout,
        stderr: typeof r.stderr === "string" ? r.stderr : nfyStderr,
        exitCode: typeof r.exitCode === "number" ? r.exitCode : (nfyExitCode ?? 0),
      };
    } finally {
      unsub();
    }
  };
}

// ── Default export (real worker) ─────────────────────────────────────────────

const _workerUrl = defaultPyWorkerURL();
const _indexURL = defaultPyIndexURL();

export const python3Command: BashCommand = makePython3Command(
  () => WorkerHost.create(_workerUrl),
  _indexURL,
);
