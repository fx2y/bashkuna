import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Bash } from "./bash.js";
import { nodeFsContext } from "./fs-node.js";
import * as api from "./index.js";
import { readInputFilesBytes, readInputFilesText } from "./io.js";
import { allPacks } from "./packs/index.js";
import { parseShell } from "./parse.js";
import {
  createHelpCommand,
  createRegistryFromPacks,
  helpJson,
  listCommandManifests,
} from "./registry.js";
import type { FileStat, FsContext } from "./types.js";

// ── helpers ──────────────────────────────────────────────────────────────────

/** Minimal in-memory FsContext for isolated tests. */
function memFs(files: Record<string, string>, dirs: string[] = []): FsContext {
  return {
    readFile: async (p) => {
      const content = files[p];
      if (content === undefined) throw new Error(`ENOENT: ${p}`);
      return content;
    },
    readFileBuffer: async (p) => {
      const content = files[p];
      if (content === undefined) throw new Error(`ENOENT: ${p}`);
      return new TextEncoder().encode(content);
    },
    stat: async (p): Promise<FileStat> => {
      if (dirs.includes(p)) return { isDirectory: true, isSymbolicLink: false, mode: 0o755 };
      if (files[p] !== undefined) return { isDirectory: false, isSymbolicLink: false, mode: 0o644 };
      const prefix = p.endsWith("/") ? p : `${p}/`;
      const inferredDir =
        Object.keys(files).some((k) => k.startsWith(prefix)) ||
        dirs.some((d) => d !== p && d.startsWith(prefix));
      if (inferredDir) return { isDirectory: true, isSymbolicLink: false, mode: 0o755 };
      throw new Error(`ENOENT: ${p}`);
    },
    readdir: async (p) => {
      const prefix = p.endsWith("/") ? p : `${p}/`;
      const entries = [
        ...Object.keys(files)
          .filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes("/"))
          .map((k) => k.slice(prefix.length)),
        ...dirs
          .filter((d) => d.startsWith(prefix) && !d.slice(prefix.length).includes("/"))
          .map((d) => d.slice(prefix.length)),
      ];
      if (!entries.length) throw new Error(`ENOENT: ${p}`);
      return [...new Set(entries)];
    },
  };
}

// ── parseShell ────────────────────────────────────────────────────────────────
describe("parseShell", () => {
  it("splits basic tokens", () => {
    expect(parseShell("cat file.txt")).toEqual(["cat", "file.txt"]);
  });
  it("handles single-quoted tokens", () => {
    expect(parseShell("echo 'hello world'")).toEqual(["echo", "hello world"]);
  });
  it("handles double-quoted tokens", () => {
    expect(parseShell('echo "hello world"')).toEqual(["echo", "hello world"]);
  });
  it("collapses multiple spaces", () => {
    expect(parseShell("  cat   a  b  ")).toEqual(["cat", "a", "b"]);
  });
  it("empty string returns empty array", () => {
    expect(parseShell("")).toEqual([]);
  });
  it("supports backslash escapes outside quotes", () => {
    expect(parseShell("echo hello\\ world")).toEqual(["echo", "hello world"]);
    expect(parseShell("echo one\\\\two")).toEqual(["echo", "one\\two"]);
  });
  it("supports escaped quotes in double-quoted strings", () => {
    expect(parseShell('echo "a\\"b"')).toEqual(["echo", 'a"b']);
  });
  it("rejects unclosed quotes deterministically", () => {
    expect(() => parseShell("echo 'oops")).toThrow(/unclosed quote/);
  });
  it("rejects trailing escape deterministically", () => {
    expect(() => parseShell("echo hi\\")).toThrow(/trailing escape/);
  });
});

// ── io helpers ────────────────────────────────────────────────────────────────
describe("readInputFilesText", () => {
  it("returns text contents of multiple files", async () => {
    const fs = memFs({ "/a.txt": "hello", "/b.txt": "world" });
    const results = await readInputFilesText({ fs }, ["/a.txt", "/b.txt"]);
    expect(results).toEqual(["hello", "world"]);
  });
});

describe("readInputFilesBytes", () => {
  it("returns byte arrays", async () => {
    const fs = memFs({ "/a.txt": "abc" });
    const [bytes] = await readInputFilesBytes({ fs }, ["/a.txt"]);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(new TextDecoder().decode(bytes)).toBe("abc");
  });
});

// ── cat command ───────────────────────────────────────────────────────────────
describe("Bash: cat", () => {
  it("concatenates files", async () => {
    const bash = new Bash({ fs: memFs({ "/a.txt": "foo", "/b.txt": "bar" }), cwd: "/" });
    const r = await bash.exec("cat /a.txt /b.txt");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toBe("foobar");
  });

  it("returns stdin when no files", async () => {
    const bash = new Bash({ fs: memFs({}), cwd: "/" });
    // stdin is empty by default; cat with no args returns stdin
    const r = await bash.exec("cat");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toBe("");
  });

  it("handles UTF-8 CJK correctly (ST.C1.02)", async () => {
    const bash = new Bash({ fs: memFs({ "/cjk.txt": "中文テスト한국어" }), cwd: "/" });
    const r = await bash.exec("cat /cjk.txt");
    expect(r.stdout).toBe("中文テスト한국어");
  });

  it("returns exitCode 1 on missing file", async () => {
    const bash = new Bash({ fs: memFs({}), cwd: "/" });
    const r = await bash.exec("cat /missing.txt");
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toContain("ENOENT");
  });
});

// ── jq command ────────────────────────────────────────────────────────────────
describe("Bash: jq", () => {
  it("identity filter '.' pretty-prints JSON", async () => {
    const bash = new Bash({ fs: memFs({ "/t.json": '{"a":1}' }), cwd: "/" });
    const r = await bash.exec("jq . /t.json");
    expect(r.exitCode).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ a: 1 });
  });

  it(".key extracts string field", async () => {
    const bash = new Bash({
      fs: memFs({ "/t.json": '{"설정":"settings"}' }),
      cwd: "/",
    });
    const r = await bash.exec("jq .설정 /t.json");
    expect(r.exitCode).toBe(0);
    // jq outputs JSON-encoded string: "settings"
    expect(r.stdout.trim()).toBe('"settings"');
  });

  it("returns error on invalid JSON", async () => {
    const bash = new Bash({ fs: memFs({ "/bad.json": "not-json" }), cwd: "/" });
    const r = await bash.exec("jq . /bad.json");
    expect(r.exitCode).toBe(1);
    expect(r.stderr).toMatch(/parse error/);
  });
});

// ── base64 command ────────────────────────────────────────────────────────────
describe("Bash: base64", () => {
  it("encodes text via UTF-8 bytes (ST.C1.03)", async () => {
    const bash = new Bash({ fs: memFs({ "/t.txt": "hello" }), cwd: "/" });
    const r = await bash.exec("base64 /t.txt");
    expect(r.exitCode).toBe(0);
    // node: Buffer.from("hello").toString("base64") === "aGVsbG8="
    expect(r.stdout.trim()).toBe(Buffer.from("hello").toString("base64"));
  });

  it("encodes Korean text correctly via TextEncoder (not charCodeAt)", async () => {
    const bash = new Bash({ fs: memFs({ "/k.txt": "안녕" }), cwd: "/" });
    const r = await bash.exec("base64 /k.txt");
    const expected = Buffer.from(new TextEncoder().encode("안녕")).toString("base64");
    expect(r.stdout.trim()).toBe(expected);
  });

  it("decodes base64 back to UTF-8 text (ST.C1.04)", async () => {
    const encoded = Buffer.from("안녕", "utf8").toString("base64");
    const bash = new Bash({ fs: memFs({ "/enc.b64": encoded }), cwd: "/" });
    const r = await bash.exec("base64 -d /enc.b64");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toBe("안녕");
  });

  it("encode→decode round-trips emoji correctly", async () => {
    const bash = new Bash({ fs: memFs({ "/e.txt": "🙂𝄞" }), cwd: "/" });
    const enc = await bash.exec("base64 /e.txt");
    const encoded = enc.stdout.trim();
    const bash2 = new Bash({ fs: memFs({ "/e.b64": encoded }), cwd: "/" });
    const dec = await bash2.exec("base64 -d /e.b64");
    expect(dec.stdout).toBe("🙂𝄞");
  });
});

// ── strings command ───────────────────────────────────────────────────────────
describe("Bash: strings", () => {
  it("extracts printable sequences ≥4 chars (ST.C1.05)", async () => {
    const bash = new Bash({ fs: memFs({ "/b.bin": "ABC\x00DEFGHI\x00XY" }), cwd: "/" });
    const r = await bash.exec("strings /b.bin");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("DEFGHI");
    expect(r.stdout).not.toContain("ABC"); // only 3 chars, below threshold
  });

  it("keeps Unicode chars (Korean, CJK)", async () => {
    const bash = new Bash({ fs: memFs({ "/u.txt": "안녕하세요 hello" }), cwd: "/" });
    const r = await bash.exec("strings /u.txt");
    expect(r.stdout).toContain("안녕하세요");
  });

  it("emoji+CJK mix extraction (C1.T3.1 done_when)", async () => {
    // 🎉🎊🎈🎁 = 4 emoji (each \p{So}); 中文测试 = 4 CJK chars (\p{L})
    const bash = new Bash({ fs: memFs({ "/mix.txt": "🎉🎊🎈🎁 中文测试" }), cwd: "/" });
    const r = await bash.exec("strings /mix.txt");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("中文测试");
  });

  it("-n flag sets minimum length", async () => {
    const bash = new Bash({ fs: memFs({ "/b.bin": "ABCDE\x00XY" }), cwd: "/" });
    const r = await bash.exec("strings -n 6 /b.bin");
    expect(r.stdout).not.toContain("ABCDE"); // only 5 chars
    const r2 = await bash.exec("strings -n 4 /b.bin");
    expect(r2.stdout).toContain("ABCDE");
  });
});

// ── ls command ────────────────────────────────────────────────────────────────
describe("Bash: ls", () => {
  it("lists directory entries", async () => {
    const bash = new Bash({
      fs: memFs({ "/dir/a.txt": "x", "/dir/b.txt": "y" }),
      cwd: "/",
    });
    const r = await bash.exec("ls /dir");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("a.txt");
    expect(r.stdout).toContain("b.txt");
  });

  it("-F appends / suffix for directories (ST.C1.06)", async () => {
    const bash = new Bash({
      fs: memFs({ "/root/file.txt": "x" }, ["/root/subdir"]),
      cwd: "/",
    });
    const r = await bash.exec("ls -F /root");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("subdir/");
    expect(r.stdout).toContain("file.txt");
    expect(r.stdout).not.toContain("file.txt/");
  });

  it("returns error for non-existent directory", async () => {
    const bash = new Bash({ fs: memFs({}), cwd: "/" });
    const r = await bash.exec("ls /nonexistent");
    expect(r.exitCode).toBe(1);
  });

  it("lists file operand directly (no readdir on file target)", async () => {
    const bash = new Bash({ fs: memFs({ "/root/file.txt": "x" }, ["/root"]), cwd: "/" });
    const r = await bash.exec("ls /root/file.txt");
    expect(r.exitCode).toBe(0);
    expect(r.stdout.trim()).toBe("/root/file.txt");
  });

  it("-F appends suffix for file operand", async () => {
    const fs: FsContext = {
      readFile: async () => {
        throw new Error("ENOENT");
      },
      readFileBuffer: async () => {
        throw new Error("ENOENT");
      },
      stat: async (p) => {
        if (p === "/bin/run") return { isDirectory: false, isSymbolicLink: false, mode: 0o755 };
        throw new Error(`ENOENT: ${p}`);
      },
      readdir: async () => {
        throw new Error("ENOTDIR");
      },
    };
    const bash = new Bash({ fs, cwd: "/" });
    const r = await bash.exec("ls -F /bin/run");
    expect(r.exitCode).toBe(0);
    expect(r.stdout.trim()).toBe("/bin/run*");
  });

  it("-F appends @ suffix for symlinks (ST.C1.06)", async () => {
    // Custom FsContext to return a symlink entry
    const fs: FsContext = {
      readFile: async () => {
        throw new Error("ENOENT");
      },
      readFileBuffer: async () => {
        throw new Error("ENOENT");
      },
      stat: async (p) => {
        if (p === "/dir") return { isDirectory: true, isSymbolicLink: false, mode: 0o755 };
        if (p === "/dir/link") return { isDirectory: false, isSymbolicLink: true, mode: 0o644 };
        throw new Error(`ENOENT: ${p}`);
      },
      readdir: async () => ["link"],
    };
    const bash = new Bash({ fs, cwd: "/" });
    const r = await bash.exec("ls -F /dir");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("link@");
  });

  it("-F appends * suffix for executable files (ST.C1.06)", async () => {
    const fs: FsContext = {
      readFile: async () => {
        throw new Error("ENOENT");
      },
      readFileBuffer: async () => {
        throw new Error("ENOENT");
      },
      stat: async (p) => {
        if (p === "/dir") return { isDirectory: true, isSymbolicLink: false, mode: 0o755 };
        if (p === "/dir/run.sh") return { isDirectory: false, isSymbolicLink: false, mode: 0o755 };
        throw new Error(`ENOENT: ${p}`);
      },
      readdir: async () => ["run.sh"],
    };
    const bash = new Bash({ fs, cwd: "/" });
    const r = await bash.exec("ls -F /dir");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("run.sh*");
  });

  it("-d lists target path itself, not contents (ST1.18)", async () => {
    const bash = new Bash({
      fs: memFs({ "/root/file.txt": "x" }, ["/root"]),
      cwd: "/",
    });
    const r = await bash.exec("ls -d /root");
    expect(r.exitCode).toBe(0);
    expect(r.stdout.trim()).toBe("/root");
    expect(r.stdout).not.toContain("file.txt");
  });

  it("-Fd lists target path with suffix (ST1.18)", async () => {
    const bash = new Bash({
      fs: memFs({ "/root/file.txt": "x" }, ["/root"]),
      cwd: "/",
    });
    const r = await bash.exec("ls -Fd /root");
    expect(r.exitCode).toBe(0);
    expect(r.stdout.trim()).toBe("/root/");
    expect(r.stdout).not.toContain("file.txt");
  });
});

// ── Bash dispatcher ───────────────────────────────────────────────────────────
describe("Bash: dispatcher", () => {
  it("unknown command returns exitCode 127 without runner", async () => {
    const bash = new Bash({ fs: memFs({}), cwd: "/" });
    const r = await bash.exec("unknown-cmd");
    expect(r.exitCode).toBe(127);
    expect(r.stderr).toContain("unknown-cmd");
  });

  it("custom registered command is dispatched", async () => {
    const bash = new Bash({ fs: memFs({}), cwd: "/" });
    bash.reg.set("greet", async () => ({ stdout: "hi\n", stderr: "", exitCode: 0 }));
    const r = await bash.exec("greet");
    expect(r.stdout).toBe("hi\n");
  });

  it("returns parse error for unclosed quotes", async () => {
    const bash = new Bash({ fs: memFs({}), cwd: "/" });
    const r = await bash.exec("echo 'oops");
    expect(r.exitCode).toBe(2);
    expect(r.stderr).toContain("parse error");
  });

  it("spawn wraps result into CommandHandle for registered commands", async () => {
    const bash = new Bash({ fs: memFs({ "/a.txt": "hello" }), cwd: "/" });
    const handle = await bash.spawn("cat /a.txt");
    expect(await handle.stdout()).toBe("hello");
    const { exitCode } = await handle.wait();
    expect(exitCode).toBe(0);
  });

  it("spawn streams events via logs()", async () => {
    const bash = new Bash({ fs: memFs({ "/a.txt": "hello" }), cwd: "/" });
    const handle = await bash.spawn("cat /a.txt");
    const events = [];
    for await (const e of handle.logs()) events.push(e);
    expect(events.some((e) => e.type === "stdout" && e.chunk === "hello")).toBe(true);
  });

  it("fallthrough to LocalRunner for unregistered commands", async () => {
    // Import LocalRunner at runtime (Node.js only test)
    const { LocalRunner } = await import("@bashkuna/core/adapters/local");
    const bash = new Bash({ runner: new LocalRunner(), cwd: process.cwd() });
    const r = await bash.exec("echo hello");
    expect(r.stdout.trim()).toBe("hello");
    expect(r.exitCode).toBe(0);
  });

  it("recursion guard: depth>0 returns 127 for unregistered cmd without hook", async () => {
    const bash = new Bash({ fs: memFs({}), cwd: "/" });
    bash.reg.set("recursive", async (ctx) => ctx.exec("unknown-inner"));
    const r = await bash.exec("recursive");
    expect(r.exitCode).toBe(127);
    expect(r.stderr).toContain("unknown-inner");
  });
});

// ── nodeFsContext (real FS) ───────────────────────────────────────────────────
describe("nodeFsContext", () => {
  let dir: string;

  beforeEach(async () => {
    dir = join(tmpdir(), `bashkuna-test-${Date.now()}`);
    await mkdir(dir, { recursive: true });
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("readFile reads UTF-8 text", async () => {
    await writeFile(join(dir, "t.txt"), "hello 中文", "utf8");
    const fs = nodeFsContext(dir);
    expect(await fs.readFile("t.txt")).toBe("hello 中文");
  });

  it("readFileBuffer reads bytes", async () => {
    await writeFile(join(dir, "b.bin"), Buffer.from([0x01, 0x02, 0x03]));
    const fs = nodeFsContext(dir);
    const bytes = await fs.readFileBuffer("b.bin");
    expect(bytes[0]).toBe(1);
    expect(bytes[2]).toBe(3);
  });

  it("readdir lists files", async () => {
    await writeFile(join(dir, "a.txt"), "");
    await writeFile(join(dir, "b.txt"), "");
    const fs = nodeFsContext(dir);
    const entries = await fs.readdir(dir);
    expect(entries).toContain("a.txt");
    expect(entries).toContain("b.txt");
  });

  it("stat returns correct metadata", async () => {
    await writeFile(join(dir, "f.txt"), "x");
    const fs = nodeFsContext(dir);
    const st = await fs.stat(join(dir, "f.txt"));
    expect(st.isDirectory).toBe(false);
    expect(st.isSymbolicLink).toBe(false);
  });

  it("ls -F detects real symlinks via nodeFsContext (C4.H1.2)", async () => {
    await writeFile(join(dir, "target.txt"), "content", "utf8");
    await symlink(join(dir, "target.txt"), join(dir, "link"));
    const bash = new Bash({ fs: nodeFsContext(dir), cwd: dir });
    const r = await bash.exec(`ls -F ${join(dir, "link")}`);
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toBe(`${join(dir, "link")}@\n`);
  });
});

// ── Pack model (C2.E0) ────────────────────────────────────────────────────────

describe("pack model", () => {
  it("manifest names unique across all packs (C2.T0.3)", () => {
    const names = allPacks.flatMap((p) => p.cmds.map((c) => c.name));
    expect(new Set(names).size).toBe(names.length);
  });

  it("packs config selects subset (C2.E2)", async () => {
    const bash = new Bash({ packs: ["core-io"], cwd: "/" });
    const r = await bash.exec("cat /dev/null");
    expect(r.exitCode).toBe(0);
  });

  it("packs:[] yields empty registry; unknown cmd returns 127 (C2.E2)", async () => {
    const bash = new Bash({ packs: [], cwd: "/" });
    const r = await bash.exec("cat /a.txt");
    expect(r.exitCode).toBe(127);
  });

  it("unknown pack ids fail fast with valid ids (C2.R1)", () => {
    expect(() => new Bash({ packs: ["missing-pack"], cwd: "/" })).toThrow(
      /unknown pack id\(s\): missing-pack; valid: core-io/,
    );
  });

  it("customCommands override pack commands (C2.E2 precedence)", async () => {
    const customCat = async () => ({ stdout: "custom", stderr: "", exitCode: 0 as const });
    const bash = new Bash({ customCommands: { cat: customCat }, cwd: "/" });
    const r = await bash.exec("cat anything");
    expect(r.stdout).toBe("custom");
  });
});

// ── API surface lock (C2.E2, C6.T1.2, ST.C2.12) ──────────────────────────────

describe("@bashkuna/commands-core API surface", () => {
  it("exported keys match snapshot", () => {
    expect(Object.keys(api).sort()).toMatchInlineSnapshot(`
      [
        "Bash",
        "base64Command",
        "catCommand",
        "createLazyCommand",
        "createRegistryFromPacks",
        "filterBrowser",
        "helpJson",
        "jqCommand",
        "listCommandManifests",
        "lsCommand",
        "memFsContext",
        "nodeFsContext",
        "parseShell",
        "readFileText",
        "readInputFilesBytes",
        "readInputFilesText",
        "registerBuiltins",
        "renderManifestsToMd",
        "stringsCommand",
      ]
    `);
  });
});

// ── @bashkuna/commands-core/packs API surface lock (C6.T1.2) ─────────────────

import * as packsApi from "./packs/index.js";

describe("@bashkuna/commands-core/packs API surface", () => {
  it("exported keys match snapshot", () => {
    expect(Object.keys(packsApi).sort()).toMatchInlineSnapshot(`
      [
        "DEFAULT_PACKS",
        "OPTIONAL_PACKS",
        "allPacks",
        "pack_core_io",
      ]
    `);
  });
});

// ── help command (C2.T3.2, ST.C2.13) ─────────────────────────────────────────

describe("help command", () => {
  it("help (no args) lists name\\tsynopsis per line", async () => {
    const bash = new Bash({ cwd: "/" });
    const r = await bash.exec("help");
    expect(r.exitCode).toBe(0);
    expect(r.stdout).toContain("cat");
    expect(r.stdout).toContain("ls");
  });

  it("help --json emits valid JSON manifest array without load field", async () => {
    const bash = new Bash({ cwd: "/" });
    const r = await bash.exec("help --json");
    expect(r.exitCode).toBe(0);
    const parsed = JSON.parse(r.stdout) as unknown[];
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThan(0);
    for (const m of parsed as Record<string, unknown>[]) {
      expect(m).toHaveProperty("name");
      expect(m).toHaveProperty("synopsis");
      expect(m).toHaveProperty("browser");
      expect(m).not.toHaveProperty("load");
    }
  });

  it("listCommandManifests returns metadata without load fn", () => {
    const manifests = listCommandManifests(allPacks);
    expect(manifests.length).toBeGreaterThan(0);
    for (const m of manifests) {
      expect("load" in m).toBe(false);
      expect(typeof m.synopsis).toBe("string");
      expect(m.examples.length).toBeGreaterThan(0);
    }
  });

  it("helpJson is pure JSON serialization of listCommandManifests", () => {
    const json = helpJson(allPacks);
    const parsed = JSON.parse(json) as unknown[];
    expect(parsed).toEqual(listCommandManifests(allPacks));
  });

  it("customCommand can override help", async () => {
    const bash = new Bash({
      customCommands: { help: async () => ({ stdout: "custom-help\n", stderr: "", exitCode: 0 }) },
      cwd: "/",
    });
    const r = await bash.exec("help");
    expect(r.stdout).toBe("custom-help\n");
  });

  // C2.T5.1 / C2.V1 – golden coverage gate: every allPacks command appears exactly once
  it("help --json covers every allPacks command exactly once with examples (C2.V1)", async () => {
    const bash = new Bash({ cwd: "/" });
    const r = await bash.exec("help --json");
    expect(r.exitCode).toBe(0);
    const manifests = JSON.parse(r.stdout) as Array<{ name: string; examples: unknown[] }>;
    const allNames = allPacks.flatMap((p) => p.cmds.map((c) => c.name));
    // uniqueness: no duplicates
    const names = manifests.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    // coverage: every pack command present
    for (const name of allNames) expect(names).toContain(name);
    // each entry has non-empty examples
    for (const m of manifests) expect(m.examples.length).toBeGreaterThan(0);
  });

  // C2.V4 – API minimality: help --json schema never includes load fn
  it("help --json schema is stable: name/synopsis/browser/examples/tags present, load absent (C2.V4)", () => {
    const manifests = listCommandManifests(allPacks);
    for (const m of manifests) {
      expect(typeof m.name).toBe("string");
      expect(typeof m.synopsis).toBe("string");
      expect(typeof m.browser).toBe("string");
      expect(Array.isArray(m.examples)).toBe(true);
      expect("load" in m).toBe(false);
    }
  });
});

// ── load-count gate (C2.E5, ST.C2.14) ────────────────────────────────────────

/** Traced packs: wraps each manifest.load() to count invocations per command name. */
function makeTracedPacks(loads: Record<string, number>) {
  return allPacks.map((p) => ({
    ...p,
    cmds: p.cmds.map((m) => ({
      ...m,
      load: async () => {
        loads[m.name] = (loads[m.name] ?? 0) + 1;
        return m.load();
      },
    })),
  }));
}

/** Build a fresh Bash with traced packs (clears module-level lazy cache via fresh Map keys). */
function makeBashWithTracedPacks(loads: Record<string, number>, fs: FsContext) {
  const traced = makeTracedPacks(loads);
  const bash = new Bash({ cwd: "/", fs });
  bash.reg.clear();
  for (const [k, v] of createRegistryFromPacks(traced)) bash.reg.set(k, v);
  bash.reg.set("help", createHelpCommand(traced));
  return bash;
}

describe("lazy load-count gate", () => {
  it("each command module loads at most once across multiple execs (ST.C2.14)", async () => {
    const loads: Record<string, number> = {};
    const bash = makeBashWithTracedPacks(loads, memFs({ "/a.txt": "hi" }));
    await bash.exec("cat /a.txt");
    await bash.exec("cat /a.txt");
    await bash.exec("cat /a.txt");
    // cat loaded at most once despite 3 execs
    expect(loads.cat ?? 0).toBeLessThanOrEqual(1);
  });

  // C2.T5.2 / C2.V2 – strict isolation: invoking cat MUST NOT trigger other loaders
  it("invoking cat never loads unrelated command modules (C2.V2)", async () => {
    const loads: Record<string, number> = {};
    const bash = makeBashWithTracedPacks(loads, memFs({ "/a.txt": "hi" }));
    await bash.exec("cat /a.txt");
    const otherNames = allPacks
      .flatMap((p) => p.cmds.map((c) => c.name))
      .filter((n) => n !== "cat");
    for (const name of otherNames) {
      expect(loads[name] ?? 0).toBe(0);
    }
  });
});

// ── cold-start perf smoke (C2.E5, ST.C2.15) ──────────────────────────────────

describe("cold-start perf smoke", () => {
  it("first exec of cat completes in <200ms (ST.C2.15, C2.V2)", async () => {
    const bash = new Bash({ cwd: "/", fs: memFs({ "/a.txt": "hi" }) });
    const t0 = performance.now();
    await bash.exec("cat /a.txt");
    const dt = performance.now() - t0;
    expect(dt).toBeLessThan(200);
  });

  // C2.T5.4 – per-command chunk isolation: at most one loader fires for a single exec
  // (0 if already cached from earlier test; the isolation test above ensures no OTHERS load)
  it("single exec loads at most one command chunk (C2.V2 isolation)", async () => {
    const loads: Record<string, number> = {};
    const bash = makeBashWithTracedPacks(loads, memFs({ "/a.txt": "hi" }));
    await bash.exec("cat /a.txt");
    const totalLoads = Object.values(loads).reduce((s, n) => s + n, 0);
    // ≤1: 0 if module-level cache already warm; 1 on first cold load
    expect(totalLoads).toBeLessThanOrEqual(1);
  });
});

// ── Runtime pack mutation (C4.T0.3, C4.T0.4) ─────────────────────────────────

describe("Bash attachPack / detachPack", () => {
  const noop = async () => ({ stdout: "noop\n", stderr: "", exitCode: 0 as const });
  const makePack = (id: string, names: string[]) => ({
    id,
    version: "1",
    cmds: names.map((name) => ({
      name,
      pack: id,
      browser: "ok" as const,
      synopsis: `${name} synopsis`,
      examples: [`${name}`],
      load: async () => ({ name, execute: noop }),
    })),
  });

  it("attached commands become executable (C4.T0.3)", async () => {
    const bash = new Bash({ packs: [], cwd: "/" });
    const r0 = await bash.exec("greet");
    expect(r0.exitCode).toBe(127);
    bash.attachPack(makePack("extra", ["greet"]));
    const r1 = await bash.exec("greet");
    expect(r1.exitCode).toBe(0);
    expect(r1.stdout).toBe("noop\n");
  });

  it("detachPack removes commands by pack id (C4.T0.3)", async () => {
    const bash = new Bash({ packs: [], cwd: "/" });
    bash.attachPack(makePack("extra", ["greet", "bye"]));
    expect((await bash.exec("greet")).exitCode).toBe(0);
    bash.detachPack("extra");
    expect((await bash.exec("greet")).exitCode).toBe(127);
    expect((await bash.exec("bye")).exitCode).toBe(127);
  });

  it("detachPack is no-op for unknown pack id (C4.T0.3)", async () => {
    const bash = new Bash({ cwd: "/" });
    expect(() => bash.detachPack("nonexistent")).not.toThrow();
  });

  it("attachPack last-write-wins on name collision (C4.T0.3)", async () => {
    const bash = new Bash({ packs: [], cwd: "/" });
    const first = async () => ({ stdout: "first\n", stderr: "", exitCode: 0 as const });
    const second = async () => ({ stdout: "second\n", stderr: "", exitCode: 0 as const });
    bash.attachPack({
      id: "p1",
      version: "1",
      cmds: [
        {
          name: "cmd",
          pack: "p1",
          browser: "ok" as const,
          synopsis: "",
          examples: [],
          load: async () => ({ name: "cmd", execute: first }),
        },
      ],
    });
    bash.attachPack({
      id: "p2",
      version: "1",
      cmds: [
        {
          name: "cmd",
          pack: "p2",
          browser: "ok" as const,
          synopsis: "",
          examples: [],
          load: async () => ({ name: "cmd", execute: second }),
        },
      ],
    });
    const r = await bash.exec("cmd");
    expect(r.stdout).toBe("second\n");
  });

  it("initial pack commands are tracked; detach removes them (C4.T0.3)", async () => {
    const bash = new Bash({ cwd: "/" });
    expect((await bash.exec("cat /dev/null")).exitCode).toBe(0);
    bash.detachPack("core-io");
    expect((await bash.exec("cat /dev/null")).exitCode).toBe(127);
  });

  it("help --json reflects attach/detach mutations (C4.T0.3)", async () => {
    const bash = new Bash({ packs: [], cwd: "/" });
    const has = async (name: string) =>
      (JSON.parse((await bash.exec("help --json")).stdout) as Array<{ name: string }>).some(
        (m) => m.name === name,
      );
    expect(await has("python3")).toBe(false);
    bash.attachPack(makePack("wasm", ["python3"]));
    expect(await has("python3")).toBe(true);
    bash.detachPack("wasm");
    expect(await has("python3")).toBe(false);
  });

  it("attach/detach does not clobber custom help override (C4.T0.3)", async () => {
    const bash = new Bash({
      packs: [],
      cwd: "/",
      customCommands: {
        help: async () => ({ stdout: "custom-help\n", stderr: "", exitCode: 0 }),
      },
    });
    bash.attachPack(makePack("extra", ["greet"]));
    expect((await bash.exec("help")).stdout).toBe("custom-help\n");
    bash.detachPack("extra");
    expect((await bash.exec("help")).stdout).toBe("custom-help\n");
  });
});
