---
paths: ["packages/**/*"]
---
# ARCHITECTURE & DOMAIN
- **0-Dep Logic:** Core relies on pure JS or `node:*` ONLY.
- **Browser Iso:** `@bashkuna/commands-core/browser` pure JS. `Buffer`/`node:`/`process` BANNED in code & JSDoc (CI gated). Core browser types-only.
- **Provider API:** Unified `conformance-testkit` ifaces. Capability flags (`full|stub|skip`). Remote requires full lifecycle.
- **State/Types:** Immutable FSMs. Discriminated unions. Algebraic errors (throw ONLY on dev invariant breach). Parse errs: `exitCode=2` + deterministic stderr.
- **Adapter Dir:** `commands-core → core` (types only). Dispatcher pure, 0 Node imports. `chainMissing` uses `!= null` (ExecResult `exitCode=0` is falsy).
- **FS Seam:** 100% `ctx.fs` access. `nodeFsContext` (real, lstat-first symlink resolve) or `memFs` (tests). `ls` MUST stat target. `ls -F` symlink priority: `isSymbolicLink` > `isDirectory`.
- **Encoding:** `TextEncoder`/`TextDecoder`, `btoa`/`atob` EXCLUSIVE. `readInputFilesText` for UTF-8.