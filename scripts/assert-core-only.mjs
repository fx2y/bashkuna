/**
 * ST.C6.09: Assert core-only install has zero wasm payload artifacts.
 * Run BEFORE mise wasm-assets to prove wasm files only arrive via explicit opt-in.
 * C6.T0.2 / C6.V1
 */
import { existsSync } from "node:fs";

const WASM_ARTIFACTS = [
  "packages/studio/public/pyodide",
  "packages/studio/public/sqljs/sql-wasm.wasm",
  "packages/studio/public/sqljs/sql-wasm-browser.wasm",
];

let failed = false;
for (const p of WASM_ARTIFACTS) {
  if (existsSync(p)) {
    console.error(`FAIL: wasm artifact exists at ${p}; wasm assets must arrive only via "mise run wasm-assets"`);
    failed = true;
  }
}

if (failed) {
  console.error("core-only-assert FAILED: remove wasm artifacts before running this gate");
  process.exit(1);
}
console.log("core-only-assert OK: no wasm payload artifacts in default install paths");
