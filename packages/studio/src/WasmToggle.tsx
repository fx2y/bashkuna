/**
 * C5.T4.4: WasmToggle – lazy imports commands-wasm; calls attachPack/detachPack.
 * ST.C5.14 – toggling on/off dynamically loads/unloads wasm pack.
 * C4.T4.18 – attach/detach via Bash instance.
 */
import { useEffect, useState } from "react";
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
  bash?: Bash;
  storageKey?: string;
  "data-testid"?: string;
}

const DEFAULT_STORAGE_KEY = "studio.wasm";

function readState(storageKey: string): { python: boolean; sqlite: boolean } {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return { python: false, sqlite: false };
  try {
    const parsed = JSON.parse(raw) as { python?: boolean; sqlite?: boolean };
    return { python: !!parsed.python, sqlite: !!parsed.sqlite };
  } catch {
    return { python: false, sqlite: false };
  }
}

export function WasmToggle({ bash, storageKey, "data-testid": testId }: WasmToggleProps) {
  const key = storageKey ?? DEFAULT_STORAGE_KEY;
  const [python, setPython] = useState(false);
  const [sqlite, setSqlite] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const state = readState(key);
    setPython(state.python);
    setSqlite(state.sqlite);
  }, [key]);

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify({ python, sqlite }));
  }, [key, python, sqlite]);

  useEffect(() => {
    if (!bash) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const sync = async () => {
      setLoading(true);
      try {
        if (python || sqlite) {
          // ST.C5.14: lazy import commands-wasm only when toggled on
          const { wasmPack } = await import("@bashkuna/commands-wasm");
          if (!cancelled) bash.attachPack(wasmPack);
        } else {
          bash.detachPack("wasm");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void sync();
    return () => {
      cancelled = true;
      bash.detachPack("wasm");
    };
  }, [bash, python, sqlite]);

  return (
    <div data-testid={testId ?? "wasm-toggle"} style={toggleStyle}>
      <span style={{ color: "#569cd6" }}>WASM:</span>
      <label style={labelStyle}>
        <input
          type="checkbox"
          checked={python}
          onChange={(e) => setPython(e.target.checked)}
          disabled={loading || !bash}
          data-testid="wasm-toggle-python"
        />{" "}
        python3
      </label>
      <label style={labelStyle}>
        <input
          type="checkbox"
          checked={sqlite}
          onChange={(e) => setSqlite(e.target.checked)}
          disabled={loading || !bash}
          data-testid="wasm-toggle-sqlite"
        />{" "}
        sqlite3
      </label>
      {loading && <span style={{ color: "#666" }}>loading…</span>}
      {!bash && <span style={{ color: "#666" }}>provider unsupported</span>}
    </div>
  );
}
