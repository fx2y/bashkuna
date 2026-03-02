import { defineConfig, devices } from "@playwright/test";

const host = process.env.PLAYWRIGHT_HOST ?? "127.0.0.1";
const parsedPort = Number.parseInt(process.env.PLAYWRIGHT_PORT ?? "3000", 10);
if (!Number.isInteger(parsedPort) || parsedPort <= 0 || parsedPort > 65_535) {
  throw new Error(`invalid PLAYWRIGHT_PORT: ${process.env.PLAYWRIGHT_PORT ?? "<unset>"}`);
}
const baseURL = `http://${host}:${parsedPort}`;

export default defineConfig({
  testDir: "./tests",
  webServer: {
    command: `pnpm exec vite preview --host ${host} --port ${parsedPort}`,
    url: baseURL,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
  use: { baseURL },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
