---
paths: ["packages/**/*"]
---
# ARCHITECTURE & DOMAIN RULES

- **Dependency Diet:** Zero runtime dependencies for core logic. Rely on Node built-ins (e.g., `node:child_process` for LocalProvider).
- **Provider API:** All providers implement identical interfaces defined by `conformance-testkit`. Stubs (Docker, Remote) must satisfy types until fully implemented.
- **Environment Isolation:** Browser-safe types in `browser.ts`. Node-specifics heavily isolated.
- **State Management:** Immutable, finite state machines. No deeply nested mutable state. Prefer discriminated unions.
- **Error Handling:** Return algebraic error types. Throw ONLY for unrecoverable developer invariant breaches.