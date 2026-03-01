import { createServer } from "node:http";
import { listCommandManifests } from "@bashkuna/commands-core";
import { allPacks } from "@bashkuna/commands-core/packs";

const PORT = Number(process.env.PORT ?? 3000);

const manifests = listCommandManifests(allPacks);
const explorerHtml = manifests
  .map(
    (m) =>
      `    <article>
      <h3>${m.name}</h3>
      <p>${m.synopsis}</p>
      <span class="browser-flag" data-flag="${m.browser}">${m.browser}</span>
      <button data-copy="${m.examples[0] ?? ""}">copy</button>
    </article>`,
  )
  .join("\n");

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Bashkuna Studio</title>
  </head>
  <body>
    <h1>Bashkuna Studio</h1>
    <section id="explorer">
${explorerHtml}
    </section>
  </body>
</html>`;

createServer((req, res) => {
  if (req.url === "/" || req.url === "/index.html") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("not found");
}).listen(PORT, () => {
  console.log(`studio e2e server listening on :${PORT}`);
});
