/** Core=contract+interp. Adapters=host glue. Core never imports adapters. */
import type { Command, CommandContext, ExecResult, MissingHook } from "./types.js";

/** Standard "command not found" result (exitCode 127, POSIX convention). */
export const notFound = (name: string): ExecResult => ({
  stdout: "",
  stderr: `command not found: ${name}`,
  exitCode: 127,
});

/**
 * Create a command registry + dispatcher with optional missing-command hook.
 * - reg: Map for registering Commands by name.
 * - dispatch(name): resolves command or invokes hook once; recursion blocked via depth guard.
 *
 * Recursion guard (ST.C0.05): hook invoked at depth=1; ctx.exec inside hook yields depth=2 → notFound.
 */
export function createDispatcher(onMissing?: MissingHook): {
  reg: Map<string, Command>;
  dispatch: (name: string) => Promise<ExecResult>;
} {
  const reg = new Map<string, Command>();

  const _dispatch = (name: string, depth: number): Promise<ExecResult> => {
    const ctx: CommandContext = {
      depth,
      exec: (n) => _dispatch(n, depth + 1),
    };
    const c = reg.get(name);
    if (c) return c(ctx);
    if (depth > 0) return Promise.resolve(notFound(name));
    return (async () => {
      const r = await onMissing?.(name, { ...ctx, depth: depth + 1 });
      return r ?? notFound(name);
    })();
  };

  return { reg, dispatch: (name) => _dispatch(name, 0) };
}

/**
 * Compose MissingHooks: first non-null result wins; falls through to null.
 * Usage: chainMissing(hookA, hookB) → combined MissingHook (ST.C0.06).
 */
export const chainMissing =
  (...hs: MissingHook[]): MissingHook =>
  async (cmd, ctx) => {
    for (const h of hs) {
      const r = await h(cmd, ctx);
      if (r != null) return r;
    }
    return null;
  };
