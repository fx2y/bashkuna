---
paths: ["tsconfig*.json", "packages/**/*.ts", "packages/**/*.tsx"]
---
# TYPESCRIPT, ESM & INVARIANTS
**ESM:** NodeNext. Relative imports MUST append `.js`. `paths` map subpaths (`adapters/*`) for 0-build dev. Subpath vitest aliases precede base pkg alias.
**IDIOMS:** Pure fns. Append-only buffers (0 array shifts). Strict null (`!= null`). 0 implicit falsy coercion for 0/empty string. Classes ONLY for native lifecycle.
**NO BROWSER NODE:** UI MUST NOT import root. Studio uses `@bashkuna/commands-core/browser` (build-time enforced).

## INVARIANT↔TEST MAP (Compounding Safety)
- **Auth/Iso:** Invalid pack IDs fail-fast. Custom overrides shadow builtins. `browser:no` cmds pruned by `filterBrowser`.
- **C4 (WASM):** `c4-core-purity` ↔ `bundlecheck:wasm-split`, `c4-worker-only` ↔ `wasm.spec.ts C4.V4`, `c4-indexurl-explicit` ↔ init/worker args, `c4-help-surface-live` ↔ attach/detach suite, `c4t2-no-concurrent-mux` ↔ 1 inflight max.
- **C5 (STUDIO):** `c5-browser-bash-not-root` ↔ Vite build, `c5-terminal-exitcode` ↔ exit code preserved, `c5-vfs-save-latest-state` ↔ `smoke.spec.ts C5.V1`, `c5-editor-lazy` ↔ lazy load check, `c5-monaco-local-assets` ↔ no CDN 404s.
- **C6 (GOVERNANCE):** `c6-defaults-off-wasm` ↔ `policy:core-only`, `c6-api-surface-lock` ↔ inline snapshots, `c6-core-budget-cap` ↔ `budget:core`, `c6-studio-wasm-manualchunk` ↔ deferred chunk check, `c6-smoke-matrix` ↔ 3 test legs.
- **C3 (RUNTIME):** `c3-stopserver-closeall` ↔ socket leak prev, `c3-runtar-stdin-race` ↔ ignore EPIPE.

**FUTURE-PROOFING:**
- Every bugfix MUST map to an invariant here. Unmapped behavior is assumed undefined and prone to regression.