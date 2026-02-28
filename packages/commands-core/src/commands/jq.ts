import type { ExecResult } from "@bashkuna/core";
import { readInputFilesText } from "../io.js";
import type { BashCommand } from "../types.js";

const ok = (stdout: string): ExecResult => ({ stdout, stderr: "", exitCode: 0 });
const err = (stderr: string, exitCode = 1): ExecResult => ({ stdout: "", stderr, exitCode });

/**
 * jq: minimal JSON processor supporting `.` (identity) and `.key.subkey` (property access).
 * Reads from file args or stdin. UTF-8 text (ST.C1.02).
 */
export const jqCommand: BashCommand = async (ctx) => {
  const [filter = "."] = ctx.args;
  const files = ctx.args.slice(1).filter((a) => !a.startsWith("-"));

  const input = files.length ? (await readInputFilesText(ctx, files)).join("") : ctx.stdin;

  try {
    // biome-ignore lint/suspicious/noExplicitAny: dynamic JSON traversal
    let data: any = JSON.parse(input);

    if (filter === ".") {
      return ok(`${JSON.stringify(data, null, 2)}\n`);
    }

    if (filter.startsWith(".")) {
      const keys = filter.slice(1).split(".").filter(Boolean);
      for (const k of keys) {
        // biome-ignore lint/suspicious/noExplicitAny: dynamic traversal
        data = (data as any)[k];
      }
      const out = typeof data === "string" ? `"${data}"` : JSON.stringify(data);
      return ok(`${out}\n`);
    }

    return err(`jq: unsupported filter: ${filter}`);
  } catch (e) {
    return err(`jq: parse error: ${e}`);
  }
};
