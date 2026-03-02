#!/usr/bin/env node
/**
 * Copy sql-wasm-browser.wasm + sql-wasm.wasm + sql-wasm-browser.js to packages/studio/public/sqljs/.
 * Deterministic: overwrites on every run.
 * NOTE: sql-wasm-browser.js locateFile requests "sql-wasm-browser.wasm" (not "sql-wasm.wasm").
 * (C4.T1.2, ST.C4.06)
 */
import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "../..");
const sqlDist = join(root, "packages/commands-wasm/node_modules/sql.js/dist");
const dest = join(root, "packages/studio/public/sqljs");

mkdirSync(dest, { recursive: true });
cpSync(join(sqlDist, "sql-wasm.wasm"), join(dest, "sql-wasm.wasm"), { force: true });
cpSync(join(sqlDist, "sql-wasm-browser.wasm"), join(dest, "sql-wasm-browser.wasm"), {
  force: true,
});
cpSync(join(sqlDist, "sql-wasm-browser.js"), join(dest, "sql-wasm-browser.js"), { force: true });
console.log(`sql-wasm-browser.wasm + sql-wasm.wasm + sql-wasm-browser.js → ${dest}/`);
