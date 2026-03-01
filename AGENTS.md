# BASHKUNA: POLICY & INVARIANTS
**ARCH:** ESM/NodeNext TS monorepo(pnpm). 0-dep core logic.
**ORCH:** `mise` strict DAG (parallel default). NPM scripts proxy `mise run` ONLY. Cache 100% req.
**SEC:** FNOX ONLY. 0 `.env`. Graceful bypass via `MISE_ENV=ci`.
**QA:** `vitest` ^4. `biome` fmt/lint. API locked (inline snapshots). `passWithNoTests:true`. Conformance matrix requires `full` capability.
**COMPOUNDING:** EVERY fix MUST yield `.codex/rules/*` invariant + CI regression test. 0 undocumented fixes.

## MEMORY HIERARCHY
Root invariants. Loaded via `.codex/rules/*` (`paths:` to bound context).
- `@.codex/rules/architecture.md`: Sys design, C2/C3 domain, ISandbox.
- `@.codex/rules/mise.md`: Orchestration, cache, scripts.
- `@.codex/rules/tooling.md`: QA, lint, test gates.
- `@.codex/rules/typescript.md`: Types, ESM, idioms, Invariant↔Test map.