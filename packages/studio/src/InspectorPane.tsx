/**
 * C5.T2.3: Inspector – structured event log; shows stdout/stderr entries.
 * UI consumer calls addEvent() to push entries imperatively (from TerminalPane runStream).
 */
import { useCallback, useImperativeHandle, useRef, useState } from "react";

export interface InspectorEvent {
  t: "stdout" | "stderr";
  s: string;
  ts: number;
}

export interface InspectorHandle {
  addEvent(t: "stdout" | "stderr", s: string): void;
  clear(): void;
}

export interface InspectorProps {
  ref?: React.Ref<InspectorHandle>;
}

const containerStyle: React.CSSProperties = {
  overflow: "auto",
  padding: "4px",
  fontSize: "10px",
  fontFamily: "monospace",
  color: "#ccc",
  flex: 1,
  borderLeft: "1px solid #444",
};

export function InspectorPane({ ref }: InspectorProps & { ref?: React.Ref<InspectorHandle> }) {
  const [events, setEvents] = useState<InspectorEvent[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  const addEvent = useCallback((t: "stdout" | "stderr", s: string) => {
    setEvents((prev) => [...prev.slice(-200), { t, s, ts: Date.now() }]);
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  const clear = useCallback(() => setEvents([]), []);

  useImperativeHandle(ref, () => ({ addEvent, clear }), [addEvent, clear]);

  return (
    <div data-testid="inspector" style={containerStyle}>
      <div style={{ color: "#569cd6", fontWeight: "bold", marginBottom: "4px" }}>Inspector</div>
      {events.map((ev, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: ordered log, index is stable key
          key={i}
          style={{ color: ev.t === "stderr" ? "#f48771" : "#9cdcfe", marginBottom: "1px" }}
        >
          [{ev.t[0].toUpperCase()}] {ev.s.length > 80 ? `${ev.s.slice(0, 80)}…` : ev.s}
        </div>
      ))}
      <div ref={endRef} />
    </div>
  );
}
