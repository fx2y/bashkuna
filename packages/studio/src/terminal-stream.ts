import type { LogEntry } from "@bashkuna/core";

/**
 * Drain a LogEntry async generator and return its terminal exit code.
 * Avoids generator.return() because that can overwrite a non-zero final value.
 */
export async function drainLogStream(
  stream: AsyncGenerator<LogEntry, number, void>,
  onEntry: (entry: LogEntry) => void,
): Promise<number> {
  while (true) {
    const next = await stream.next();
    if (next.done) return typeof next.value === "number" ? next.value : 0;
    onEntry(next.value);
  }
}
