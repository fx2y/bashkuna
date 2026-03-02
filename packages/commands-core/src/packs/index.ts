/** Pack index: canonical list of all built-in packs. Import via "./packs" subpath. */
import { pack_core_io } from "./core-io.js";

export { pack_core_io };

/** All built-in packs in load order. */
export const allPacks = [pack_core_io];

/** Default pack IDs loaded by every Bash constructor. (C6.T0.1, ST.C6.01) */
export const DEFAULT_PACKS = ["core"] as const;

/** Optional pack IDs that must be attached explicitly via attachPack(). (C6.T0.1, ST.C6.01) */
export const OPTIONAL_PACKS = ["wasm", "heavy"] as const;
