import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    pool: "threads",
    include: ["src/**/*.test.ts"],
    testTimeout: 15_000,
  },
  resolve: {
    alias: [
      // Subpath aliases MUST come before the base package alias to avoid prefix-match.
      {
        find: "@bashkuna/core/adapters/local",
        replacement: resolve(__dirname, "../core/src/adapters/local.ts"),
      },
      {
        find: "@bashkuna/core/adapters/vercel-sandbox",
        replacement: resolve(__dirname, "../core/src/adapters/vercel-sandbox.ts"),
      },
      {
        find: "@bashkuna/core/adapters/browser",
        replacement: resolve(__dirname, "../core/src/adapters/browser.ts"),
      },
      { find: "@bashkuna/core", replacement: resolve(__dirname, "../core/src/index.ts") },
      {
        find: "@bashkuna/sandbox-local",
        replacement: resolve(__dirname, "../sandbox-local/src/index.ts"),
      },
      {
        find: "@bashkuna/sandbox-docker",
        replacement: resolve(__dirname, "../sandbox-docker/src/index.ts"),
      },
      {
        find: "@bashkuna/sandbox-remote",
        replacement: resolve(__dirname, "../sandbox-remote/src/index.ts"),
      },
    ],
  },
});
