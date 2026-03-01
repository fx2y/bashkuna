#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

const DEFAULT_CACHE_ROOT = ".cache/ms-playwright";
const CACHE_ROOT_PATTERNS = {
  chromium: [/^chromium-/, /^chromium_headless_shell-/],
  firefox: [/^firefox-/],
  webkit: [/^webkit-/],
};
const EXECUTABLE_NAMES = {
  chromium: new Set(["chrome", "chrome-headless-shell", "headless_shell"]),
  firefox: new Set(["firefox"]),
  webkit: new Set(["Playwright", "pw_run.sh"]),
};

function matchesAny(value, patterns) {
  return patterns.some((pattern) => pattern.test(value));
}

function hasCachedExecutable(root, names, depth) {
  if (depth < 0 || !fs.existsSync(root)) {
    return false;
  }
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (names.has(entry.name)) {
      return true;
    }
    if (entry.isDirectory() && hasCachedExecutable(path.join(root, entry.name), names, depth - 1)) {
      return true;
    }
  }
  return false;
}

export function hasCachedBrowser(cacheRoot, browser) {
  const patterns = CACHE_ROOT_PATTERNS[browser];
  const names = EXECUTABLE_NAMES[browser];
  if (!patterns || !names || !fs.existsSync(cacheRoot)) {
    return false;
  }
  for (const entry of fs.readdirSync(cacheRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !matchesAny(entry.name, patterns)) {
      continue;
    }
    if (hasCachedExecutable(path.join(cacheRoot, entry.name), names, 4)) {
      return true;
    }
  }
  return false;
}

export function selectInstallMode({
  browser,
  cacheRoot = process.env.PLAYWRIGHT_BROWSERS_PATH ?? DEFAULT_CACHE_ROOT,
  platform = process.platform,
  isRoot = typeof process.getuid === "function" ? process.getuid() === 0 : false,
} = {}) {
  if (!browser) {
    throw new Error("browser is required");
  }
  if (hasCachedBrowser(cacheRoot, browser)) {
    return { mode: "skip", cacheRoot, browser, reason: "cache-hit" };
  }
  if (platform === "linux" && isRoot) {
    return { mode: "with-deps", cacheRoot, browser, reason: "root-linux" };
  }
  return { mode: "plain", cacheRoot, browser, reason: "non-root-or-non-linux" };
}

export function installArgs(mode, browser) {
  if (mode === "with-deps") {
    return ["exec", "playwright", "install", "--with-deps", browser];
  }
  if (mode === "plain") {
    return ["exec", "playwright", "install", browser];
  }
  throw new Error(`unsupported install mode: ${mode}`);
}

export function main(argv = process.argv.slice(2)) {
  const browser = argv[0] ?? "chromium";
  const plan = selectInstallMode({ browser });

  if (plan.mode === "skip") {
    console.log(`PLAYWRIGHT_INSTALL_SKIP ${browser} cache-ready`);
    return 0;
  }

  console.log(`PLAYWRIGHT_INSTALL_MODE ${plan.mode} ${browser}`);
  const child = spawnSync("pnpm", installArgs(plan.mode, browser), {
    stdio: "inherit",
    env: {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH: plan.cacheRoot,
    },
  });
  if (child.error) {
    throw child.error;
  }
  return child.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exit(main());
}
