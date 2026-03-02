#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { hasCachedBrowser } from "../mise-tasks/playwright-install.mjs";

const root = process.cwd();

function fail(msg, fix) {
  console.error(`SHOWCASE_PREFLIGHT_FAIL ${msg}`);
  if (fix) console.error(`FIX ${fix}`);
  process.exit(1);
}

function assertFile(rel) {
  if (!fs.existsSync(path.join(root, rel))) {
    fail(`missing file: ${rel}`, "run: mise run wasm-assets");
  }
}

function assertCmd(cmd, args = ["--version"]) {
  const out = spawnSync(cmd, args, { stdio: "ignore" });
  if (out.status !== 0) {
    fail(`missing command: ${cmd}`, `install ${cmd} and rerun`);
  }
}

async function assertHealthz(url) {
  const timeoutMs = 5000;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ac.signal });
    if (!res.ok) fail(`health check failed: ${url} -> ${res.status}`, "run: mise run docker:up");
  } catch {
    fail(`health check unreachable: ${url}`, "run: mise run docker:up");
  } finally {
    clearTimeout(t);
  }
}

async function main() {
  assertCmd("node");
  assertCmd("pnpm");
  assertCmd("docker");
  assertCmd("mise", ["--version"]);

  const di = spawnSync("docker", ["info"], { stdio: "ignore" });
  if (di.status !== 0) {
    fail("docker daemon unavailable", "start Docker daemon/desktop and rerun");
  }

  assertFile("packages/studio/public/py-worker.mjs");
  assertFile("packages/studio/public/sql-worker.js");
  assertFile("packages/studio/public/pyodide/pyodide.mjs");
  assertFile("packages/studio/public/sqljs/sql-wasm-browser.js");
  assertFile("packages/studio/public/sqljs/sql-wasm-browser.wasm");

  const browserCacheRoot =
    process.env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(root, ".cache", "ms-playwright");
  if (!hasCachedBrowser(browserCacheRoot, "chromium")) {
    fail(
      `playwright chromium cache missing in ${browserCacheRoot}`,
      'run: PLAYWRIGHT_BROWSERS_PATH="$PWD/.cache/ms-playwright" node ./mise-tasks/playwright-install.mjs chromium',
    );
  }

  const sandboxdUrl = process.env.SANDBOXD_URL ?? "http://127.0.0.1:8787";
  await assertHealthz(`${sandboxdUrl.replace(/\/$/, "")}/healthz`);

  console.log(`SHOWCASE_PREFLIGHT_OK sandboxd=${sandboxdUrl} playwright=${browserCacheRoot}`);
}

void main();
