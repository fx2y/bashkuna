type RuntimeImportMeta = ImportMeta & { env?: { BASE_URL?: string } };

const browserBaseURL = (): string => (import.meta as RuntimeImportMeta).env?.BASE_URL ?? "/";
const hasLocation = (): boolean => typeof location !== "undefined";

/**
 * Default pyodide indexURL:
 * - Browser: derive from BASE_URL + /pyodide/ (subpath-safe).
 * - Node: package-local node_modules path.
 */
export const defaultPyIndexURL = (): string =>
  hasLocation()
    ? new URL(`${browserBaseURL()}pyodide/`, location.href).href
    : new URL("../../node_modules/pyodide/", import.meta.url).href;

/**
 * Default sql.js base URL:
 * - Browser: derive from BASE_URL + /sqljs/ (subpath-safe).
 * - Node: package-local node_modules dist path.
 */
export const defaultSqlBaseURL = (): string =>
  hasLocation()
    ? new URL(`${browserBaseURL()}sqljs/`, location.href).href
    : new URL("../../node_modules/sql.js/dist/", import.meta.url).href;

export const defaultPyWorkerURL = (): URL =>
  hasLocation()
    ? new URL(`${browserBaseURL()}py-worker.mjs`, location.href)
    : new URL("./workers/py.worker.js", import.meta.url);

export const defaultSqlWorkerURL = (): URL =>
  hasLocation()
    ? new URL(`${browserBaseURL()}sql-worker.js`, location.href)
    : new URL("./workers/sql.worker.js", import.meta.url);
