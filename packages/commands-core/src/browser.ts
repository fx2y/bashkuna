/**
 * Browser-safe Bash runtime. Zero node: imports, no process.cwd(), no Buffer.
 * Uses memFsContext (virtual FS) by default; inject custom FsContext via config.fs.
 * Registry built from CommandPacks (lazy loaded); browser:"no" commands excluded.
 * (ST.C1.07, ST.C1.10, ST.C2.07)
 */
import type { CommandHandle, ExecOpts, ExecResult } from "@bashkuna/core";
import { dispatchScript } from "./dispatch.js";
import { memFsContext } from "./mem-fs.js";
import { allPacks } from "./packs/index.js";
import { parseShell } from "./parse.js";
import { createHelpCommand, createRegistryFromPacks, filterBrowser } from "./registry.js";
import { resultToHandle } from "./result-handle.js";
import type { BashCommand, CommandPack, FsContext } from "./types.js";

export interface BrowserBashConfig {
  /** Virtual filesystem seed: absolute path → UTF-8 content. Dirs auto-inferred. */
  files?: Record<string, string>;
  /** Working directory. Defaults to "/". */
  cwd?: string;
  /** Custom FsContext. If provided, `files` is ignored. */
  fs?: FsContext;
  /**
   * Pack IDs to load. Defaults to all browser-safe built-in packs.
   * Pass [] to start with an empty registry.
   */
  packs?: string[];
  /**
   * Custom commands merged on top of pack registry. Custom wins on name collision.
   */
  customCommands?: Record<string, BashCommand>;
}

/** Resolve pack IDs → CommandPack[]; filter to browser-safe cmds only. */
function resolveBrowserPacks(ids?: string[]): CommandPack[] {
  const base =
    ids === undefined
      ? allPacks
      : (() => {
          const selected = allPacks.filter((p) => ids.includes(p.id));
          const known = new Set(selected.map((p) => p.id));
          const unknown = ids.filter((id) => !known.has(id));
          if (unknown.length > 0) {
            const valid = allPacks
              .map((p) => p.id)
              .sort()
              .join(", ");
            throw new Error(`unknown pack id(s): ${unknown.join(", ")}; valid: ${valid}`);
          }
          return selected;
        })();
  return base.map((p) => ({ ...p, cmds: filterBrowser(p.cmds) }));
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
    this._cwd = config?.cwd ?? "/";
    this._fs = config?.fs ?? memFsContext(config?.files ?? {});
    const packs = resolveBrowserPacks(config?.packs);
    this.cmds = createRegistryFromPacks(packs);
    this.cmds.set("help", createHelpCommand(packs));
    for (const [n, c] of Object.entries(config?.customCommands ?? {})) this.cmds.set(n, c);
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
