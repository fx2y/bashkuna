/**
 * commands-wasm: WASM-based command implementations.
 * Pyodide path must be configurable (no hardcoded /pyodide/ in dist).
 */
export interface WasmCommandOptions {
  /** Base URL for WASM assets. Must not contain hardcoded /pyodide/. */
  wasmBaseUrl?: string;
}

export function createWasmCommand(_opts: WasmCommandOptions = {}): {
  run(code: string): Promise<string>;
} {
  return {
    async run(_code: string): Promise<string> {
      // Stub: full WASM impl loads pyodide from wasmBaseUrl at runtime
      throw new Error("commands-wasm: not yet implemented");
    },
  };
}
