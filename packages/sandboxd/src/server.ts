import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { LocalProvider } from "@bashkuna/sandbox-local";

type SandboxInstance = Awaited<ReturnType<(typeof LocalProvider)["create"]>>;

const json = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const noContent = (res: ServerResponse): void => {
  res.writeHead(204);
  res.end();
};

const notFound = (res: ServerResponse): void => {
  json(res, 404, { error: "not found" });
};

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

export function createSandboxdServer(): Server {
  const sandboxes = new Map<string, SandboxInstance>();
  let nextId = 1;

  return createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", "http://sandboxd.local");

      if (method === "GET" && url.pathname === "/healthz") {
        json(res, 200, { status: "ok" });
        return;
      }

      if (method === "POST" && url.pathname === "/sandboxes") {
        const sandbox = await LocalProvider.create();
        const id = `${nextId++}`;
        sandboxes.set(id, sandbox);
        json(res, 201, { id, status: "running" });
        return;
      }

      const seg = url.pathname.split("/").filter(Boolean);
      if (seg[0] !== "sandboxes" || !seg[1]) {
        notFound(res);
        return;
      }

      const id = seg[1];
      const sandbox = sandboxes.get(id);
      if (!sandbox) {
        notFound(res);
        return;
      }

      if (method === "DELETE" && seg.length === 2) {
        await sandbox.stop();
        sandboxes.delete(id);
        noContent(res);
        return;
      }

      if (method === "POST" && seg.length === 3 && seg[2] === "extend-timeout") {
        const body = await readJson(req);
        const ms =
          typeof body === "object" && body !== null ? (body as { ms?: unknown }).ms : undefined;
        if (typeof ms !== "number" || !Number.isFinite(ms)) {
          json(res, 400, { error: "ms must be a finite number" });
          return;
        }
        await sandbox.extendTimeout(ms);
        noContent(res);
        return;
      }

      if (method === "POST" && seg.length === 3 && seg[2] === "commands") {
        const body = await readJson(req);
        const cmd =
          typeof body === "object" && body !== null ? (body as { cmd?: unknown }).cmd : undefined;
        const argsRaw =
          typeof body === "object" && body !== null ? (body as { args?: unknown }).args : undefined;
        const args = argsRaw === undefined ? [] : argsRaw;
        if (typeof cmd !== "string" || !isStringArray(args)) {
          json(res, 400, { error: "body must be { cmd: string, args?: string[] }" });
          return;
        }

        const handle = await sandbox.runCommand(cmd, args);
        const [stdout, stderr, { exitCode }] = await Promise.all([
          handle.stdout(),
          handle.stderr(),
          handle.wait(),
        ]);
        json(res, 200, { stdout, stderr, exitCode });
        return;
      }

      notFound(res);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      json(res, 500, { error: message });
    }
  });
}
