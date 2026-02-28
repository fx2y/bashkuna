import type { ExecResult } from "@bashkuna/core";
import { readInputFilesText } from "../io.js";
import type { BashCommand } from "../types.js";

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });
const err = (stderr: string, exitCode = 1): ExecResult => ({ stdout: "", stderr, exitCode });

/** cat: concatenate files or pass stdin through. UTF-8 text (ST.C1.02). */
export const catCommand: BashCommand = async (ctx) => {
  const files = ctx.args.filter((a) => !a.startsWith("-"));
  if (!files.length) return ok(ctx.stdin);
  try {
    const texts = await readInputFilesText(ctx, files);
    return ok(texts.join(""));
  } catch (e) {
    return err(String(e));
  }
};
