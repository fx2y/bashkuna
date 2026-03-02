# ADR 004: Spec 04 Delivery & Governance (C4, C5, C6)

## 1. Context & Forces
- **C4**: Deliver wasm packs (python/sqlite) + worker runtime with strict core isolation. No main-thread pollution.
- **C5**: Studio as operator tool, not demo. Provider-agnostic IDE shell (Monaco/Xterm/FSA).
- **C6**: Governance. Lock defaults via API, budget, docgen, and matrix gates.

## 2. Core Invariants (Learnings)
- **Zero Configuration**: `MISE_ENV=ci`, `0` `.env`. Secrets via `fnox`.
- **Cache/Orchestration**: `mise` strict DAG (parallel default). NPM scripts proxy `mise run` ONLY. Cache mandatory for all tasks.
- **Testing**: `vitest` v4, inline snapshots for API lock. Playwright port isolation (`PLAYWRIGHT_PORT`) for parallel suites.
- **Compounding Rules**: EVERY fix MUST yield `.codex/rules/*` invariant + CI regression test.
- **Core Purity**: `@bashkuna/core` and `commands-core` have 0 wasm/pyodide deps. Wasm is strictly deferred/opt-in.
- **Subpaths**: Strict subpath aliases in TS/Vitest (`vitest-alias-subpath-first`) to prevent boundary bleeding.

## 3. C4: Wasm Runtime & Core Isolation
### Strategy
Browser wasm execution occurs strictly in web workers (`py-worker.mjs`, `sql-worker.js`) mediated by `WorkerHost`. One active RPC call per host to avoid `Nfy` multiplexing races. Bundler avoidance: Node HTTP static serving only.

### Mechanics
- Worker URLs injected externally via helpers, utilizing Vite `import.meta.url`. Pinned exact pyodide/sql.js deps.
- Main-thread guard: `WorkerHost.create()` throws if `typeof window` missing.
- Python init requires explicit `indexURL`. Errors yield exit code 1 deterministically.

```typescript
// WorkerHost single-flight strict constraint
async call(req: Request) {
  if (this.#inflight) throw new Error("WorkerHost concurrency rejected");
  this.#inflight = req;
  // ... execution ...
}
```

## 4. C5: Studio Ops & Provider Capability
### Strategy
Transform `/studio` to a functional provider-agnostic shell. 

### Mechanics
- **FSA (File System Access)**: Real persistence. Saves dereference latest ref, avoiding React closure staleness.
- **Toggle State**: Wasm attach/detach dynamically mutate command registry (and auto-refresh help) without overwriting custom help.
- **Storage**: Key-value namespaced by provider `qk(provider, ...)`. Switching teardown active sandbox.
- **Testing**: Native pickers are manual-only; CI asserts persistence semantics via deterministic headless mocks.

```tsx
// Wasm dynamic attach seam (Vite lazy chunk)
const attachWasm = async () => {
  const { wasmPack } = await import('@bashkuna/commands-wasm');
  registry.attachPack(wasmPack);
};
```

## 5. C6: Governance & Immutable Invariants
### Strategy
Codify manual checks into CI failure modes. Drift is impossible. Ensure release gate is deterministic and single-source truth.

### Gates
- **Budget**: `budget:core` (<=60KB), `budget:studio-initial` (<=220KB gzip). Wasm strictly deferred into `wasm-pack` manual Vite chunk.
- **API Semver**: `policy:api-semver` locks public exports with inline snapshots in `bash.test.ts`. 
- **Docgen**: Single-source truth. Docs generated from runtime manifest only (via `listCommandManifests`).
- **No-Mock Matrix**: Playwright parallelism isolated by explicit `PLAYWRIGHT_PORT`. Serial playwright runs in release gate (`verify:no-mock`).
- **Showcase Preflight**: Hard-fail preflight (`scripts/preflight-showcase.mjs`) checking for `docker`, `/healthz`, and wasm assets before spinning up matrix.

## 6. Execution Tracks (Playbook)
- **T0: Preflight**: Clone -> `mise install` -> `build` -> `wasm-assets`. Fail-fast if missing.
- **T1: Runtime Core**: `help --json` is truth. Browser-safe context.
- **T2: C4 Wasm Live**: `test:c4`. Wasm worker path subpath-safe. 
- **T3: C5 Studio Ops**: Live provider switching, real FSA pickers. 
- **T4: C3 Live Integrations**: REST/SSE/Tar contract. Sudo unprivileged rejected. Local/Remote/Docker conformance full matrix.
- **T5: C6 Governance**: `policy:core-only`, budgets, C6 test matrix.
- **T6: No-Mock Showcase**: Full suite execution + `tee` evidence stamps `.ok`.
- **T7: Release Closure**: Fast red-gate isolation, deterministic cleanup.
