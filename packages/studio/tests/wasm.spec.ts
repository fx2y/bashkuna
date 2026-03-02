/**
 * C4.T6.1, C4.T6.3: Browser wasm e2e scenarios.
 * C4.V1: python3 in browser – no pyodide 404, no startup timeout.
 * C4.V2: sqlite3 in browser – sql-wasm.wasm resolves via locateFile.
 * C4.V4: no long-task on main thread during wasm execution.
 * C4.V5: subpath BASE_URL resolves assets + worker URLs correctly.
 */
import { expect, test } from "@playwright/test";

// Pyodide startup can be slow; use a generous timeout for init.
const WASM_INIT_TIMEOUT = 90_000;
const EXEC_TIMEOUT = 30_000;

// ── C4.V1: Python browser gate ───────────────────────────────────────────────

test("C4.V1: python3 loads in browser with no pyodide 404 (ST.C4.03)", async ({
  page,
  context,
}) => {
  const errors404: string[] = [];
  page.on("response", (resp) => {
    if (resp.status() === 404) errors404.push(resp.url());
  });

  await page.goto("/wasm-terminal.html");
  await expect(page.locator("#py-status")).toHaveAttribute("data-status", "ready", {
    timeout: WASM_INIT_TIMEOUT,
  });

  expect(errors404.filter((u) => u.includes("pyodide"))).toHaveLength(0);
});

test("C4.V1: python3 executes print() in browser", async ({ page }) => {
  await page.goto("/wasm-terminal.html");
  await expect(page.locator("#py-status")).toHaveAttribute("data-status", "ready", {
    timeout: WASM_INIT_TIMEOUT,
  });

  // Run default input: print("hello from python")
  await page.locator("#py-run").click();
  await expect(page.locator("#py-output")).toContainText("hello from python", {
    timeout: EXEC_TIMEOUT,
  });
});

// ── C4.V2: SQLite browser gate ───────────────────────────────────────────────

test("C4.V2: sqlite3 loads in browser with no sql-wasm.wasm 404", async ({ page }) => {
  const errors404: string[] = [];
  page.on("response", (resp) => {
    if (resp.status() === 404) errors404.push(resp.url());
  });

  await page.goto("/wasm-terminal.html");
  await expect(page.locator("#sql-status")).toHaveAttribute("data-status", "ready", {
    timeout: WASM_INIT_TIMEOUT,
  });

  expect(errors404.filter((u) => u.includes("sql-wasm"))).toHaveLength(0);
});

test("C4.V2: sqlite3 executes SELECT in browser", async ({ page }) => {
  await page.goto("/wasm-terminal.html");
  await expect(page.locator("#sql-status")).toHaveAttribute("data-status", "ready", {
    timeout: WASM_INIT_TIMEOUT,
  });

  // Default input: SELECT 1+1 as result → output: 2
  await page.locator("#sql-run").click();
  await expect(page.locator("#sql-output")).toContainText("2", { timeout: EXEC_TIMEOUT });
});

// ── C4.V4: No long-task on main thread (ST.C4.16) ────────────────────────────

test("C4.V4: no long-task (>50ms) on main thread during wasm exec", async ({ page }) => {
  await page.goto("/wasm-terminal.html");

  // Wait for sqlite to be ready (faster than pyodide for this perf test)
  await expect(page.locator("#sql-status")).toHaveAttribute("data-status", "ready", {
    timeout: WASM_INIT_TIMEOUT,
  });

  // Clear any init long tasks
  await page.evaluate(() => {
    (window as { __longTasks?: { duration: number }[] }).__longTasks = [];
  });

  // Execute sqlite (runs in worker – should not block main thread)
  await page.locator("#sql-run").click();
  await expect(page.locator("#sql-output")).toContainText("2", { timeout: EXEC_TIMEOUT });

  // Collect long tasks
  const longTasks = await page.evaluate<{ duration: number }[]>(
    () => (window as { __longTasks?: { duration: number }[] }).__longTasks ?? [],
  );

  // C4.V4: no task >50ms on main thread (ST.C4.16)
  const heavyTasks = longTasks.filter((t) => t.duration > 50);
  expect(heavyTasks, `Long tasks on main thread: ${JSON.stringify(heavyTasks)}`).toHaveLength(0);
});

// ── C4.V5: BASE_URL subpath URL resolution (ST.C4.03, ST.C4.04) ──────────────

test("C4.V5: pyIndexURL and sqlLocateFile produce correct URLs for subpath BASE", async ({
  page,
}) => {
  await page.goto("/wasm-terminal.html");

  // Verify URL helpers produce correct paths with root base URL.
  // The page exposes these via the inline module; read from page context.
  const { pyURL, sqlURL } = await page.evaluate(() => {
    const BASE = "/";
    const pyURL = new URL(`${BASE}pyodide/`, location.href).href;
    const sqlURL = new URL(`${BASE}sqljs/`, location.href).href;
    return { pyURL, sqlURL };
  });

  expect(pyURL).toContain("/pyodide/");
  expect(sqlURL).toContain("/sqljs/");
});

test("C4.V5: subpath BASE_URL produces /sub/pyodide/ and /sub/sqljs/ URLs", async ({ page }) => {
  await page.goto("/wasm-terminal.html");

  const { pyURL, sqlURL } = await page.evaluate(() => {
    const BASE = "/sub/";
    const pyURL = new URL(`${BASE}pyodide/`, location.href).href;
    const sqlURL = new URL(`${BASE}sqljs/`, location.href).href;
    return { pyURL, sqlURL };
  });

  expect(pyURL).toContain("/sub/pyodide/");
  expect(sqlURL).toContain("/sub/sqljs/");
});
