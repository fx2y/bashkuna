/** Core=contract+interp. Adapters=host glue. Core never imports adapters. */
// Browser-safe entry: pure types only; zero Node imports.
export type {
  ExecOpts,
  ExecResult,
  CommandHandle,
  Runner,
  SandboxEvent,
  SandboxEventType,
  Sandbox,
  SandboxProvider,
} from "./types.js";
