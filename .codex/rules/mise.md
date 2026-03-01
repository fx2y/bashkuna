---
paths: ["mise.toml", "mise-tasks/**/*", ".github/workflows/*", "package.json"]
---
# MISE ORCHESTRATION

- **NPM Proxies:** Root `package.json` scripts = `mise run <task>`. Workspace package scripts are leaf tool invocations only (no chaining/orchestration).
- **DAG Execution:** Default parallel via `depends=[]`. Explicit chaining required for order-sensitivity (lint -> fmt).
- **Cache Contract:** Missing `sources`/`outputs` is a failure. Tasks tail with `echo ok > .task.ok`. Strict globs (no overmatching). Long-running daemons (dev:*, docker:*) are exempt.
- **PATH Resolution:** Run binaries via `pnpm exec <cmd>` (tsc, biome) to guarantee `.bin` resolution.
- **CI Degradation:** Ensure `MISE_ENV=ci` to safely bypass FNOX profile loading in CI.
- **Orchestration Stamps:** Meta-tasks (`verify:fast`, `verify`) MUST also emit `.ok` stamps and declare `sources` from their dependency stamp files, enabling full cache invalidation.
- **Infra Health Gate:** `docker:up` must assert service health/running state and fail fast on exited/unhealthy containers (no false-green bootstrap).
