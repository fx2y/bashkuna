/**
 * Policy: every public package must have an API surface lock test.
 * Breaking export additions fail vitest inline snapshot checks.
 * This script verifies the enforcement scaffolding is present. (C6.T1.3, ST.C6.03)
 *
 * BREAKING CHANGE POLICY:
 *   - Adding exports: update inline snapshot + bump minor version.
 *   - Removing/renaming exports: update inline snapshot + bump major version.
 *   - All packages are 0.x (pre-release); major bump = explicit CHANGELOG entry.
 */
import { readFileSync, existsSync } from "node:fs";

const PUBLIC_PACKAGES = [
  { name: "@bashkuna/core", testFile: "packages/core/src/index.test.ts" },
  { name: "@bashkuna/commands-core", testFile: "packages/commands-core/src/bash.test.ts" },
  { name: "@bashkuna/commands-wasm", testFile: "packages/commands-wasm/src/api.test.ts" },
];

let failed = false;
for (const pkg of PUBLIC_PACKAGES) {
  if (!existsSync(pkg.testFile)) {
    console.error(`FAIL: ${pkg.name} has no API surface test at ${pkg.testFile}`);
    failed = true;
    continue;
  }
  const src = readFileSync(pkg.testFile, "utf8");
  if (!src.includes("toMatchInlineSnapshot")) {
    console.error(`FAIL: ${pkg.name} test ${pkg.testFile} has no toMatchInlineSnapshot lock`);
    failed = true;
    continue;
  }
  console.log(`OK: ${pkg.name} → ${pkg.testFile}`);
}

if (failed) {
  console.error("\ncheck-api-semver FAILED: add API surface lock tests before merging");
  process.exit(1);
}
console.log("\ncheck-api-semver OK: all public packages have API surface locks");
