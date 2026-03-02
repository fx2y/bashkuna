/**
 * C5.T1.2: Monaco editor pane – lazy loaded to keep initial bundle Monaco-free.
 * C5.T3.3: Supports controlled value + onChange for VFS binding; dirty state managed by parent.
 * @tomjs/vite-plugin-monaco-editor (local:true) bundles worker assets without CDN.
 */
import * as monaco from "monaco-editor";
import { useEffect, useRef } from "react";

const containerStyle: React.CSSProperties = {
  gridRow: "1",
  gridColumn: "2",
  height: "100%",
  overflow: "hidden",
};

export interface EditorPaneProps {
  /** Controlled value; when it changes (new file selected) editor model is replaced. */
  value?: string;
  /** Called on each keystroke with current editor text. */
  onChange?: (text: string) => void;
  language?: string;
}

export default function EditorPane({
  value = "// type here\n",
  onChange,
  language = "typescript",
}: EditorPaneProps) {
  const ref = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-only init; value/language/onChange handled separately
  useEffect(
    () => {
      const el = ref.current;
      if (!el) return;
      const editor = monaco.editor.create(el, {
        value,
        language,
        theme: "vs-dark",
        automaticLayout: true,
        minimap: { enabled: false },
      });
      editorRef.current = editor;
      const sub = editor.onDidChangeModelContent(() => onChange?.(editor.getValue()));
      return () => {
        sub.dispose();
        editor.dispose();
        editorRef.current = null;
      };
    },
    // mount-only
    [],
  );

  // When controlled value changes (file selection), update editor model
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (editor.getValue() !== value) editor.setValue(value);
  }, [value]);

  return <div data-testid="editor" ref={ref} style={containerStyle} />;
}
