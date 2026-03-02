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

// C5.T2.1/T2.2: xterm terminal pane visible (data-testid=terminal wraps xterm canvas)
test("studio IDE: terminal pane visible (C5.T2.1)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=terminal]")).toBeVisible();
});

// C5.T2.3: inspector pane visible
test("studio IDE: inspector pane visible (C5.T2.3)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=inspector]")).toBeVisible();
});

// C5.T1.3 / C5.V2: Monaco asset + worker e2e checks – local mode (no CDN, no 404)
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

// C5.T2.3: xterm canvas is rendered (confirms xterm actually mounted) - C5.V3
test("C5.V3: xterm initializes inside terminal pane (fit + addon load)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=terminal]")).toBeVisible();
  // xterm creates .xterm class container when open() + loadAddon(fit) succeed
  await expect(page.locator("[data-testid=terminal] .xterm")).toBeAttached({ timeout: 10_000 });
  // xterm accessibility textarea present (proves initialization, hidden by CSS by design)
  await expect(page.locator("[data-testid=terminal] .xterm-helper-textarea")).toBeAttached();
});

// C5.T4.2: provider selector present and persists
test("C5.T4.2: provider selector renders with default local", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=provider-selector]")).toBeVisible();
  await expect(page.locator("[data-testid=provider-select]")).toHaveValue("local");
});

// C5.T4.3: command palette opens on Ctrl+K
test("C5.T4.3: command palette opens on Ctrl+K", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+k");
  await expect(page.locator("[data-testid=palette-overlay]")).toBeVisible({ timeout: 5_000 });
  await expect(page.locator("[data-testid=palette-input]")).toBeVisible();
  // Escape closes it
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-testid=palette-overlay]")).not.toBeVisible();
});

// C5.T4.4: wasm toggle renders (lazy load gated behind toggle)
test("C5.V4: wasm toggle renders python + sqlite checkboxes", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=wasm-toggle]")).toBeVisible();
  await expect(page.locator("[data-testid=wasm-toggle-python]")).toBeVisible();
  await expect(page.locator("[data-testid=wasm-toggle-sqlite]")).toBeVisible();
  // Initial state: both unchecked
  await expect(page.locator("[data-testid=wasm-toggle-python]")).not.toBeChecked();
  await expect(page.locator("[data-testid=wasm-toggle-sqlite]")).not.toBeChecked();
});
