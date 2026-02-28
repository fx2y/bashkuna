---
paths: ["mise.toml", "mise-tasks/**/*", ".github/workflows/*", "package.json"]
---
# MISE ORCHESTRATION

- **NPM Proxies:** `package.json` scripts = `mise run <task>`. Zero bash logic in NPM.
- **DAG Execution:** Default parallel via `depends=[]`. Explicit chaining required for order-sensitivity (lint -> fmt).
- **Cache Contract:** Missing `sources`/`outputs` is a failure. Tasks tail with `touch .stamp` file. Strict globs (no overmatching).
- **PATH Resolution:** Run binaries via `pnpm exec <cmd>` (tsc, biome) to guarantee `.bin` resolution.
- **CI Degradation:** Ensure `MISE_ENV=ci` to safely bypass FNOX profile loading in CI.