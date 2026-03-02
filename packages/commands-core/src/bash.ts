import type { CommandHandle, ExecOpts, ExecResult } from "@bashkuna/core";
import { dispatchScript } from "./dispatch.js";
import { nodeFsContext } from "./fs-node.js";
import { allPacks } from "./packs/index.js";
import { parseShell } from "./parse.js";
import { createHelpCommand, createLazyCommand, createRegistryFromPacks } from "./registry.js";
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
  /** cmd name → pack id; tracks runtime-attached commands for detach. */
  private readonly _cmdPackIds = new Map<string, string>();

  constructor(config?: BashConfig) {
    this.fallRunner = config?.runner;
    this._cwd = config?.cwd ?? process.cwd();
    this._fs = config?.fs ?? nodeFsContext(this._cwd);
    const packs = resolvePacks(config?.packs);
    this.cmds = createRegistryFromPacks(packs);
    this.cmds.set("help", createHelpCommand(packs));
    for (const [n, c] of Object.entries(config?.customCommands ?? {})) this.cmds.set(n, c);
    // Track initial pack membership for future detach.
    for (const p of packs) for (const m of p.cmds) this._cmdPackIds.set(m.name, m.pack);
  }

  /** Expose registry for custom command registration. */
  get reg(): Map<string, BashCommand> {
    return this.cmds;
  }

  /**
   * Attach a CommandPack at runtime. Last-write-wins on name collision.
   * Updates help registry. (C4.T0.3)
   */
  attachPack(p: CommandPack): void {
    for (const m of p.cmds) {
      this.cmds.set(m.name, createLazyCommand(m));
      this._cmdPackIds.set(m.name, m.pack);
    }
  }

  /**
   * Remove all commands belonging to pack `id`. No-op if id not attached.
   * (C4.T0.3)
   */
  detachPack(id: string): void {
    for (const [name, packId] of this._cmdPackIds) {
      if (packId === id) {
        this.cmds.delete(name);
        this._cmdPackIds.delete(name);
      }
    }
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
