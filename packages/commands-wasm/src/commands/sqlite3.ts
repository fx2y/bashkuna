/** sqlite3 command stub – full impl lands in C4.E4 (sql worker). */
import type { BashCommand } from "@bashkuna/commands-core";

export const sqlite3Command: BashCommand = async () => {
  throw new Error("sqlite3: wasm worker not yet implemented (C4.E4)");
};
