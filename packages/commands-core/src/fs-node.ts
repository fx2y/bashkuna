import { lstat, readFile, readdir, stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { FileStat, FsContext } from "./types.js";

/** Node.js FsContext implementation using real filesystem. Path resolution: relative→cwd-based. */
export function nodeFsContext(cwd: string): FsContext {
  const abs = (p: string) => (p.startsWith("/") ? p : resolve(cwd, p));

  return {
    async readFile(path: string): Promise<string> {
      return readFile(abs(path), "utf8");
    },
    async readFileBuffer(path: string): Promise<Uint8Array> {
      const buf = await readFile(abs(path));
      return new Uint8Array(buf);
    },
    async stat(path: string): Promise<FileStat> {
      const lst = await lstat(abs(path));
      if (lst.isSymbolicLink()) {
        try {
          const st = await stat(abs(path));
          return { isDirectory: st.isDirectory(), isSymbolicLink: true, mode: lst.mode };
        } catch {
          return { isDirectory: false, isSymbolicLink: true, mode: lst.mode };
        }
      }
      return { isDirectory: lst.isDirectory(), isSymbolicLink: false, mode: lst.mode };
    },
    async readdir(path: string): Promise<string[]> {
      return readdir(abs(path));
    },
  };
}
