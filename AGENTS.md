# BASHKUNA: POLICY, INVARIANTS & HANDOFF
**MISSION:** Compounding velocity via strict invariants, zero-trust dependencies, and deterministic gating. Anticipate future iterations by locking behaviors, not implementations.

**ARCH:** ESM/NodeNext TS monorepo (pnpm). 0-dep pure `core`. Disjoint UI (Vite SPA) vs runtime vs wasm packages.
**ORCH:** `mise` DAG is absolute truth. Parallel by default. `package.json` scripts = ONLY `mise run` proxies. 100% cache hits required (`.ok` stamps).
**SEC:** FNOX ONLY. 0 `.env`. `MISE_ENV=ci` bypass. Path traversal hard-fail. `sudo` throws.
**QA:** `vitest` ^4 (`passWithNoTests:true`). `biome` (0 eslint). API locked via inline snapshots. Full capabilities tested via `local|docker|remote` matrix.
**STYLE:** Ultra-terse. Pure fns. Append-only buffers. Strict null checks (`!= null`). Classes ONLY for native lifecycle bindings.
**COMPOUNDING RULE:** 0 undocumented fixes. EVERY bugfix MUST yield a `.codex/rules/*` invariant + CI regression test map.

## MEMORY HIERARCHY
Loaded via `.codex/rules/*` (`paths:` to bound context).
- `@.codex/rules/architecture.md`: Sys design, I/O, ISandbox, WASM limits, State, UI patterns.
- `@.codex/rules/mise.md`: Orchestration, caching, CI/CD gates, scripts.
- `@.codex/rules/tooling.md`: QA, linting, tests, API locking.
- `@.codex/rules/typescript.md`: Typings, ESM mechanics, conventions, Invariant↔Test map.