/**
 * C5.T4.3: CommandPalette – Ctrl+K triggers; dispatches Run/Save/Snapshot/OpenFolder/SwitchProvider.
 * ST.C5.12 – minimal command set.
 */
import { useEffect, useRef, useState } from "react";

// ST.C5.12
const PALETTE_CMDS = ["Run", "Save", "Snapshot", "OpenFolder", "SwitchProvider"] as const;
export type PaletteCmd = (typeof PALETTE_CMDS)[number];

const overlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(0,0,0,0.5)",
  display: "flex",
  alignItems: "flex-start",
  justifyContent: "center",
  paddingTop: "20vh",
  zIndex: 1000,
};
const paletteStyle: React.CSSProperties = {
  background: "#252526",
  border: "1px solid #444",
  borderRadius: "4px",
  width: "400px",
  overflow: "hidden",
};
const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 12px",
  background: "#1e1e1e",
  color: "#ccc",
  border: "none",
  fontSize: "14px",
  outline: "none",
};
const itemStyle = (active: boolean): React.CSSProperties => ({
  padding: "8px 12px",
  cursor: "pointer",
  background: active ? "#094771" : "transparent",
  color: "#ccc",
});

export interface CommandPaletteProps {
  onCommand: (cmd: PaletteCmd) => void;
}

export function CommandPalette({ onCommand }: CommandPaletteProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = PALETTE_CMDS.filter((c) => c.toLowerCase().includes(query.toLowerCase()));

  // Global Ctrl+K listener
  useEffect(() => {
    const handler = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "k") {
        ev.preventDefault();
        setOpen((o) => !o);
        setQuery("");
        setActiveIdx(0);
      }
      if (ev.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Focus input when opened
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  if (!open) return null;

  const execute = (cmd: PaletteCmd) => {
    setOpen(false);
    onCommand(cmd);
  };

  return (
    <div
      data-testid="palette-overlay"
      style={overlayStyle}
      onClick={() => setOpen(false)}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      // biome-ignore lint/a11y/useSemanticElements: intentional overlay
      role="dialog"
      aria-modal
    >
      <div
        style={paletteStyle}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          data-testid="palette-input"
          style={inputStyle}
          placeholder="Run command…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIdx(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setActiveIdx((i) => Math.min(i + 1, filtered.length - 1));
            if (e.key === "ArrowUp") setActiveIdx((i) => Math.max(i - 1, 0));
            if (e.key === "Enter" && filtered[activeIdx]) execute(filtered[activeIdx]);
            if (e.key === "Escape") setOpen(false);
          }}
        />
        {filtered.map((cmd, i) => (
          <div
            key={cmd}
            data-testid={`palette-item-${cmd}`}
            style={itemStyle(i === activeIdx)}
            onClick={() => execute(cmd)}
            onKeyDown={(e) => e.key === "Enter" && execute(cmd)}
            // biome-ignore lint/a11y/useSemanticElements: intentional
            role="option"
            aria-selected={i === activeIdx}
            tabIndex={0}
          >
            {cmd}
          </div>
        ))}
      </div>
    </div>
  );
}
