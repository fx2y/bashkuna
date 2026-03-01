import type { CommandHandle, ExecOpts, ExecResult } from "@bashkuna/core";
import { registerBuiltins } from "./commands/index.js";
import { dispatchScript } from "./dispatch.js";
import { nodeFsContext } from "./fs-node.js";
import { parseShell } from "./parse.js";
import { resultToHandle } from "./result-handle.js";
import type { BashCommand, BashConfig, FsContext } from "./types.js";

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
    const runner = this.fallRunner;
    const fallback = runner ? (s: string, o?: ExecOpts) => runner.exec(s, o) : undefined;
    return dispatchScript(script, 0, opts, this.cmds, this._fs, this._cwd, fallback);
  }

  async spawn(script: string, opts?: ExecOpts): Promise<CommandHandle> {
    const tokens = parseShell(script);
    const [cmd] = tokens;
    // If not a registered command and runner is available, use runner's spawn for real streaming.
    if (cmd && !this.cmds.has(cmd) && this.fallRunner) {
      return this.fallRunner.spawn(script, opts);
    }
    return resultToHandle(await this.exec(script, opts));
  }

  private async _dispatch(script: string, depth: number, opts?: ExecOpts): Promise<ExecResult> {
    const runner = this.fallRunner;
    const fallback = runner ? (s: string, o?: ExecOpts) => runner.exec(s, o) : undefined;
    return dispatchScript(script, depth, opts, this.cmds, this._fs, this._cwd, fallback);
  }
}
