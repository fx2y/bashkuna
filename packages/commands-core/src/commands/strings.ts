import type { ExecResult } from "@bashkuna/core";
import type { BashCommand } from "../types.js";

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });
const err = (stderr: string, exitCode = 1): ExecResult => ({ stdout: "", stderr, exitCode });

/**
 * strings: extract printable Unicode sequences (min length 4) from binary files. (ST.C1.05)
 * Unicode-aware: decodes bytes as UTF-8 first, then matches printable categories.
 * Flags: -n <min> sets minimum sequence length (default 4).
 */
export const stringsCommand: BashCommand = async (ctx) => {
  let minLen = 4;
  const files: string[] = [];

  for (let i = 0; i < ctx.args.length; i++) {
    // biome-ignore lint/style/noNonNullAssertion: i<ctx.args.length guarantees item exists
    const a = ctx.args[i]!;
    if (a === "-n" && ctx.args[i + 1]) {
      minLen = Number(ctx.args[++i]);
    } else if (!a.startsWith("-")) {
      files.push(a);
    }
  }

  if (!files.length) return ok("");

  try {
    const results: string[] = [];
    for (const p of files) {
      // ST.C1.05: decode as UTF-8, then Unicode-category match
      const bytes = await ctx.fs.readFileBuffer(p);
      const s = new TextDecoder().decode(bytes);
      // Unicode printable: letters, numbers, punctuation, symbols, space-separator
      const pattern = new RegExp(`[\\p{L}\\p{N}\\p{P}\\p{S}\\p{Zs}]{${minLen},}`, "gu");
      const matches = [...s.matchAll(pattern)].map((m) => m[0]);
      results.push(...matches);
    }
    return ok(results.length > 0 ? `${results.join("\n")}\n` : "");
  } catch (e) {
    return err(String(e));
  }
};
