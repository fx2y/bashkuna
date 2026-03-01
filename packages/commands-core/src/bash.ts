import type { CommandHandle, ExecOpts, ExecResult } from "@bashkuna/core";
import { dispatchScript } from "./dispatch.js";
import { nodeFsContext } from "./fs-node.js";
import { allPacks } from "./packs/index.js";
import { parseShell } from "./parse.js";
import { createHelpCommand, createRegistryFromPacks } from "./registry.js";
import { resultToHandle } from "./result-handle.js";
import type { BashCommand, BashConfig, CommandPack, FsContext } from "./types.js";

/** Resolve pack IDs to CommandPack instances. Undefined → all built-in packs. */
function resolvePacks(ids?: string[]): CommandPack[] {
  if (ids === undefined) return allPacks;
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
}

/**
 * Bash: pure-TS command runtime with optional OS fallthrough.
 * Registry built from CommandPacks (lazy loaded). Custom commands override pack commands.
 * Unknown commands fall through to `config.runner` or return exitCode 127.
 * Implements Runner: usable anywhere a Runner is expected. (ST.C0.02)
 */
export class Bash {
  private readonly cmds: Map<string, BashCommand>;
  private readonly fallRunner?: import("@bashkuna/core").Runner;
  private readonly _fs: FsContext;
  private readonly _cwd: string;

  constructor(config?: BashConfig) {
    this.fallRunner = config?.runner;
    this._cwd = config?.cwd ?? process.cwd();
    this._fs = config?.fs ?? nodeFsContext(this._cwd);
    const packs = resolvePacks(config?.packs);
    this.cmds = createRegistryFromPacks(packs);
    this.cmds.set("help", createHelpCommand(packs));
    for (const [n, c] of Object.entries(config?.customCommands ?? {})) this.cmds.set(n, c);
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
    let tokens: string[];
    try {
      tokens = parseShell(script);
    } catch {
      return resultToHandle(await this.exec(script, opts));
    }
    const [cmd] = tokens;
    // If not a registered command and runner is available, use runner's spawn for real streaming.
    if (cmd && !this.cmds.has(cmd) && this.fallRunner) {
      return this.fallRunner.spawn(script, opts);
    }
    return resultToHandle(await this.exec(script, opts));
  }
}
