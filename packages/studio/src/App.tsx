import { lazy, Suspense } from "react";

const EditorPane = lazy(() => import("./EditorPane"));

const shell: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "220px 1fr",
  gridTemplateRows: "1fr 200px",
  height: "100vh",
  width: "100vw",
  background: "#1e1e1e",
  color: "#ccc",
  fontFamily: "monospace",
  fontSize: "12px",
};

const panel: React.CSSProperties = {
  overflow: "hidden",
  border: "1px solid #333",
  padding: "4px",
};

export default function App() {
  return (
    <div data-testid="app" style={shell}>
      {/* Left column: file tree spans both rows */}
      <aside data-testid="tree" style={{ ...panel, gridRow: "1 / 3", gridColumn: "1" }}>
        <strong>File Tree</strong>
      </aside>

      {/* Top-right: Monaco editor (lazy) */}
      <Suspense
        fallback={<div style={{ ...panel, gridRow: "1", gridColumn: "2" }}>Loading editor…</div>}
      >
        <EditorPane />
      </Suspense>

      {/* Bottom-right: terminal + inspector side-by-side */}
      <div style={{ ...panel, gridRow: "2", gridColumn: "2", display: "flex", gap: "4px" }}>
        <div data-testid="terminal" style={{ flex: 1, overflow: "hidden" }}>
          <strong>Terminal</strong>
        </div>
        <div
          data-testid="inspector"
          style={{ flex: 1, overflow: "hidden", borderLeft: "1px solid #444" }}
        >
          <strong>Inspector</strong>
        </div>
      </div>
    </div>
  );
}
