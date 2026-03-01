// Studio: pack explorer. Renders manifest cards from commands-core. (C2.T4.1, ST.C2.16)
import { listCommandManifests } from "@bashkuna/commands-core";
import { allPacks } from "@bashkuna/commands-core/packs";

export function createApp(container: HTMLElement): void {
  const manifests = listCommandManifests(allPacks);
  container.innerHTML = manifests
    .map(
      (m) =>
        `<article><h3>${m.name}</h3><p>${m.synopsis}</p><button data-copy="${m.examples[0] ?? ""}">copy</button></article>`,
    )
    .join("");
}
