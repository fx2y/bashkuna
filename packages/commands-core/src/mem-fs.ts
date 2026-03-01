import type { FileStat, FsContext } from "./types.js";

/**
 * Build an in-memory FsContext from a flat file map. Browser-safe.
 * Directories are auto-inferred from file path ancestors.
 * @param files Absolute path → UTF-8 file content.
 */
export function memFsContext(files: Record<string, string>): FsContext {
  const fileMap = new Map<string, string>(Object.entries(files));

  // Auto-infer all ancestor directories from file paths.
  const dirSet = new Set<string>();
  dirSet.add("/");
  for (const p of fileMap.keys()) {
    const parts = p.split("/").filter(Boolean);
    for (let i = 1; i < parts.length; i++) {
      dirSet.add(`/${parts.slice(0, i).join("/")}`);
    }
  }

  return {
    readFile: async (p: string): Promise<string> => {
      const v = fileMap.get(p);
      if (v === undefined) throw new Error(`ENOENT: ${p}`);
      return v;
    },

    readFileBuffer: async (p: string): Promise<Uint8Array> => {
      const v = fileMap.get(p);
      if (v === undefined) throw new Error(`ENOENT: ${p}`);
      return new TextEncoder().encode(v);
    },

    stat: async (p: string): Promise<FileStat> => {
      if (dirSet.has(p)) return { isDirectory: true, isSymbolicLink: false, mode: 0o755 };
      if (fileMap.has(p)) return { isDirectory: false, isSymbolicLink: false, mode: 0o644 };
      throw new Error(`ENOENT: ${p}`);
    },

    readdir: async (p: string): Promise<string[]> => {
      const prefix = p === "/" ? "/" : `${p}/`;
      const entries = new Set<string>();

      for (const k of fileMap.keys()) {
        if (k.startsWith(prefix)) {
          const rel = k.slice(prefix.length);
          // Add first path segment (file name or top-level subdir name)
          entries.add(rel.split("/")[0] as string);
        }
      }
      for (const d of dirSet) {
        if (d !== p && d.startsWith(prefix)) {
          const rel = d.slice(prefix.length);
          if (!rel.includes("/")) entries.add(rel);
        }
      }

      if (!entries.size && !dirSet.has(p)) throw new Error(`ENOENT: ${p}`);
      return [...entries].sort();
    },
  };
}
