import { expect, test } from "@playwright/test";

test("studio smoke: loads page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("Bashkuna Studio");
});
