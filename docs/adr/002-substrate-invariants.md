# ADR 002: Substrate & Invariants (Spec-0)

**Date**: 2026-03-01
**Status**: Accepted (Gates: C0-C4)
**Scope**: Workspace orchestration, test harness parity, runtime contracts (Node+Browser).

## 1. Meta-Architecture: ESM & Orchestration

**ESM + NodeNext Matrix**
- `tsconfig.json` paths alias `src/*` (e.g., `@bashkuna/core/adapters/*`) to decouple dev loops from build states.
- `tsconfig.build.json` overrides `paths: {}` emitting true `dist/` targets.

**Mise DAG & Cache Stamps**
Zero global npm proxying. `package.json` scripts strictly proxy `mise run <task>`. Every task declares strict `sources` and `outputs` (.stamp files).
```toml
# mise.toml pattern
[tasks."verify:fast"]
depends = ["fmt", "lint", "typecheck", "test:unit"]
sources = [".fmt.ok", ".lint.ok", ".typecheck.ok"] # Cache-proof
outputs = [".verify-fast.ok"]
```
*Rule: `passWithNoTests:true` required on provider stubs. Biome unified formatter/linter.*

## 2. Core Contract: `Runner` Seam

**The "Sandbox" Noun Deprecation**
Abstracted Vercel coupling. Base interface is `Runner` (`exec()`, `spawn()`).
```typescript
// Interface over Class - VercelSandboxCompat implements Runner
class VercelSandboxCompat implements Sandbox {
  constructor(private runner: LocalRunner) {}
  async runCommand(cmd: string) { /* quotes args for sh -c */ }
}
```

**Append-Only Provider Buffer**
`LocalProvider` uses append-only buffer + index tracking instead of `queue.shift()`. Prevents race conditions during concurrent `logs()` + `stdout()`/`stderr()` reads.

**Dispatcher Recursion Guards**
```typescript
// Pure-types only, zero node imports.
export function _dispatch(cmd: string, args: string[], depth = 0) {
  if (depth > 0) return notFound(); // ST.C0.05
  // ... Fallback OS hook executes at depth 1 ...
}
```

## 3. Command Runtime Portability (Browser Detox)

**Node-free `commands-core`**
Zero `node:`/`process`/`Buffer` references in the `/browser` import graph. Enforced by `.bundlecheck-core.ok` regex in CI.

**Text/Bytes Boundary via FsContext**
```typescript
// Always encode stdin to UTF-8. Avoid Buffer API (Node 16+ btoa/atob).
let out = "";
for (const b of bytes) out += String.fromCharCode(b); // Avoids stack overflow on large inputs
return btoa(out);
```

**LS POSIX Parity (Symlink Follow-thru)**
```typescript
// src/fs-node.ts: Hybrid lstat + stat
const st = await lstat(path);
if (st.isSymbolicLink()) {
  const tSt = await stat(path).catch(() => null);
  // Preserves link identity while inspecting target mode for dir/exec checks
}

// ls.ts: Apply correct suffix precedence (-F mode)
const suffix = st.isSymbolicLink() ? "@" : st.isDirectory() ? "/" : (st.mode & 0o111) ? "*" : "";
```

## 4. Conformance Matrix & Regression Fences

**Parity Harness**
All adapters (`LocalProvider`, `VercelSandboxCompat`, `RemoteSandbox`) run against a single API minimality lock & behavior matrix via Vitest v4 (`vitest run --reporter=verbose` for verifiable grep-able evidence).
- Missing Commands: `chainMissing(r)` relies on `r != null` (ExecResult zeroes are falsy).
- Docker Live Path: `test:docker` evaluates real `sandboxd` container (`docker compose up` waiting for `/healthz`).

**Compounding Loop**
*Invariant: No fix lands undocumented/un-tested.* Every C1/C2 regression encodes failure mode as `.codex/rules/*` invariant.

## 5. Architectural Topology

```mermaid
graph TD;
    Root[MISE_ENV=ci mise run verify] --> Verify[verify:fast]
    Verify --> Cache[.stamp files]
    Verify --> Biome[biome fmt/lint]
    Verify --> Bundle[bundlecheck:core]
    Bundle --> Pure[Browser-safe Runtime]
    Verify --> Test[vitest ^4.0.0]
    Test --> Local[LocalProvider append-only]
    Test --> Vercel[VercelSandboxCompat]
    Test --> Docker[sandboxd Healthz]
    Test --> Browser[Playwright Bootstrapper]
```
