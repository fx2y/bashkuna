import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";

const ROOT = process.cwd();
const MISE = readFileSync(join(ROOT, "mise.toml"), "utf8");
const PLAYWRIGHT_CONFIG = readFileSync(join(ROOT, "packages/studio/playwright.config.ts"), "utf8");

function section(name) {
  const start = MISE.indexOf(`[tasks."${name}"]`);
  assert.notEqual(start, -1, `missing task section: ${name}`);
  const rest = MISE.slice(start + 1);
  const next = rest.indexOf("\n[tasks.");
  return next === -1 ? rest : rest.slice(0, next);
}

test("setup:showcase task includes hard preflight dependencies", () => {
  const s = section("setup:showcase");
  assert.match(s, /depends\s*=\s*\[[\s\S]*"wasm-assets"/);
  assert.match(s, /depends\s*=\s*\[[\s\S]*"docker:up"/);
  assert.match(s, /depends\s*=\s*\[[\s\S]*"policy:playwright-install"/);
  assert.match(s, /scripts\/preflight-showcase\.mjs/);
  assert.match(s, /\.setup-showcase\.ok/);
});

test("verify:no-mock aggregates no-mock execution gates", () => {
  const s = section("verify:no-mock");
  assert.match(s, /mise run verify:fast/);
  assert.match(s, /mise run setup:showcase/);
  assert.match(s, /mise run test:remote/);
  assert.match(s, /mise run test:docker/);
  assert.match(s, /mise run test:c4/);
  assert.match(s, /mise run test:studio:no-mock/);
  assert.match(s, /\.verify-no-mock\.ok/);
});

test("playwright tasks use explicit, disjoint ports to avoid verify collisions", () => {
  assert.match(PLAYWRIGHT_CONFIG, /PLAYWRIGHT_PORT/);

  const tasks = [
    "test:browser",
    "test:c4",
    "test:c5",
    "test:c6:studio-no-wasm",
    "test:c6:studio-wasm",
    "test:studio:no-mock",
  ];
  const ports = [];
  for (const name of tasks) {
    const s = section(name);
    const m = s.match(/PLAYWRIGHT_PORT="(\d+)"/);
    assert.ok(m, `${name} must set PLAYWRIGHT_PORT`);
    ports.push(m[1]);
  }
  assert.equal(
    new Set(ports).size,
    ports.length,
    `PLAYWRIGHT_PORT values must be unique: ${ports.join(", ")}`,
  );
});
