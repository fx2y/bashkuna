/**
 * @bashkuna/commands-wasm API surface lock. (C6.T1.2, ST.C6.02)
 * Adding exports = update snapshot + bump minor. Removing/renaming = major bump.
 */
import { describe, expect, it } from "vitest";
import * as api from "./index.js";

describe("@bashkuna/commands-wasm API surface", () => {
  it("exported keys match snapshot", () => {
    expect(Object.keys(api).sort()).toMatchInlineSnapshot(`
      [
        "python3Manifest",
        "sqlite3Manifest",
        "wasmPack",
      ]
    `);
  });
});
