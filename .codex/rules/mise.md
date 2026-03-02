---
paths: ["mise.toml", "mise-tasks/**/*", ".github/workflows/*", "package.json"]
---
# ORCHESTRATION & MISE
**PROXY 100%:** `package.json` scripts strictly proxy `mise run`.
**DAG:** Parallel default. Sequential chains MUST be explicit. Execution strictly `pnpm exec <cmd>` to trap `.bin`.
**CACHE:** Missing `sources`/`outputs` = FAIL. Tail tasks emit `.task.ok`. Meta-tasks depend on child `.ok` stamps. Strict globs.
**PREFLIGHT (C6):** `setup:showcase` is deterministic host hard-fail gate. MUST verify sandboxd health, assets, browser cache post `wasm-assets`/`docker:up`.
**ASSETS (C4/C5):** `wasm-assets` runs idempotent scripts `copy-pyodide.mjs` & `copy-sqljs.mjs` (copies `.js` AND `.wasm`). MUST precede C4 tests.
**ISOLATION:** `test:browser`, `test:c4`, `test:c5`, `test:c6:*` MUST set unique `PLAYWRIGHT_PORT`. 0 parallel port collisions on 3000.
**RELEASE GATE:** `verify:no-mock` is the strict sequential path (`verify:fast`→`setup:showcase`→`test:remote`→`test:docker`→`test:c4`→`test:studio:no-mock`). 0 parallelization here.

**FUTURE-PROOFING:**
- Stale infra poisons tests. `docker:down` cleanup MUST run.
- Missing `.ok` stamp isolates failure. Never rerun whole DAG blindly.
- Shell string injection MUST use outer single quotes/heredoc (prevent host expansion).