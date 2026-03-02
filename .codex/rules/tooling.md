---
paths: ["biome.json", "vitest.config.ts", "packages/**/*.test.ts", "scripts/**/*.mjs"]
---
# TOOLING & QA
**LINT/FMT:** `biome` universally. 0 `eslint`/`prettier`.
**TESTS:** `vitest` ^4. `passWithNoTests:true`. Parallel `memFs` by default. OS symlink behavior requires `nodeFsContext` tests.
**API LOCK (C6):** `toMatchInlineSnapshot` on `Object.keys(api).sort()` enforces explicit export minimality. Addition = minor, Deletion = major. `policy:api-semver` gate in `verify:fast`.
**BUDGET GATES:** Core dist <= 60KB (`budget:core`). Studio initial module graph <= 220KB gzip (`budget:studio-initial`).
**CONFORMANCE:** `ISandbox` MUST pass full lifecycle matrix (`local`, `remote`, `docker`) for paths, streams, exit, domain, snapshot.

**FUTURE-PROOFING:**
- Treat `verify:fast` as necessary but NOT sufficient; `verify` required for release.
- Manual `.md` edits are OVERWRITTEN. `docs/commands.md` relies solely on `mise run docgen`.
- Coupling checks: `policy:core-only` ensures core install has 0 wasm dependencies statically.