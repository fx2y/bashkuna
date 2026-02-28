import type { ExecResult } from "@bashkuna/core";
import type { BashCommand } from "../types.js";

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });
const err = (stderr: string, exitCode = 1): ExecResult => ({ stdout: "", stderr, exitCode });

/**
 * base64: encode or decode with correct UTF-8 semantics. (ST.C1.03, ST.C1.04)
 * Encode: input text → UTF-8 bytes → base64 string.
 * Decode (-d): base64 string → bytes → UTF-8 text.
 * Input: from file arg or stdin.
 */
export const base64Command: BashCommand = async (ctx) => {
  const decode = ctx.args.includes("-d") || ctx.args.includes("--decode");
  const fileArg = ctx.args.find((a) => !a.startsWith("-"));

  try {
    if (decode) {
      const b64 = fileArg ? await ctx.fs.readFile(fileArg) : ctx.stdin;
      // ST.C1.04: base64 → bytes → UTF-8 text
      const bytes = Uint8Array.from(Buffer.from(b64.trim(), "base64"));
      const txt = new TextDecoder().decode(bytes);
      return ok(txt);
    }

    // Encode path
    const input = fileArg ? await ctx.fs.readFile(fileArg) : ctx.stdin;
    // ST.C1.03: text → UTF-8 bytes → base64
    const bytes = new TextEncoder().encode(input);
    const out = Buffer.from(bytes).toString("base64");
    return ok(`${out}\n`);
  } catch (e) {
    return err(String(e));
  }
};
