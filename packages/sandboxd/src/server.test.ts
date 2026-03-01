import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSandboxdServer } from "./server.js";

describe("sandboxd server", () => {
  let server: ReturnType<typeof createSandboxdServer>;
  let baseUrl = "";

  beforeEach(async () => {
    server = createSandboxdServer();
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("failed to bind test server");
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("health endpoint returns ok", async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("supports create -> run -> extend -> stop lifecycle", async () => {
    const createdRes = await fetch(`${baseUrl}/sandboxes`, { method: "POST" });
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as { id: string };
    expect(created.id).toMatch(/^\d+$/);

    const runRes = await fetch(`${baseUrl}/sandboxes/${created.id}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cmd: "echo", args: ["hello"] }),
    });
    expect(runRes.status).toBe(200);
    const run = (await runRes.json()) as { stdout: string; stderr: string; exitCode: number };
    expect(run.exitCode).toBe(0);
    expect(run.stdout.trim()).toBe("hello");
    expect(run.stderr).toBe("");

    const extendRes = await fetch(`${baseUrl}/sandboxes/${created.id}/extend-timeout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ms: 1_000 }),
    });
    expect(extendRes.status).toBe(204);

    const stopRes = await fetch(`${baseUrl}/sandboxes/${created.id}`, { method: "DELETE" });
    expect(stopRes.status).toBe(204);

    const missingRes = await fetch(`${baseUrl}/sandboxes/${created.id}`, { method: "DELETE" });
    expect(missingRes.status).toBe(404);
  });
});
