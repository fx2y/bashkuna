import type { ExecResult } from "@bashkuna/core";
import type { BashCommand, FileStat } from "../types.js";

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });
const err = (stderr: string, exitCode = 1): ExecResult => ({ stdout: "", stderr, exitCode });

/** Return the -F classify suffix for a stat result. (ST.C1.06) */
const suffix = (st: FileStat): string =>
  st.isDirectory ? "/" : st.isSymbolicLink ? "@" : st.mode & 0o111 ? "*" : "";

/**
 * ls: list directory entries.
 * Flags: -F classify (append / @ *), -1 one-per-line (default), -a include dot files.
 */
export const lsCommand: BashCommand = async (ctx) => {
  const classify = ctx.args.some((a) => a.includes("F"));
  const showHidden = ctx.args.some((a) => a.includes("a"));
  const dirs = ctx.args.filter((a) => !a.startsWith("-"));
  const target = dirs[0] ?? ctx.cwd;

  try {
    const entries = await ctx.fs.readdir(target);
    const visible = showHidden ? entries : entries.filter((e) => !e.startsWith("."));

    const lines: string[] = [];
    for (const entry of visible) {
      if (classify) {
        try {
          const st = await ctx.fs.stat(`${target}/${entry}`);
          lines.push(`${entry}${suffix(st)}`);
        } catch {
          lines.push(entry);
        }
      } else {
        lines.push(entry);
      }
    }

    return ok(lines.length > 0 ? `${lines.join("\n")}\n` : "");
  } catch (e) {
    return err(String(e));
  }
};
