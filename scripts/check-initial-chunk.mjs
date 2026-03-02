#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";

/**
 * C6.T2.2 / C6.T2.3 / ST.C6.05:
 * - enforce gzip budget for initial JS loaded from dist/index.html
 * - optionally assert manual wasm chunk exists and is not initial
 *
 * Usage:
 *   node scripts/check-initial-chunk.mjs <dist-dir> <max-gzip-bytes> [manual-chunk-prefix]
 */

const [, , distDir, maxArg, manualChunkPrefix] = process.argv;
if (!distDir || !maxArg) {
  console.error(
    "usage: node scripts/check-initial-chunk.mjs <dist-dir> <max-gzip-bytes> [manual-chunk-prefix]",
  );
  process.exit(2);
}

const max = Number(maxArg);
if (!Number.isFinite(max) || max <= 0) {
  console.error(`invalid max-gzip-bytes: ${maxArg}`);
  process.exit(2);
}

const indexHtmlPath = join(distDir, "index.html");
if (!existsSync(indexHtmlPath)) {
  console.error(`missing index.html at ${indexHtmlPath}`);
  process.exit(1);
}

const html = readFileSync(indexHtmlPath, "utf8");
const initialAssetRel = new Set();

const scriptRe = /<script[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>/g;
for (const match of html.matchAll(scriptRe)) {
  const src = match[1];
  if (!src) continue;
  if (!src.startsWith("/assets/") && !src.startsWith("assets/")) continue;
  initialAssetRel.add(src.replace(/^\//, ""));
}

const preloadRe = /<link[^>]*rel=["']modulepreload["'][^>]*href=["']([^"']+)["'][^>]*>/g;
for (const match of html.matchAll(preloadRe)) {
  const href = match[1];
  if (!href) continue;
  if (!href.startsWith("/assets/") && !href.startsWith("assets/")) continue;
  initialAssetRel.add(href.replace(/^\//, ""));
}

if (initialAssetRel.size === 0) {
  console.error("no initial module assets found in dist/index.html");
  process.exit(1);
}

let totalGzip = 0;
for (const rel of initialAssetRel) {
  const file = join(distDir, rel);
  if (!existsSync(file)) {
    console.error(`missing initial asset referenced by index.html: ${rel}`);
    process.exit(1);
  }
  const src = readFileSync(file);
  totalGzip += gzipSync(src).byteLength;
}

if (totalGzip > max) {
  console.error(
    `initial chunk gzip budget failed: ${totalGzip}B > ${max}B (${[...initialAssetRel].join(", ")})`,
  );
  process.exit(1);
}

if (manualChunkPrefix) {
  const assetsDir = join(distDir, "assets");
  const files = readdirSync(assetsDir);
  const wanted = `${manualChunkPrefix}-`;
  const manualChunk = files.find((f) => f.startsWith(wanted) && f.endsWith(".js"));
  if (!manualChunk) {
    console.error(`manual chunk not found: expected assets/${manualChunkPrefix}-*.js`);
    process.exit(1);
  }
  const initialNames = [...initialAssetRel].map((rel) => basename(rel));
  if (initialNames.includes(manualChunk)) {
    console.error(`manual chunk ${manualChunk} was eagerly loaded in index.html initial graph`);
    process.exit(1);
  }
  console.log(`manual chunk split ok: ${manualChunk} exists and is deferred`);
}

console.log(
  `initial gzip budget ok: ${totalGzip}B <= ${max}B (${[...initialAssetRel].join(", ")})`,
);
