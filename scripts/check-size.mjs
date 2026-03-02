#!/usr/bin/env node
/**
 * C6.T2.1 / ST.C6.04: deterministic file-size budget gate.
 * Usage: node scripts/check-size.mjs <file> <max-bytes>
 */
import { statSync } from "node:fs";

const [, , file, maxArg] = process.argv;
if (!file || !maxArg) {
  console.error("usage: node scripts/check-size.mjs <file> <max-bytes>");
  process.exit(2);
}

const max = Number(maxArg);
if (!Number.isFinite(max) || max <= 0) {
  console.error(`invalid max-bytes: ${maxArg}`);
  process.exit(2);
}

let size = 0;
try {
  size = statSync(file).size;
} catch (error) {
  console.error(`missing file: ${file}`);
  console.error(String(error));
  process.exit(1);
}

if (size > max) {
  console.error(`size budget failed: ${file} is ${size}B > ${max}B`);
  process.exit(1);
}

console.log(`size budget ok: ${file} is ${size}B <= ${max}B`);
