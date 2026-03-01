---
paths: ["biome.json", "vitest.config.ts", "packages/**/*.test.ts"]
---
# TOOLING CONTRACT
- **Lint/Fmt:** `biome` root-only. 0 ESLint/Prettier.
- **Test Matrix:** `vitest` ^4.0.0. `passWithNoTests: true` mandatory on untested pkgs.
- **Isolation:** Parallel tests via `memFs`. OS parity gaps (symlinks) require explicit integration tests (`nodeFsContext`).
- **Conformance:** Matrix driven. CI targets MUST declare `full` capability & pass local/docker suites.
- **API Lock:** `toMatchInlineSnapshot` on sorted `Object.keys()` to lock exports minimalities.