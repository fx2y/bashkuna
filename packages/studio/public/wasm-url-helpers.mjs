/**
 * C4.T5.4: Browser URL helpers for wasm asset resolution (non-Vite version).
 * Mirrors commands-wasm/src/browser.ts but accepts explicit baseURL param
 * instead of relying on import.meta.env.BASE_URL.
 * Used by e2e-server wasm terminal page.
 */

/** Compute pyodide indexURL from a given base URL prefix. */
export function pyIndexURLFor(baseURL) {
  return new URL(`${baseURL}pyodide/`, location.href).href;
}

/** Compute sql.js locateFile base from a given base URL prefix. */
export function sqlLocateFileFor(baseURL) {
  return new URL(`${baseURL}sqljs/`, location.href).href;
}
