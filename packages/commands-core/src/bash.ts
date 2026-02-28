import { notFound } from "@bashkuna/core";
import type { CommandHandle, ExecOpts, ExecResult, SandboxEvent } from "@bashkuna/core";
import { registerBuiltins } from "./commands/index.js";
import { nodeFsContext } from "./fs-node.js";
import { parseShell } from "./parse.js";
import type { BashCommand, BashCommandContext, BashConfig, FsContext } from "./types.js";

/** Wrap a completed ExecResult into a CommandHandle (non-streaming). */
function resultToHandle(result: ExecResult): CommandHandle {
  const events: SandboxEvent[] = [
    ...(result.stdout ? [{ type: "stdout" as const, chunk: result.stdout }] : []),
    ...(result.stderr ? [{ type: "stderr" as const, chunk: result.stderr }] : []),
    { type: "exit" as const, exitCode: result.exitCode },
  ];
  return {
    async *logs() {
      yield* events;
    },
    wait: () => Promise.resolve({ exitCode: result.exitCode }),
    kill: () => Promise.resolve(),
    stdout: () => Promise.resolve(result.stdout),
    stderr: () => Promise.resolve(result.stderr),
  };
}

/**
 * Bash: pure-TS command runtime with optional OS fallthrough.
 * Registry-based dispatch: registered BashCommands execute in-process (no child_process).
 * Unknown commands fall through to `config.runner` (e.g. LocalRunner) or return exitCode 127.
 * Implements Runner: usable anywhere a Runner is expected. (ST.C0.02)
 */
export class Bash {
  private readonly cmds: Map<string, BashCommand>;
  private readonly fallRunner?: import("@bashkuna/core").Runner;
  private readonly _fs: FsContext;
  private readonly _cwd: string;

  constructor(config?: BashConfig) {
    this.cmds = new Map();
    this.fallRunner = config?.runner;
    this._cwd = config?.cwd ?? process.cwd();
    this._fs = config?.fs ?? nodeFsContext(this._cwd);
    registerBuiltins(this.cmds);
  }

  /** Expose registry for custom command registration. */
  get reg(): Map<string, BashCommand> {
    return this.cmds;
  }

  async exec(script: string, opts?: ExecOpts): Promise<ExecResult> {
    return this._dispatch(script, 0, opts);
  }

  async spawn(script: string, opts?: ExecOpts): Promise<CommandHandle> {
    const tokens = parseShell(script);
    const [cmd] = tokens;
    // If not a registered command and runner is available, use runner's spawn for real streaming.
    if (cmd && !this.cmds.has(cmd) && this.fallRunner) {
      return this.fallRunner.spawn(script, opts);
    }
    const result = await this.exec(script, opts);
    return resultToHandle(result);
  }

  private async _dispatch(script: string, depth: number, opts?: ExecOpts): Promise<ExecResult> {
    const tokens = parseShell(script);
    const [cmd, ...args] = tokens;
    if (!cmd) return { stdout: "", stderr: "", exitCode: 0 };

    const handler = this.cmds.get(cmd);
    if (handler) {
      const ctx: BashCommandContext = {
        exec: (s) => this._dispatch(s, depth + 1, opts),
        depth,
        fs: this._fs,
        args,
        stdin: "",
        cwd: opts?.cwd ?? this._cwd,
      };
      return handler(ctx);
    }

    // Recursion guard: depth > 0 returns notFound without invoking fallthrough.
    if (depth > 0) return notFound(cmd);

    // Top-level fallthrough to OS runner if configured.
    if (this.fallRunner) return this.fallRunner.exec(script, opts);

    return notFound(cmd);
  }
}
