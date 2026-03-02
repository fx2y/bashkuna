#!/usr/bin/env node
import { cpSync, mkdirSync } from "node:fs";
/**
 * Copy pyodide distribution to packages/studio/public/pyodide/.
 * Deterministic: overwrites on every run. Source: resolved pyodide package dir.
 * (C4.T1.2, ST.C4.05)
 */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Resolve pyodide from commands-wasm where it is installed.
const wasmPkgDir = join(fileURLToPath(import.meta.url), "../../packages/commands-wasm");
const require = createRequire(join(wasmPkgDir, "package.json"));
const pkgJson = require.resolve("pyodide/package.json");
const pyodideDir = dirname(pkgJson);
const dest = join(fileURLToPath(import.meta.url), "../../packages/studio/public/pyodide");

mkdirSync(dest, { recursive: true });
cpSync(pyodideDir, dest, { recursive: true, force: true });
console.log(`pyodide → ${dest}`);
