// C5.T1.2: Monaco editor pane – lazy loaded to keep initial bundle Monaco-free.
// @tomjs/vite-plugin-monaco-editor (local:true) bundles worker assets without CDN.
import * as monaco from "monaco-editor";
import { useEffect, useRef } from "react";

const containerStyle: React.CSSProperties = {
  gridRow: "1",
  gridColumn: "2",
  height: "100%",
  overflow: "hidden",
};

export default function EditorPane() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const editor = monaco.editor.create(el, {
      value: "// type here\n",
      language: "typescript",
      theme: "vs-dark",
      automaticLayout: true,
      minimap: { enabled: false },
    });
    return () => editor.dispose();
  }, []);

  return <div data-testid="editor" ref={ref} style={containerStyle} />;
}
