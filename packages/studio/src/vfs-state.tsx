/**
 * C5.T3.3: File tree bound to VFS; editor binding with dirty state + Ctrl+S save.
 * VFS snapshot is source of truth; FsaBackend syncs in/out.
 * debounced onChange → dirty marker; Ctrl+S → explicit FSA write.
 */
import { useCallback, useEffect, useReducer, useRef } from "react";
import type { VfsBackend, VfsEntry } from "./vfs-backend.js";

// ── VFS state ─────────────────────────────────────────────────────────────────

interface VfsState {
  dirName: string | null;
  entries: VfsEntry[];
  selected: string | null;
  dirty: Set<string>;
  texts: Map<string, string>; // path → current editor text (may differ from entry.text)
}

type VfsAction =
  | { type: "loaded"; dirName: string; entries: VfsEntry[] }
  | { type: "select"; path: string }
  | { type: "edit"; path: string; text: string }
  | { type: "saved"; path: string }
  | { type: "reset" };

function vfsReducer(state: VfsState, action: VfsAction): VfsState {
  switch (action.type) {
    case "loaded": {
      const texts = new Map(action.entries.map((e) => [e.path, e.text]));
      return {
        ...state,
        dirName: action.dirName,
        entries: action.entries,
        texts,
        dirty: new Set(),
        selected: state.selected ?? action.entries[0]?.path ?? null,
      };
    }
    case "select":
      return { ...state, selected: action.path };
    case "edit": {
      const texts = new Map(state.texts).set(action.path, action.text);
      const dirty = new Set(state.dirty).add(action.path);
      return { ...state, texts, dirty };
    }
    case "saved": {
      const dirty = new Set(state.dirty);
      dirty.delete(action.path);
      return { ...state, dirty };
    }
    case "reset":
      return { dirName: null, entries: [], selected: null, dirty: new Set(), texts: new Map() };
    default:
      return state;
  }
}

const initialVfs: VfsState = {
  dirName: null,
  entries: [],
  selected: null,
  dirty: new Set(),
  texts: new Map(),
};

// ── useVfs hook ───────────────────────────────────────────────────────────────

export interface UseVfsReturn {
  state: VfsState;
  openDir(backend: VfsBackend): Promise<void>;
  selectFile(path: string): void;
  editFile(path: string, text: string): void;
  saveFile(backend: VfsBackend, path: string): Promise<void>;
}

export function useVfs(): UseVfsReturn {
  const [state, dispatch] = useReducer(vfsReducer, initialVfs);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const openDir = useCallback(async (backend: VfsBackend) => {
    const dirName = await backend.open();
    const entries = await backend.readAll();
    dispatch({ type: "loaded", dirName, entries });
  }, []);

  const selectFile = useCallback((path: string) => dispatch({ type: "select", path }), []);

  const editFile = useCallback(
    (path: string, text: string) => dispatch({ type: "edit", path, text }),
    [],
  );

  const saveFile = useCallback(async (backend: VfsBackend, path: string) => {
    const text = stateRef.current.texts.get(path) ?? "";
    await backend.write({ path, text });
    dispatch({ type: "saved", path });
  }, []);

  return { state, openDir, selectFile, editFile, saveFile };
}

// ── FileTree component ────────────────────────────────────────────────────────

const treeStyle: React.CSSProperties = {
  overflow: "auto",
  padding: "4px",
  fontSize: "11px",
};
const fileItemStyle = (selected: boolean, dirty: boolean): React.CSSProperties => ({
  cursor: "pointer",
  padding: "2px 4px",
  background: selected ? "#264f78" : "transparent",
  color: dirty ? "#e6db74" : "#ccc",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
});

export interface FileTreeProps {
  state: VfsState;
  onSelect: (path: string) => void;
}

export function FileTree({ state, onSelect }: FileTreeProps) {
  const { entries, selected, dirty, dirName } = state;
  return (
    <div data-testid="tree-list" style={treeStyle}>
      {dirName && (
        <div style={{ color: "#569cd6", fontWeight: "bold", padding: "2px 4px" }}>📁 {dirName}</div>
      )}
      {entries.length === 0 && (
        <div style={{ color: "#555", padding: "4px" }}>No files — open a folder</div>
      )}
      {entries.map((e) => (
        <div
          key={e.path}
          style={fileItemStyle(e.path === selected, dirty.has(e.path))}
          onClick={() => onSelect(e.path)}
          title={e.path}
          // biome-ignore lint/a11y/useSemanticElements: intentional
          role="button"
          tabIndex={0}
          onKeyDown={(ev) => ev.key === "Enter" && onSelect(e.path)}
        >
          {dirty.has(e.path) ? "● " : "  "}
          {e.path}
        </div>
      ))}
    </div>
  );
}

// ── Ctrl+S global save hook ───────────────────────────────────────────────────

export function useCtrlS(onSave: () => void): void {
  useEffect(() => {
    const handler = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key === "s") {
        ev.preventDefault();
        onSave();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onSave]);
}
