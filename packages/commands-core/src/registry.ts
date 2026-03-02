/**
 * Registry utilities: lazy command loader + pack-driven registry builder + help serializer.
 * Browser-safe (no node: imports). (C2.T1.1, C2.T1.2, C2.T3.2, C2.T3.3, ST.C2.04, ST.C2.06, ST.C2.07, ST.C2.13)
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

// ── Help utilities (C2.T3.2, C2.T3.3, ST.C2.13) ─────────────────────────────

/** Manifests for all commands in packs, stripping the lazy `load` function. Pure serialization. */
export const listCommandManifests = (packs: CommandPack[]): Omit<CommandManifest, "load">[] =>
  packs.flatMap((p) => p.cmds.map(({ load: _l, ...m }) => m));

/** Serialize manifests to JSON string. Never invokes any loader. (ST.C2.13) */
export const helpJson = (packs: CommandPack[]): string =>
  JSON.stringify(listCommandManifests(packs));

/**
 * Render manifests to markdown for docs generation.
 * Single source of truth for command docs; used by gen-docs and any UI markdown renderer.
 * (C6.T4.1, C6.T4.2, ST.C6.08)
 */
export const renderManifestsToMd = (manifests: Omit<CommandManifest, "load">[]): string => {
  const rows = manifests.map(
    (m) =>
      `### \`${m.name}\`\n\n${m.synopsis}${m.examples.length > 0 ? `\n\n**Examples:** ${m.examples.map((e) => `\`${e}\``).join(", ")}` : ""}${m.tags && m.tags.length > 0 ? `\n\n**Tags:** ${m.tags.join(", ")}` : ""}`,
  );
  return [
    "# Commands",
    "",
    "_Auto-generated from command manifests via `mise run docgen`. Do not edit manually._",
    "",
    ...rows.flatMap((r) => [r, ""]),
  ].join("\n");
};

/**
 * Build the built-in help command from already-materialized public manifests.
 * Caller owns freshness policy (e.g. runtime attach/detach refresh).
 */
export const createHelpCommandFromManifests =
  (manifests: Omit<CommandManifest, "load">[]): BashCommand =>
  async (ctx: BashCommandContext) => {
    if (ctx.args.includes("--json")) {
      return { stdout: `${JSON.stringify(manifests)}\n`, stderr: "", exitCode: 0 };
    }
    const text = `${manifests.map((m) => `${m.name}\t${m.synopsis}`).join("\n")}\n`;
    return { stdout: text, stderr: "", exitCode: 0 };
  };

/**
 * Create the built-in `help` command closed over the given packs.
 * `help --json` → JSON manifest array (no load fns).
 * `help` → name\tsynopsis per line.
 * Installed by Bash/BrowserBash ctors BEFORE customCommands so it is overrideable.
 */
export const createHelpCommand = (packs: CommandPack[]): BashCommand =>
  createHelpCommandFromManifests(listCommandManifests(packs));
