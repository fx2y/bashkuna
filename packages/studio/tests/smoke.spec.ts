import { expect, test } from "@playwright/test";

test("studio smoke: loads page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("Bashkuna Studio");
});

test("studio explorer: renders at least one manifest article (C2.T4.1)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("article").first()).toBeVisible();
  // Verify it contains a command name and synopsis
  const article = page.locator("article").first();
  await expect(article.locator("h3")).not.toBeEmpty();
  await expect(article.locator("p")).not.toBeEmpty();
});
