/**
 * C5.T4.4: WasmToggle – lazy imports commands-wasm; calls attachPack/detachPack.
 * ST.C5.14 – toggling on/off dynamically loads/unloads wasm pack.
 * C4.T4.18 – attach/detach via Bash instance.
 */
import { useCallback, useState } from "react";
import type { Bash } from "@bashkuna/commands-core/browser";

const toggleStyle: React.CSSProperties = {
  display: "flex",
  gap: "8px",
  padding: "4px 8px",
  alignItems: "center",
  fontSize: "11px",
  color: "#ccc",
  borderBottom: "1px solid #333",
};

const labelStyle: React.CSSProperties = { cursor: "pointer", userSelect: "none" };

export interface WasmToggleProps {
  bash: Bash;
  "data-testid"?: string;
}

export function WasmToggle({ bash, "data-testid": testId }: WasmToggleProps) {
  const [python, setPython] = useState(false);
  const [sqlite, setSqlite] = useState(false);
  const [loading, setLoading] = useState(false);

  const applyToggle = useCallback(
    async (nextPython: boolean, nextSqlite: boolean) => {
      setLoading(true);
      try {
        if (nextPython || nextSqlite) {
          // ST.C5.14: lazy import commands-wasm only when toggled on
          const { wasmPack } = await import("@bashkuna/commands-wasm");
          bash.attachPack(wasmPack);
        } else {
          bash.detachPack("wasm");
        }
      } finally {
        setLoading(false);
      }
    },
    [bash],
  );

  const togglePython = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.checked;
      setPython(next);
      await applyToggle(next, sqlite);
    },
    [sqlite, applyToggle],
  );

  const toggleSqlite = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.checked;
      setSqlite(next);
      await applyToggle(python, next);
    },
    [python, applyToggle],
  );

  return (
    <div data-testid={testId ?? "wasm-toggle"} style={toggleStyle}>
      <span style={{ color: "#569cd6" }}>WASM:</span>
      <label style={labelStyle}>
        <input
          type="checkbox"
          checked={python}
          onChange={togglePython}
          disabled={loading}
          data-testid="wasm-toggle-python"
        />{" "}
        python3
      </label>
      <label style={labelStyle}>
        <input
          type="checkbox"
          checked={sqlite}
          onChange={toggleSqlite}
          disabled={loading}
          data-testid="wasm-toggle-sqlite"
        />{" "}
        sqlite3
      </label>
      {loading && <span style={{ color: "#666" }}>loading…</span>}
    </div>
  );
}
