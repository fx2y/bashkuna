import type { ExecResult } from "@bashkuna/core";
import type { BashCommand, FileStat } from "../types.js";

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });
const err = (stderr: string, exitCode = 1): ExecResult => ({ stdout: "", stderr, exitCode });

/** Return the -F classify suffix for a stat result. (ST.C1.06) Symlink checked before dir. */
const suffix = (st: FileStat): string =>
  st.isSymbolicLink ? "@" : st.isDirectory ? "/" : st.mode & 0o111 ? "*" : "";
const formatTarget = (target: string, st: FileStat, classify: boolean): string =>
  classify ? `${target}${suffix(st)}\n` : `${target}\n`;

/**
 * ls: list directory entries.
 * Flags: -F classify (append / @ *), -1 one-per-line (default), -a include dot files,
 *        -d list target itself (not contents). ST.C1.06, ST1.18.
 */
export const lsCommand: BashCommand = async (ctx) => {
  const flags = ctx.args.filter((a) => a.startsWith("-")).join("");
  const classify = flags.includes("F");
  const showHidden = flags.includes("a");
  const dirOnly = flags.includes("d");
  const positional = ctx.args.filter((a) => !a.startsWith("-"));
  const target = positional[0] ?? ctx.cwd;

  try {
    const targetStat = await ctx.fs.stat(target);

    if (dirOnly || !targetStat.isDirectory) {
      // -d OR file-like target: stat target itself, do not list contents.
      return ok(formatTarget(target, targetStat, classify));
    }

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
