import { createServer } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RemoteProvider } from "./index.js";

describe("RemoteProvider", () => {
  const prevUrl = process.env.SANDBOXD_URL;
  let server: ReturnType<typeof createServer>;
  let baseUrl = "";

  beforeEach(async () => {
    server = createServer(async (req, res) => {
      if (req.method === "POST" && req.url === "/sandboxes") {
        res.writeHead(201, { "content-type": "application/json" });
        res.end(JSON.stringify({ id: "r1" }));
        return;
      }
      if (req.method === "POST" && req.url === "/sandboxes/r1/commands") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ stdout: "remote-ok\n", stderr: "", exitCode: 0 }));
        return;
      }
      if (req.method === "POST" && req.url === "/sandboxes/r1/extend-timeout") {
        res.writeHead(204);
        res.end();
        return;
      }
      if (req.method === "DELETE" && req.url === "/sandboxes/r1") {
        res.writeHead(204);
        res.end();
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not found" }));
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("failed to bind test server");
    baseUrl = `http://127.0.0.1:${addr.port}`;
    process.env.SANDBOXD_URL = baseUrl;
  });

  afterEach(async () => {
    process.env.SANDBOXD_URL = prevUrl;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("creates remote sandbox and proxies run/extend/stop", async () => {
    const sandbox = await RemoteProvider.create();
    const handle = await sandbox.runCommand("echo", ["remote-ok"]);

    const out = await handle.stdout();
    const err = await handle.stderr();
    const { exitCode } = await handle.wait();

    expect(out).toBe("remote-ok\n");
    expect(err).toBe("");
    expect(exitCode).toBe(0);
    await expect(sandbox.extendTimeout(1234)).resolves.toBeUndefined();
    await expect(sandbox.stop()).resolves.toBeUndefined();
    await expect(sandbox.stop()).resolves.toBeUndefined();
  });
});
