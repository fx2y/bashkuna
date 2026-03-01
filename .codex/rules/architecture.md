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
- **Pack Manifest Authority:** `allPacks` in `packs/index.ts` is the ONLY canonical list; no other file enumerates builtins. `load()` in `packs/**` MUST use literal string import paths (no variables/templates). Enforced by `policy:packs` CI gate.
- **Help Purity:** `help` command MUST NOT call any `load()` fn; pure manifest metadata serialization via `listCommandManifests`. `createHelpCommand` installed BEFORE `customCommands` (overrideable).
- **Override Precedence:** `customCommands` applied AFTER `createRegistryFromPacks`; custom wins via `reg.set()` overwrite. Never apply before pack registry build.
- **Browser Prune:** `filterBrowser(cmds)` applied in browser entry BEFORE `createRegistryFromPacks`. `browser:no` commands MUST be unreachable in browser path. Manifest flag and runtime exclusion MUST align.
- **Lazy Chunk Isolation:** `createLazyCommand` uses module-level `_modCache` keyed `pack:name`. Invoking one command MUST NOT trigger other command loaders. Validated by load-count isolation tests.