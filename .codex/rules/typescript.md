---
paths: ["tsconfig*.json", "packages/**/*.ts", "packages/**/*.tsx"]
---
# TYPESCRIPT / ESM DICTATES

- **Module Strategy:** ESM + NodeNext. Every relative import MUST append `.js`.
- **Dev Resolution:** Use `paths` mapping to `src/` (not project refs). Enables zero-build dev/test loops via vitest.
- **Subpath Coverage:** Root `tsconfig.json` must map actively imported workspace subpaths (e.g. `@bashkuna/core/adapters/*`, `@bashkuna/commands-core/browser`) to `src/*` to avoid dist-coupled typecheck/test flows.
- **Build Override:** `tsconfig.build.json` MUST force `paths: {}` to nullify dev aliases, targeting `dist/`.
- **Concurrency:** Prefer append-only event buffers + index-based readers (not `queue.shift()`). Enables concurrent `logs()` + `stdout()`/`stderr()` without re-iteration.
- **Type Safety:** Suppress `noNonNullAssertion` only when mathematically proven via explicit guard blocks.
- **Code Style:** Pure functions. No classes unless binding state to native lifecycles. Discriminated unions > multiple optional booleans.
- **Vitest Alias Order:** In `vitest.config.ts`, subpath aliases (e.g. `@bashkuna/core/adapters/local`) MUST be listed BEFORE base package alias (`@bashkuna/core`). Vite alias matching is prefix-based; wrong order causes subpath to resolve as dir.
- **Null Check:** Use `r != null` (not `!r`) when checking `ExecResult` fields. `exitCode=0` is falsy; null/undefined is the explicit skip sentinel.
- **JSDoc Hazard:** Avoid `Buffer`, `node:`, `process` as literal words in JSDoc comments of browser-chain source files. `tsc` preserves JSDoc in dist; bundlecheck regex catches them in comments too.
