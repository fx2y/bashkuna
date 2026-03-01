---
paths: ["tsconfig*.json", "packages/**/*.ts", "packages/**/*.tsx"]
---
# TYPESCRIPT / ESM
- **Module:** ESM+NodeNext. Relative imports MUST append `.js`.
- **Dev Loops:** TS `paths` map active subpaths (e.g. `adapters/*`, `browser`) to `src/*` for 0-build dev. `tsconfig.build.json` overrides `paths: {}` for `dist/` target.
- **Vitest Aliases:** Subpath aliases MUST precede base pkg alias (prefix-match hazard).
- **Concurrency:** Append-only event buffers + index-based readers. 0 destructive `queue.shift()`.
- **Null Safety:** `ExecResult` `exitCode=0` is falsy. Use `r != null` explicit sentinels. Suppress `!`/`noNonNullAssertion` ONLY via proven runtime guards.
- **Style:** Pure functions. Classes ONLY for native lifecycle binding.
- **C2 Invariant↔Test Map:** Each C2 failure mode has a 1:1 regression test: (1) pack-manifest-authority→`pack model > manifest names unique` + `help --json covers every allPacks command` (2) literal-imports→`policy:packs` CI gate (3) help-purity→`listCommandManifests returns metadata without load fn` + `help --json schema is stable` (4) override-precedence→`customCommands override pack commands` (5) browser-prune→`filterBrowser: manifest alignment` suite (6) lazy-isolation→`invoking cat never loads unrelated command modules` + `single exec loads at most one command chunk`.