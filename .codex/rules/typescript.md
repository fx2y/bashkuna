---
paths: ["tsconfig*.json", "packages/**/*.ts", "packages/**/*.tsx"]
---
# TYPESCRIPT / ESM DICTATES

- **Module Strategy:** ESM + NodeNext. Every relative import MUST append `.js`.
- **Dev Resolution:** Use `paths` mapping to `src/` (not project refs). Enables zero-build dev/test loops via vitest.
- **Build Override:** `tsconfig.build.json` MUST force `paths: {}` to nullify dev aliases, targeting `dist/`.
- **Concurrency:** Prefer push-queues + Promise notification (e.g., merging stdout/stderr streams). Handle races via explicit `done` flags + `shift()`.
- **Type Safety:** Suppress `noNonNullAssertion` only when mathematically proven via explicit guard blocks.
- **Code Style:** Pure functions. No classes unless binding state to native lifecycles. Discriminated unions > multiple optional booleans.