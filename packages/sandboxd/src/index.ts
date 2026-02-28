/**
 * sandboxd: HTTP daemon exposing sandbox operations.
 * Listens on PORT (default 8787) and proxies to configured provider.
 */
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { LocalProvider } from "@bashkuna/sandbox-local";

const PORT = Number(process.env.PORT ?? 8787);

function respond(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);

  if (req.method === "POST" && url.pathname === "/sandboxes") {
    const sandbox = await LocalProvider.create();
    respond(res, 201, { id: Date.now().toString(), status: "running" });
    return;
  }

  respond(res, 404, { error: "not found" });
});

server.listen(PORT, () => {
  console.log(`sandboxd listening on :${PORT}`);
});
