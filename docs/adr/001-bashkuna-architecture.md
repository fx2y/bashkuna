# ADR 001: Bashkuna Core Architecture, Tooling & Provider Matrix

**Date:** 2026-02-28  
**Status:** Accepted / Implemented  

## 1. TL;DR
Monorepo using `pnpm` workspace, `mise` (task DAG), `biome` (fmt/lint), `vitest@4` (tests), `tsc` (NodeNext+ESM). 
Total ban on `dotenv` & `npm` scripts orchestration. Single unified entrypoint for CI/Local: `mise run verify`.

---

## 2. Hard Constraints & Mandates
- **Single Entrypoint:** `mise run verify` EXCLUSIVELY. No ad-hoc bash scripts.
- **Task Orch (`mise`):** `package.json` scripts strictly proxy `mise run <task>`.
- **Caching (`.stamp`):** EVERY task MUST declare `sources` + `outputs`. Use `.stamp` files (`.fmt.ok`) for tasks lacking natural output files. `mise` skips if `outputs` > `sources`.
- **Secrets (`fnox`):** NO `.env`. Secrets via `fnox` plugin ONLY. Graceful fallback in CI via `MISE_ENV=ci`.
- **Testing (`conformance`):** Strict conformance gate BEFORE merge. Stubs use `passWithNoTests:true`.
- **Dev Loop:** Rapid feedback via `mise watch` + `watchexec`.

---

## 3. Core Decisions & Rationale

### 3.1 TS & Module Resolution
**DECISION:** `ESM` + `NodeNext`  
**WHY:** Modern TS standard. `pnpm` symlinks native compat. All imports MUST have `.js` extension.  
```json
// tsconfig.json
{ "compilerOptions": { "module": "NodeNext", "moduleResolution": "NodeNext" } }
```

### 3.2 Monorepo Linking vs Project Refs
**DECISION:** `tsconfig` `paths` alias → `src/` (dev) | strip paths → `dist/` (build). NO TS Project References.  
**WHY:** Eliminates "build-before-typecheck" loop. `vitest` resolves instantly. Proj refs (`composite`) are overkill for this scale.  
```json
// tsconfig.build.json (used during emit)
{ "extends": "./tsconfig.json", "compilerOptions": { "paths": {} } }
```

### 3.3 Tooling Stack
- **Lint/Fmt:** `biome` (replaces `eslint`/`prettier`). Unified AST, 10x faster, zero-config via `biome.json`.
- **Test:** `vitest ^4.0.0` (pinned root, `*` in packages).
- **Bin Exec:** Tasks use `pnpm exec tsc` / `pnpm biome` (guarantees local `.bin` resolution if triggered outside `mise` shell).

### 3.4 LocalProvider: Push-Queue Async Gen
**DECISION:** `node:child_process` + pure async generator for stdout/stderr merge. NO external deps.  
**WHY:** True low-overhead streaming. `shift()` + `done` handles backpressure/races.  
```typescript
async function* mergeStreams(p: ChildProcess): AsyncGenerator<Buffer> {
  const q: Buffer[] = [];
  let notify: () => void;
  let done = false;
  // Push to q, call notify(). Yield q.shift() in loop. 
  // noNonNullAssertion suppressed via guard: if(!val) continue;
}
```

---

## 4. Execution DAG (Mise)
Concurrent by default. Order-sensitive tasks chained via `depends`.

```mermaid
graph LR
  fmt[fmt] --> lint[lint]
  lint --> typecheck[typecheck]
  typecheck --> test[test:unit]
  test --> verify[verify]
  
  subgraph Caching
    stamp[.fmt.ok]
  end
  fmt -. writes .-> stamp
```

---

## 5. Package Topology & Provider Matrix

```mermaid
graph TD
  core[core<br>types+browser] --> local[sandbox-local]
  core --> docker[sandbox-docker<br>stub]
  core --> remote[sandbox-remote<br>stub]
  core --> wasm[commands-wasm<br>stub]
  
  local -. implements .-> conf[conformance-testkit<br>matrix tests]
  docker -. stubs .-> conf
  
  sandboxd[sandboxd<br>daemon]
  studio[studio<br>UI+e2e]
```

---

## 6. Implementation Status (spec-0/01-tasks)
| Phase | Components | Status | Notes |
|---|---|---|---|
| **Meta** | `db-init`, `root-config`, `ci-workflow` | ✅ DONE | Baseline configured. |
| **Mise** | `mise.toml`, `mise.ci.toml`, `mise-tasks/*` | ✅ DONE | DAG + Stamps working. |
| **Pkgs** | `core`, `sandbox-local`, `conformance` | ✅ DONE | `verify:fast` GREEN, conformance 5/5. |
| **Stubs**| `sandbox-docker`, `sandbox-remote`, `studio` | ✅ DONE | Stubs mapped. |

*Generated from `00-learnings.sqlite` and `01-tasks.sqlite`.*