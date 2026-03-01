/** Core=contract+interp. Adapters=host glue. Core never imports adapters. */
export type {
  ExecOpts,
  ExecResult,
  CommandHandle,
  Runner,
  SandboxEvent,
  SandboxEventType,
  CommandContext,
  Command,
  MissingHook,
  // C3 contract uplift
  LogEntry,
  IRunCommandParams,
  ICommand,
  ISandbox,
} from "./types.js";
export { createDispatcher, chainMissing, notFound } from "./dispatcher.js";
