import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    pool: "threads",
    include: ["src/**/*.test.ts"],
    passWithNoTests: true,
  },
  resolve: {
    alias: [
      {
        find: "@bashkuna/core/adapters/local",
        replacement: resolve(__dirname, "../core/src/adapters/local.ts"),
      },
      { find: "@bashkuna/core", replacement: resolve(__dirname, "../core/src/index.ts") },
    ],
  },
});
