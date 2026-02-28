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
    alias: {
      "@bashkuna/core": resolve(__dirname, "../core/src/index.ts"),
      "@bashkuna/sandbox-local": resolve(__dirname, "../sandbox-local/src/index.ts"),
      "@bashkuna/sandbox-docker": resolve(__dirname, "../sandbox-docker/src/index.ts"),
    },
  },
});
