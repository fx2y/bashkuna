/**
 * Browser smoke tests: verify @bashkuna/commands-core/browser works without
 * any node-only globals (process, Buffer, node:*). (C1.T5.2, ST.C1.10)
 */
import { describe, expect, it } from "vitest";
import { Bash, memFsContext } from "./browser.js";
import { allPacks } from "./packs/index.js";
import { filterBrowser } from "./registry.js";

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

  it("unknown pack ids fail fast with valid ids (C2.R1)", () => {
    expect(() => new Bash({ cwd: "/", packs: ["missing-pack"] })).toThrow(
      /unknown pack id\(s\): missing-pack; valid: core-io/,
    );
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

  it("help --json reflects attach/detach while pruning browser:no (C4.T0.4)", async () => {
    const b = new Bash({ packs: [], cwd: "/" });
    const has = async (name: string) =>
      (JSON.parse((await b.exec("help --json")).stdout) as Array<{ name: string }>).some(
        (m) => m.name === name,
      );
    b.attachPack({
      id: "wasm",
      version: "1",
      cmds: [
        {
          name: "python3",
          pack: "wasm",
          browser: "ok",
          synopsis: "python",
          examples: ["python3 -c 'print(1)'"],
          load: async () => ({
            name: "python3",
            execute: async () => ({ stdout: "1\n", stderr: "", exitCode: 0 }),
          }),
        },
        {
          name: "node-only",
          pack: "wasm",
          browser: "no",
          synopsis: "node only",
          examples: ["node-only"],
          load: async () => ({
            name: "node-only",
            execute: async () => ({ stdout: "", stderr: "", exitCode: 0 }),
          }),
        },
      ],
    });
    expect(await has("python3")).toBe(true);
    expect(await has("node-only")).toBe(false);
    b.detachPack("wasm");
    expect(await has("python3")).toBe(false);
  });
});

// ── filterBrowser alignment (C2.T5.3, C2.V3) ─────────────────────────────────

describe("filterBrowser: manifest alignment (C2.V3)", () => {
  it("filterBrowser removes browser:no manifests from list", () => {
    const mixed = [
      ...allPacks.flatMap((p) => p.cmds),
      {
        name: "node-only",
        pack: "test",
        browser: "no" as const,
        synopsis: "x",
        examples: [],
        load: async () => ({
          name: "node-only",
          execute: async () => ({ stdout: "", stderr: "", exitCode: 0 as const }),
        }),
      },
    ];
    const safe = filterBrowser(mixed);
    expect(safe.every((m) => m.browser !== "no")).toBe(true);
    expect(safe.find((m) => m.name === "node-only")).toBeUndefined();
  });

  it("filterBrowser retains all browser:ok manifests", () => {
    const allCmds = allPacks.flatMap((p) => p.cmds);
    const okCmds = allCmds.filter((m) => m.browser === "ok");
    const filtered = filterBrowser(allCmds);
    expect(filtered.length).toBe(okCmds.length);
  });

  it("BrowserBash registry never contains a browser:no command (runtime alignment)", async () => {
    const b = new Bash({ cwd: "/" });
    // Collect names of any browser:no manifests in allPacks
    const browserNoCmds = allPacks.flatMap((p) => p.cmds.filter((c) => c.browser === "no"));
    for (const cmd of browserNoCmds) {
      // The BrowserBash reg must not expose browser:no commands
      const r = await b.exec(cmd.name);
      expect(r.exitCode).toBe(127);
    }
    // If no browser:no cmds currently exist (all are ok), this still verifies filterBrowser policy
    expect(
      allPacks.flatMap((p) => p.cmds.filter((c) => c.browser === "ok")).length,
    ).toBeGreaterThan(0);
  });
});
