import type { CommandHandle, ExecOpts, ExecResult } from "@bashkuna/core";
import { dispatchScript } from "./dispatch.js";
import { nodeFsContext } from "./fs-node.js";
import { parseShell } from "./parse.js";
import { resultToHandle } from "./result-handle.js";
import { resolvePackIds, RuntimePackRegistry } from "./runtime-pack-registry.js";
import type { BashCommand, BashConfig, CommandPack, FsContext } from "./types.js";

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
  private readonly runtime: RuntimePackRegistry;

  constructor(config?: BashConfig) {
    this.fallRunner = config?.runner;
    this._cwd = config?.cwd ?? process.cwd();
    this._fs = config?.fs ?? nodeFsContext(this._cwd);
    const packs = resolvePackIds(config?.packs);
    this.runtime = new RuntimePackRegistry(packs, "node");
    this.runtime.installBuiltinHelp();
    this.cmds = this.runtime.reg;
    for (const [n, c] of Object.entries(config?.customCommands ?? {})) this.cmds.set(n, c);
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
    this.runtime.attachPack(p);
  }

  /**
   * Remove all commands belonging to pack `id`. No-op if id not attached.
   * (C4.T0.3)
   */
  detachPack(id: string): void {
    this.runtime.detachPack(id);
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
