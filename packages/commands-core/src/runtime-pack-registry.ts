import {
  createHelpCommandFromManifests,
  createLazyCommand,
  filterBrowser,
} from "./registry.js";
import { allPacks } from "./packs/index.js";
import type { BashCommand, CommandManifest, CommandPack } from "./types.js";

/** Shared pack-id resolver: undefined -> all packs, [] -> empty, unknown -> throw. */
export function resolvePackIds(ids?: string[]): CommandPack[] {
  if (ids === undefined) return allPacks;
  const selected = allPacks.filter((p) => ids.includes(p.id));
  const known = new Set(selected.map((p) => p.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length > 0) {
    const valid = allPacks
      .map((p) => p.id)
      .sort()
      .join(", ");
    throw new Error(`unknown pack id(s): ${unknown.join(", ")}; valid: ${valid}`);
  }
  return selected;
}

/**
 * Runtime pack registry shared by Bash and BrowserBash.
 * Owns command map, pack membership, and built-in help refresh semantics.
 */
export class RuntimePackRegistry {
  readonly reg = new Map<string, BashCommand>();
  private readonly cmdPackIds = new Map<string, string>();
  private readonly manifests = new Map<string, CommandManifest>();
  private builtinHelp?: BashCommand;

  constructor(
    packs: CommandPack[],
    private readonly mode: "node" | "browser",
  ) {
    for (const pack of packs) this.attachPackInternal(pack);
  }

  installBuiltinHelp(): void {
    this.builtinHelp = createHelpCommandFromManifests(this.helpManifests());
    this.reg.set("help", this.builtinHelp);
  }

  attachPack(pack: CommandPack): void {
    this.attachPackInternal(pack);
    this.refreshBuiltinHelpIfActive();
  }

  detachPack(id: string): void {
    for (const [name, packId] of this.cmdPackIds) {
      if (packId !== id) continue;
      this.reg.delete(name);
      this.cmdPackIds.delete(name);
      this.manifests.delete(name);
    }
    this.refreshBuiltinHelpIfActive();
  }

  private attachPackInternal(pack: CommandPack): void {
    const manifests = this.mode === "browser" ? filterBrowser(pack.cmds) : pack.cmds;
    for (const m of manifests) {
      this.reg.set(m.name, createLazyCommand(m));
      this.cmdPackIds.set(m.name, m.pack);
      this.manifests.set(m.name, m);
    }
  }

  private refreshBuiltinHelpIfActive(): void {
    if (!this.builtinHelp) return;
    // Preserve user overrides: refresh only while builtin help is still active.
    if (this.reg.get("help") !== this.builtinHelp) return;
    this.builtinHelp = createHelpCommandFromManifests(this.helpManifests());
    this.reg.set("help", this.builtinHelp);
  }

  private helpManifests(): Omit<CommandManifest, "load">[] {
    return [...this.manifests.values()].map(({ load: _load, ...m }) => m);
  }
}
