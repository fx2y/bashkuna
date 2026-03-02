/**
 * C5 Studio App: IDE grid shell with all E2–E4 features wired.
 * C5.T2.1–2.3: TerminalPane + InspectorPane
 * C5.T3.1–3.3: FileTree + VFS state + FSA adapter
 * C5.T4.1–4.4: SandboxLike contract + ProviderSelector + CommandPalette + WasmToggle
 */
import { lazy, Suspense, useCallback, useRef, useState } from "react";
import { CommandPalette, type PaletteCmd } from "./CommandPalette.js";
import { InspectorPane, type InspectorHandle } from "./InspectorPane.js";
import { ProviderSelector } from "./ProviderSelector.js";
import { TerminalPane, type TerminalPaneHandle } from "./TerminalPane.js";
import { WasmToggle } from "./WasmToggle.js";
import { FileTree, useCtrlS, useVfs } from "./vfs-state.js";
import { FsaBackend } from "./vfs-backend.js";
import { Bash } from "@bashkuna/commands-core/browser";
import type { ProviderId } from "./provider-store.js";

const EditorPane = lazy(() => import("./EditorPane.js"));

// Singleton Bash instance for wasm toggles (stateless commands only)
const bash = new Bash();
const fsaBackend = new FsaBackend();

const shell: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "220px 1fr",
  gridTemplateRows: "auto 1fr 200px",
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
};

export default function App() {
  const { state: vfs, openDir, selectFile, editFile, saveFile } = useVfs();
  const termRef = useRef<TerminalPaneHandle>(null);
  const inspRef = useRef<InspectorHandle>(null);
  const [_provider, setProvider] = useState<ProviderId>("local");

  // Current editor text = VFS selected file text (or empty)
  const editorValue = vfs.selected ? (vfs.texts.get(vfs.selected) ?? "") : "// type here\n";

  // Ctrl+S → save selected file to FSA
  const handleSave = useCallback(async () => {
    if (vfs.selected) await saveFile(fsaBackend, vfs.selected);
  }, [vfs.selected, saveFile]);
  useCtrlS(handleSave);

  // C5.T4.3: palette dispatcher
  const handlePaletteCmd = useCallback(
    async (cmd: PaletteCmd) => {
      switch (cmd) {
        case "OpenFolder":
          await openDir(fsaBackend);
          break;
        case "Save":
          await handleSave();
          break;
        case "Run":
          // ST.C5.10: run current editor buffer
          termRef.current?.write(
            "\x1b[33m[Run not connected to sandbox — provide SandboxLike]\x1b[0m\r\n",
          );
          break;
        case "Snapshot":
          termRef.current?.write("\x1b[33m[Snapshot: no active sandbox]\x1b[0m\r\n");
          break;
        case "SwitchProvider":
          // ProviderSelector handles its own state
          break;
      }
    },
    [openDir, handleSave],
  );

  return (
    <div data-testid="app" style={shell}>
      {/* Top toolbar row (spans both columns) */}
      <div
        style={{
          ...panel,
          gridRow: "1",
          gridColumn: "1 / 3",
          display: "flex",
          alignItems: "center",
          gap: "0",
          padding: 0,
        }}
      >
        <ProviderSelector onProviderChange={setProvider} />
        <WasmToggle bash={bash} />
      </div>

      {/* Left column: file tree spans rows 2-3 */}
      <aside
        data-testid="tree"
        style={{ ...panel, gridRow: "2 / 4", gridColumn: "1", overflow: "hidden" }}
      >
        <div
          style={{
            padding: "4px 8px",
            cursor: "pointer",
            background: "#094771",
            color: "#ccc",
            fontSize: "11px",
          }}
          onClick={() => openDir(fsaBackend)}
          // biome-ignore lint/a11y/useSemanticElements: intentional
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && openDir(fsaBackend)}
        >
          📂 Open Folder
        </div>
        <FileTree state={vfs} onSelect={selectFile} />
      </aside>

      {/* Top-right: Monaco editor (lazy) */}
      <Suspense
        fallback={
          <div style={{ ...panel, gridRow: "2", gridColumn: "2", padding: "4px" }}>
            Loading editor…
          </div>
        }
      >
        <EditorPane
          value={editorValue}
          onChange={(text) => vfs.selected && editFile(vfs.selected, text)}
          language={
            vfs.selected?.endsWith(".py")
              ? "python"
              : vfs.selected?.endsWith(".sql")
                ? "sql"
                : "typescript"
          }
        />
      </Suspense>

      {/* Bottom-right: terminal + inspector side-by-side */}
      <div style={{ ...panel, gridRow: "3", gridColumn: "2", display: "flex", gap: 0 }}>
        <TerminalPane ref={termRef} onEvent={(t, s) => inspRef.current?.addEvent(t, s)} />
        <InspectorPane ref={inspRef} />
      </div>

      {/* C5.T4.3: Command palette (global overlay, Ctrl+K) */}
      <CommandPalette onCommand={handlePaletteCmd} />
    </div>
  );
}
