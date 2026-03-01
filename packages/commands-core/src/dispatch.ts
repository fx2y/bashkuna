import { notFound } from "@bashkuna/core";
import type { ExecOpts, ExecResult } from "@bashkuna/core";
import { parseShell } from "./parse.js";
import type { BashCommand, BashCommandContext, FsContext } from "./types.js";

/**
 * Dispatch one script through the command registry. Browser-safe.
 * Recursion guard: depth>0 returns notFound without invoking fallback.
 * @param fallback OS runner exec, invoked at depth=0 only for unregistered commands.
 */
export async function dispatchScript(
  script: string,
  depth: number,
  opts: ExecOpts | undefined,
  cmds: Map<string, BashCommand>,
  fs: FsContext,
  cwd: string,
  fallback?: (script: string, opts?: ExecOpts) => Promise<ExecResult>,
): Promise<ExecResult> {
  let tokens: string[];
  try {
    tokens = parseShell(script);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { stdout: "", stderr: `${message}\n`, exitCode: 2 };
  }

  const [cmd, ...args] = tokens;
  if (!cmd) return { stdout: "", stderr: "", exitCode: 0 };

  const handler = cmds.get(cmd);
  if (handler) {
    const ctx: BashCommandContext = {
      exec: (s) => dispatchScript(s, depth + 1, opts, cmds, fs, cwd, fallback),
      depth,
      fs,
      args,
      stdin: "",
      cwd: opts?.cwd ?? cwd,
    };
    return handler(ctx);
  }

  if (depth > 0) return notFound(cmd);
  return fallback ? fallback(script, opts) : notFound(cmd);
}
