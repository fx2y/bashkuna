#!/usr/bin/env node
/**
 * Copy sql-wasm.wasm to packages/studio/public/sqljs/.
 * Deterministic: overwrites on every run.
 * (C4.T1.2, ST.C4.06)
 */
import { cpSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(import.meta.url), "../..");
const src = join(root, "packages/commands-wasm/node_modules/sql.js/dist/sql-wasm.wasm");
const dest = join(root, "packages/studio/public/sqljs");

mkdirSync(dest, { recursive: true });
cpSync(src, join(dest, "sql-wasm.wasm"), { force: true });
console.log(`sql-wasm.wasm → ${dest}/sql-wasm.wasm`);
