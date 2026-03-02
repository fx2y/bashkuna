// Studio: pack explorer. Renders manifest cards from commands-core. (C2.T4.1, C6.T4.2, ST.C2.16)
// Shares listCommandManifests as the single manifest data source with the docs generator.
import { listCommandManifests } from "@bashkuna/commands-core";
import { allPacks } from "@bashkuna/commands-core/packs";

/** Render a manifest to an HTML card. Same data fields used by gen-docs.mjs markdown render. */
const manifestToCard = (m: ReturnType<typeof listCommandManifests>[number]): string =>
  `<article><h3>${m.name}</h3><p>${m.synopsis}</p><button data-copy="${m.examples[0] ?? ""}">copy</button></article>`;

export function createApp(container: HTMLElement): void {
  const manifests = listCommandManifests(allPacks);
  container.innerHTML = manifests.map(manifestToCard).join("");
}
