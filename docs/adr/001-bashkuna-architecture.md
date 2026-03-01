# ADR 001: Bashkuna Core Architecture, Tooling & Provider Matrix

**Date:** 2026-02-28  
**Status:** Accepted / Implemented  

## 1. TL;DR
Monorepo using `pnpm` workspace, `mise` (task DAG), `biome` (fmt/lint), `vitest@4` (tests), `tsc` (NodeNext+ESM). 
Total ban on `dotenv` & `npm` scripts orchestration. Single unified entrypoint for CI/Local: `mise run verify`.

---

## 2. Hard Constraints & Mandates
- **Single Entrypoint:** `mise run verify` EXCLUSIVELY. No ad-hoc bash scripts.
- **Task Orch (`mise`):** root `package.json` scripts proxy `mise run <task>`; workspace package scripts stay leaf commands only.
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

## 6. Runner Architecture & Adapter Split (C0)

### 6.1 Seam: Runner is the contract, not Sandbox

```
@bashkuna/core          ← pure contract (Runner, CommandHandle, ExecResult, Command, MissingHook)
 ├── adapters/local     ← LocalRunner + LocalProvider (node:child_process)
 ├── adapters/vercel-sandbox ← VercelSandboxCompat (Vercel SDK shape, for migration only)
 └── adapters/browser   ← browser-safe types only
```

**Invariants:**
- Core barrel (`/core` subpath) contains zero `node:*` / `process.` / `Buffer` / adapter imports (CI-enforced).
- `Sandbox` is an interface; adapters use unique class names (never `class Sandbox`).
- `VercelSandboxCompat` root re-export deprecated; one-release bridge only.

### 6.2 Import Migration Table

| Old (deprecated) | New (preferred) | Notes |
|---|---|---|
| `import { VercelSandboxCompat } from "@bashkuna/core"` | `import { VercelSandboxCompat } from "@bashkuna/core/adapters/vercel-sandbox"` | Removed next release |
| `import { Sandbox } from "@bashkuna/core"` | `import type { Sandbox } from "@bashkuna/core"` | Interface only; no runtime value |
| `import { LocalRunner } from "@bashkuna/sandbox-local"` | `import { LocalRunner } from "@bashkuna/core/adapters/local"` | sandbox-local is now a thin re-export |
| `import { Bash } from "@bashkuna/commands-core"` | `import { Bash } from "@bashkuna/commands-core"` | Node runtime (node:fs); inject `fs` for custom FS |
| `import { Bash } from "...browser"` | `import { Bash } from "@bashkuna/commands-core/browser"` | Browser runtime: mem-fs, no node: imports |

**Deprecation window:** root `VercelSandboxCompat` re-export removed in N+1 release. Migrate before next major.

### 6.3 Dispatcher (C0.T4)

`createDispatcher(onMissing?)` returns `{ reg, dispatch }`:
- `reg`: `Map<string, Command>` — register pure TS commands.
- `dispatch(name)`: resolves command or invokes `onMissing` once; recursion blocked at `depth>0`.
- `chainMissing(...hooks)`: compose multiple `MissingHook`s (first non-null wins).
- `notFound(name)`: canonical `{ exitCode: 127 }` result.

---

## 7. Implementation Status (spec-0/02-tasks)
| Cycle | Tasks | Status | Notes |
|---|---|---|---|
| **C0** | T0..T5 | ✅ DONE | Contract split, LocalRunner, VercelSandboxCompat, dispatcher, conformance |
| **C0.T6** | README + ADR | ✅ DONE | This file; packages/core/README.md |
| **C1.P0** | commands-core runtime | ✅ DONE | Bash class + cat/jq/base64/strings/ls registered |
| **C1.T0** | Browser detox | ✅ DONE | commands-core/browser.ts facade; bundlecheck:commands-browser gate |
| **C1.T1** | UTF-8 file-read boundary | ✅ DONE | io.ts readInputFilesText/Bytes; cat+jq use text helper |
| **C1.T2** | base64 UTF-8 semantics | ✅ DONE | btoa/atob+TextEncoder/TextDecoder; Korean/CJK roundtrip |
| **C1.T3** | strings Unicode-aware | ✅ DONE | TextDecoder+`\p{L}\p{N}\p{P}\p{S}\p{Zs}`/gu regex |
| **C1.T4** | ls -F parity | ✅ DONE | suffix fn + -d mode (ST.C1.06, ST1.18) |
| **C2.T0** | Hardening + release | ✅ DONE | Stamp audit; migration notes; compounding spec loop |
| **C3.E0..E5** | ISandbox contract, providers, conformance | ✅ DONE | ICommand+ISandbox in types.ts; LocalSandbox, RemoteSandbox, DockerProvider; 32-test matrix |
| **C3.E6** | Orchestration + transport invariants + docs | ✅ DONE | V2-V6 gates; snapshot cycle; remote matrix; rules+README+ADR |

*Generated from `00-learnings.sqlite`, `02-htn.sqlite`, and `03-htn.sqlite`.*

---

## 8. ISandbox Contract (C3)

### 8.1 Transport model

| Provider | Process | File I/O | Logs | Snapshot |
|---|---|---|---|---|
| `LocalSandbox` | `node:child_process` spawn | `node:fs/promises` | sync in-process buffer | `fs.cp` → `snapshotRegistry` (static Map) |
| `RemoteSandbox` | POST /commands → cmdId | tar POST/GET (system `tar`) | SSE `text/event-stream` | POST /snapshots → restore via `source.type=snapshot` |
| `DockerProvider` | RemoteSandbox over Docker sandboxd | same as Remote | same as Remote | same as Remote |

### 8.2 ISandbox interface additions (C3)

```ts
interface ISandbox {
  snapshot(): Promise<{ snapshotId: string }>;
  // ...all C3.T0.1 members: runCommand(overloads), mkDir, writeFiles, downloadFile, domain, stop, extendTimeout
}
```

### 8.3 Key invariants

- `ICommand.logs()` yields ONLY `{stream:"stdout"|"stderr", data:string}` — no exit events (C3.V2).
- File transport is tar-only: `writeFiles` packs to tmpdir → POST; `downloadFile` GETs tar → extracts (C3.V3).
- `domain(p)` throws `/port not declared/` for undeclared ports; returns `http://127.0.0.1:${p}` for declared (C3.V4).
- `snapshot()` create + restore cycle preserves written files across providers (C3.V6).
- Conformance matrix (`PROVIDER=local|docker|remote`) all require `capability:"full"` (C3.T5.2).
