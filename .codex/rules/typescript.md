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