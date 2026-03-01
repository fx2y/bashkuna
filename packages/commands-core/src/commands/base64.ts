import type { ExecResult } from "@bashkuna/core";
import type { BashCommand } from "../types.js";

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });
const err = (stderr: string, exitCode = 1): ExecResult => ({ stdout: "", stderr, exitCode });

/** Encode raw bytes to base64 string (browser-safe: btoa only). */
function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Decode base64 string to raw bytes (browser-safe: atob only). */
function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * base64: encode or decode with correct UTF-8 semantics. (ST.C1.03, ST.C1.04)
 * Encode: input text → UTF-8 bytes → base64 string.
 * Decode (-d): base64 string → bytes → UTF-8 text.
 * Input: from file arg or stdin. Browser-safe: uses btoa/atob.
 */
export const base64Command: BashCommand = async (ctx) => {
  const decode = ctx.args.includes("-d") || ctx.args.includes("--decode");
  const fileArg = ctx.args.find((a) => !a.startsWith("-"));

  try {
    if (decode) {
      const b64 = fileArg ? await ctx.fs.readFile(fileArg) : ctx.stdin;
      // ST.C1.04: base64 → bytes → UTF-8 text
      const txt = new TextDecoder().decode(base64ToBytes(b64.trim()));
      return ok(txt);
    }

    // Encode path: ST.C1.03: text → UTF-8 bytes → base64
    const input = fileArg ? await ctx.fs.readFile(fileArg) : ctx.stdin;
    return ok(`${bytesToBase64(new TextEncoder().encode(input))}\n`);
  } catch (e) {
    return err(String(e));
  }
};
