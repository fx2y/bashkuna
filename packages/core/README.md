# @bashkuna/core

/** Core=contract+interp. Adapters=host glue. Core never imports adapters. */

## Architecture

**Core** (`@bashkuna/core`) is a pure TS contract layer: types, a command dispatcher, and zero host assumptions. It never imports adapters, Node APIs, or Vercel-specific code.

**Adapters** own all impurity: OS processes, streaming, file I/O, sandboxing. Swap the adapter to change the execution host.

```
@bashkuna/core          ← contract seam (Runner, CommandHandle, ExecResult)
 ├── adapters/local     ← LocalRunner (node:child_process)
 ├── adapters/vercel-sandbox ← VercelSandboxCompat (legacy Vercel SDK shape)
 └── adapters/browser   ← browser-safe types only
```

## Quick Start

### Run OS commands (Node.js)

```ts
import { LocalRunner } from "@bashkuna/core/adapters/local";

const runner = new LocalRunner();
const result = await runner.exec("echo hello");
// { stdout: "hello\n", stderr: "", exitCode: 0 }
```

### Stream output

```ts
import { LocalRunner } from "@bashkuna/core/adapters/local";

const runner = new LocalRunner();
const handle = await runner.spawn("find . -name '*.ts'");
for await (const event of handle.logs()) {
  if (event.type === "stdout") process.stdout.write(event.chunk ?? "");
}
const { exitCode } = await handle.wait();
```

### Command dispatcher (pure TS, no OS)

```ts
import { createDispatcher, chainMissing, notFound } from "@bashkuna/core";
import type { Command, MissingHook } from "@bashkuna/core";

const { reg, dispatch } = createDispatcher(/* onMissing? */);

// Register a pure TS command
reg.set("greet", async (ctx) => ({ stdout: "hello\n", stderr: "", exitCode: 0 }));

await dispatch("greet"); // { stdout: "hello\n", exitCode: 0 }
await dispatch("unknown"); // { exitCode: 127, stderr: "command not found: unknown" }
```

### Swap Runner for OS execution

Core is host-agnostic. If you need OS binaries, inject a `Runner` as a missing-command hook:

```ts
import { createDispatcher } from "@bashkuna/core";
import { LocalRunner } from "@bashkuna/core/adapters/local";
import type { MissingHook } from "@bashkuna/core";

const runner = new LocalRunner();
const fallthrough: MissingHook = (cmd, _ctx) => runner.exec(cmd);

const { reg, dispatch } = createDispatcher(fallthrough);
reg.set("greet", async () => ({ stdout: "hello\n", stderr: "", exitCode: 0 }));

await dispatch("greet");   // TS command
await dispatch("echo hi"); // OS fallthrough via LocalRunner
```

### Vercel Sandbox compat adapter (deprecated migration path)

```ts
// Before (deprecated):
import { VercelSandboxCompat } from "@bashkuna/core";

// After (preferred):
import { VercelSandboxCompat } from "@bashkuna/core/adapters/vercel-sandbox";
import { LocalRunner } from "@bashkuna/core/adapters/local";

const compat = new VercelSandboxCompat(new LocalRunner());
const handle = await compat.runCommand("echo", ["hello"]);
const out = await handle.stdout(); // "hello\n"
```

## Subpath Exports

| Import path | Contents |
|---|---|
| `@bashkuna/core` | Types + `createDispatcher`, `chainMissing`, `notFound`, deprecated compat re-exports |
| `@bashkuna/core/core` | Browser-safe contract only (no deprecated compat aliases) |
| `@bashkuna/core/adapters/local` | `LocalRunner`, `LocalProvider` |
| `@bashkuna/core/adapters/vercel-sandbox` | `VercelSandboxCompat` |
| `@bashkuna/core/adapters/browser` | Browser-safe types only |

## Constraints

- Core barrel (`@bashkuna/core/core`) must never contain `node:*`, `process.`, `Buffer`, or adapter imports (enforced by CI bundlecheck).
- `Sandbox` in the public API remains an **interface** only; adapters use unique class names.
- `CommandHandle.kill/stdout/stderr` must be fully implemented by all adapters.
