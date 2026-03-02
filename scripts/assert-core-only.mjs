/**
 * ST.C6.09: Assert core-only runtime/install path is wasm-free by contract.
 * Deterministic static checks only (no repo-state-sensitive public asset checks).
 * C6.T3.2 / C6.V1
 */
import { readFileSync } from "node:fs";

const FORBIDDEN_RUNTIME_DEPS = new Set(["@bashkuna/commands-wasm", "pyodide", "sql.js"]);

const RUNTIME_PKG_FILES = ["packages/core/package.json", "packages/commands-core/package.json"];

let failed = false;

for (const file of RUNTIME_PKG_FILES) {
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  const fields = [
    ["dependencies", pkg.dependencies ?? {}],
    ["optionalDependencies", pkg.optionalDependencies ?? {}],
    ["peerDependencies", pkg.peerDependencies ?? {}],
  ];

  for (const [fieldName, deps] of fields) {
    for (const depName of Object.keys(deps)) {
      if (!FORBIDDEN_RUNTIME_DEPS.has(depName)) continue;
      console.error(`FAIL: ${file} ${fieldName} includes forbidden wasm/runtime dep ${depName}`);
      failed = true;
    }
  }
}

const packsSrc = readFileSync("packages/commands-core/src/packs/index.ts", "utf8");
if (!packsSrc.includes('export const DEFAULT_PACKS = ["core"] as const;')) {
  console.error('FAIL: DEFAULT_PACKS must be ["core"] to keep wasm off by default');
  failed = true;
}
if (!packsSrc.includes('export const OPTIONAL_PACKS = ["wasm", "heavy"] as const;')) {
  console.error("FAIL: OPTIONAL_PACKS must include wasm/heavy opt-in seam");
  failed = true;
}
if (/export const DEFAULT_PACKS = \[[^\]]*"(wasm|heavy)"/.test(packsSrc)) {
  console.error("FAIL: DEFAULT_PACKS cannot include wasm/heavy");
  failed = true;
}

const installTaskSrc = readFileSync("mise.toml", "utf8");
const installBlock =
  installTaskSrc.match(/\[tasks\.install\][\s\S]*?(?:\n\[tasks\.|\n# ──|$)/)?.[0] ?? "";
if (/depends\s*=\s*\[[^\]]*["']wasm-assets["']/.test(installBlock)) {
  console.error("FAIL: install task must not depend on wasm-assets");
  failed = true;
}

if (failed) {
  console.error("core-only-assert FAILED: core/runtime path leaks wasm coupling");
  process.exit(1);
}

for (const file of RUNTIME_PKG_FILES) {
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  const depNames = Object.keys(pkg.dependencies ?? {});
  console.log(`core-only-assert OK: ${file} deps=[${depNames.join(",")}]`);
}
console.log("core-only-assert OK: defaults keep wasm off and install path has no wasm coupling");
