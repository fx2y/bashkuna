/**
 * Browser-safe Bash runtime. Zero node: imports, no process.cwd(), no Buffer.
 * Uses memFsContext (virtual FS) by default; inject custom FsContext via config.fs.
 * (ST.C1.07, ST.C1.10)
 */
import type { CommandHandle, ExecOpts, ExecResult } from "@bashkuna/core";
import { registerBuiltins } from "./commands/index.js";
import { dispatchScript } from "./dispatch.js";
import { memFsContext } from "./mem-fs.js";
import { parseShell } from "./parse.js";
import { resultToHandle } from "./result-handle.js";
import type { BashCommand, FsContext } from "./types.js";

export interface BrowserBashConfig {
  /** Virtual filesystem seed: absolute path → UTF-8 content. Dirs auto-inferred. */
  files?: Record<string, string>;
  /** Working directory. Defaults to "/". */
  cwd?: string;
  /** Custom FsContext. If provided, `files` is ignored. */
  fs?: FsContext;
}

/**
 * Bash: browser-safe command runtime. Registered commands run via registry.
 * Unregistered commands return exitCode 127 (no OS fallthrough in browser).
 */
export class Bash {
  private readonly cmds: Map<string, BashCommand>;
  private readonly _fs: FsContext;
  private readonly _cwd: string;

  constructor(config?: BrowserBashConfig) {
    this.cmds = new Map();
    this._cwd = config?.cwd ?? "/";
    this._fs = config?.fs ?? memFsContext(config?.files ?? {});
    registerBuiltins(this.cmds);
  }

  /** Expose registry for custom command registration. */
  get reg(): Map<string, BashCommand> {
    return this.cmds;
  }

  async exec(script: string, opts?: ExecOpts): Promise<ExecResult> {
    return dispatchScript(script, 0, opts, this.cmds, this._fs, this._cwd);
  }

  async spawn(script: string, opts?: ExecOpts): Promise<CommandHandle> {
    let cmd: string | undefined;
    try {
      [cmd] = parseShell(script);
    } catch {
      return resultToHandle(await this.exec(script, opts));
    }
    if (!cmd || this.cmds.has(cmd)) {
      return resultToHandle(await this.exec(script, opts));
    }
    // Unregistered command: wrap notFound result as handle.
    return resultToHandle(await this.exec(script, opts));
  }
}

// Re-export for convenience.
export { memFsContext } from "./mem-fs.js";
export type { FsContext, BashCommand } from "./types.js";
