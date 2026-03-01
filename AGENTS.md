# BASHKUNA: POLICY & INVARIANTS

**Arch:** ESM/NodeNext TS monorepo(pnpm). 0-dep core logic.
**Orch:** `mise` strict DAG. NPM scripts proxy `mise run` ONLY.
**Cache:** 100% req. Tasks define `sources`/`outputs`, emit `.stamp`. Meta-tasks depend on dep stamps.
**Sec:** FNOX ONLY. 0 `.env`. `MISE_ENV=ci` graceful bypass.
**Test:** `vitest` ^4. Conformance matrix PR gates. `passWithNoTests:true` on stubs.
**QA:** `biome` universally. API locked via inline snapshots.
**Compounding:** ANY fix MUST encode failure mode as `.codex/rules/*` invariant + CI test. 0 undocumented fixes.

## MEMORY HIERARCHY
Root invariants. Subsystems load via `.codex/rules/*` (using `paths:` for 0 context-bloat).
- `@.codex/rules/architecture.md`
- `@.codex/rules/mise.md`
- `@.codex/rules/tooling.md`
- `@.codex/rules/typescript.md`