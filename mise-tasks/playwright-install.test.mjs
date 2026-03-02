import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { hasCachedBrowser, installArgs, selectInstallMode } from "./playwright-install.mjs";

function withTempCache(run) {
  const cacheRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pw-cache-"));
  try {
    return run(cacheRoot);
  } finally {
    fs.rmSync(cacheRoot, { recursive: true, force: true });
  }
}

test("selectInstallMode: skips install when chromium cache is already populated", () => {
  withTempCache((cacheRoot) => {
    const exeDir = path.join(cacheRoot, "chromium-1148", "chrome-linux");
    fs.mkdirSync(exeDir, { recursive: true });
    fs.writeFileSync(path.join(exeDir, "chrome"), "");

    assert.equal(hasCachedBrowser(cacheRoot, "chromium"), true);
    assert.deepEqual(
      selectInstallMode({ browser: "chromium", cacheRoot, platform: "linux", isRoot: false }),
      {
        mode: "skip",
        cacheRoot,
        browser: "chromium",
        reason: "cache-hit",
      },
    );
  });
});

test("selectInstallMode: uses with-deps only for root on linux", () => {
  withTempCache((cacheRoot) => {
    assert.deepEqual(
      selectInstallMode({ browser: "chromium", cacheRoot, platform: "linux", isRoot: true }),
      {
        mode: "with-deps",
        cacheRoot,
        browser: "chromium",
        reason: "root-linux",
      },
    );
  });
  assert.deepEqual(installArgs("with-deps", "chromium"), [
    "exec",
    "playwright",
    "install",
    "--with-deps",
    "chromium",
  ]);
});

test("selectInstallMode: non-root path is plain install and never sudo-fallback noise", () => {
  withTempCache((cacheRoot) => {
    assert.deepEqual(
      selectInstallMode({ browser: "chromium", cacheRoot, platform: "linux", isRoot: false }),
      {
        mode: "plain",
        cacheRoot,
        browser: "chromium",
        reason: "non-root-or-non-linux",
      },
    );
  });
  assert.deepEqual(installArgs("plain", "chromium"), ["exec", "playwright", "install", "chromium"]);
});

test("mise.toml test:browser delegates to helper and bans inline with-deps fallback", () => {
  const mise = fs.readFileSync(path.resolve("mise.toml"), "utf8");

  assert.match(
    mise,
    /PLAYWRIGHT_BROWSERS_PATH="\$PWD\/\.cache\/ms-playwright" node \.\/mise-tasks\/playwright-install\.mjs chromium/,
  );
  assert.match(
    mise,
    /PLAYWRIGHT_BROWSERS_PATH="\$PWD\/\.cache\/ms-playwright" NO_COLOR= pnpm -C packages\/studio test:e2e/,
  );
  assert.doesNotMatch(mise, /playwright install --with-deps chromium \|\|/);
});
