---
paths: ["biome.json", "vitest.config.ts", "packages/**/*.test.ts"]
---
# TOOLING CONTRACT

- **Fmt/Lint:** `biome` at workspace root. No ESLint/Prettier. Exec via `pnpm dlx biome` or workspace script.
- **Vitest Matrix:** Pinned `^4.0.0` workspace-wide. DevDeps inherit via `*`.
- **Stub Policy:** Any package lacking tests MUST enforce `passWithNoTests: true` in vitest config to prevent `exit 1` cascade during `pnpm -r test:unit`.
- **Conformance:** Test suites are abstracted to `conformance-testkit`. Provider implementations run against this matrix. Local provider uses `conformance[local]`.
- **Provider Capability:** Conformance provider matrix must declare capability (`full|stub|skip`) explicitly; required CI providers must be `full` or fail fast.
