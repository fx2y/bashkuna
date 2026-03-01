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
| `@bashkuna/core/adapters/local` | `LocalRunner`, `LocalProvider`, `LocalSandbox` |
| `@bashkuna/core/adapters/vercel-sandbox` | `VercelSandboxCompat` |
| `@bashkuna/core/adapters/browser` | Browser-safe types only |

## ISandbox / ICommand Contract (C3)

**ISandbox** is the full sandbox contract — file I/O, port mapping, snapshot lifecycle, process execution:

```ts
import { LocalSandbox } from "@bashkuna/core/adapters/local";
import type { ICommand } from "@bashkuna/core";

const sb = new LocalSandbox({ ports: [3000] });

// runCommand: string overload (non-detached, returns ICommand+exitCode)
const cmd = await sb.runCommand("echo", ["hello"]);

// runCommand: object overload (detached, returns live ICommand)
const live = await sb.runCommand({ cmd: "sh", args: ["-c", "sleep 1; echo done"], detached: true });
const { exitCode } = await live.wait(); // wait for completion

// logs(): structured {stream, data} — no exit events; channel separation guaranteed
for await (const entry of live.logs()) {
  // entry: { stream: "stdout" | "stderr", data: string }
}

// File I/O
await sb.mkDir("app");
await sb.writeFiles([{ path: "app/a.txt", content: Buffer.from("hello") }]);
const dstPath = await sb.downloadFile({ path: "app/a.txt" }, { path: "a.txt", cwd: "/tmp" });

// Port gate: throws if port not declared at construction
sb.domain(3000); // "http://127.0.0.1:3000"
sb.domain(9999); // throws: "port not declared: 9999"

// Snapshot: create + restore
const { snapshotId } = await sb.snapshot();
const sb2 = new LocalSandbox({ sourceSnapshot: snapshotId }); // restored workdir
```

**Provider transport behavior:**
- `LocalSandbox` — direct OS process + real filesystem; snapshots via `fs.cp` to `os.tmpdir()`.
- `RemoteSandbox` (via `createRemoteSandbox`) — sandboxd REST/SSE; logs via SSE (`text/event-stream`); files via tar upload/download.
- `DockerProvider` / `createDockerSandbox` — identical to RemoteSandbox over sandboxd in Docker container.

**Deprecation:** `LocalProvider: SandboxProvider` (old `Sandbox` interface) is a thin bridge over `LocalSandbox`. Use `LocalSandbox` directly.

## Constraints

- Core barrel (`@bashkuna/core/core`) must never contain `node:*`, `process.`, `Buffer`, or adapter imports (enforced by CI bundlecheck).
- `Sandbox` in the public API remains an **interface** only; adapters use unique class names.
- `CommandHandle.kill/stdout/stderr` must be fully implemented by all adapters.
- `ICommand.logs()` yields ONLY `LogEntry{stream,data}` — exit events never emitted.
- `ISandbox.domain(p)` MUST throw if `p` not declared in `portMap`.
