---
paths: ["packages/**/*"]
---
# ARCHITECTURE, DOMAIN & INVARIANTS
**CORE:** 0-Dep pure JS/`node:*`. Browser JS pure (0 `node:*`). Single truth `allPacks`. Pack manifests strictly serialized.
**STATE:** Immutable FSMs. Discriminated unions. Algebraic errors (throw ONLY on dev breach; parse=exitCode 2).
**I/O:** 100% `ctx.fs` seam (memFs/nodeFsContext). `TextEncoder`/`Decoder`, `btoa`/`atob` EXCLUSIVE.
**SANDBOX:** `ISandbox` API uniform (`local|remote|docker`). `stop()` is idempotent/terminal. Signals abort via `SIGTERM`.
**REMOTE:** HTTP REST/SSE. POST `/sandboxes`, `/cmds` (201). SSE streams. Tar payload ONLY (`files:write/download`). Ignore `EPIPE` in `runTar()` stdin.

**WASM (C4/C6):**
- **c4-core-purity:** 0 pyodide/sql.js refs in core (`bundlecheck:wasm-split`).
- **c4-worker-only:** Wasm eval in workers ONLY. 0 main thread blocking (C4.V4).
- **c4-indexurl-explicit:** `loadPyodide`/`initSqlJs` require explicit URL configs.
- **c6-defaults-off-wasm:** `DEFAULT_PACKS=["core"]`. Wasm via explicit `attachPack()`.
- **c6-wasm-manualchunk:** Vite defers `wasm-pack-*.js` chunk (0 eager load in `index.html`).

**UI / STUDIO (C5):**
- **c5-vite-preview-only:** Vite SPA. 0 Node HTTP server. Playwright webServer=`pnpm preview`.
- **c5-monaco-local-assets:** Local mode ONLY (`monaco({local:true})`). 0 external CDNs. Editor is `lazy()` loaded.
- **c5-provider-runtime-registry:** Provider (`local|docker|remote`) switch stops active sandbox, clears inspector, scopes persistent keys.
- **c5-vfs-save-latest-state:** FSA save path reads ref-backed VFS text, NEVER closure snapshots. Parallel reads collect `text()` before `Promise.all()`.
- **c5-terminal-exitcode:** Generator consumption MUST read `done.value` for exit codes.

**FUTURE-PROOFING:**
- APIs must be append-only or bump semver. Decouple capability boundaries (`VfsBackend` seam) proactively.
- Never trust UI state; `help` pure metadata serialization drives truth.