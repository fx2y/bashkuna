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
} from "./types.js";
