/** Pack index: canonical list of all built-in packs. Import via "./packs" subpath. */
import { pack_core_io } from "./core-io.js";

export { pack_core_io };

/** All built-in packs in load order. */
export const allPacks = [pack_core_io];
