/// <reference lib="dom" />
/// <reference types="vite/client" />
/**
 * Browser-only URL helpers for WASM asset resolution.
 * Requires Vite (import.meta.env.BASE_URL) and DOM (location.href).
 * Always explicit – no hardcoded /pyodide/ or /sqljs/ assumptions. (C4.T1.4, ST.C4.03, ST.C4.04)
 */

/** Resolved URL to the pyodide asset directory. Pass as indexURL to loadPyodide(). */
export const pyIndexURL: string = new URL(`${import.meta.env.BASE_URL}pyodide/`, location.href)
  .href;

/**
 * Locate sql.js wasm assets. Pass as locateFile option to initSqlJs().
 * @param file - filename sql.js requests (e.g. "sql-wasm.wasm")
 */
export const sqlLocateFile = (file: string): string =>
  new URL(`${import.meta.env.BASE_URL}sqljs/${file}`, location.href).href;
