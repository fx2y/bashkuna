/**
 * Docgen: generate docs/commands.md from listCommandManifests.
 * Single canonical source: manifest data from @bashkuna/commands-core.
 * C6.T4.1, C6.T4.2, ST.C6.08
 */
import { writeFileSync } from "node:fs";
import { listCommandManifests, renderManifestsToMd } from "../packages/commands-core/dist/index.js";
import { allPacks } from "../packages/commands-core/dist/packs/index.js";

const manifests = listCommandManifests(allPacks);
const md = renderManifestsToMd(manifests);

writeFileSync("docs/commands.md", md, "utf8");
console.log(`docgen: wrote docs/commands.md (${manifests.length} commands)`);
