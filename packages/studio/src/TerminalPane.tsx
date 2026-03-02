/**
 * C5.T2.1: xterm + FitAddon initialization (ST.C5.04).
 * C5.T2.2: ResizeObserver fit loop (ST.C5.05).
 * C5.T2.3: Stream events from SandboxLike.runCommand to terminal (ST.C5.11).
 */
/// <reference lib="dom" />
import { FitAddon } from "@xterm/addon-fit";
import { useEffect, useImperativeHandle, useRef } from "react";
import { Terminal } from "xterm";
import "xterm/css/xterm.css";
import type { SandboxLike } from "./sandbox-client.js";

const containerStyle: React.CSSProperties = {
  flex: 1,
  overflow: "hidden",
  background: "#1e1e1e",
};

export interface TerminalPaneHandle {
  /** Write raw string (ANSI ok) to terminal. */
  write(s: string): void;
  /** Clear terminal screen. */
  clear(): void;
  /** Stream a sandboxLike.runCommand result to terminal; resolves on exit. */
  runStream(sandbox: SandboxLike, cmd: string, args?: string[]): Promise<number>;
}

export interface TerminalPaneProps {
  ref?: React.Ref<TerminalPaneHandle>;
  onEvent?: (type: "stdout" | "stderr", data: string) => void;
}

// React 19 uses function refs; use forwardRef-compatible approach via prop ref
export function TerminalPane({
  ref,
  onEvent,
}: TerminalPaneProps & { ref?: React.Ref<TerminalPaneHandle> }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  // C5.T2.1: init terminal + addons on mount (ST.C5.04)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    // ST.C5.04: must loadAddon before open (C5.K2)
    const term = new Terminal({ convertEol: true, theme: { background: "#1e1e1e" } });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(el);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    // C5.T2.2: ResizeObserver fit loop (ST.C5.05)
    const ro = new ResizeObserver(() => fit.fit());
    ro.observe(el);

    return () => {
      ro.disconnect();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, []);

  // Expose imperative handle for parent (palette, wasm toggle, etc.)
  useImperativeHandle(
    ref,
    () => ({
      write: (s: string) => termRef.current?.write(s),
      clear: () => termRef.current?.clear(),
      /** C5.T2.3: stream from SandboxLike (ST.C5.11) */
      async runStream(sandbox: SandboxLike, cmd: string, args?: string[]): Promise<number> {
        const term = termRef.current;
        if (!term) throw new Error("TerminalPane: not mounted");
        let exitCode = 0;
        const gen = sandbox.runCommand(cmd, args);
        for await (const entry of gen) {
          if (entry.stream === "stdout") {
            term.write(entry.data);
            onEvent?.("stdout", entry.data);
          } else {
            // stderr → red ANSI
            term.write(`\x1b[31m${entry.data}\x1b[0m`);
            onEvent?.("stderr", entry.data);
          }
        }
        // Generator return value is exit code
        const result = await gen.return(0);
        exitCode = typeof result.value === "number" ? result.value : 0;
        return exitCode;
      },
    }),
    [onEvent],
  );

  return <div data-testid="terminal" ref={containerRef} style={containerStyle} />;
}
