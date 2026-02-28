# BASHKUNA: POLICY & INVARIANTS

**Core Arch:** ESM/NodeNext TS monorepo (pnpm).
**Orch:** `mise` strictly. NPM scripts proxy `mise run` ONLY.
**Entrypoint:** `mise run verify` (Universal CI/local target).
**Caching:** 100% caching mandatory. All tasks define `sources`+`outputs` & MUST emit `.stamp` files.
**Secrets:** FNOX ONLY. Zero `.env`. `MISE_ENV=ci` for graceful absence.
**Testing:** `vitest` ^4. Conformance matrix strictly gates PRs. `passWithNoTests:true` required on stubs.
**Fmt/Lint:** `biome` universally.

## MEMORY HIERARCHY
Root `AGENTS.md` defines invariants. Subsystems load via `.codex/rules/*` using `paths:` frontmatter for zero-context-bloat.

## IMPORTS
- `@.codex/rules/architecture.md`
- `@.codex/rules/mise.md`
- `@.codex/rules/tooling.md`
- `@.codex/rules/typescript.md`

## COMPOUNDING SPEC LOOP
Bugs/PRs MUST encode failure modes as new rules in `.codex/rules/*` + add CI test. No undocumented fixes.