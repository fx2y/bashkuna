import type { BashCommandContext, FsContext } from "./types.js";

/**
 * Read multiple files as UTF-8 text strings. (ST.C1.01)
 * Use for text-processing commands: cat, jq.
 */
export const readInputFilesText = (
  ctx: Pick<BashCommandContext, "fs">,
  paths: string[],
): Promise<string[]> => Promise.all(paths.map((p) => ctx.fs.readFile(p)));

/**
 * Read multiple files as raw byte arrays. (ST.C1.01)
 * Use for binary-aware commands: base64, strings.
 */
export const readInputFilesBytes = (
  ctx: Pick<BashCommandContext, "fs">,
  paths: string[],
): Promise<Uint8Array[]> => Promise.all(paths.map((p) => ctx.fs.readFileBuffer(p)));

/** Convenience: read a single file as text via a bare FsContext. */
export const readFileText = (fs: FsContext, path: string): Promise<string> => fs.readFile(path);
