import { expect, test } from "@playwright/test";

async function setEditorValue(page: import("@playwright/test").Page, value: string): Promise<void> {
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const hooks = window as typeof window & { __studioSetEditorText?: (value: string) => void };
        return typeof hooks.__studioSetEditorText === "function";
      }),
    )
    .toBe(true);
  await page.evaluate((next) => {
    const hooks = window as typeof window & { __studioSetEditorText?: (value: string) => void };
    hooks.__studioSetEditorText?.(next);
  }, value);
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const hooks = window as typeof window & { __studioGetEditorText?: () => string };
        return hooks.__studioGetEditorText?.() ?? "";
      }),
    )
    .toBe(value);
}

async function runPaletteCommand(
  page: import("@playwright/test").Page,
  cmd: "Run" | "Save" | "Snapshot" | "OpenFolder" | "SwitchProvider",
): Promise<void> {
  await page.locator("[data-testid=app]").click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Control+KeyK");
  await expect(page.locator("[data-testid=palette-overlay]")).toBeVisible({ timeout: 5_000 });
  await page.locator(`[data-testid=palette-item-${cmd}]`).click();
}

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

// C5.T5.1 / C5.V1: mocked picker + edit/save + reload + handle restore.
test("C5.V1: directory picker persistence roundtrip with mocked handle", async ({ page }) => {
  await page.addInitScript(() => {
    const CALLS_KEY = "__c5_picker_calls";
    Object.defineProperty(globalThis, "showDirectoryPicker", {
      configurable: true,
      value: async () => {
        const calls = Number(localStorage.getItem(CALLS_KEY) ?? "0") + 1;
        localStorage.setItem(CALLS_KEY, String(calls));
        const root = await navigator.storage.getDirectory();
        if (calls === 1) {
          const fh = await root.getFileHandle("main.py", { create: true });
          const w = await fh.createWritable();
          await w.write('print("seed")\n');
          await w.close();
        }
        return root;
      },
    });
  });

  await page.goto("/");
  await expect(page.locator("[data-testid=editor]")).toBeVisible({ timeout: 15_000 });
  await page.locator("[data-testid=tree]").getByText("Open Folder").click();
  await expect(page.locator("[data-testid=tree-list]")).toContainText("main.py");

  await page.locator("[data-testid=tree-list]").getByText("main.py").click();
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const hooks = window as typeof window & { __studioGetSelectedPath?: () => string | null };
        return hooks.__studioGetSelectedPath?.() ?? null;
      }),
    )
    .toBe("main.py");
  await setEditorValue(page, 'print("persisted")');
  await runPaletteCommand(page, "Save");
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const root = await navigator.storage.getDirectory();
        const fh = await root.getFileHandle("main.py");
        return (await fh.getFile()).text();
      }),
    )
    .toContain('print("persisted")');

  await page.reload();
  await expect(page.locator("[data-testid=editor]")).toBeVisible({ timeout: 15_000 });
  await page.locator("[data-testid=tree]").getByText("Open Folder").click();
  await expect(page.locator("[data-testid=tree-list]")).toContainText("main.py");

  const calls = await page.evaluate(() => Number(localStorage.getItem("__c5_picker_calls") ?? "0"));
  expect(calls).toBe(1);
});

// C5.T5.3 / C5.V3 resize: confirm ResizeObserver fit loop keeps xterm attached after resize.
test("C5.V3: xterm remains attached after viewport resize (fit loop)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=terminal] .xterm")).toBeAttached({ timeout: 10_000 });
  // Resize viewport – triggers ResizeObserver → fit.fit()
  await page.setViewportSize({ width: 1400, height: 900 });
  // xterm container and rows must survive the resize without disposal or clipping
  await expect(page.locator("[data-testid=terminal] .xterm")).toBeAttached();
  await expect(page.locator("[data-testid=terminal] .xterm-rows")).toBeAttached();
});

// C5.T5.4 / C5.V4 lazy-load: commands-wasm JS chunks must NOT be fetched at
// page load; they MUST appear in the network after the python toggle is clicked.
test("C5.V4: wasm chunks lazy-loaded only after toggle enable", async ({ page }) => {
  const loadedAssets = new Set<string>();
  page.on("request", (req) => {
    if (req.resourceType() === "script" && req.url().includes("/assets/")) {
      loadedAssets.add(req.url());
    }
  });

  await page.goto("/");
  // Wait for full initial render (editor lazy chunk may load)
  await expect(page.locator("[data-testid=editor]")).toBeVisible({ timeout: 15_000 });
  const baselineAssets = new Set(loadedAssets);

  // Toggle python on → triggers import("@bashkuna/commands-wasm") → new chunks
  const pythonToggle = page.locator("[data-testid=wasm-toggle-python]");
  await expect(pythonToggle).not.toBeChecked();
  await pythonToggle.click();
  // Wait for toggle to be checked (loading completes)
  await expect(pythonToggle).toBeChecked({ timeout: 10_000 });

  const newAssets = [...loadedAssets].filter((u) => !baselineAssets.has(u));
  expect(
    newAssets.length,
    `No new JS chunks fetched after wasm toggle. Baseline: ${baselineAssets.size}, after: ${loadedAssets.size}`,
  ).toBeGreaterThan(0);
});

test("C5.T4.3: run and snapshot commands are wired to sandbox lifecycle", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=editor]")).toBeVisible({ timeout: 15_000 });

  await setEditorValue(page, "help");
  await runPaletteCommand(page, "Run");
  await expect(page.locator("[data-testid=terminal]")).toContainText("[exit 0]", {
    timeout: 15_000,
  });

  await setEditorValue(page, "definitely-not-a-command");
  await runPaletteCommand(page, "Run");
  await expect(page.locator("[data-testid=terminal]")).toContainText("[exit 127]", {
    timeout: 15_000,
  });

  await runPaletteCommand(page, "Snapshot");
  await expect(page.locator("[data-testid=terminal]")).toContainText("[snapshot local-", {
    timeout: 15_000,
  });
});

test("C5.T4.2: provider switch applies capability gate and preserves local runtime path", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator("[data-testid=editor]")).toBeVisible({ timeout: 15_000 });

  await setEditorValue(page, "help");
  await runPaletteCommand(page, "Run");
  await expect(page.locator("[data-testid=terminal]")).toContainText("[exit 0]", {
    timeout: 15_000,
  });

  await page.locator("[data-testid=provider-select]").selectOption("docker");
  await runPaletteCommand(page, "Run");
  await expect(page.locator("[data-testid=terminal]")).toContainText("run disabled", {
    timeout: 15_000,
  });

  await page.locator("[data-testid=provider-select]").selectOption("local");
  await runPaletteCommand(page, "Run");
  await expect(page.locator("[data-testid=terminal]")).toContainText("[exit 0]", {
    timeout: 15_000,
  });
});
