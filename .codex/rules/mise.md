---
paths: ["mise.toml", "mise-tasks/**/*", ".github/workflows/*", "package.json"]
---
# MISE ORCHESTRATION
- **Proxy 100%:** `package.json` scripts = `mise run`. Workspace scripts are leaf invocations.
- **DAG Flow:** Default parallel (`depends=[]`). Chain explicit for order (lint→fmt).
- **Cache Contract:** Missing `sources`/`outputs` = FAIL. Tail tasks with `echo ok > .task.ok`. Meta-tasks emit `.ok` + declare dep stamps as `sources` for cascade invalidation.
- **PATH/Exec:** `pnpm exec <cmd>` guarantees `.bin` resolution.
- **Infra Gate:** `docker:up` MUST assert container `/healthz`. 0 false-green bootstrap.