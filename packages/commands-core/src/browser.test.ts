/**
 * Browser smoke tests: verify @bashkuna/commands-core/browser works without
 * any node-only globals (process, Buffer, node:*). (C1.T5.2, ST.C1.10)
 */
import { describe, expect, it } from "vitest";
import { Bash, memFsContext } from "./browser.js";

// ── BrowserBash: basic runtime ────────────────────────────────────────────────
describe("BrowserBash: smoke", () => {
  it("ST.C1.10: ls works with files config", async () => {
    const b = new Bash({ files: { "/a": "x" }, cwd: "/" });
    const r = await b.exec("ls");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("a");
  });

  it("cat reads UTF-8 file from virtual FS", async () => {
    const b = new Bash({ files: { "/hello.txt": "こんにちは" }, cwd: "/" });
    const r = await b.exec("cat /hello.txt");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toBe("こんにちは");
  });

  it("unregistered command returns exitCode 127 (no OS fallthrough)", async () => {
    const b = new Bash({ cwd: "/" });
    const r = await b.exec("node --version");
    expect(r.exitCode).toBe(127);
  });

  it("custom command registers and dispatches", async () => {
    const b = new Bash({ cwd: "/" });
    b.reg.set("ping", async () => ({ stdout: "pong\n", stderr: "", exitCode: 0 }));
    const r = await b.exec("ping");
    expect(r.stdout).toBe("pong\n");
  });

  it("jq extracts Korean key from virtual JSON file", async () => {
    const b = new Bash({ files: { "/t.json": '{"설정":"settings"}' }, cwd: "/" });
    const r = await b.exec("jq .설정 /t.json");
    expect(r.exitCode).toBe(0);
    expect(r.stdout.trim()).toBe('"settings"');
  });

  it("base64 round-trip is correct in browser context", async () => {
    const b = new Bash({ files: { "/t.txt": "한글" }, cwd: "/" });
    const enc = await b.exec("base64 /t.txt");
    expect(enc.exitCode).toBe(0);
    const encoded = enc.stdout.trim();
    const b2 = new Bash({ files: { "/e.b64": encoded }, cwd: "/" });
    const dec = await b2.exec("base64 -d /e.b64");
    expect(dec.stdout).toBe("한글");
  });

  it("spawn returns CommandHandle with correct stdout", async () => {
    const b = new Bash({ files: { "/x.txt": "hi" }, cwd: "/" });
    const h = await b.spawn("cat /x.txt");
    expect(await h.stdout()).toBe("hi");
    const { exitCode } = await h.wait();
    expect(exitCode).toBe(0);
  });
});

// ── memFsContext: virtual FS ──────────────────────────────────────────────────
describe("memFsContext", () => {
  it("readdir lists files in directory", async () => {
    const fs = memFsContext({ "/dir/a.txt": "x", "/dir/b.txt": "y" });
    const entries = await fs.readdir("/dir");
    expect(entries).toEqual(["a.txt", "b.txt"]);
  });

  it("readdir auto-infers subdirectory from file path", async () => {
    const fs = memFsContext({ "/root/sub/file.txt": "x" });
    const top = await fs.readdir("/root");
    expect(top).toEqual(["sub"]);
    const sub = await fs.readdir("/root/sub");
    expect(sub).toEqual(["file.txt"]);
  });

  it("stat marks files and dirs correctly", async () => {
    const fs = memFsContext({ "/a/b.txt": "x" });
    const fileSt = await fs.stat("/a/b.txt");
    expect(fileSt.isDirectory).toBe(false);
    const dirSt = await fs.stat("/a");
    expect(dirSt.isDirectory).toBe(true);
  });

  it("throws ENOENT for missing paths", async () => {
    const fs = memFsContext({});
    await expect(fs.readFile("/missing")).rejects.toThrow("ENOENT");
    await expect(fs.readdir("/missing")).rejects.toThrow("ENOENT");
  });

  it("readFileBuffer returns UTF-8 encoded bytes", async () => {
    const fs = memFsContext({ "/u.txt": "🎉" });
    const bytes = await fs.readFileBuffer("/u.txt");
    expect(new TextDecoder().decode(bytes)).toBe("🎉");
  });
});

// ── help command in browser context (C2.T3.2) ────────────────────────────────

describe("BrowserBash: help command", () => {
  it("help lists commands without calling loader", async () => {
    const b = new Bash({ cwd: "/" });
    const r = await b.exec("help");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("cat");
  });

  it("help --json emits JSON without load field", async () => {
    const b = new Bash({ cwd: "/" });
    const r = await b.exec("help --json");
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(r.stdout) as Record<string, unknown>[];
    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed[0]).not.toHaveProperty("load");
    expect(parsed[0]).toHaveProperty("browser");
  });

  it("help only includes browser-safe commands (no 'no' flag)", async () => {
    const b = new Bash({ cwd: "/" });
    const r = await b.exec("help --json");
    const parsed = JSON.parse(r.stdout) as Array<{ browser: string }>;
    for (const m of parsed) {
      expect(m.browser).not.toBe("no");
    }
  });
});
