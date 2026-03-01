import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    pool: "threads",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: [
      // Subpath aliases MUST precede base package alias (prefix-match order).
      {
        find: "@bashkuna/commands-core/browser",
        replacement: resolve(__dirname, "src/browser.ts"),
      },
      {
        find: "@bashkuna/core/adapters/local",
        replacement: resolve(__dirname, "../core/src/adapters/local.ts"),
      },
      {
        find: "@bashkuna/core/adapters/vercel-sandbox",
        replacement: resolve(__dirname, "../core/src/adapters/vercel-sandbox.ts"),
      },
      { find: "@bashkuna/core", replacement: resolve(__dirname, "../core/src/index.ts") },
    ],
  },
});
