/** Core=contract+interp. Adapters=host glue. Core never imports adapters. */
// Main (Node-capable) entry – exports contract types + deprecated compat aliases.
export type {
  ExecOpts,
  ExecResult,
  CommandHandle,
  Runner,
  SandboxEvent,
  SandboxEventType,
  // Compat aliases: deprecated; migrate to Runner.
  Sandbox,
  SandboxProvider,
  // Dispatcher contract
  CommandContext,
  Command,
  MissingHook,
  // C3 contract uplift: Vercel-shape ISandbox/ICommand
  LogEntry,
  IRunCommandParams,
  ICommand,
  ISandbox,
} from "./types.js";
export { createDispatcher, chainMissing, notFound } from "./dispatcher.js";

/**
 * @deprecated Use @bashkuna/core/adapters/vercel-sandbox directly. Removed next release.
 * One-release bridge: `import { VercelSandboxCompat } from "@bashkuna/core"` still resolves.
 */
export { VercelSandboxCompat } from "./adapters/vercel-sandbox.js";
