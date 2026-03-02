---
paths: ["tsconfig*.json", "packages/**/*.ts", "packages/**/*.tsx"]
---
# TYPESCRIPT, ESM & INVARIANTS
- **ESM/NodeNext:** Relative imports append `.js`. `paths` map subpaths (`adapters/*`) for 0-build dev. Subpath vitest aliases precede base pkg alias.
- **Idioms:** Pure fns. Append-only buffers for concurrency (0 destructive array shifts). Classes ONLY for native lifecycle bindings.
- **Null Safety:** Strict `!= null` for existence. NO implicit falsy coercion for 0/empty strings.
- **Invariant↔Test Map:**
  - **Auth/Ext:** Unique manifests, help pure, invalid pack IDs fail-fast, overrides shadow builtins.
  - **Iso:** Lazy isolated loaders, browser prune matching manifest.
  - **I/O:** SSE stream/data shapes, exitCode on done, Tar-only transport, paths strictly root-confined (NO traversal).
  - **Domain:** Explicit domain port mapping.
  - **Control:** Signal forwarding, sudo deterministic throw, idempotent/terminal stop.
  - **C4 Invariant↔Test Map (compounding rule, c4t2-bridge-injectable):**
    - `c4-core-purity` → `bundlecheck:wasm-split` (mise task); checks `packages/core/dist/*.js` for pyodide/sql.js/.wasm tokens.
    - `c4-worker-only` → `wasm.spec.ts: C4.V4` (Playwright long-task assert: no >50ms task on main thread during sqlite exec).
    - `c4-indexurl-explicit` → `python3.test.ts` init test passes explicit `indexURL`; `py-worker.mjs` throws on empty indexURL; `sql-worker.js` throws on empty locateFile.
    - `c4-runtime-mutation` → `bash.test.ts` attach/detach suite (5 tests); `browser.test.ts` filterBrowser prune.
    - `c4-browser-no-staging` → `wasm.spec.ts: C4.V1+C4.V2` green; `commands-wasm/src/index.ts` manifests have `browser:"ok"`.