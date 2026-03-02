/**
 * commands-wasm: WASM-based command pack (python3, sqlite3).
 * browser:"no" until WebWorker impl lands (C4.T5.1 flips the flag).
 * Pyodide/sql.js asset paths MUST be explicit – no hardcoded /pyodide/ in dist.
 */
import type { CommandManifest, CommandPack } from "@bashkuna/commands-core";

export const python3Manifest: CommandManifest = {
  name: "python3",
  pack: "wasm",
  browser: "ok",
  synopsis: "python3 [-c code] [file]",
  examples: ["python3 -c 'print(1+1)'"],
  tags: ["wasm", "python"],
  load: () =>
    import("./commands/python3.js").then((m) => ({ name: "python3", execute: m.python3Command })),
};

export const sqlite3Manifest: CommandManifest = {
  name: "sqlite3",
  pack: "wasm",
  browser: "ok",
  synopsis: "sqlite3 [db] [sql]",
  examples: ["sqlite3 :memory: 'SELECT 1'"],
  tags: ["wasm", "sql"],
  load: () =>
    import("./commands/sqlite3.js").then((m) => ({
      name: "sqlite3",
      execute: m.sqlite3Command,
    })),
};

/** Wasm command pack. Register via Bash.attachPack(wasmPack). */
export const wasmPack: CommandPack = {
  id: "wasm",
  version: "1",
  cmds: [python3Manifest, sqlite3Manifest],
};
