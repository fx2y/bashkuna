/**
 * C5 Studio App: IDE grid shell with all E2–E4 features wired.
 * C5.T2.1–2.3: TerminalPane + InspectorPane
 * C5.T3.1–3.3: FileTree + VFS state + FSA adapter
 * C5.T4.1–4.4: SandboxLike contract + ProviderSelector + CommandPalette + WasmToggle
 */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CommandPalette, type PaletteCmd } from "./CommandPalette.js";
import { InspectorPane, type InspectorHandle } from "./InspectorPane.js";
import { ProviderSelector } from "./ProviderSelector.js";
import type { SandboxLike } from "./sandbox-client.js";
import { createProviderRuntimeRegistry, planRunFromEditor } from "./sandbox-runtime.js";
import { TerminalPane, type TerminalPaneHandle } from "./TerminalPane.js";
import { WasmToggle } from "./WasmToggle.js";
import { FileTree, useCtrlS, useVfs } from "./vfs-state.js";
import { FsaBackend } from "./vfs-backend.js";
import { nextProvider, providerStore, qk, type ProviderId } from "./provider-store.js";

const EditorPane = lazy(() => import("./EditorPane.js"));

const fsaBackend = new FsaBackend();

interface StudioAppHooks {
  __studioSetEditorText?: (value: string) => void;
  __studioGetEditorText?: () => string;
  __studioGetSelectedPath?: () => string | null;
}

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
  const runtimeRef = useRef(createProviderRuntimeRegistry());
  const sandboxRef = useRef<SandboxLike | null>(null);
  const [provider, setProvider] = useState<ProviderId>(() => providerStore.get());
  const [scratchText, setScratchText] = useState("// type here\n");
  const providerPrevRef = useRef(provider);
  const activeRuntime = runtimeRef.current[provider];

  // Current editor text = VFS selected file text (or empty)
  const editorValue = vfs.selected ? (vfs.texts.get(vfs.selected) ?? "") : scratchText;

  // Ctrl+S → save selected file to FSA
  const handleSave = useCallback(async () => {
    if (vfs.selected) await saveFile(fsaBackend, vfs.selected);
  }, [vfs.selected, saveFile]);
  useCtrlS(handleSave);

  const ensureSandbox = useCallback(async () => {
    if (sandboxRef.current) return sandboxRef.current;
    const sandbox = await activeRuntime.createSandbox();
    sandboxRef.current = sandbox;
    return sandbox;
  }, [activeRuntime]);

  useEffect(() => {
    if (providerPrevRef.current === provider) return;
    const prev = providerPrevRef.current;
    const activeSandbox = sandboxRef.current;
    sandboxRef.current = null;
    providerPrevRef.current = provider;
    void activeSandbox?.stop();
    inspRef.current?.clear();
    termRef.current?.write(`\x1b[90m[provider ${prev} -> ${provider}]\x1b[0m\r\n`);
  }, [provider]);

  useEffect(
    () => () => {
      void sandboxRef.current?.stop();
    },
    [],
  );

  useEffect(() => {
    const hooks = globalThis as typeof globalThis & StudioAppHooks;
    hooks.__studioSetEditorText = (next) => {
      if (vfs.selected) editFile(vfs.selected, next);
      else setScratchText(next);
    };
    hooks.__studioGetEditorText = () =>
      vfs.selected ? (vfs.texts.get(vfs.selected) ?? "") : scratchText;
    hooks.__studioGetSelectedPath = () => vfs.selected;
    return () => {
      if (hooks.__studioSetEditorText) hooks.__studioSetEditorText = undefined;
      if (hooks.__studioGetEditorText) hooks.__studioGetEditorText = undefined;
      if (hooks.__studioGetSelectedPath) hooks.__studioGetSelectedPath = undefined;
    };
  }, [editFile, scratchText, vfs.selected, vfs.texts]);

  // C5.T4.3: palette dispatcher
  const handlePaletteCmd = useCallback(
    async (cmd: PaletteCmd) => {
      const term = termRef.current;
      switch (cmd) {
        case "OpenFolder":
          await openDir(fsaBackend);
          break;
        case "Save":
          await handleSave();
          break;
        case "Run": {
          if (activeRuntime.capability !== "full") {
            term?.write(
              `\x1b[33m[provider ${provider} has capability=${activeRuntime.capability}; run disabled]\x1b[0m\r\n`,
            );
            break;
          }
          const plan = planRunFromEditor(vfs.selected, editorValue);
          if (!plan) {
            term?.write("\x1b[33m[Run skipped: editor buffer empty]\x1b[0m\r\n");
            break;
          }
          try {
            const sandbox = await ensureSandbox();
            term?.write(`\x1b[90m$ ${plan.label}\x1b[0m\r\n`);
            const code = await term?.runStream(sandbox, plan.cmd, plan.args);
            term?.write(`\r\n\x1b[90m[exit ${code ?? 0}]\x1b[0m\r\n`);
          } catch (e) {
            term?.write(`\x1b[31m${String(e)}\x1b[0m\r\n`);
          }
          break;
        }
        case "Snapshot": {
          try {
            const sandbox = await ensureSandbox();
            if (!sandbox.snapshot) {
              term?.write("\x1b[33m[Snapshot unsupported by provider]\x1b[0m\r\n");
              break;
            }
            const { snapshotId } = await sandbox.snapshot();
            localStorage.setItem(qk(provider, "snapshot:last").join(":"), snapshotId);
            term?.write(`\x1b[32m[snapshot ${snapshotId}]\x1b[0m\r\n`);
          } catch (e) {
            term?.write(`\x1b[31m${String(e)}\x1b[0m\r\n`);
          }
          break;
        }
        case "SwitchProvider": {
          const next = nextProvider(provider);
          providerStore.set(next);
          setProvider(next);
          break;
        }
      }
    },
    [activeRuntime, editorValue, ensureSandbox, handleSave, openDir, provider, vfs.selected],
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
        <ProviderSelector value={provider} onProviderChange={setProvider} />
        <WasmToggle
          bash={activeRuntime.bash}
          storageKey={qk(provider, "wasm").join(":")}
          data-testid="wasm-toggle"
        />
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
          onChange={(text) => (vfs.selected ? editFile(vfs.selected, text) : setScratchText(text))}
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
