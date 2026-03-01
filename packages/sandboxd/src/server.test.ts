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
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("health endpoint returns ok", async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("C3.T2.2: create sandbox returns sandboxId + ports", async () => {
    const res = await fetch(`${baseUrl}/sandboxes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ runtime: "node24", ports: [3000] }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { sandboxId: string; ports: Record<string, number> };
    expect(typeof body.sandboxId).toBe("string");
    expect(body.ports["3000"]).toBe(3000); // local: identity mapping
  });

  it("C3.T2.3: run command returns cmdId + startedAt + exitCode", async () => {
    const created = (await (await fetch(`${baseUrl}/sandboxes`, { method: "POST" })).json()) as {
      sandboxId: string;
    };
    const runRes = await fetch(`${baseUrl}/sandboxes/${created.sandboxId}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cmd: "echo", args: ["hello"] }),
    });
    expect(runRes.status).toBe(201);
    const run = (await runRes.json()) as { cmdId: string; startedAt: number; exitCode: number };
    expect(typeof run.cmdId).toBe("string");
    expect(typeof run.startedAt).toBe("number");
    expect(run.exitCode).toBe(0);
  });

  it("rejects unsupported sudo requests deterministically", async () => {
    const created = (await (await fetch(`${baseUrl}/sandboxes`, { method: "POST" })).json()) as {
      sandboxId: string;
    };
    const runRes = await fetch(`${baseUrl}/sandboxes/${created.sandboxId}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cmd: "echo", args: ["hello"], sudo: true }),
    });
    expect(runRes.status).toBe(400);
    expect(await runRes.json()).toEqual({ error: "sudo is not supported by sandboxd" });
  });

  it("C3.T2.4: SSE logs stream stdout/stderr events", async () => {
    const { sandboxId } = (await (
      await fetch(`${baseUrl}/sandboxes`, { method: "POST" })
    ).json()) as { sandboxId: string };

    // Run detached so we can stream logs
    const runRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cmd: "sh", args: ["-c", "echo hi; echo err >&2"], detached: true }),
    });
    expect(runRes.status).toBe(201);
    const { cmdId } = (await runRes.json()) as { cmdId: string };

    // Poll SSE and collect events
    const logsRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands/${cmdId}/logs`);
    expect(logsRes.status).toBe(200);
    expect(logsRes.headers.get("content-type")).toContain("text/event-stream");

    const text = await logsRes.text();
    expect(text).toContain("event: stdout");
    expect(text).toContain("event: stderr");
  });

  it("C3.T2.5: files:write + files:download roundtrip via tar", async () => {
    const { sandboxId } = (await (
      await fetch(`${baseUrl}/sandboxes`, { method: "POST" })
    ).json()) as { sandboxId: string };

    // Write a tar with one file using system tar
    const { execSync } = await import("node:child_process");
    const { mkdirSync, readFileSync, writeFileSync, rmSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");

    const stagingDir = join(tmpdir(), `stage-${Date.now()}`);
    mkdirSync(stagingDir, { recursive: true });
    writeFileSync(join(stagingDir, "hello.txt"), "hello-content");
    const tarBuf = execSync(`tar c -C ${stagingDir} hello.txt`);
    rmSync(stagingDir, { recursive: true, force: true });

    // Upload tar
    const writeRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/files:write`, {
      method: "POST",
      headers: { "content-type": "application/x-tar" },
      body: tarBuf,
    });
    expect(writeRes.status).toBe(200);

    // Verify file exists via runCommand
    const runRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cmd: "cat", args: ["hello.txt"] }),
    });
    const { exitCode } = (await runRes.json()) as { exitCode: number };
    expect(exitCode).toBe(0);

    // Download tar
    const dlRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/files:download?path=hello.txt`);
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("content-type")).toContain("application/x-tar");

    const extractDir = join(tmpdir(), `extract-${Date.now()}`);
    mkdirSync(extractDir, { recursive: true });
    execSync(`tar x -C ${extractDir}`, { input: Buffer.from(await dlRes.arrayBuffer()) });
    expect(readFileSync(join(extractDir, "hello.txt"), "utf8")).toBe("hello-content");
    rmSync(extractDir, { recursive: true, force: true });
  });

  it("C3.T2.6: create sandbox returns declared port map only", async () => {
    const body = (await (
      await fetch(`${baseUrl}/sandboxes`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ports: [3000] }),
      })
    ).json()) as { sandboxId: string; ports: Record<string, number> };

    expect(body.sandboxId).toBeTruthy();
    // Identity port mapping: declared port maps to itself
    expect(body.ports["3000"]).toBe(3000);
    // Undeclared port NOT in portMap
    expect(body.ports["9999"]).toBeUndefined();
  });

  it("C3.T2.7: snapshot create/restore cycle", async () => {
    // Create sandbox, write a file, snapshot it
    const { sandboxId } = (await (
      await fetch(`${baseUrl}/sandboxes`, { method: "POST" })
    ).json()) as { sandboxId: string };

    await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cmd: "sh", args: ["-c", "echo snap > snap.txt"] }),
    });

    const snapRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/snapshots`, { method: "POST" });
    expect(snapRes.status).toBe(201);
    const { snapshotId } = (await snapRes.json()) as { snapshotId: string };
    expect(typeof snapshotId).toBe("string");

    const stopRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}`, { method: "DELETE" });
    expect(stopRes.status).toBe(204);

    // Restore snapshot into a new sandbox
    const restoreRes = await fetch(`${baseUrl}/sandboxes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: { type: "snapshot", snapshotId } }),
    });
    expect(restoreRes.status).toBe(201);
    const { sandboxId: newId } = (await restoreRes.json()) as { sandboxId: string };

    // Verify restored file exists
    const catRes = await fetch(`${baseUrl}/sandboxes/${newId}/commands`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cmd: "cat", args: ["snap.txt"] }),
    });
    const { exitCode } = (await catRes.json()) as { exitCode: number };
    expect(exitCode).toBe(0);
  });

  it("rejects file download traversal outside sandbox root", async () => {
    const { sandboxId } = (await (
      await fetch(`${baseUrl}/sandboxes`, { method: "POST" })
    ).json()) as { sandboxId: string };

    const dlRes = await fetch(
      `${baseUrl}/sandboxes/${sandboxId}/files:download?path=../escape.txt`,
    );
    expect(dlRes.status).toBe(500);
    expect(await dlRes.json()).toEqual({
      error: expect.stringMatching(/sandbox root/),
    });
  });

  it("supports extend-timeout + stop lifecycle", async () => {
    const { sandboxId } = (await (
      await fetch(`${baseUrl}/sandboxes`, { method: "POST" })
    ).json()) as { sandboxId: string };

    const extendRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/extend-timeout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ms: 1_000 }),
    });
    expect(extendRes.status).toBe(204);

    const stopRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}`, { method: "DELETE" });
    expect(stopRes.status).toBe(204);

    const missingRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}`, { method: "DELETE" });
    expect(missingRes.status).toBe(404);
  });

  it("C3.R2: command kill endpoint preserves requested signal", async () => {
    const { sandboxId } = (await (
      await fetch(`${baseUrl}/sandboxes`, { method: "POST" })
    ).json()) as { sandboxId: string };

    const { cmdId } = (await (
      await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cmd: "sleep", args: ["2"], detached: true }),
      })
    ).json()) as { cmdId: string };

    const killRes = await fetch(
      `${baseUrl}/sandboxes/${sandboxId}/commands/${cmdId}?signal=SIGTERM`,
      { method: "DELETE" },
    );
    expect(killRes.status).toBe(204);

    const logsRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands/${cmdId}/logs`);
    const text = await logsRes.text();
    expect(text).toContain("event: done");
    expect(text).not.toContain('"exitCode":0');
  });

  // ── C3.T5.3: command ID uniqueness per sandbox ─────────────────────────────
  it("C3.T5.3: each runCommand returns a distinct cmdId (UUID)", async () => {
    const { sandboxId } = (await (
      await fetch(`${baseUrl}/sandboxes`, { method: "POST" })
    ).json()) as { sandboxId: string };

    const run1 = (await (
      await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cmd: "echo", args: ["a"] }),
      })
    ).json()) as { cmdId: string };

    const run2 = (await (
      await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cmd: "echo", args: ["b"] }),
      })
    ).json()) as { cmdId: string };

    expect(run1.cmdId).toBeTruthy();
    expect(run2.cmdId).toBeTruthy();
    // Each command gets a distinct UUID
    expect(run1.cmdId).not.toBe(run2.cmdId);
  });

  // ── C3.T5.3: SSE done event includes exitCode ─────────────────────────────
  it("C3.T5.3: SSE done event contains exitCode field", async () => {
    const { sandboxId } = (await (
      await fetch(`${baseUrl}/sandboxes`, { method: "POST" })
    ).json()) as { sandboxId: string };

    const { cmdId } = (await (
      await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cmd: "sh", args: ["-c", "exit 3"], detached: true }),
      })
    ).json()) as { cmdId: string };

    const logsRes = await fetch(`${baseUrl}/sandboxes/${sandboxId}/commands/${cmdId}/logs`);
    const text = await logsRes.text();
    expect(text).toContain("event: done");
    expect(text).toContain('"exitCode"');
  });
});
