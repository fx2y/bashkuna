/**
 * Registry utilities: lazy command loader + pack-driven registry builder.
 * Browser-safe (no node: imports). (C2.T1.1, C2.T1.2, ST.C2.04, ST.C2.06, ST.C2.07)
 */
import type { BashCommand, BashCommandContext, CommandManifest, CommandPack } from "./types.js";

/** Module-level cache: pack:name → resolved { name, execute }. Load once, execute many. */
const _modCache = new Map<string, { name: string; execute: BashCommand }>();

/**
 * Wrap a CommandManifest in a lazy-loading BashCommand.
 * The dynamic import fires once per `pack:name`; subsequent calls hit the cache.
 */
export const createLazyCommand =
  (m: CommandManifest): BashCommand =>
  async (ctx: BashCommandContext) => {
    const k = `${m.pack}:${m.name}`;
    let c = _modCache.get(k);
    if (!c) {
      c = await m.load();
      _modCache.set(k, c);
    }
    return c.execute(ctx);
  };

/**
 * Build a registry Map from an array of packs with optional allow/deny filter.
 * allow: only include listed names; deny: exclude listed names.
 * Both undefined → include all.
 */
export const createRegistryFromPacks = (
  packs: CommandPack[],
  o: { allow?: string[]; deny?: string[] } = {},
): Map<string, BashCommand> =>
  new Map(
    packs.flatMap((p) =>
      p.cmds
        .filter(
          (m) => (!o.deny || !o.deny.includes(m.name)) && (!o.allow || o.allow.includes(m.name)),
        )
        .map((m) => [m.name, createLazyCommand(m)]),
    ),
  );

/**
 * Filter manifests to browser-safe commands only.
 * Used by browser entry point to strip node-only commands.
 */
export const filterBrowser = (cmds: CommandManifest[]): CommandManifest[] =>
  cmds.filter((c) => c.browser !== "no");
