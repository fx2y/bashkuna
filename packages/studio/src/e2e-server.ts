import { createReadStream, existsSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { listCommandManifests } from "@bashkuna/commands-core";
import { allPacks } from "@bashkuna/commands-core/packs";

const PORT = Number(process.env.PORT ?? 3000);
/** BASE_URL for subpath e2e (C4.V5). Default: "/" = root. */
const BASE_URL = process.env.BASE_URL ?? "/";

const PUBLIC_DIR = join(fileURLToPath(import.meta.url), "../../public");

// ── MIME types ───────────────────────────────────────────────────────────────

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".zip": "application/zip",
  ".css": "text/css; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

// ── Explorer page ─────────────────────────────────────────────────────────────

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

const explorerPage = `<!doctype html>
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

// ── Wasm terminal page (C4.T6.1) ─────────────────────────────────────────────

/**
 * Self-contained browser wasm terminal.
 * Uses py-worker.mjs (module worker) + sql-worker.js (classic worker).
 * All URLs derived from BASE_URL (C4.T5.4: explicit, no hardcoded paths).
 * Long-task observer exposed as window.__longTasks for C4.V4 assertions.
 */
function wasmTerminalPage(baseURL: string): string {
  const safeBase = JSON.stringify(baseURL);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Bashkuna Wasm Terminal</title>
  </head>
  <body>
    <h1>Wasm Terminal</h1>
    <section id="python-section">
      <h2>Python3</h2>
      <div id="py-status" data-status="idle">idle</div>
      <textarea id="py-input" rows="3">print("hello from python")</textarea>
      <button id="py-run" disabled>Run Python3</button>
      <pre id="py-output"></pre>
    </section>
    <section id="sqlite-section">
      <h2>SQLite3</h2>
      <div id="sql-status" data-status="idle">idle</div>
      <input id="sql-input" value="SELECT 1+1 as result" style="width:300px" />
      <button id="sql-run" disabled>Run SQLite3</button>
      <pre id="sql-output"></pre>
    </section>
    <script>
      window.__longTasks = [];
      try {
        new PerformanceObserver(function(list) {
          for (var e of list.getEntries()) window.__longTasks.push({duration:e.duration,name:e.name});
        }).observe({ entryTypes: ["longtask"] });
      } catch (_) {}
    </script>
    <script type="module">
      const BASE = ${safeBase};
      const pyIndexURL = new URL(BASE + "pyodide/", location.href).href;
      const sqlBase    = new URL(BASE + "sqljs/",   location.href).href;

      // ── Minimal RPC host (mirrors WorkerHost, no external deps) ────────────
      function makeRpc(worker) {
        let seq = 0;
        const inflight = new Map();
        const nfyListeners = new Set();
        worker.onmessage = (ev) => {
          const msg = ev.data;
          if ("id" in msg) {
            const cb = inflight.get(msg.id);
            if (cb) { inflight.delete(msg.id); cb(msg); }
          } else if ("t" in msg) {
            for (const fn of nfyListeners) fn(msg);
          }
        };
        return {
          call: (m, p) => new Promise((ok, err) => {
            const id = ++seq;
            inflight.set(id, (r) => r.ok ? ok(r.d) : err(new Error(r.e ?? "rpc error")));
            worker.postMessage({ id, m, p });
          }),
          onNotify: (fn) => { nfyListeners.add(fn); return () => nfyListeners.delete(fn); },
        };
      }

      // ── Python section ──────────────────────────────────────────────────────
      const pyWorker = new Worker(new URL(BASE + "py-worker.mjs", location.href).href, { type: "module" });
      const pyRpc = makeRpc(pyWorker);
      const pyStatus = document.getElementById("py-status");
      const pyBtn    = document.getElementById("py-run");
      const pyOutput = document.getElementById("py-output");

      pyStatus.textContent = "loading pyodide\u2026";
      pyStatus.dataset.status = "loading";
      pyRpc.call("init", { indexURL: pyIndexURL }).then(() => {
        pyStatus.textContent = "ready";
        pyStatus.dataset.status = "ready";
        pyBtn.disabled = false;
      }).catch((e) => {
        pyStatus.textContent = "error: " + e.message;
        pyStatus.dataset.status = "error";
      });

      pyBtn.onclick = async () => {
        pyBtn.disabled = true;
        pyOutput.textContent = "";
        const out = [];
        const unsub = pyRpc.onNotify((n) => {
          if (n.t === "stdout" || n.t === "stderr") out.push(n.d);
        });
        try {
          await pyRpc.call("exec", { code: document.getElementById("py-input").value });
        } finally {
          pyBtn.disabled = false;
          unsub();
        }
        pyOutput.textContent = out.join("");
      };

      // ── SQLite section ──────────────────────────────────────────────────────
      const sqlWorker = new Worker(new URL(BASE + "sql-worker.js", location.href).href);
      const sqlRpc = makeRpc(sqlWorker);
      const sqlStatus = document.getElementById("sql-status");
      const sqlBtn    = document.getElementById("sql-run");
      const sqlOutput = document.getElementById("sql-output");

      sqlStatus.textContent = "loading sql.js\u2026";
      sqlStatus.dataset.status = "loading";
      sqlRpc.call("init", { locateFile: sqlBase }).then(() => {
        sqlStatus.textContent = "ready";
        sqlStatus.dataset.status = "ready";
        sqlBtn.disabled = false;
      }).catch((e) => {
        sqlStatus.textContent = "error: " + e.message;
        sqlStatus.dataset.status = "error";
      });

      sqlBtn.onclick = async () => {
        sqlBtn.disabled = true;
        sqlOutput.textContent = "";
        try {
          const r = await sqlRpc.call("exec", { sql: document.getElementById("sql-input").value });
          const rows = (r.results ?? []).flatMap((t) =>
            t.values.map((row) => row.join("|"))
          );
          sqlOutput.textContent = rows.join("\\n") || "(no rows)";
        } catch (e) {
          sqlOutput.textContent = "error: " + e.message;
        } finally {
          sqlBtn.disabled = false;
        }
      };
    </script>
  </body>
</html>`;
}

// ── HTTP server ───────────────────────────────────────────────────────────────

function serveStatic(pathname: string, res: import("node:http").ServerResponse): boolean {
  // Strip base prefix for static files (subpath support, C4.V5)
  const stripped =
    BASE_URL !== "/" && pathname.startsWith(BASE_URL)
      ? `/${pathname.slice(BASE_URL.length)}`
      : pathname;
  const filePath = join(PUBLIC_DIR, stripped);
  if (!existsSync(filePath) || !filePath.startsWith(PUBLIC_DIR)) return false;
  const mime = MIME[extname(filePath)] ?? "application/octet-stream";
  res.writeHead(200, { "content-type": mime });
  createReadStream(filePath).pipe(res);
  return true;
}

createServer((req, res) => {
  const url = req.url ?? "/";
  const pathname = url.split("?")[0];

  // Explorer page (root)
  if (pathname === "/" || pathname === "/index.html") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(explorerPage);
    return;
  }

  // Wasm terminal page (C4.T6.1, C4.V1, C4.V2)
  const wasmPath = BASE_URL !== "/" ? `${BASE_URL}wasm-terminal` : "/wasm-terminal";
  if (pathname === wasmPath || pathname === `${wasmPath}.html`) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(wasmTerminalPage(BASE_URL));
    return;
  }

  // Static assets (pyodide, sqljs, workers) – handles both root and subpath (C4.V5)
  if (serveStatic(pathname, res)) return;

  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("not found");
}).listen(PORT, () => {
  console.log(`studio e2e server listening on :${PORT} (BASE_URL=${BASE_URL})`);
});
