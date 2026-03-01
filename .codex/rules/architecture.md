---
paths: ["packages/**/*"]
---
# ARCHITECTURE & DOMAIN RULES

- **Dependency Diet:** Zero runtime dependencies for core logic. Rely on Node built-ins (e.g., `node:child_process` for LocalProvider).
- **Provider API:** All providers implement identical interfaces defined by `conformance-testkit`; required CI providers must satisfy full lifecycle/run/stream behavior.
- **Environment Isolation:** Browser-safe types in `browser.ts`. Node-specifics heavily isolated.
- **State Management:** Immutable, finite state machines. No deeply nested mutable state. Prefer discriminated unions.
- **Error Handling:** Return algebraic error types. Throw ONLY for unrecoverable developer invariant breaches.
- **Adapter Direction:** `commands-core → @bashkuna/core` (types only). Never import from `core/adapters/*` in commands-core. Never import `node:*` in browser chain.
- **Browser Safety:** `commands-core/src/browser.ts` import chain MUST NOT contain `Buffer`, `node:`, or `process` tokens. CI-enforced via `bundlecheck:commands-browser`.
- **Browser Runtime Location:** Browser Bash runtime lives in `@bashkuna/commands-core/browser`, NOT `@bashkuna/core/browser`. Core browser entry is types-only.
- **Dispatcher Purity:** `dispatcher.ts` MUST have zero Node imports; exports from `core.ts` (browser-safe barrel). Pure contract logic only.
- **FsContext Seam:** All BashCommands access FS ONLY via `ctx.fs`. Never `node:fs` directly in commands. Use `nodeFsContext` for Node, `memFsContext`/`memFs` for tests/browser.
- **Test Isolation:** Use in-memory `FsContext` (memFs helper) for isolated unit tests without real FS. Enables parallel vitest threads and browser-safe smoke tests.
- **Encoding Boundary:** All text commands use `readInputFilesText` (UTF-8 via TextDecoder). Binary commands use `readFileBuffer`. Never charCodeAt for multibyte.
- **base64 impl:** Use `btoa`/`atob` + `TextEncoder`/`TextDecoder` exclusively. `Buffer` removed for browser compat. Available in Node 16+ and all browsers.
- **Docker Path:** `DockerProvider` must execute through `sandboxd` HTTP endpoints (create/run/extend/stop), not local stub throw paths.
- **Compounding Loop:** Any bug/regression fix MUST add a `.codex/rules/*` invariant + failing→passing CI test in same diff. No undocumented fixes.
