import type { ExecResult } from "@bashkuna/core";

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
}
