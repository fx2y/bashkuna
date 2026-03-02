import type { ExecResult } from "@bashkuna/core";

// ── Pack model (C2.T0.1) ──────────────────────────────────────────────────────

/** Browser compatibility flag for a command. "ok"=safe in browser; "no"=Node-only. */
export type BrowserFlag = "ok" | "no";

/** Metadata + lazy loader for a single command inside a pack. */
export interface CommandManifest {
  /** Command name (e.g. "cat"). Must be unique across all loaded packs. */
  name: string;
  /** Pack id this command belongs to (e.g. "core-io"). */
  pack: string;
  /** Browser safety flag. */
  browser: BrowserFlag;
  /** Short usage string. */
  synopsis: string;
  /** Runnable example strings. */
  examples: string[];
  tags?: string[];
  requires?: string[];
  provides?: string[];
  /** Literal dynamic import returning the command's execute function. */
  load: () => Promise<{ name: string; execute: BashCommand }>;
}

/** A bundle of related CommandManifests. */
export interface CommandPack {
  /** Unique pack identifier. */
  id: string;
  version: string;
  cmds: CommandManifest[];
}

/**
 * Pack kind discriminator. (C6.T0.3)
 * "core" = always loaded; "heavy" = explicit opt-in only (wasm, native, etc.).
 * Heavy packs attach via attachPack(); never in DEFAULT_PACKS.
 */
export type PackKind = "core" | "heavy";

// ── FS / command context ──────────────────────────────────────────────────────

/** File stat metadata for ls/classify. */
export interface FileStat {
  isDirectory: boolean;
  isSymbolicLink: boolean;
  /** POSIX mode bits (e.g. 0o755). */
  mode: number;
}

/** File-system abstraction injected into command context. Enables virtual FS in tests/browser. */
export interface FsContext {
  /** Read file as UTF-8 text. */
  readFile(path: string): Promise<string>;
  /** Read file as raw bytes. */
  readFileBuffer(path: string): Promise<Uint8Array>;
  /** Stat a path. */
  stat(path: string): Promise<FileStat>;
  /** List directory entries (names only). */
  readdir(path: string): Promise<string[]>;
}

/** Enriched context passed to registered BashCommands. Extends core CommandContext shape. */
export interface BashCommandContext {
  /** Dispatch another command by full script string. Depth-tracked: recursive calls increment depth. */
  exec: (script: string) => Promise<ExecResult>;
  /** Call depth (0=top-level). */
  depth: number;
  /** File system abstraction. */
  fs: FsContext;
  /** Positional arguments (tokens after command name). */
  args: string[];
  /** Standard input text. Empty string if none provided. */
  stdin: string;
  /** Working directory for relative path resolution. */
  cwd: string;
}

/** A command registered in the Bash registry. */
export type BashCommand = (ctx: BashCommandContext) => Promise<ExecResult>;

/** Configuration for the Bash class. */
export interface BashConfig {
  /**
   * File system abstraction. Defaults to real Node.js FS rooted at `cwd`.
   * Inject a virtual FS for browser/test isolation.
   */
  fs?: FsContext;
  /** Working directory for relative paths. Defaults to process.cwd(). */
  cwd?: string;
  /**
   * Fallthrough runner: invoked when a command is not registered.
   * Enables OS command execution (e.g. via LocalRunner) alongside TS commands.
   * If omitted, unregistered commands return exitCode 127.
   */
  runner?: import("@bashkuna/core").Runner;
  /**
   * Pack IDs to load. Defaults to all built-in packs.
   * Pass [] to start with an empty registry.
   */
  packs?: string[];
  /**
   * Custom commands merged on top of pack registry. Custom wins on name collision.
   */
  customCommands?: Record<string, BashCommand>;
}
