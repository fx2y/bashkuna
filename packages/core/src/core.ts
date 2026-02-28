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
} from "./types.js";
export { createDispatcher, chainMissing, notFound } from "./dispatcher.js";
