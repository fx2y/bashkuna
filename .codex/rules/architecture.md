---
paths: ["packages/**/*"]
---
# ARCHITECTURE & DOMAIN
- **0-Dep/Iso:** Pure JS/`node:*` ONLY. Browser pure JS (`node:`/`process` BANNED).
- **State/Errors:** Immutable FSMs. Discriminated unions. Algebraic errors (throw ONLY on dev breach; parse=exitCode 2). Use `!= null` (0 is valid `exitCode`).
- **I/O:** 100% `ctx.fs` seam (memFs/nodeFsContext). `TextEncoder`/`Decoder`, `btoa`/`atob` EXCLUSIVE.
- **Pack Manifests:** `allPacks` is single source of truth. `load()` requires string literals. `resolvePacks` throws on unknown (NO silent drops). `browser:no` cmds strictly unreachable.
- **Registry:** `help` pure metadata serialization (0 module loads). `customCommands` override strictly AFTER pack registry build. `_modCache` enforces lazy 1:1 chunk isolation.
- **ISandbox Contract:** Unified API (`local|remote|docker` capability="full"). `domain(p)` throws if undeclared. Sudo unsupported (throws). `stop()` terminal, idempotent.
- **Lifecycle:** Detached vs non-detached. `signal` aborts via `kill("SIGTERM")`. Signals explicit across network.
- **sandboxd (REST/SSE):** POST /sandboxes, POST /cmds (201). SSE logs yield `{stream,data}`; done yields `{exitCode}`. Fetch bodies require `Uint8Array`. HTTP connections proactively closed (EPIPE prevention).
- **Remote Files:** Tar payload ONLY (`files:write`/`download`). System `tar` binary. Paths 100% sandbox root-confined (traversal strictly rejected).
- **Snapshots:** Copies workdir -> `snapshotId`. Server-scoped registry independent of live sandboxes.