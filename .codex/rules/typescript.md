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