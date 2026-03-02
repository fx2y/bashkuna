import { expect, test } from "@playwright/test";

// C5.T0.3: IDE shell smoke – Vite preview serves the React app
test("studio smoke: IDE shell loads", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=app]")).toBeVisible();
});

test("studio IDE: tree pane visible (C5.T0.2, ST.C5.13)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=tree]")).toBeVisible();
});

test("studio IDE: terminal pane visible (C5.T0.2)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=terminal]")).toBeVisible();
});

test("studio IDE: inspector pane visible (C5.T0.2)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=inspector]")).toBeVisible();
});

// C5.T1.3: Monaco asset + worker e2e checks – local mode (no CDN, no 404)
test("C5.V2: monaco editor pane loads with no asset 404", async ({ page }) => {
  const errors404: string[] = [];
  page.on("response", (resp) => {
    if (resp.status() === 404) errors404.push(resp.url());
  });

  await page.goto("/");
  // Wait for Monaco editor to appear (lazy-loaded EditorPane)
  await expect(page.locator("[data-testid=editor]")).toBeVisible({ timeout: 15_000 });

  const monacoErrors = errors404.filter((u) => u.includes("monaco"));
  expect(monacoErrors, `Monaco 404s: ${JSON.stringify(monacoErrors)}`).toHaveLength(0);
});
