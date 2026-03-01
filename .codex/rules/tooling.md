---
paths: ["biome.json", "vitest.config.ts", "packages/**/*.test.ts"]
---
# TOOLING & QA
- **Lint/Fmt:** `biome` universally. 0 ESLint/Prettier.
- **Test Matrix:** `vitest` ^4. `passWithNoTests:true` required. Parallel `memFs` defaults. OS symlinks require explicit `nodeFsContext` tests.
- **API Lock:** `toMatchInlineSnapshot` on sorted `Object.keys()` to enforce export minimality and stability.
- **Conformance:** `ISandbox` matrix (local, remote, docker). MUST pass full lifecycle (streams, domain, stop, snapshot, path containment).