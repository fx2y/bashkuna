---
paths: ["mise.toml", "mise-tasks/**/*", ".github/workflows/*", "package.json"]
---
# ORCHESTRATION & MISE
- **Proxy 100%:** `package.json` scripts = leaf `mise run` proxy ONLY.
- **DAG:** Parallel default. Explicit chain for sequential (e.g., lint→fmt).
- **Cache Contract:** Missing `sources`/`outputs` = FAIL. Tail tasks touch `.task.ok`. Meta-tasks emit `.ok` & use dep stamps as `sources` for cascade invalidation. Strict glob precision (no `src/**/*` false-greens).
- **Execution:** `pnpm exec <cmd>` to enforce local `.bin` resolution.
- **Playwright Gate:** Centralized `mise-tasks/playwright-install.mjs`. Cache-hit short-circuits. MUST clear `NO_COLOR` for 0-warning green runs.
- **Infra Gate:** `docker:up` MUST strictly assert container `/healthz`. 0 false-green bootstrap.
- **Snippet Safety:** Bash tutorials embedding JS `${...}` MUST use outer single quotes/heredoc to prevent host shell expansion.