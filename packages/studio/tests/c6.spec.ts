import { expect, test } from "@playwright/test";

const WASM_REQ = /\/assets\/wasm-pack-.*\.js(?:\?|$)/;

// C6.V2 / C6.T3.3: cold-load must avoid wasm chunk network activity.
test("C6.V2: studio cold-load does not fetch wasm chunk before explicit enable", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (req) => requests.push(req.url()));

  await page.goto("/");
  await expect(page.locator("[data-testid=editor]")).toBeVisible({ timeout: 15_000 });

  const eagerWasm = requests.filter((url) => WASM_REQ.test(url));
  expect(
    eagerWasm,
    `Unexpected eager wasm chunk requests: ${JSON.stringify(eagerWasm)}`,
  ).toHaveLength(0);
});

// C6.V2 / C6.T3.3: explicit wasm enable is the trigger for wasm-pack fetch.
test("C6.V2: enabling wasm triggers deferred wasm chunk fetch", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=editor]")).toBeVisible({ timeout: 15_000 });

  const wasmReq = page.waitForRequest((req) => WASM_REQ.test(req.url()));

  const pythonToggle = page.locator("[data-testid=wasm-toggle-python]");
  await expect(pythonToggle).not.toBeChecked();
  await pythonToggle.click();

  await expect(pythonToggle).toBeChecked({ timeout: 10_000 });
  await expect(wasmReq).resolves.toBeTruthy();
});
